"""Build the HTML, plain text and PDF from one frozen set of personal balances."""

import base64
from pathlib import Path

from django.views.decorators.debug import sensitive_variables

from . import email_delivery
from .statement_data import statement_sections
from .statement_pdf import statement_pdf


@sensitive_variables()
def statement_payload(recipient, as_of, balances):
    sections = statement_sections(balances)
    settled = [group.name for group in balances if not group.outgoing and not group.incoming]
    count = len(balances) - len(settled)
    date = f"{as_of.day} {as_of:%b %Y}"
    subject = f"Your MeroSplit balances · {date}"
    illustration = "settled" if settled and not count else "wallet"
    filename = f"MeroSplit-{as_of.isoformat()}.pdf"
    document = statement_pdf(date, sections, settled)
    text, html = email_delivery.render_message("statement", {
        "filename": filename, "subject": subject, "date": date, "sections": sections, "count": count, "settled": len(settled),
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
    payload["attachments"].insert(0, {
        "filename": filename, "content_type": "application/pdf",
        "content": base64.b64encode(document).decode("ascii"),
    })
    return payload
