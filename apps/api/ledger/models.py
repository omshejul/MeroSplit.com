import uuid

from django.conf import settings
from django.db import models
from django.db.models import Q
from django.db.models.fields.json import KeyTextTransform
from django.db.models.functions import Coalesce, Now
from django.utils import timezone


class Group(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    name = models.CharField(max_length=120)
    owner = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT)
    version = models.PositiveIntegerField(default=0)
    archived = models.BooleanField(default=False)
    is_direct = models.BooleanField(default=False)
    quick_split = models.BooleanField(default=False, db_default=False)
    simplify_debts = models.BooleanField(default=True, db_default=True)
    debt_checkpoint = models.JSONField(default=list, db_default=[])
    import_source_hash = models.CharField(max_length=64, blank=True, default="")

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=["owner", "import_source_hash"],
                condition=~Q(import_source_hash=""),
                name="one_splitwise_source_per_owner",
            )
        ]


class Participant(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    group = models.ForeignKey(Group, on_delete=models.CASCADE, related_name="participants")
    name = models.CharField(max_length=120)
    user = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL)
    removed = models.BooleanField(default=False)
    hidden = models.BooleanField(default=False, db_default=False)
    contact_email = models.EmailField(blank=True, default="")
    quick_split_guest_id = models.UUIDField(null=True, editable=False)
    display_name_override = models.CharField(max_length=120, blank=True, default="", db_default="")

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=["group", "user"], condition=Q(user__isnull=False), name="one_user_per_group"
            )
        ]


