"""The public root must work for a crawler before the Expo app is exported."""

import re
from hashlib import sha256
from html.parser import HTMLParser
from struct import unpack
from xml.etree import ElementTree

import pytest
from config.associations import ANDROID_ASSOCIATION, APPLE_ASSOCIATION
from config.web import public_asset
from django.conf import settings
from django.test import Client, RequestFactory
from django.urls import resolve


class Document(HTMLParser):
    def __init__(self, html):
        super().__init__()
        self.tags, self.links, self.meta, self.text, self.scripts = [], [], {}, [], []
        self.in_main = False
        self.feed(html)

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        self.tags.append(tag)
        if tag == "main":
            self.in_main = True
        if tag == "a":
            self.links.append(attrs.get("href", ""))
        if tag == "link" and attrs.get("rel") == "canonical":
            self.meta.setdefault("canonical", []).append(attrs.get("href"))
        if tag == "meta":
            self.meta[attrs.get("property", attrs.get("name"))] = attrs.get("content", "")
        if tag == "script":
            self.scripts.append(attrs)

    def handle_endtag(self, tag):
        if tag == "main":
            self.in_main = False

    def handle_data(self, data):
        if self.in_main:
            self.text.append(data)


def test_crawler_gets_real_homepage_and_head_without_javascript_or_an_app_export(tmp_path, monkeypatch):
    monkeypatch.setitem(resolve("/").func.view_initkwargs["extra_context"], "testing_links_ready", False)
    monkeypatch.setenv("MEROSPLIT_WEB_ROOT", str(tmp_path / "absent-web-export"))
    browser = Client(HTTP_USER_AGENT="Googlebot")
    response = browser.get("/")
    assert response.status_code == 200 and "Location" not in response
    assert response["Content-Type"].startswith("text/html")
    page = Document(response.content.decode())
    assert page.tags.count("main") == 1 and page.tags.count("h1") == 1
    text = " ".join(page.text)
    assert "Shared bills," in text and "sorted." in text and text.count("Shared bills,") == 1
    # The Simplify example reads as a list of bills and payments before its script runs.
    assert "Villa, two nights" in text and "Kabir pays Meera" in text and "payments to settle up" in text
    assert "table" not in page.tags
    assert "/app/" in page.links and {"/privacy", "/support"}.issubset(page.links)
    assert [script.get("src") for script in page.scripts if script.get("type") != "application/ld+json"] == ["/assets/landing.js"]
    # Nothing moves on load: the font is preloaded and the demo's controls take their space from the first paint.
    html = response.content.decode()
    assert '<link rel="preload" href="/assets/fonts/StackSansText.ttf" as="font" type="font/ttf" crossorigin>' in html
    assert "<noscript><style>[data-demo-only], .bill input, .loader { display: none !important; }</style></noscript>" in html
    # The loader is decoration outside main: hidden from assistive tech, without text, and lifted by CSS alone.
    loader = html.split('<div class="loader" aria-hidden="true">', 1)[1].split("</div>\n  <a class=\"skip\"", 1)[0]
    assert loader.count('<use href="#mark-amber"/>') == 24 and loader.count('<use href="#mark-coral"/>') == 24
    assert html.index('class="loader"') < html.index('<main id="main">')
    landing_css = (settings.BASE_DIR / "ledger/assets/landing.css").read_text()
    assert "animation: lift .4s calc(var(--cycle) * 2) ease forwards;" in landing_css
    assert " hidden" not in html.split('<main id="main">', 1)[1].split("</main>", 1)[0]
    assert "<div id=\"root\"" not in response.content.decode()
    assert page.meta["canonical"] == ["https://merosplit.com/"]
    assert page.meta["og:url"] == "https://merosplit.com/"
    assert page.meta["og:type"] == "website" and "MeroSplit" in page.meta["og:title"]
    assert len(page.meta["description"]) >= 50
    assert page.meta["og:image"] == "https://merosplit.com/assets/share-card.png"
    assert (page.meta["og:image:width"], page.meta["og:image:height"], page.meta["twitter:card"]) == ("1200", "630", "summary_large_image")
    card = browser.get("/assets/share-card.png")
    assert card.status_code == 200 and card["Content-Type"] == "image/png"
    assert b"".join(card.streaming_content)[16:24] == (1200).to_bytes(4, "big") + (630).to_bytes(4, "big")
    assert browser.head("/").status_code == 200
    assert browser.post("/").status_code == 405
    assert browser.get("/app/").status_code == 503, "the public homepage does not depend on the app bundle"


