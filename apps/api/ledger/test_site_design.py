"""Designs outside the app share the site's theme: error pages, emails and the MCP chat widget."""
import re
from io import BytesIO

import pytest
from django.conf import settings
from django.template import loader
from django.test import Client
from PIL import Image

from . import email_delivery

EMAILS = {
    "sign_in": {"login_url": "https://example.invalid/a", "expires_at": "soon", "code": "1234", "expires_minutes": 10},
    "invitation": {"inviter_name": "Synthetic organizer", "invite_url": "https://example.invalid/b", "expires_at": "soon"},
    "expense_digest": {"heading": "1 unread bill", "app_url": "https://example.invalid/c", "remaining": 2,
                       "bills": [{"title": "Dinner", "group": "Trip", "paid_by": "A", "total": "₹90", "share": "₹30", "paid": ""}]},
    "bill_notice": {"app_url": "https://example.invalid/d", "expires_at": "soon", "stop_url": "https://example.invalid/stop"},
    "chat_updates": {"app_url": "https://example.invalid/e", "stop_url": "https://example.invalid/stop"},
    "membership_added": {"app_url": "https://example.invalid/f"},
}


def test_unknown_paths_get_the_sites_not_found_page():
    response = Client().get("/no-such-page")
    html = response.content.decode()
    assert response.status_code == 404
    assert "<h1>Page not found</h1>" in html and 'href="/assets/site.css"' in html
    assert '<a class="brand" href="/">' in html and '<a href="/">Go to the home page</a>' in html


def test_server_error_page_renders_with_no_request_context():
    # Django's server_error handler renders 500.html with an empty context.
    html = loader.get_template("500.html").render()
    assert "<h1>Something went wrong</h1>" in html and 'href="mailto:mail@merosplit.com"' in html
    assert 'href="/assets/site.css"' in html and "{{" not in html


@pytest.mark.parametrize("template", EMAILS)
def test_every_html_email_uses_the_shared_layout(template):
    text, html = email_delivery.render_message(template, EMAILS[template])
    assert re.findall(r'<img[^>]+src="([^"]+)"', html) == ["cid:merosplit-logo"]
    assert 'class="card"' in html and 'class="pill"' in html and 'href="mailto:mail@merosplit.com"' in html
    assert "{{" not in html and "{%" not in html and "<script" not in html
    url = next(value for key, value in EMAILS[template].items() if key in {"login_url", "invite_url", "app_url"})
    assert re.search(r'<a href="' + re.escape(url) + r'"[^>]*>[^<]+</a>', html), "the main action is a pill link"
    if "stop_url" in EMAILS[template]:
        assert 'href="https://example.invalid/stop"' in html


def test_email_mark_is_transparent_so_it_sits_on_light_and_dark_mail():
    data = (settings.BASE_DIR / "ledger/email_assets/merosplit-mark.png").read_bytes()
    image = Image.open(BytesIO(data))
    assert image.mode == "RGBA" and image.getpixel((0, 0))[3] == 0
    assert email_delivery.message_payload("a@example.invalid", "s", "t", "<p>h</p>")["attachments"][0]["content_id"] == "merosplit-logo"


def test_chat_widget_loads_nothing_from_the_network():
    html = (settings.BASE_DIR / "ledger/templates/ledger/mcp_group.html").read_text()
    for remote in ("<link", "<img", "url(", "@import", "src="):
        assert remote not in html
    assert set(re.findall(r"https?://[^\s'\"]+", html)) == {"https://merosplit.com/app/"}
    assert "textContent" in html and "innerHTML" not in html