class Expense(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    group = models.ForeignKey(Group, on_delete=models.CASCADE, related_name="expenses")
    version = models.PositiveIntegerField(default=1)
    description = models.CharField(max_length=200)
    total = models.BigIntegerField()
    paid = models.JSONField()
    shares = models.JSONField()
    split = models.JSONField()
    date = models.DateField()
    time = models.TimeField(null=True, blank=True)
    created_at = models.DateTimeField(default=timezone.now, db_default=Now(), editable=False)
    category = models.CharField(max_length=40, default="other")
    category_auto = models.BooleanField(null=True, default=None)
    notes = models.TextField(blank=True, max_length=2000)
    deleted = models.BooleanField(default=False)

    class Meta:
        indexes = [models.Index(fields=["group", "date", "created_at", "id"], name="bill_added_keyset")]
        constraints = [
            models.CheckConstraint(
                condition=Q(total__gt=0, total__lte=1_000_000_000), name="expense_amount_bound"
            )
        ]


class PaymentAttempt(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    group = models.ForeignKey(Group, on_delete=models.CASCADE, related_name="attempts")
    sender = models.ForeignKey(Participant, on_delete=models.RESTRICT, related_name="outgoing_attempts")
    recipient = models.ForeignKey(Participant, on_delete=models.RESTRICT, related_name="incoming_attempts")
    amount = models.BigIntegerField()
    payee = models.CharField(max_length=254)
    payee_version = models.PositiveIntegerField()
    group_version = models.PositiveIntegerField()
    state = models.CharField(max_length=16, default="prepared")
    expires_at = models.DateTimeField()
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        indexes = [models.Index(fields=["group", "created_at", "id"], name="attempt_history_keyset")]
        constraints = [
            models.CheckConstraint(
                condition=Q(amount__gt=0, amount__lte=1_000_000_000), name="attempt_amount_bound"
            ),
            models.CheckConstraint(
                condition=~Q(sender=models.F("recipient")), name="attempt_distinct_people"
            ),
            models.UniqueConstraint(
                fields=["group", "sender", "recipient"],
                condition=Q(state__in=["prepared", "reported"]),
                name="one_active_payment_attempt",
            ),
        ]


class Settlement(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    group = models.ForeignKey(Group, on_delete=models.CASCADE, related_name="settlements")
    sender = models.ForeignKey(Participant, on_delete=models.RESTRICT, related_name="sent_settlements")
    recipient = models.ForeignKey(Participant, on_delete=models.RESTRICT, related_name="received_settlements")
    amount = models.BigIntegerField()
    date = models.DateField(null=True, blank=True)
    method = models.CharField(max_length=24, default="manual_record")
    recorded_by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, on_delete=models.SET_NULL)
    attempt = models.OneToOneField(PaymentAttempt, null=True, on_delete=models.RESTRICT)
    reversed = models.BooleanField(default=False)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        indexes = [models.Index(fields=["group", "created_at", "id"], name="payment_history_keyset"),
                   models.Index(fields=["group", "date", "created_at", "id"], name="payment_transaction_date", condition=Q(date__isnull=False)),
                   models.Index(fields=["group", "created_at", "id"], name="payment_unknown_date", condition=Q(date__isnull=True))]
        constraints = [
            models.CheckConstraint(
                condition=Q(amount__gt=0, amount__lte=1_000_000_000), name="settlement_amount_bound"
            ),
            models.CheckConstraint(
                condition=~Q(sender=models.F("recipient")), name="settlement_distinct_people"
            ),
        ]


class OpeningBalance(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    group = models.OneToOneField(Group, on_delete=models.CASCADE, related_name="opening")
    balances = models.JSONField()
    source = models.CharField(max_length=300)
    cutoff = models.DateField()
    acknowledgments = models.JSONField(default=dict)
    accepted = models.BooleanField(default=False)


class Invite(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    participant = models.ForeignKey(Participant, on_delete=models.CASCADE)
    token_hash = models.CharField(max_length=64, unique=True)
    expires_at = models.DateTimeField()
    revoked = models.BooleanField(default=False)
    claimant = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, on_delete=models.SET_NULL)
    approved = models.BooleanField(default=False)
    intended_email = models.EmailField(blank=True, default="")
    send_state = models.CharField(max_length=8, default="unsent")
    send_attempts = models.PositiveSmallIntegerField(default=0)
    last_send_at = models.DateTimeField(null=True)
    sent_at = models.DateTimeField(null=True)
    provider_id = models.CharField(max_length=200, blank=True)
    delivery_origin = models.CharField(max_length=300, blank=True)
    email_payload = models.JSONField(default=dict, blank=True)


class EmailCodeChallenge(models.Model):
    email = models.EmailField(unique=True)
    challenge_id = models.UUIDField(default=uuid.uuid4, unique=True)
    digest = models.CharField(max_length=64, blank=True)
    expires_at = models.DateTimeField()
    requested_at = models.DateTimeField()
    attempts = models.PositiveSmallIntegerField(default=0)
    consumed = models.BooleanField(default=False)
    delivered = models.BooleanField(default=False)


class EmailRateBucket(models.Model):
    key = models.CharField(max_length=64, primary_key=True)
    count = models.PositiveIntegerField(default=0)
    expires_at = models.DateTimeField()


class PaymentProfile(models.Model):
    user = models.OneToOneField(settings.AUTH_USER_MODEL, primary_key=True, on_delete=models.CASCADE)
    vpa = models.CharField(max_length=254)
    version = models.PositiveIntegerField(default=1)


class SignInPreference(models.Model):
    user = models.OneToOneField(settings.AUTH_USER_MODEL, primary_key=True, on_delete=models.CASCADE)
    auto_link = models.BooleanField(default=True)


class Change(models.Model):
    group = models.ForeignKey(Group, on_delete=models.CASCADE, related_name="changes")
    sequence = models.PositiveIntegerField()
    actor = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, on_delete=models.SET_NULL)
    kind = models.CharField(max_length=40)
    data = models.JSONField()
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [models.UniqueConstraint(fields=["group", "sequence"], name="group_change_sequence")]
        indexes = [models.Index(fields=["-created_at", "-id"], name="human_activity_order", condition=Q(kind__in=[
            "expense_saved", "expense_deleted", "expense_restored", "expense_reversed", "manual_settlement", "payment_confirm",
            "settlement_reversed", "participant_added", "participant_claim_approved", "participant_removed",
            "group_created", "group_archived", "group_unarchived", "group_renamed",
            "group_photo_changed", "group_photo_removed", "participant_nickname_changed",
        ])), models.Index(models.F("group"), Coalesce(KeyTextTransform("settlement_id", "data"), KeyTextTransform("id", "data")), models.F("id"),
            name="payment_activity_identity", condition=Q(kind__in=["manual_settlement", "payment_confirm", "expense_reversed", "settlement_reversed"]))]


class CommandReceipt(models.Model):
    actor = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE)
    command_id = models.UUIDField()
    fingerprint = models.CharField(max_length=64)
    result = models.JSONField()
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [models.UniqueConstraint(fields=["actor", "command_id"], name="actor_command_once")]


class UploadedFile(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    avatar_owner = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, on_delete=models.SET_NULL, related_name="profile_photos"
    )
    expense = models.ForeignKey(Expense, null=True, on_delete=models.SET_NULL, related_name="attachments")
    icon_group = models.ForeignKey(Group, null=True, on_delete=models.SET_NULL, related_name="photos")
    uploaded_by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, on_delete=models.SET_NULL)
    object_key = models.CharField(max_length=300, unique=True)
    source_hash = models.CharField(max_length=64)
    name = models.CharField(max_length=200)
    content_type = models.CharField(max_length=40)
    size = models.PositiveIntegerField()
    state = models.CharField(max_length=8, default="pending")
    purged = models.BooleanField(default=False)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [
            models.CheckConstraint(
                condition=Q(state="deleted") | (
                    Q(avatar_owner__isnull=False, expense__isnull=True, icon_group__isnull=True)
                    | Q(avatar_owner__isnull=True, expense__isnull=False, icon_group__isnull=True)
                    | Q(avatar_owner__isnull=True, expense__isnull=True, icon_group__isnull=False)
                ),
                name="uploaded_file_has_one_scope",
            ),
            models.UniqueConstraint(
                fields=["avatar_owner"], condition=Q(state="active", avatar_owner__isnull=False),
                name="one_active_profile_photo",
            ),
            models.UniqueConstraint(
                fields=["icon_group"], condition=Q(state="active", icon_group__isnull=False),
                name="one_active_group_photo",
            ),
            models.CheckConstraint(condition=Q(state__in=["pending", "active", "deleted"]), name="uploaded_file_state"),
        ]