def test_simplify_example_lists_the_direct_payments_its_bills_produce():
    """landing.js recomputes from the same data attributes, so the static list must agree with them."""
    html = Client().get("/").content.decode()
    people = ["Asha", "Ravi", "Meera", "Kabir"]
    owe = [[0] * len(people) for _ in people]
    for amount, payer, among in re.findall(r'data-amount="(\d+)" data-payer="(\d)" data-among="([\d ]+)"', html):
        among = [int(p) for p in among.split()]
        for person in among:
            if person != int(payer):
                owe[person][int(payer)] += int(amount) / len(among)
    expected = []
    for a in range(len(people)):
        for b in range(a + 1, len(people)):
            net = owe[a][b] - owe[b][a]
            if net:
                debtor, creditor = (a, b) if net > 0 else (b, a)
                expected.append((f"{people[debtor]} pays {people[creditor]}", f"₹{abs(net):,.0f}"))
    listed = html.split('<ol class="payments" id="payments"', 1)[1].split("</ol>", 1)[0]
    assert re.findall(r"<li><span>([^<]+)</span><strong>([^<]+)</strong></li>", listed) == expected
    assert re.search(r'<strong>(\d+)</strong> <span>payments to settle up', html)[1] == str(len(expected))
    for asset, kind in [("landing.css", "text/css"), ("landing.js", "text/javascript"), ("mascot.png", "image/png"), ("icons.svg", "image/svg+xml")]:
        response = Client().get(f"/assets/{asset}")
        assert response.status_code == 200 and response["Content-Type"].startswith(kind)
        response.close()


def test_every_home_icon_is_in_the_hugeicons_sprite():
    html = Client().get("/").content.decode()
    used = set(re.findall(r'href="/assets/icons\.svg#([a-z0-9-]+)"', html))
    sprite = (settings.BASE_DIR / "ledger/assets/icons.svg").read_text()
    assert used and used <= set(re.findall(r'<symbol id="([a-z0-9-]+)"', sprite))
    assert "Hugeicons" in sprite and "MIT License" in sprite


def test_public_crawl_hints_list_canonical_pages_and_exclude_private_app_routes():
    browser = Client()
    robots = browser.get("/robots.txt")
    assert robots.status_code == 200 and robots["Content-Type"].startswith("text/plain")
    text = robots.content.decode()
    assert "Sitemap: https://merosplit.com/sitemap.xml" in text
    for private in ["/app/", "/api/", "/_allauth/", "/oauth/", "/invite/", "/bill-email/"]:
        assert f"Disallow: {private}" in text
    sitemap = browser.get("/sitemap.xml")
    assert sitemap.status_code == 200 and sitemap["Content-Type"].startswith("application/xml")
    urls = ElementTree.fromstring(sitemap.content)
    links = [node.text for node in urls.findall(".//{http://www.sitemaps.org/schemas/sitemap/0.9}loc")]
    assert "https://merosplit.com/" in links and len(links) == len(set(links))
    assert not any("/app/" in link or "_allauth" in link or "/oauth/" in link for link in links)
    for link in links:
        response = browser.get(link.removeprefix("https://merosplit.com"))
        assert response.status_code == 200


