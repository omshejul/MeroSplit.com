"""DB sessions with serialized push-device cleanup, and app sessions that last until sign-out."""

from datetime import timedelta

from allauth.headless.tokens.strategies.sessions import SessionTokenStrategy
from asgiref.sync import sync_to_async
from django.contrib.auth import SESSION_KEY
from django.contrib.sessions.backends.db import SessionStore as DatabaseSessionStore
from django.contrib.sessions.models import Session
from django.db import transaction
from django.utils import timezone

APP_SESSION_AGE = timedelta(days=3650)


class SessionStore(DatabaseSessionStore):
    def delete(self, session_key=None):
        from ledger.models import PushDevice

        key = self.session_key if session_key is None else session_key
        if key is None:
            return
        with transaction.atomic():
            row = self.model.objects.select_for_update().filter(session_key=key).first()
            if row:
                # Django collects CASCADE children before DELETE; wait for bill enqueue
                # before collecting, or its newly committed delivery can break logout.
                list(PushDevice.objects.select_for_update().filter(session_id=key).order_by("id"))
                row.delete()

    async def adelete(self, session_key=None):
        await sync_to_async(self.delete)(session_key)


class AppSessionTokenStrategy(SessionTokenStrategy):
    def lookup_session(self, session_token):
        now = timezone.now()
        rows = Session.objects.filter(session_key=session_token, expire_date__gt=now)
        expires = rows.values_list("expire_date", flat=True).first()
        if expires is None:
            return None
        session = SessionStore(session_token)
        # Saving a session resets it to the browser lifetime, so extend on use. UPDATE cannot revive a signed-out row.
        if expires < now + APP_SESSION_AGE / 2 and SESSION_KEY in session:
            rows.update(expire_date=now + APP_SESSION_AGE)
        return session