class PushDevice(models.Model):
    id = models.UUIDField(primary_key=True)  # Installation ID, kept across account changes.
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE)
    session = models.ForeignKey("sessions.Session", on_delete=models.CASCADE)
    provider = models.CharField(max_length=16)
    token = models.CharField(max_length=4096)
    token_hash = models.CharField(max_length=64)
    platform = models.CharField(max_length=7)
    revision = models.PositiveIntegerField(default=1)
    bill_chat = models.BooleanField(default=False)
    ledger_updates = models.BooleanField(default=False)
    currency = models.CharField(max_length=3, default="INR")
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=["provider", "token_hash"], name="one_push_token"),
            models.CheckConstraint(condition=Q(platform__in=["ios", "android"]), name="push_device_platform"),
        ]


class ExpensePushDelivery(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    expense = models.ForeignKey(Expense, on_delete=models.CASCADE)
    recipient = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE)
    device = models.ForeignKey(PushDevice, on_delete=models.CASCADE)
    device_revision = models.PositiveIntegerField()
    event_id = models.UUIDField()
    state = models.CharField(max_length=8, default="pending")
    attempts = models.PositiveIntegerField(default=0)
    due_at = models.DateTimeField()
    lease_id = models.UUIDField(null=True)
    lease_until = models.DateTimeField(null=True)
    provider_id = models.CharField(max_length=200, blank=True)
    ticketed_at = models.DateTimeField(null=True)
    receipt_attempts = models.PositiveIntegerField(default=0)
    last_error = models.CharField(max_length=40, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    sent_at = models.DateTimeField(null=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=["expense", "device", "device_revision"], name="one_bill_push_per_device_binding"
            ),
            models.CheckConstraint(
                condition=Q(state__in=["pending", "sending", "queued", "checking", "sent", "skipped", "failed"]),
                name="expense_push_state",
            ),
        ]
        indexes = [models.Index(fields=["state", "due_at"], name="expense_push_due")]