def test_brand_assets_are_exact_existing_images_and_unknown_paths_are_not_served():
    browser = Client()
    root = settings.BASE_DIR.parent.parent
    expected_assets = {
        "merosplit-icon.png": root / "store-assets/app-store/icon-1024.png",
        "favicon.png": root / "apps/mobile/assets/favicon.png",
        "apple-touch-icon.png": settings.BASE_DIR / "ledger/assets/apple-touch-icon.png",
        "merosplit-logo.svg": root / "apps/mobile/assets/brand/merosplit-logo.svg",
    }
    for public, expected in expected_assets.items():
        response = browser.get(f"/assets/{public}")
        assert response.status_code == 200 and response["Content-Type"] == ("image/svg+xml" if public.endswith(".svg") else "image/png")
        assert response["X-Content-Type-Options"] == "nosniff"
        assert b"".join(response.streaming_content) == expected.read_bytes()
    assert public_asset(RequestFactory().get("/"), "../config/settings.py").status_code == 404
    assert browser.get("/assets/missing.js").status_code == 404


@pytest.mark.django_db
def test_homepage_does_not_take_over_existing_app_legal_association_or_invitation_routes(tmp_path, monkeypatch):
    root = tmp_path / "web-dist"
    root.mkdir()
    (root / "index.html").write_text("<!doctype html><title>Existing MeroSplit app</title>")
    monkeypatch.setenv("MEROSPLIT_WEB_ROOT", str(root))
    browser = Client()
    for path in ["/app/", "/app/groups/example", "/app/sign-in/example", "/app/invite/example"]:
        response = browser.get(path)
        assert response.status_code == 200 and b"Existing MeroSplit app" in b"".join(response.streaming_content)
        assert response["Cross-Origin-Embedder-Policy"] == "require-corp"
        response.close()
    assert browser.get("/invite/example")["Location"] == "/app/invite/example"
    for path in ["/privacy", "/chat-policy", "/support", "/delete-account"]:
        assert browser.get(path).status_code == 200
    assert browser.get("/.well-known/apple-app-site-association").json() == APPLE_ASSOCIATION
    assert browser.get("/.well-known/assetlinks.json").json() == ANDROID_ASSOCIATION
    assert browser.get("/api/v1/groups").status_code == 401


def test_install_intent_is_manual_safe_and_android_group_precedes_play(monkeypatch):
    monkeypatch.setitem(resolve("/").func.view_initkwargs["extra_context"], "testing_links_ready", True)
    browser = Client()
    for ua in ["Googlebot", "iPhone", "Android", "Macintosh"]:
        response = browser.get("/?install=1", HTTP_USER_AGENT=ua)
        assert response.status_code == 200 and "Location" not in response
        html = response.content.decode()
        assert "Continue on web" in html and "https://apps.apple.com/app/merosplit/id6823916128" in html
        assert html.index("https://groups.google.com/g/merosplit-beta") < html.index("https://play.google.com/apps/testing/com.omshejul.splitdumb")
        assert "Use the same Google account" in html and "Step 1 of 3" in html
    assert "testflight.apple.com" not in html
    badge = browser.get("/assets/download-on-the-app-store.svg")
    assert badge.status_code == 200 and badge["Content-Type"] == "image/svg+xml"
    assert b"Download_on_the_App_Store" in b"".join(badge.streaming_content)
    from hashlib import sha256
    for name, digest in [("try-on-iphone.svg", "b01a3c83b8dcde78a3b6c66d733a87507d74db44eae84d8d0b84cd04e89cd253"), ("try-on-android.svg", "b66a82d6a40c4d3dfa56c95fbba26a4f69f46bf8d76648d48e896d8af07ae3b6")]:
        response = browser.get("/assets/" + name)
        assert response.status_code == 200
        assert sha256(b"".join(response.streaming_content)).hexdigest() == digest


IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1"
IPAD = "Mozilla/5.0 (iPad; CPU OS 17_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.6 Mobile/15E148 Safari/604.1"
ANDROID = "Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36"
MAC = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15"


