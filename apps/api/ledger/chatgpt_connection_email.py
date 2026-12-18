"""A single transactional welcome after a user connects ChatGPT."""
import re
from datetime import timedelta
from urllib.parse import urlsplit

from allauth.account.models import EmailAddress
from django.db import transaction
from django.utils import timezone

from .email_delivery import EmailDeliveryUnavailable, send_email
from .models import ChatGPTConnectionEmail
from .store_review import review_ids

SUBJECT = "ChatGPT is connected to MeroSplit"
BODY = """ChatGPT is now connected to your MeroSplit account. You can ask it to show your balances or add a shared expense.

Try asking: “Show me what I owe in MeroSplit.”

MeroSplit keeps track of expenses and payments. You can manage the connection in MeroSplit under Me → Connect MCP.
"""


def queue_chatgpt_connection_email(user, redirect_uri):
    redirect = urlsplit(redirect_uri)
    if (redirect.scheme != "https" or redirect.netloc != "chatgpt.com"
            or not (redirect.path == "/connector_platform_oauth_redirect"
                    or re.fullmatch(r"/connector/oauth/[A-Za-z0-9_-]+", redirect.path))
            or user.pk in review_ids()
            or not EmailAddress.objects.filter(user=user, email__iexact=user.email, verified=True).exists()):
        return
    ChatGPTConnectionEmail.objects.get_or_create(user=user, defaults={"recipient": user.email})


def send_chatgpt_connection_emails(*, limit=5):
    ChatGPTConnectionEmail.objects.filter(state="sending", attempted_at__lt=timezone.now() - timedelta(minutes=2)).update(state="held")
    processed = 0
    for _ in range(limit):
        with transaction.atomic():
            row = ChatGPTConnectionEmail.objects.select_for_update(skip_locked=True).filter(state="pending").order_by("pk").first()
            if row is None:
                break
            eligible = (row.user_id not in review_ids()
                        and EmailAddress.objects.filter(user_id=row.user_id, user__is_active=True,
                            user__email__iexact=row.recipient, email__iexact=row.recipient, verified=True).exists())
            row.state = "sending" if eligible else "held"
            row.attempted_at = timezone.now()
            row.save(update_fields=["state", "attempted_at"])
        if not eligible:
            continue
        try:
            send_email(row.recipient, SUBJECT, BODY, f"chatgpt-connected-{row.user_id}")
            state = "accepted"
        except EmailDeliveryUnavailable:
            state = "held"
        ChatGPTConnectionEmail.objects.filter(pk=row.pk, state="sending").update(state=state)
        processed += 1
    return processed
