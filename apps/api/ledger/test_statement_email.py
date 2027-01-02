import io
from datetime import date

import pytest
from pypdf import PdfReader

from .statement_data import GroupBalance, statement_sections
from .statement_email import statement_payload
from .statement_pdf import statement_pdf


def render(rows):
    groups = [GroupBalance(name, [("A", -value)] if value < 0 else [], [("B", value)] if value > 0 else [])
              for name, value in rows]
    return statement_payload("test@example.invalid", date(2027, 1, 1), groups)


def test_grouped_directions_exact_paise_sorting_html_escaping_and_private_preview():
    balances = [("Me", 250), ("Om 2", -18850), ("Petrol", 50000), ("Cash", -364000), ("Goa <26> & Co", -89857)]
    payload = render(balances + [("Quiet", 0)] * 7)
    assert payload["subject"] == "Your MeroSplit balances · 1 Jan 2027"
    html = payload["html"]
    preheader = html.split("<body", 1)[1].split("</div>", 1)[0]
    assert "5 groups have balances. You’re settled up in 7." in preheader
    assert "Cash" not in preheader and "₹" not in preheader
    assert "Goa &lt;26&gt; &amp; Co" in html and "Goa <26> & Co" in payload["text"]
    assert html.count('href="https://merosplit.com/app/"') == 1
    for part in (payload["text"], html):
        assert part.index("₹4,727.07") < part.index("Cash") < part.index("Goa") < part.index("Om 2")
        assert part.index("₹502.50") < part.index("Petrol") < part.index("₹2.50")
        assert "₹3,640.00" in part and "Quiet" not in part and "7 other groups" in part


@pytest.mark.parametrize("rows,expected,image", [
    ([], "No shared balances yet", "wallet"),
    ([("Group", 0)], "₹0.00 in your group", "settled"),
    ([("A", 0), ("B", 0)], "₹0.00 in both groups", "settled"),
    ([("A", -12345678)], "₹1,23,456.78", "wallet"),
    ([("A", 1), ("B", -1)], "₹0.01", "wallet"),
])
def test_statement_states(rows, expected, image):
    payload = render(rows)
    assert payload["html"].count("cid:statement-art") == 1
    assert payload["attachments"][-1]["filename"] == f"statement-{image}.png"
    for part in (payload["text"], payload["html"]):
        assert expected in part and "0 other groups" not in part
        assert ("You owe" in part) == any(balance < 0 for _, balance in rows)
        assert ("You’re owed" in part) == any(balance > 0 for _, balance in rows)
        assert ("You’re all settled up" in part) == (image == "settled")


def test_continued_pdf_repeats_headers_and_preserves_every_transfer():
    rows = [GroupBalance("पुणे 🧡 & Mumbai", [(f"Person {n:03}", 101) for n in range(110)], [])]
    result = statement_pdf("3 Jan 2027", statement_sections(rows), ["A", "B"])
    pages = [page.extract_text() for page in PdfReader(io.BytesIO(result)).pages]
    assert len(pages) >= 3
    for index, page in enumerate(pages, 1):
        assert f"Page {index}" in page and "3 Jan 2027" in page
    text = " ".join(pages)
    assert text.count("You owe (continued)") >= 2
    assert text.count("₹1.01") == 110
    assert "₹111.10" in text and "Mumbai" in text and "2 other groups" in text


def test_unsupported_name_never_silently_becomes_a_different_payee():
    rows = [GroupBalance("Room", [("Riya 東京", 101)], [])]
    result = statement_pdf("3 Jan 2027", statement_sections(rows), [])
    text = PdfReader(io.BytesIO(result)).pages[0].extract_text()
    assert "see name in MeroSplit" in text and "To Riya" not in text
