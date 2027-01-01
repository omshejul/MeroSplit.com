from datetime import timedelta

import pytest
from django.contrib.auth import get_user_model
from django.contrib.sessions.backends.db import SessionStore
from django.contrib.sessions.models import Session
from django.test import Client
from django.utils import timezone

pytestmark = pytest.mark.django_db


def signed_in(**expires):
    user = get_user_model().objects.create_user(username="session@test.invalid", email="session@test.invalid")
    browser = Client()
    browser.force_login(user)
    key = browser.session.session_key
    Session.objects.filter(pk=key).update(expire_date=timezone.now() + timedelta(**expires))
    return browser, key, Client(HTTP_X_SESSION_TOKEN=key)


def days_left(key):
    return (Session.objects.get(pk=key).expire_date - timezone.now()).days


@pytest.mark.parametrize("path", ["/api/v1/me", "/_allauth/app/v1/auth/session"])
def test_existing_app_session_lasts_until_sign_out(path):
    _, key, app = signed_in(minutes=1)
    assert app.get(path).status_code == 200
    assert days_left(key) > 3600
    expires = Session.objects.get(pk=key).expire_date
    assert app.get(path).status_code == 200
    assert Session.objects.get(pk=key).expire_date == expires
    assert app.delete("/_allauth/app/v1/auth/session").status_code == 401
    assert not Session.objects.filter(pk=key).exists()
    assert app.get("/api/v1/me").status_code == 401


def test_expired_app_session_is_not_revived():
    _, key, app = signed_in(seconds=-1)
    assert app.get("/api/v1/me").status_code == 401
    assert days_left(key) < 0


def test_browser_session_keeps_its_limit():
    browser, key, _ = signed_in(days=14)
    assert browser.get("/api/v1/me").status_code == 200
    assert days_left(key) <= 14


def test_app_session_without_an_account_keeps_its_limit():
    session = SessionStore()
    session["challenge"] = "pending"
    session.save()
    Client(HTTP_X_SESSION_TOKEN=session.session_key).get("/_allauth/app/v1/auth/session")
    assert days_left(session.session_key) <= 14