@pytest.mark.parametrize("path", ["/install", "/install/"])
def test_install_sends_each_phone_to_its_store_and_everything_else_to_the_install_choices(path, settings):
    settings.GOOGLE_PLAY_PUBLIC = True
    expected = {
        IPHONE: "https://apps.apple.com/app/merosplit/id6823916128",
        IPAD: "https://apps.apple.com/app/merosplit/id6823916128",
        ANDROID: "https://play.google.com/store/apps/details?id=com.omshejul.splitdumb",
        MAC: "/?install=1#install",
        "Googlebot": "/?install=1#install",
        "": "/?install=1#install",
    }
    for agent, target in expected.items():
        response = Client(HTTP_USER_AGENT=agent).get(path)
        assert response.status_code == 302 and response["Location"] == target, agent
        # The answer depends on the device, so no cache may hand one device's store to another.
        assert response["Cache-Control"] == "no-store" and "User-Agent" in response["Vary"]
    assert Client(HTTP_USER_AGENT=ANDROID).head(path)["Location"] == expected[ANDROID]
    assert Client().post(path).status_code == 405


def test_install_keeps_android_on_the_testing_steps_until_play_is_public(settings):
    settings.GOOGLE_PLAY_PUBLIC = False
    assert Client(HTTP_USER_AGENT=ANDROID).get("/install")["Location"] == "/?install=1#install"
    assert Client(HTTP_USER_AGENT=IPHONE).get("/install")["Location"] == "https://apps.apple.com/app/merosplit/id6823916128"


def test_home_qr_code_opens_install():
    # Generated with qrcode 1.5.4: QRCode.toString("https://merosplit.com/install", {type: "svg", errorCorrectionLevel: "M", margin: 4}).
    qr = (settings.BASE_DIR / "ledger/assets/install-qr.svg").read_bytes()
    assert sha256(qr).hexdigest() == "3246f3a868505d8cbbb0c54c3be934d5cd650ec932a7a0fec2b7df88ea77b78c"


def test_public_google_play_badge_links_directly_to_the_store(monkeypatch):
    context = resolve("/").func.view_initkwargs["extra_context"]
    monkeypatch.setitem(context, "google_play_public", True)
    monkeypatch.setitem(context, "testing_links_ready", True)
    browser = Client()
    response = browser.get("/?install=1", HTTP_USER_AGENT="Android")
    assert response.status_code == 200 and "Location" not in response
    html = response.content.decode()
    assert 'href="https://play.google.com/store/apps/details?id=com.omshejul.splitdumb"' in html
    assert 'alt="Get it on Google Play"' in html
    assert 'alt="Download on the App Store"' in html and 'href="/app/"' in html
    for beta_step in ("groups.google.com", "play.google.com/apps/testing", "android-guide", "/assets/install.js"):
        assert beta_step not in html
    badge = browser.get("/assets/get-it-on-google-play.png")
    assert badge.status_code == 200 and badge["Content-Type"] == "image/png"
    badge.close()


def test_home_header_is_logo_only_with_help_links_in_footer():
    browser = Client()
    html = browser.get("/").content.decode()
    header = html.split("<header", 1)[1].split("</header>", 1)[0]
    footer = html.split("<footer", 1)[1].split("</footer>", 1)[0]
    assert "made by Om Shejul" not in footer and "mail@merosplit.com" in footer
    assert '<a class="brand" href="/"' in header and "<nav" not in header
    for url in ["/support", "/privacy", "/chat-policy", "/delete-account"]:
        assert f'href="{url}"' in footer
    for url in ["/support", "/privacy", "/chat-policy", "/delete-account"]:
        response = browser.get(url)
        assert response.status_code == 200
        page = response.content.decode()
        assert "MeroSplit is made by Om Shejul" in page
        # Help pages list each other beside the text, between the header and the page itself.
        help_nav = page.split("</header>", 1)[1].split('<main id="main"', 1)[0]
        assert '<nav class="pages" aria-label="Help">' in help_nav and 'href="/support"' in help_nav
        assert f'<a href="{url}" aria-current="page">' in help_nav


