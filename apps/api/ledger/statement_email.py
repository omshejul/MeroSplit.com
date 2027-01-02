"""Build both email parts from the same integer balances used for the CSVs."""

import base64
from pathlib import Path

from django.views.decorators.debug import sensitive_variables

from . import email_delivery
from .notification_content import money, preview


def _amount(paise):
    return money(paise) + ("" if paise % 100 else ".00")


def _section(label, kind, rows):
    rows.sort(key=lambda row: row[1], reverse=True)
    return {
        "label": label, "kind": kind,
        "total": _amount(sum(value for _, value in rows)),
        "rows": [{"name": name, "amount": _amount(value)} for name, value in rows],
    }


@sensitive_variables()
def statement_payload(recipient, as_of, balances, files):
    owe, owed = [], []
    for name, balance in balances:
        if balance:
            rows = owe if balance < 0 else owed
            rows.append((preview(name, 120, "Group"), abs(balance)))
    sections = []
    if owe:
        sections.append(_section("You owe", "out", owe))
    if owed:
        sections.append(_section("You’re owed", "in", owed))

    count = len(owe) + len(owed)
    settled = len(balances) - count
    date = f"{as_of.day} {as_of:%b %Y}"
    subject = f"Your MeroSplit balances · {date}"
    illustration = "settled" if settled and not count else "wallet"
    text, html = email_delivery.render_message("statement", {
        "subject": subject, "date": date, "sections": sections, "count": count, "settled": settled,
        "app_url": "https://merosplit.com/app/",
        "action": "Review balances" if count else "Open MeroSplit",
    })
    payload = email_delivery.message_payload(recipient, subject, text, html)
    payload["_email_provider"] = "cloudflare"
    image = Path(__file__).with_name("email_assets") / f"statement-{illustration}.png"
    payload["attachments"].append({
        "filename": image.name, "content_type": "image/png", "content_id": "statement-art",
        "content": base64.b64encode(image.read_bytes()).decode("ascii"),
    })
    csvs = [
        {"filename": name, "content_type": "text/csv; charset=utf-8", "content": base64.b64encode(data).decode("ascii")}
        for name, data in files.items()
    ]
    payload["attachments"] = csvs + payload["attachments"]
    return payload
