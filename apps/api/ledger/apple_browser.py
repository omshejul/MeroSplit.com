"""Top-level Apple authorization and a same-origin bridge for Apple's form POST."""
import json
import secrets
import time
from urllib.parse import urlencode

from django.conf import settings
from django.db import transaction
from django.http import HttpResponseRedirect, JsonResponse
from django.shortcuts import render
from django.views.decorators.csrf import csrf_exempt, ensure_csrf_cookie
from django.views.decorators.debug import sensitive_post_parameters, sensitive_variables
from django.views.decorators.http import require_http_methods, require_POST

from .apple_signin import CHALLENGE, token_cipher, web_configured, web_redirect_uri
from .google_signin import TTL
from .otp import EmailCodeLimited, client_network, consume_limits


def private(response):
    response["Cache-Control"] = "no-store"
    response["Referrer-Policy"] = "no-referrer"
    return response


@require_http_methods(["GET", "POST"])
def start(request):
    ready = web_configured(request)
    if request.method == "GET":
        return private(JsonResponse({"enabled": ready}))
    if not ready or request.user.is_authenticated:
        return private(HttpResponseRedirect("/app/"))
    try:
        token_cipher()
        with transaction.atomic():
            consume_limits([("apple-challenge-network", client_network(request), 60, 10),
                            ("apple-challenge-network", client_network(request), 3600, 100)])
    except (EmailCodeLimited, ValueError, TypeError):
        return bridge(request, {})
    nonce, state = secrets.token_hex(32), secrets.token_hex(32)
    request.session[CHALLENGE] = {"nonce": nonce, "state": state, "expires_at": int(time.time()) + TTL,
                                  "process": "login", "actor": None}
    return private(HttpResponseRedirect("https://appleid.apple.com/auth/authorize?" + urlencode({
        "client_id": settings.APPLE_WEB_CLIENT_ID, "redirect_uri": web_redirect_uri(),
        "response_mode": "form_post", "response_type": "code id_token", "scope": "name email",
        "nonce": nonce, "state": state,
    })))


@sensitive_variables()
def bridge(request, proof):
    script_nonce = secrets.token_hex(16)
    response = render(request, "ledger/apple_signin.html", {"proof": proof, "script_nonce": script_nonce})
    response["Content-Security-Policy"] = (
        f"default-src 'none'; script-src 'nonce-{script_nonce}'; connect-src 'self'; "
        "base-uri 'none'; form-action 'none'; frame-ancestors 'none'"
    )
    return private(response)


@require_POST
@csrf_exempt
@ensure_csrf_cookie
@sensitive_post_parameters()
@sensitive_variables()
def callback(request):
    # The cross-site POST may omit the Lax session cookie. It never signs in.
    # The bridge submits to the existing session with CSRF, state and nonce checks.
    if not web_configured(request) or int(request.META.get("CONTENT_LENGTH") or 0) > 32768:
        return bridge(request, {})
    data = request.POST
    if data.get("error") == "user_cancelled_authorize":
        return private(HttpResponseRedirect("/app/"))
    fields = {"id_token": "id_token", "code": "authorization_code", "state": "state"}
    if any(len(data.getlist(key)) != 1 or not 1 <= len(data[key]) <= 16384 for key in fields):
        return bridge(request, {})
    proof = {"process": "login", **{target: data[key] for key, target in fields.items()}}
    try:
        name = json.loads(data.get("user", "{}")).get("name", {})
        for field, key in (("given_name", "firstName"), ("family_name", "lastName")):
            if isinstance(name.get(key), str):
                proof[field] = name[key][:150]
    except (ValueError, AttributeError, RecursionError):
        pass
    return bridge(request, proof)
