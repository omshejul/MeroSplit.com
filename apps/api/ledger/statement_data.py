"""Personal statement data. Call under the same membership and group locks as delivery."""

from dataclasses import dataclass

from django.views.decorators.debug import sensitive_variables

from .models import OpeningBalance
from .notification_content import money, preview
from .profiles import participant_display_name
from .services import finance_state


class StatementTooLarge(Exception):
    pass


def amount(paise):
    return money(paise) + ("" if paise % 100 else ".00")


@dataclass(frozen=True)
class GroupBalance:
    name: str
    outgoing: list[tuple[str, int]]
    incoming: list[tuple[str, int]]
    paid: int = 0
    share: int = 0
    sent: int = 0
    received: int = 0
    opening: int = 0

    def explanation(self):
        items = []
        if self.opening:
            direction = "you were owed" if self.opening > 0 else "you owed"
            items.append(f"At the start, {direction} {amount(abs(self.opening))}")
        if self.share:
            items.append(f"Your share {amount(self.share)}")
        if self.paid:
            items.append(f"You paid for bills {amount(self.paid)}")
        if self.sent:
            items.append(f"You sent {amount(self.sent)}")
        if self.received:
            items.append(f"You received {amount(self.received)}")
        return items


@sensitive_variables()
def financial_statement(groups, user_id):
    result = []
    for group in sorted(groups, key=lambda g: g.name.casefold()):
        people = list(group.participants.select_related("user").only(
            "id", "name", "user_id", "user__first_name", "display_name_override", "removed"
        ).order_by("id"))
        me = next(str(p.id) for p in people if p.user_id == user_id and not p.removed)
        names = {str(p.id): preview(participant_display_name(p), 120, "Member") for p in people}
        opening = OpeningBalance.objects.filter(group=group, accepted=True).values_list("balances", flat=True).first() or {}
        payments = list(group.settlements.filter(reversed=False).values_list("sender_id", "recipient_id", "amount"))
        finance = finance_state(
            names, group.expenses.filter(deleted=False).values_list("total", "paid", "shares").iterator(),
            payments, opening, simplify_debts=group.simplify_debts, debt_checkpoint=group.debt_checkpoint,
        )
        outgoing, incoming = [], []
        for row in finance["transfers"]:
            if row["sender"] == me:
                outgoing.append((names[row["recipient"]], int(row["amount"])))
            elif row["recipient"] == me:
                incoming.append((names[row["sender"]], int(row["amount"])))
        result.append(GroupBalance(
            preview(group.name, 120, "Group"), outgoing, incoming,
            paid=int(finance["totals"]["paid"][me]), share=int(finance["totals"]["shares"][me]),
            sent=sum(value for sender, _, value in payments if str(sender) == me),
            received=sum(value for _, recipient, value in payments if str(recipient) == me),
            opening=int(opening.get(me, 0)),
        ))
    return result


def statement_sections(groups):
    sections = []
    for kind, label in (("out", "You owe"), ("in", "You’re owed")):
        rows = []
        for group in groups:
            payments = group.outgoing if kind == "out" else group.incoming
            if payments:
                rows.append({
                    "name": group.name, "paise": sum(value for _, value in payments),
                    "payments": sorted(payments, key=lambda item: -item[1]),
                    "explanation": group.explanation() if not (kind == "in" and group.outgoing) else [],
                })
        if rows:
            rows.sort(key=lambda row: -row["paise"])
            for row in rows:
                row["amount"] = amount(row["paise"])
            sections.append({"kind": kind, "label": label, "rows": rows, "total": amount(sum(row["paise"] for row in rows))})
    return sections
