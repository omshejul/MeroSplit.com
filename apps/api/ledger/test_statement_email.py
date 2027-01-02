from datetime import date

import pytest

from .statement_email import statement_payload


def render(rows):
    return statement_payload("test@example.invalid", date(2027, 1, 1), rows, {})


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
