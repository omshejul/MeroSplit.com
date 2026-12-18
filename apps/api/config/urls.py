from allauth.headless.constants import Client
from django.conf import settings
from django.urls import include, path, re_path
from django.views.generic import TemplateView
from ledger import apple_browser, google_browser, mcp_oauth_views
from ledger.api import api
from ledger.apple_signin import AppleChallengeView, AppleTokenView, AppleWebTokenView
from ledger.auth_views import (
    ConfirmEmailCodeView,
    ExchangeEmailLinkView,
    InspectEmailLinkView,
    RenewEmailLinkView,
    RequestEmailCodeView,
    RequestEmailLinkView,
    ResumeEmailLinkView,
)
from ledger.bill_email_views import stop_bill_emails
from ledger.google_signin import GoogleChallengeView, GoogleTokenView
from ledger.group_invite_views import group_invite_preview
from ledger.mcp_setup import setup as mcp_setup

from config.associations import android_association, apple_association
from config.web import install, invite_app, public_asset, web_app, web_media

# Enable only after the exact current iOS and Android testing builds are eligible.
TESTING_LINKS_READY = True

urlpatterns = [
    path("auth/apple", apple_browser.start),
    path("auth/apple/callback", apple_browser.callback),
    path("_allauth/browser/v1/auth/apple/token", AppleWebTokenView.as_api_view(client=Client.BROWSER)),
    path("auth/google", google_browser.start),
    path("auth/google/callback", google_browser.callback, name="google_callback"),
    re_path(r"^j/(?P<code>[A-Za-z0-9_-]{32})$", group_invite_preview),
    re_path(r"^j/(?P<code>[A-Za-z0-9_-]{32})/card\.png$", group_invite_preview, {"card": True}),
    path("assets/typography.css", public_asset, {"asset": "typography.css"}),
    path("assets/fonts/StackSansText.ttf", public_asset, {"asset": "StackSansText.ttf"}),
    path("assets/site.css", public_asset, {"asset": "site.css"}),
    path("assets/landing.css", public_asset, {"asset": "landing.css"}),
    path("assets/landing.js", public_asset, {"asset": "landing.js"}),
    path("assets/mascot.png", public_asset, {"asset": "mascot.png"}),
    path("assets/icons.svg", public_asset, {"asset": "icons.svg"}),
    path("assets/group-join.png", public_asset, {"asset": "group-join.png"}),
    path("assets/play-become-tester.png", public_asset, {"asset": "play-become-tester.png"}),
    path("assets/install.js", public_asset, {"asset": "install.js"}),
    path("assets/install-qr.svg", public_asset, {"asset": "install-qr.svg"}),
    path("assets/download-on-the-app-store.svg", public_asset, {"asset": "download-on-the-app-store.svg"}),
    path("assets/get-it-on-google-play.png", public_asset, {"asset": "get-it-on-google-play.png"}),
    path("assets/try-on-iphone.svg", public_asset, {"asset": "try-on-iphone.svg"}),
    path("assets/try-on-android.svg", public_asset, {"asset": "try-on-android.svg"}),
    path("assets/merosplit-icon.png", public_asset, {"asset": "merosplit-icon.png"}),
    path("assets/share-card.png", public_asset, {"asset": "share-card.png"}),
    path("assets/merosplit-logo.svg", public_asset, {"asset": "merosplit-logo.svg"}),
    path("assets/favicon.png", public_asset, {"asset": "favicon.png"}),
    path("assets/apple-touch-icon.png", public_asset, {"asset": "apple-touch-icon.png"}),
    path("mcp/setup", mcp_setup),
    path("mcp/device", mcp_oauth_views.device_page),
    path("mcp/login.py", mcp_oauth_views.device_asset, {"asset": "login.py"}),
    path("mcp/device.js", mcp_oauth_views.device_asset, {"asset": "device.js"}),
    path("oauth/device", mcp_oauth_views.device_start),
    path("oauth/device/poll", mcp_oauth_views.device_poll),
    path("bill-email/opt-out/<uuid:notice_id>", stop_bill_emails),
    path(".well-known/oauth-authorization-server", mcp_oauth_views.metadata),
    path(".well-known/openai-apps-challenge", TemplateView.as_view(template_name="ledger/openai-apps-challenge.txt", content_type="text/plain; charset=utf-8")),
    path(".well-known/oauth-protected-resource", mcp_oauth_views.resource_metadata),
    path(".well-known/oauth-protected-resource/mcp", mcp_oauth_views.resource_metadata),
    path("oauth/register", mcp_oauth_views.register),
    path("oauth/authorize", mcp_oauth_views.authorize),
    path("oauth/token", mcp_oauth_views.token),
    path("oauth/revoke", mcp_oauth_views.revoke),
    path("", TemplateView.as_view(template_name="ledger/home.html", extra_context={
        "google_play_public": settings.GOOGLE_PLAY_PUBLIC,
        "testing_links_ready": TESTING_LINKS_READY,
        "loader_layers": range(24),
    })),
    re_path(r"^install/?$", install),
    path("robots.txt", TemplateView.as_view(template_name="ledger/robots.txt", content_type="text/plain; charset=utf-8")),
    path("sitemap.xml", TemplateView.as_view(template_name="ledger/sitemap.xml", content_type="application/xml; charset=utf-8")),
    path(".well-known/apple-app-site-association", apple_association),
    path(".well-known/assetlinks.json", android_association),
    path("app/media/<uuid:file_id>", web_media),
    re_path(r"^app(?:/(?P<path>.*))?$", web_app),
    path("_allauth/app/v1/auth/code/request", RequestEmailCodeView.as_api_view(client=Client.APP)),
    path("_allauth/app/v1/auth/code/confirm", ConfirmEmailCodeView.as_api_view(client=Client.APP)),
    path("_allauth/browser/v1/auth/code/request", RequestEmailCodeView.as_api_view(client=Client.BROWSER)),
    path("_allauth/browser/v1/auth/code/confirm", ConfirmEmailCodeView.as_api_view(client=Client.BROWSER)),
    *[path(f"_allauth/app/v1/auth/apple/{action}", view.as_api_view(client=Client.APP))
      for action, view in [("challenge", AppleChallengeView), ("token", AppleTokenView)]],
    *[path(f"_allauth/{client}/v1/auth/google/{action}", view.as_api_view(client=kind))
      for client, kind in [("browser", Client.BROWSER), ("app", Client.APP)]
      for action, view in [("challenge", GoogleChallengeView), ("token", GoogleTokenView)]],
    *[path(f"_allauth/{client}/v1/auth/link/{action}", view.as_api_view(client=kind))
      for client, kind in [("browser", Client.BROWSER), ("app", Client.APP)]
      for action, view in [("request", RequestEmailLinkView), ("inspect", InspectEmailLinkView), ("exchange", ExchangeEmailLinkView),
                           ("resume", ResumeEmailLinkView), ("renew", RenewEmailLinkView)]],
    path("privacy", TemplateView.as_view(template_name="ledger/public.html", extra_context={"page": "privacy"})),
    path("terms", TemplateView.as_view(template_name="ledger/public.html", extra_context={"page": "terms"})),
    path("chat-policy", TemplateView.as_view(template_name="ledger/public.html", extra_context={"page": "chat"})),
    path("support", TemplateView.as_view(template_name="ledger/public.html", extra_context={"page": "support"})),
    path("delete-account", TemplateView.as_view(template_name="ledger/public.html", extra_context={"page": "delete"})),
    path("invite/<str:token>", invite_app),
    path("api/v1/", api.urls),
    path("_allauth/", include("allauth.headless.urls")),
]
