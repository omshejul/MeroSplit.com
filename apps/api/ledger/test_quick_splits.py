from concurrent.futures import ThreadPoolExecutor

import pytest
from django.db import connections
from django.utils import timezone

from .models import (
    CommandReceipt,
    Expense,
    ExpenseNotice,
    Group,
    MembershipDelivery,
    NotificationPreference,
    Participant,
)
from .test_api import authenticated_client, expense, send, uid
from .test_api import client as client
from .test_email_invites import verified_person

pytestmark = pytest.mark.django_db
path = "/quick-splits/expenses"


def quick_bill(*people, start_new=False):
    refs = [{"id": uid(), **person} for person in people]
    ids = [uid(), *(person["id"] for person in refs)]
    return {
        **expense(ids, beneficiaries=range(len(ids))),
        "self_participant_id": ids[0], "people": refs, "start_new": start_new,
    }


def save(client, body):
    response = send(client, "post", path, body)
    assert response.status_code == 200, response.content
    return response.json()


def shared_group(client, *people):
    result = send(client, "post", "/groups", {
        "command_id": uid(), "id": uid(), "name": "Flat 402", "self_participant_id": (me := uid()),
        "participants": [{"id": me, "name": "You"}, *people],
    })
    assert result.status_code == 200, result.content
    return result.json()["id"]


def test_invalid_bill_rolls_back_group_and_receipt(client):
    body = quick_bill({"name": "Dev"})
    body["paid"][body["self_participant_id"]] = "1"
    assert send(client, "post", path, body).status_code == 422
    assert not Group.objects.exists()
    assert not Participant.objects.exists()
    assert not Expense.objects.exists()
    assert not CommandReceipt.objects.exists()


def test_retry_returns_canonical_ids_and_only_sends_bill_notice(client, settings):
    settings.PUBLIC_WEB_URL = "https://merosplit.example"
    recipient = verified_person("dev@example.test")
    NotificationPreference.objects.create(user=recipient.actor, email_reminders=True, email_enabled_at=timezone.now())
    body = quick_bill({"name": "Dev Singh", "email": recipient.actor.email}, {"name": "Neha Patel"})
    result = save(client, body)
    assert save(client, body) == result
    assert send(client, "post", path, {**body, "description": "Changed"}).status_code == 409
    assert result["expense_id"] == body["id"] and result["expense_version"] == 1
    group = Group.objects.get()
    bill = Expense.objects.get()
    assert group.quick_split and not group.is_direct and group.name == "Dev & Neha"
    assert result["version"] == group.version
    assert set(result["participant_ids"]) == {body["self_participant_id"], *(ref["id"] for ref in body["people"])}
    assert set(result["participant_ids"].values()) == set(bill.shares)
    assert ExpenseNotice.objects.get().recipient_id == recipient.actor.pk
    assert not MembershipDelivery.objects.exists()
    for endpoint in (f"/groups/{group.id}", f"/groups/{group.id}/summary"):
        data = send(recipient, "get", endpoint).json()
        assert data["quick_split"] is True and len(data["expenses"]) == 1
    assert send(recipient, "get", "/groups").json()["groups"][0]["quick_split"] is True
    shared_group(client, {"id": uid(), "name": "Dev", "email": recipient.actor.email})
    assert MembershipDelivery.objects.get().channel == "email"


def test_reuse_by_account_and_guest_source_or_email_but_never_by_name(client):
    account = verified_person()
    linked = {"id": uid(), "name": "Dev", "email": account.actor.email}
    guest = {"id": uid(), "name": "Neha", "email": "neha@example.invalid"}
    named = shared_group(client, linked, guest)
    linked_ref, guest_ref = {"participant_id": linked["id"]}, {"participant_id": guest["id"]}
    first = save(client, quick_bill(linked_ref, guest_ref))
    assert first["id"] != named
    duplicate_alias = quick_bill(linked_ref, {"name": "Dev", "email": account.actor.email})
    assert send(client, "post", path, duplicate_alias).status_code == 422
    second = save(client, quick_bill({"name": "N", "email": "NEHA@example.invalid"},
                                     {"name": "D", "email": account.actor.email}))
    assert second["id"] == first["id"]
    assert save(client, quick_bill(linked_ref, guest_ref))["id"] == first["id"]
    original_guest = str(Participant.objects.get(group_id=first["id"], name="Neha").id)
    assert save(client, quick_bill(linked_ref, {"participant_id": original_guest}))["id"] == first["id"]
    assert save(client, quick_bill(linked_ref, {"name": "Neha"}))["id"] != first["id"]
    assert save(client, quick_bill(linked_ref, guest_ref, start_new=True))["id"] != first["id"]
    Group.objects.filter(quick_split=True).update(archived=True)
    assert save(client, quick_bill(linked_ref, guest_ref))["id"] != first["id"]
    assert save(account, quick_bill(guest_ref))["id"] != first["id"]


def test_guest_reference_needs_membership_and_distinct_email_less_guests_stay_distinct(client):
    guest = {"id": uid(), "name": "Dev"}
    named = shared_group(client, guest)
    ref = {"participant_id": guest["id"]}
    bill = quick_bill(ref)
    created = save(client, bill)
    copy_id = created["participant_ids"][bill["people"][0]["id"]]
    assert copy_id != guest["id"]
    for suffix in ("", "/summary"):
        copied_people = send(client, "get", f"/groups/{created['id']}{suffix}").json()["participants"]
        assert next(person for person in copied_people if person["id"] == copy_id)["quick_split_guest_id"] == guest["id"]
        named_people = send(client, "get", f"/groups/{named}{suffix}").json()["participants"]
        assert next(person for person in named_people if person["id"] == guest["id"])["quick_split_guest_id"] is None
    assert send(client, "get", "/groups").json()["quick_split_guest_ids"] is True
    assert send(client, "post", path, quick_bill(ref, {"participant_id": copy_id})).status_code == 422
    assert save(client, quick_bill(ref))["id"] == created["id"]
    assert save(client, quick_bill({"name": "Dev"}))["id"] != created["id"]
    outsider = verified_person()
    assert send(outsider, "post", path, quick_bill(ref)).status_code == 404


def test_renaming_promotes_in_place_and_retries_still_find_the_original_bill(client):
    person = {"name": "Neha", "email": "neha@example.invalid"}
    body = quick_bill(person)
    result = save(client, body)
    url = f"/groups/{result['id']}/name"
    rename = {"command_id": uid(), "version": result["version"], "name": "Sunday brunch"}
    response = send(client, "post", url, rename)
    assert response.status_code == 200, response.content
    assert send(client, "post", url, rename).json() == response.json()
    group = Group.objects.get(pk=result["id"])
    assert not group.quick_split and group.name == rename["name"]
    assert group.expenses.get().id == Expense.objects.get().id
    assert save(client, body) == result
    assert save(client, quick_bill(person))["id"] != result["id"]



@pytest.mark.django_db(transaction=True)
def test_concurrent_saves_and_replay_share_one_group(client):
    actor = client.actor
    person = {"name": "Neha", "email": "neha@example.invalid"}
    first, second = quick_bill(person), quick_bill(person)
    clients = [authenticated_client(actor) for _ in range(3)]

    def worker(args):
        try:
            return save(*args)
        finally:
            connections.close_all()

    with ThreadPoolExecutor(max_workers=3) as workers:
        initial, duplicate, another = workers.map(worker, zip(clients, [first, first, second], strict=True))
    assert initial == duplicate
    assert another["id"] == initial["id"]
    assert Group.objects.count() == 1 and Expense.objects.count() == 2