def test_public_ios_badge_remains_available_when_android_testing_links_are_pending(monkeypatch):
    monkeypatch.setitem(resolve("/").func.view_initkwargs["extra_context"], "testing_links_ready", False)
    browser = Client()
    for url in ["/", "/?install=1", "/?install=1#install"]:
        for ua in ["Googlebot", "iPhone", "Android", "Macintosh"]:
            response = browser.get(url, HTTP_USER_AGENT=ua)
            assert response.status_code == 200 and "Location" not in response
            html = response.content.decode()
            assert 'href="/app/"' in html and 'src="/assets/install-qr.svg"' in html
            assert 'href="https://apps.apple.com/app/merosplit/id6823916128"' in html
            assert 'src="/assets/download-on-the-app-store.svg"' in html
            assert 'alt="Download on the App Store"' in html
            for withheld in ["testflight.apple.com", "play.google.com/apps/testing", "groups.google.com", '/assets/install.js', 'id="android-badge"']:
                assert withheld not in html


def test_android_guide_is_modal_with_manual_nojs_fallback(monkeypatch):
    monkeypatch.setitem(resolve("/").func.view_initkwargs["extra_context"], "testing_links_ready", True)
    html = Client().get("/").content.decode()
    assert '<dialog id="android-guide"' in html and 'method="dialog"' in html
    assert 'aria-haspopup="dialog"' in html and 'class="wrap android-fallback" id="android-install"' in html
    assert '<details' not in html and 'Android testers:' not in html
    assert 'Become a tester' in html and 'tap Install on your phone' in html
    assert 'src="/assets/group-join.png"' in html
    assert Client().get("/assets/group-join.png")["Content-Type"] == "image/png"
    assert 'src="/assets/play-become-tester.png"' in html
    assert Client().get('/assets/play-become-tester.png')["Content-Type"] == 'image/png'


def test_guide_screenshots_are_keyboard_links_to_the_matching_step(monkeypatch):
    monkeypatch.setitem(resolve("/").func.view_initkwargs["extra_context"], "testing_links_ready", True)
    html = Client().get("/").content.decode()
    for image, url, digest in [
        ("group-join.png", "https://groups.google.com/g/merosplit-beta", "e025fdf4ca3dab74f4eaa1eec640c2dcf66c4c8811d8aaa018c287ee18c82f94"),
        ("play-become-tester.png", "https://play.google.com/apps/testing/com.omshejul.splitdumb", "8d0431131b613e9c6d876216b7423a1d3de6c0418a6ddf1b71b2c9cfd5607b21"),
    ]:
        assert f'<a class="guide-shot" href="{url}" target="_blank" rel="noopener"><img src="/assets/{image}" width="254" height="137"' in html
        response = Client().get("/assets/" + image)
        data = b"".join(response.streaming_content)
        assert sha256(data).hexdigest() == digest
        assert data[:8] == b"\x89PNG\r\n\x1a\n" and unpack(">II", data[16:24]) == (254, 137)


def test_android_wizard_has_one_initial_step_and_manual_unverified_progress(monkeypatch):
    monkeypatch.setitem(resolve("/").func.view_initkwargs["extra_context"], "testing_links_ready", True)
    html = Client().get("/").content.decode()
    guide = html.split('<dialog id="android-guide"', 1)[1].split("</dialog>", 1)[0]
    assert guide.count("data-guide-step") == 3
    assert guide.count(" hidden>") == 2
    assert guide.index("Join the group") < guide.index("Become a tester") < guide.index("Install MeroSplit")
    assert 'id="android-next"' in guide and 'id="android-back"' in guide
    assert 'id="android-progress" aria-live="polite"' in guide
    assert '<progress id="android-progress-bar" max="3" value="1"' in guide
    assert 'href="/app/"' in guide
    assert 'installed successfully' not in guide.lower()
    assert 'id="android-install"' in html and 'Join the Google Group first' in html
