import base64
import io

import pytest
from pypdf import PdfReader

from . import balance_statements as statements
from .models import Expense, Group, OpeningBalance, Participant, Settlement
from .test_api import client as client
from .test_balance_statements import cloudflare as cloudflare
from .test_balance_statements import manual
from .test_balance_statements import verified as verified

pytestmark = pytest.mark.django_db(transaction=True)


def test_personal_pdf_explains_balances_from_accepted_activity(client):
    client.actor.first_name = "Riya"
    client.actor.save(update_fields=["first_name"])
    groups = []

    def group(name, names):
        value = Group.objects.create(owner=client.actor, name=name)
        people = [Participant.objects.create(group=value, name=name, user=client.actor if index == 0 else None) for index, name in enumerate(names)]
        groups.append(value)
        return value, people

    def bill(group, people, description, total, paid, shares, reversed=False):
        return Expense.objects.create(group=group, description=description, total=total,
            paid={str(people[index].id): str(value) for index, value in paid.items()},
            shares={str(people[index].id): str(value) for index, value in shares.items()}, split={"mode": "equal", "values": {}}, date="2026-10-18", deleted=reversed,
            notes="Private note that must never be included")

    goa, people = group("Goa trip", ["Riya", "Asha", "Bala"])
    lunch = bill(goa, people, "Lunch", 60000, {0: 10000, 1: 50000}, {0: 20000, 1: 20000, 2: 20000})
    bill(goa, people, "Cancelled taxi", 9000, {0: 9000}, {0: 3000, 1: 3000, 2: 3000}, reversed=True)
    Settlement.objects.create(group=goa, sender=people[0], recipient=people[1], amount=5000, date="2026-10-19")
    Settlement.objects.create(group=goa, sender=people[1], recipient=people[0], amount=7500, reversed=True)
    OpeningBalance.objects.create(group=goa, balances={str(people[0].id): "1000", str(people[1].id): "-1000"}, cutoff="2026-10-01", accepted=True, source="Private source")
    home, residents = group("Home", ["Riya", "Asha"])
    bill(home, residents, "Groceries", 100000, {0: 100000}, {0: 50000, 1: 50000})
    weekend, friends = group("Weekend", ["Riya", "Bala"])
    OpeningBalance.objects.create(group=weekend, balances={str(friends[0].id): "99900", str(friends[1].id): "-99900"}, cutoff="2026-10-01", accepted=False, source="Not yet agreed")

    job = manual(client)
    frozen = statements._prepare(job.id)  # No external delivery: capture the actual frozen message.
    assert frozen.payload["text"].startswith("Your balances as of ")
    for part in (frozen.payload["text"], frozen.payload["html"]):
        assert part.index("You owe") < part.index("Goa trip") < part.index("You’re owed") < part.index("Home")
        assert part.count("₹40.00") == part.count("₹500.00") == 2
        assert "settled up in 1 other group." in part and "Weekend" not in part
        assert "Private" not in part and "999.00" not in part
    pdf, = [item for item in frozen.payload["attachments"] if not item.get("content_id")]
    reader = PdfReader(io.BytesIO(base64.b64decode(pdf["content"])))
    assert len(reader.pages) == 1
    text = reader.pages[0].extract_text()
    for expected in ("Goa trip", "₹40.00", "₹500.00", "Your share ₹200.00", "₹100.00", "You sent ₹50.00",
                     "₹10.00", "To Asha", "From Asha", "1 other group", "Weekend"):
        assert expected in text
    for excluded in [str(lunch.id), str(job.id), *(str(group.id) for group in groups), "Private", "999.00",
                     "Cancelled taxi", "₹90.00", "₹75.00", "Bala", client.actor.email]:
        assert excluded not in text


def test_unsimplified_zero_net_can_have_two_open_directions(client):
    group = Group.objects.create(owner=client.actor, name="Flat", simplify_debts=False)
    me = Participant.objects.create(group=group, user=client.actor, name="Self")
    ana = Participant.objects.create(group=group, name="Ana")
    jay = Participant.objects.create(group=group, name="Jay")
    for payer, beneficiary in [(ana, me), (me, jay)]:
        Expense.objects.create(group=group, total=12345, paid={str(payer.id): "12345"},
                               shares={str(beneficiary.id): "12345"}, split={}, date="2026-12-01")
    payload = statements._prepare(manual(client).id).payload
    assert "1 group has a balance." in payload["html"]
    assert "settled up" not in payload["text"] and payload["text"].count("Flat") == 2
    pdf = base64.b64decode(payload["attachments"][0]["content"])
    text = PdfReader(io.BytesIO(pdf)).pages[0].extract_text()
    assert "To Ana" in text and "From Jay" in text
    assert "You owe" in text and "You’re owed" in text