class ActivityPush(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    change = models.ForeignKey(Change, null=True, on_delete=models.CASCADE)
    command = models.ForeignKey(CommandReceipt, null=True, on_delete=models.CASCADE)
    group = models.ForeignKey(Group, on_delete=models.CASCADE)
    actor = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, on_delete=models.SET_NULL, related_name="authored_activity_pushes")
    created_at = models.DateTimeField(default=timezone.now)
    participant = models.ForeignKey(Participant, on_delete=models.CASCADE)
    recipient = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE)
    device = models.ForeignKey(PushDevice, on_delete=models.CASCADE)
    device_revision = models.PositiveIntegerField()
    event_id = models.UUIDField(default=uuid.uuid4)
    kind = models.CharField(max_length=24)
    payload = models.JSONField(default=dict)
    state = models.CharField(max_length=9, default="pending")
    due_at = models.DateTimeField()
    first_attempt_at = models.DateTimeField(null=True)
    attempts = models.PositiveSmallIntegerField(default=0)
    lease_id = models.UUIDField(null=True)
    lease_until = models.DateTimeField(null=True)
    provider_id = models.CharField(max_length=200, blank=True)
    last_error = models.CharField(max_length=40, blank=True)

    class Meta:
        indexes = [models.Index(fields=["state", "due_at", "id"], name="activity_push_due")]
        constraints = [
            models.UniqueConstraint(fields=["change", "device", "device_revision"], name="activity_push_once"),
            models.UniqueConstraint(fields=["command", "device", "device_revision"], name="reminder_push_once"),
            models.CheckConstraint(condition=Q(change__isnull=False, command__isnull=True) | Q(change__isnull=True, command__isnull=False), name="activity_push_source"),
            models.CheckConstraint(condition=Q(kind__in=["bill_updated", "bill_deleted", "payment_recorded", "payment_reminder"]), name="activity_push_kind"),
            models.CheckConstraint(condition=Q(state__in=["pending", "sending", "queued", "sent", "cancelled", "held"]), name="activity_push_state"),
        ]


class NotificationChannelCursor(models.Model):
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE)
    client_id = models.UUIDField()
    revision = models.PositiveBigIntegerField(default=0)
    push_disabled = models.BooleanField(default=False)

    class Meta:
        constraints = [models.UniqueConstraint(fields=['user', 'client_id'], name='notification_channel_client')]


class NotificationPreference(models.Model):
    user = models.OneToOneField(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, primary_key=True)
    expense_updates = models.BooleanField(default=True)
    email_reminders = models.BooleanField(default=False)
    email_enabled_at = models.DateTimeField(null=True)
    updates_enabled_at = models.DateTimeField(null=True)
    foreground_at = models.DateTimeField(null=True)
    last_digest_at = models.DateTimeField(null=True)
    balance_statements = models.BooleanField(default=False)
    statement_frequency = models.CharField(max_length=7, default="monthly")
    statement_next_at = models.DateTimeField(null=True)


class ExpenseDigest(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    recipient = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE)
    recipient_email = models.EmailField()
    payload = models.JSONField(default=dict)
    email_policy = models.PositiveSmallIntegerField(default=1, db_default=1)
    state = models.CharField(max_length=9, default="pending")
    due_at = models.DateTimeField()
    first_attempt_at = models.DateTimeField(null=True)
    accepted_at = models.DateTimeField(null=True)
    attempts = models.PositiveIntegerField(default=0)
    lease_id = models.UUIDField(null=True)
    lease_until = models.DateTimeField(null=True)
    provider_id = models.CharField(max_length=200, blank=True)
    last_error = models.CharField(max_length=40, blank=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=["recipient", "email_policy"], condition=Q(state__in=["pending", "sending", "held"]), name="one_open_expense_digest"),
            models.CheckConstraint(condition=Q(state__in=["pending", "sending", "accepted", "cancelled", "held"]), name="expense_digest_state"),
        ]
        indexes = [models.Index(fields=["state", "due_at"], name="expense_digest_due"),
                   models.Index(fields=["recipient", "first_attempt_at"], name="expense_digest_recency")]


class ExpenseNotice(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    expense = models.ForeignKey(Expense, on_delete=models.CASCADE, related_name="notices")
    recipient = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE)
    expense_version = models.PositiveIntegerField()
    created_at = models.DateTimeField()
    push_due_at = models.DateTimeField()
    push_processed_at = models.DateTimeField(null=True)
    seen_at = models.DateTimeField(null=True)
    cancelled_at = models.DateTimeField(null=True)
    email_eligible = models.BooleanField(default=False)
    email_policy = models.PositiveSmallIntegerField(default=1, db_default=1)
    digest = models.ForeignKey(ExpenseDigest, null=True, on_delete=models.SET_NULL, related_name="notices")

    class Meta:
        constraints = [models.UniqueConstraint(fields=["expense", "recipient"], name="one_notice_per_bill_recipient")]
        indexes = [
            models.Index(fields=["push_due_at", "id"], condition=Q(push_processed_at__isnull=True), name="expense_notice_push_due"),
            models.Index(fields=["recipient", "-created_at", "-id"], condition=Q(seen_at__isnull=True, cancelled_at__isnull=True), name="expense_notice_unread"),
            models.Index(fields=["recipient", "created_at", "id"], condition=Q(email_eligible=True, digest__isnull=True, seen_at__isnull=True, cancelled_at__isnull=True), name="expense_notice_email_due"),
        ]


