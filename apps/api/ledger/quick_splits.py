from django.db import transaction
from django.db.models import OuterRef, Prefetch, Subquery
from ninja.errors import HttpError

from .accounting import AccountingError
from .membership import limit_links, lock_link_users
from .models import Change, CommandReceipt, Group, Participant
from .profiles import display_name, participant_display_name
from .services import clean_contact_email, previous_result, save_expense, visible_group
from .store_review import groups_for_actor, review_ids


def identity_keys(person):
    if person.user_id:
        return {("account", person.user_id)}
    keys = {("guest", str(person.quick_split_guest_id or person.id))}
    if person.contact_email:
        keys.add(("email", person.contact_email.lower()))
    return keys


def contact_name(people):
    names = [person.name.split()[0] for person in people]
    if len(names) < 3:
        return " & ".join(name[:58] for name in names)
    return f"{names[0][:54]}, {names[1][:54]} +{len(names) - 2}"


def match_members(selected, members):
    if len(selected) != len(members):
        return None
    member_keys = [(person, identity_keys(person)) for person in members]
    matches = []
    for person in selected:
        keys = identity_keys(person)
        matching = [member for member, identities in member_keys if keys & identities]
        if len(matching) != 1:
            return None
        matches.append(matching[0])
    return matches if len({member.id for member in matches}) == len(selected) else None


@transaction.atomic
def save_quick_split(actor, payload, *, category_supplied):
    command_id = payload["command_id"]
    intent = {"category_supplied": category_supplied}
    previous, fingerprint = previous_result(actor, command_id, "quick-split-expense", payload, intent=intent)
    if previous:
        visible_group(actor, previous["id"])
        return previous

    references = payload["people"]
    draft_ids = [payload["self_participant_id"], *(person["id"] for person in references)]
    if len(set(draft_ids)) != len(draft_ids):
        raise AccountingError("Choose each person only once")
    source_ids = {person["participant_id"] for person in references if person["participant_id"]}
    scope = groups_for_actor(Group.objects.filter(participants__user=actor, participants__removed=False), actor)
    sources = {str(person.id): person for person in Participant.objects.filter(
        id__in=source_ids, group__in=scope, removed=False,
    )}
    emails = {person["id"]: clean_contact_email(person["email"]) for person in references if not person["participant_id"]}
    source_users = {person.user_id for person in sources.values() if person.user_id}
    matches = lock_link_users(actor, emails.values(), user_ids=source_users)
    # The actor lock serializes attempts to reuse or create a quick split.
    previous, fingerprint = previous_result(actor, command_id, "quick-split-expense", payload, intent=intent)
    if previous:
        visible_group(actor, previous["id"])
        return previous

    if source_ids != sources.keys():
        raise HttpError(404, "A selected person is unavailable")
    source_groups = {group_id: visible_group(actor, group_id, lock=True)
                     for group_id in sorted({person.group_id for person in sources.values()})}
    resolved = {str(person.id): person for person in Participant.objects.filter(
        id__in=source_ids, removed=False,
    ).select_related("user")}
    if any(key not in resolved or resolved[key].user_id != person.user_id for key, person in sources.items()):
        raise HttpError(409, "A selected person changed. Choose them again")

    selected = [Participant(name=display_name(actor) or "You", user=actor)]
    selected_keys = identity_keys(selected[0])
    for ref in references:
        source = resolved.get(ref["participant_id"])
        if source:
            if ref["name"] or ref["email"]:
                raise AccountingError("Choose an existing person or enter a new person")
            if source.user_id and (not source.user.is_active or source.user_id in review_ids() or actor.pk in review_ids()):
                raise HttpError(409, "A selected account is unavailable")
            person = Participant(
                name=participant_display_name(source) or "Guest", user=source.user,
                contact_email=source.contact_email if source_groups[source.group_id].owner_id == actor.pk else "",
                quick_split_guest_id=(source.quick_split_guest_id or source.id) if not source.user_id else None,
            )
        else:
            name = ref["name"].strip()
            if not name:
                raise AccountingError("Enter the new person's name")
            email = emails[ref["id"]]
            user = matches.get(email)
            person = Participant(
                name=name, user=user, contact_email=email, quick_split_guest_id=None if user else ref["id"],
            )
        keys = identity_keys(person)
        if keys & selected_keys:
            raise AccountingError("Choose each person only once")
        selected_keys.update(keys)
        selected.append(person)

    expense = {key: value for key, value in payload.items() if key not in {"people", "self_participant_id", "start_new"}}
    if not (set(expense["paid"]) | expense["split"]["values"].keys()) <= set(draft_ids):
        raise AccountingError("The bill includes someone outside this split")

    group, members = None, selected
    if not payload["start_new"]:
        latest_change = Change.objects.filter(group_id=OuterRef("pk")).order_by("-sequence").values("created_at")[:1]
        candidates = Group.objects.filter(owner=actor, quick_split=True, archived=False).annotate(
            last_activity=Subquery(latest_change),
        ).order_by("-last_activity", "pk").prefetch_related(
            Prefetch("participants", queryset=Participant.objects.filter(removed=False), to_attr="active_people"),
        )
        for candidate in candidates:
            if not match_members(selected, candidate.active_people):
                continue
            locked = Group.objects.select_for_update().get(pk=candidate.pk)
            if locked.archived or not locked.quick_split:
                continue
            matching = match_members(selected, list(locked.participants.filter(removed=False)))
            if matching and not matching[0].hidden:
                group, members = locked, matching
                break
    if group is None:
        limit_links(actor, [person.user for person in selected[1:] if person.user_id])
        group = Group.objects.create(name=contact_name(selected[1:]), owner=actor, quick_split=True, version=1)
        members = selected
        for person in members:
            person.group = group
        Participant.objects.bulk_create(members)
        Change.objects.create(group=group, sequence=1, actor=actor, kind="group_created", data={"name": group.name})

    ids = {draft_id: str(person.id) for draft_id, person in zip(draft_ids, members, strict=True)}
    expense["paid"] = {ids[key]: value for key, value in expense["paid"].items()}
    expense["split"] = {**expense["split"], "values": {ids[key]: value for key, value in expense["split"]["values"].items()}}
    result = save_expense(actor, group.id, expense, category_supplied=category_supplied)
    result = {**result, "expense_id": expense["id"], "expense_version": 1, "participant_ids": ids}
    CommandReceipt.objects.filter(actor=actor, command_id=command_id).update(fingerprint=fingerprint, result=result)
    return result