class EmailLoginGrant(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    source_key = models.CharField(max_length=160, unique=True)
    email = models.EmailField()
    purpose = models.CharField(max_length=6)
    target = models.JSONField()
    delivery_origin = models.URLField()
    recipient = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, on_delete=models.CASCADE)
    issued_user_id = models.BigIntegerField(null=True)
    invitation = models.ForeignKey(Invite, null=True, on_delete=models.CASCADE)
    renewal_of = models.ForeignKey("self", null=True, on_delete=models.CASCADE, related_name="renewals")
    delivered_at = models.DateTimeField(null=True)
    expires_at = models.DateTimeField(null=True)
    proof_digest = models.CharField(max_length=64, blank=True)
    consumed_at = models.DateTimeField(null=True)
    revoked_at = models.DateTimeField(null=True)
    created_at = models.DateTimeField(auto_now_add=True)
    email_reminders_disclosed = models.BooleanField(default=False)
    payload = models.JSONField(default=dict, blank=True)

    class Meta:
        constraints = [models.CheckConstraint(condition=Q(purpose__in=["login", "invite", "digest", "notice"]), name="email_login_purpose")]


class CloudflareEmailDispatch(models.Model):
    """Content-free fence/receipt for a provider without documented deduplication."""
    delivery_id = models.CharField(max_length=200, primary_key=True)
    account_id = models.CharField(max_length=32)
    payload_hash = models.CharField(max_length=64)
    state = models.CharField(max_length=10, default="sending")
    provider_id = models.CharField(max_length=200, blank=True)
    http_status = models.PositiveSmallIntegerField(null=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        constraints = [models.CheckConstraint(condition=Q(state__in=["sending", "accepted", "held", "retryable"]), name="cloudflare_email_dispatch_state")]


# Domain models are imported here for Django migration discovery.
from .bill_chat_models import (  # noqa: E402,F401
    BillChatAcceptance,
    BillChatBlock,
    BillChatDelivery,
    BillChatMessage,
    BillChatNotice,
    BillChatReport,
)
from .bill_email_models import BillEmailNotice, BillEmailPreference  # noqa: E402,F401
from .mcp_models import (  # noqa: E402,F401
    McpOAuthClient,
    McpOAuthGrant,
    McpOAuthPendingAuthorization,
    McpOAuthRefreshDigest,
    McpRateBucket,
)


class BalanceStatement(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE)
    request_id = models.UUIDField(null=True)
    period_key = models.CharField(max_length=40, blank=True)
    state = models.CharField(max_length=9, default="pending")
    due_at = models.DateTimeField()
    created_at = models.DateTimeField(auto_now_add=True)
    first_attempt_at = models.DateTimeField(null=True)
    accepted_at = models.DateTimeField(null=True)
    cancelled_at = models.DateTimeField(null=True)
    attempts = models.PositiveSmallIntegerField(default=0)
    lease_id = models.UUIDField(null=True)
    lease_until = models.DateTimeField(null=True)
    recipient_email = models.EmailField(blank=True)
    payload = models.JSONField(default=dict)
    scope_hash = models.CharField(max_length=64, blank=True)
    provider_id = models.CharField(max_length=200, blank=True)
    last_error = models.CharField(max_length=40, blank=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=["user", "request_id"], condition=Q(request_id__isnull=False), name="statement_manual_once"),
            models.UniqueConstraint(fields=["user", "period_key"], condition=~Q(period_key=""), name="statement_period_once"),
            models.CheckConstraint(condition=Q(state__in=["pending", "sending", "accepted", "cancelled", "held", "failed"]), name="balance_statement_state"),
        ]
        indexes = [models.Index(fields=["state", "due_at"], name="balance_statement_due")]


class Feedback(models.Model):
    id = models.UUIDField(primary_key=True, editable=False)
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE)
    text = models.CharField(max_length=2000)
    created_at = models.DateTimeField(auto_now_add=True)
    notify_state = models.CharField(max_length=8, default='pending')
    attempted_at = models.DateTimeField(null=True)


class MembershipDelivery(models.Model):
    """One committed membership notification per email or current device binding."""
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    change = models.ForeignKey(Change, on_delete=models.CASCADE)
    participant = models.ForeignKey(Participant, on_delete=models.CASCADE)
    recipient = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE)
    channel = models.CharField(max_length=5)
    device = models.ForeignKey(PushDevice, null=True, on_delete=models.CASCADE)
    device_revision = models.PositiveIntegerField(null=True)
    recipient_email = models.EmailField(blank=True)
    payload = models.JSONField(default=dict)
    state = models.CharField(max_length=9, default='pending')
    due_at = models.DateTimeField()
    first_attempt_at = models.DateTimeField(null=True)
    accepted_at = models.DateTimeField(null=True)
    attempts = models.PositiveSmallIntegerField(default=0)
    lease_id = models.UUIDField(null=True)
    lease_until = models.DateTimeField(null=True)
    provider_id = models.CharField(max_length=200, blank=True)
    last_error = models.CharField(max_length=40, blank=True)

    class Meta:
        constraints = [
            models.CheckConstraint(condition=Q(channel='email', device__isnull=True, device_revision__isnull=True)
                                   | Q(channel='push', device__isnull=False, device_revision__isnull=False), name='membership_delivery_channel'),
            models.CheckConstraint(condition=Q(state__in=['pending', 'sending', 'queued', 'sent', 'cancelled', 'held']), name='membership_delivery_state'),
            models.UniqueConstraint(fields=['change', 'recipient'], condition=Q(channel='email'), name='membership_email_once'),
            models.UniqueConstraint(fields=['change', 'device', 'device_revision'], condition=Q(channel='push'), name='membership_push_once'),
        ]
        indexes = [models.Index(fields=['state', 'due_at', 'id'], name='membership_delivery_due')]


class GroupInviteLink(models.Model):
    """Reusable group capability, distinct from invitations claiming a participant."""
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    group = models.OneToOneField(Group, on_delete=models.CASCADE, related_name="invite_link")
    public_code = models.CharField(max_length=32, unique=True, null=True, editable=False)
    created_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE)


class ExpenseCategoryCache(models.Model):
    """A shared title-only classification; owned rows support rolling upgrades."""
    owner = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, on_delete=models.CASCADE)
    title_digest = models.CharField(max_length=64)
    definition_revision = models.CharField(max_length=64)
    state = models.CharField(max_length=12, default="pending")
    category = models.CharField(max_length=24, blank=True)
    lease_until = models.DateTimeField(null=True)
    last_error = models.CharField(max_length=40, blank=True)
    last_used_at = models.DateTimeField(default=timezone.now)

    class Meta:
        constraints = [models.UniqueConstraint(fields=["owner", "title_digest", "definition_revision"], name="account_category_title_once"),
                       models.UniqueConstraint(fields=["title_digest", "definition_revision"], condition=Q(owner__isnull=True), name="shared_category_title_once"),
                       models.CheckConstraint(condition=Q(state__in=["pending", "claimed", "ready", "uncertain", "failed"]), name="account_category_state")]
        indexes = [models.Index(fields=["state", "last_used_at"], name="account_category_retention")]


class ExpenseCategoryDecision(models.Model):
    """A title-only cosmetic decision, independent of the financial ledger."""
    expense = models.ForeignKey(Expense, on_delete=models.CASCADE, related_name="category_decisions")
    title_digest = models.CharField(max_length=64)
    definition_revision = models.CharField(max_length=64)
    requested_by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, on_delete=models.SET_NULL)
    cache = models.ForeignKey(ExpenseCategoryCache, null=True, on_delete=models.SET_NULL, related_name="bindings")
    state = models.CharField(max_length=12, default="pending")
    category = models.CharField(max_length=24, blank=True)
    lease_until = models.DateTimeField(null=True)
    last_error = models.CharField(max_length=40, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    last_used_at = models.DateTimeField(default=timezone.now)

    class Meta:
        constraints = [models.UniqueConstraint(fields=["expense", "requested_by", "title_digest", "definition_revision"], name="actor_expense_category_once"),
                       models.CheckConstraint(condition=Q(state__in=["pending", "claimed", "ready", "uncertain", "failed", "stale"]), name="expense_category_state")]
        indexes = [models.Index(fields=["state", "id"], name="expense_category_pending")]


class ChatGPTConnectionEmail(models.Model):
    user = models.OneToOneField(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, primary_key=True)
    recipient = models.EmailField()
    state = models.CharField(max_length=12, default="pending", db_index=True)
    attempted_at = models.DateTimeField(null=True)
