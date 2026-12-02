"""Automated security test suite for the Python FastAPI email + password auth service."""

from __future__ import annotations

import re
import secrets
from datetime import timedelta
from pathlib import Path

import pyotp
import pytest
from fastapi.testclient import TestClient
from pwdlib.hashers.bcrypt import BcryptHasher
from sqlalchemy import select

from app.config import Settings
from app.database import AuthToken, BackupCode, SecurityLog, User, UserSession, utcnow
from app.email_service import SMTPEmailService
from app.main import SESSION_COOKIE, create_app
from app.security import hash_opaque_token


def make_test_settings(db_path: Path, force_https: bool = True, max_attempts: int = 5) -> Settings:
    return Settings(
        secret_key=secrets.token_urlsafe(48),
        database_url=f"sqlite:///{db_path}",
        app_base_url="https://testserver",
        app_name="Nesteir",
        force_https=force_https,
        cookie_secure=force_https,
        session_idle_minutes=30,
        session_max_hours=24,
        token_ttl_minutes=30,
        rate_limit_max_attempts=max_attempts,
        rate_limit_window_minutes=15,
        enable_hibp_check=False,
        email_from="security@example.com",
        smtp_host="",
        smtp_port=587,
        smtp_user="",
        smtp_password="",
    )


def extract_csrf(html: str) -> str:
    m = re.search(r'name="csrf_token"\s+value="([^"]+)"', html)
    assert m, "CSRF token hidden field not found in HTML"
    return m.group(1)


def extract_link_token(email_body: str) -> str:
    m = re.search(r"token=([A-Za-z0-9_\-]+)", email_body)
    assert m, f"Token not found in email body: {email_body}"
    return m.group(1)


@pytest.fixture()
def auth_env(tmp_path: Path):
    mail = SMTPEmailService(email_from="security@example.com")
    settings = make_test_settings(tmp_path / "test_auth.db", force_https=True, max_attempts=5)
    app = create_app(settings=settings, email_service=mail)
    client = TestClient(app, base_url="https://testserver")
    return app, client, mail


def signup_and_verify(client: TestClient, mail: SMTPEmailService, email: str, password: str) -> str:
    page = client.get("/signup")
    csrf = extract_csrf(page.text)
    res = client.post("/signup", data={"email": email, "password": password, "csrf_token": csrf})
    assert res.status_code == 201
    token = extract_link_token(mail.outbox[-1].body)
    v = client.get(f"/verify-email?token={token}")
    assert v.status_code == 200
    assert "Email verified" in v.text
    return token


def test_01_force_https_redirect(tmp_path: Path):
    app = create_app(settings=make_test_settings(tmp_path / "https.db", force_https=True))
    http_client = TestClient(app, base_url="http://testserver")
    res = http_client.get("/login", follow_redirects=False)
    assert res.status_code in (301, 307, 308)
    assert res.headers["location"].startswith("https://testserver/login")

    https_client = TestClient(app, base_url="https://testserver")
    ok = https_client.get("/login")
    assert ok.status_code == 200
    assert "max-age=" in ok.headers.get("strict-transport-security", "")


def test_02_password_rules_argon2id_and_bcrypt_fallback(auth_env):
    app, client, mail = auth_env

    # Reject short password (<12 chars)
    csrf = extract_csrf(client.get("/signup").text)
    short = client.post("/signup", data={"email": "a@example.com", "password": "short", "csrf_token": csrf})
    assert short.status_code == 400
    assert "at least 12 characters" in short.text

    # Reject common/leaked >=12-char password
    common = client.post("/signup", data={"email": "a@example.com", "password": "password123456", "csrf_token": csrf})
    assert common.status_code == 400
    assert "common" in common.text.lower() or "breach" in common.text.lower()

    # Accept 12+ char passphrase WITHOUT special characters
    passphrase = "amber river telescope falcon"
    signup_and_verify(client, mail, "UpperCase@Example.COM", passphrase)

    # Verify lowercase email + Argon2id hash in users table
    with app.state.SessionLocal() as db:
        user = db.scalar(select(User).where(User.email == "uppercase@example.com"))
        assert user is not None
        assert user.password_hash.startswith("$argon2id$")

        # Verify legacy bcrypt fallback hash still logs in and upgrades to Argon2id
        user.password_hash = BcryptHasher().hash(passphrase)
        db.commit()

    csrf = extract_csrf(client.get("/login").text)
    login_res = client.post(
        "/login",
        data={"email": "uppercase@example.com", "password": passphrase, "csrf_token": csrf},
        follow_redirects=False,
    )
    assert login_res.status_code == 303
    with app.state.SessionLocal() as db:
        upgraded = db.scalar(select(User).where(User.email == "uppercase@example.com"))
        assert upgraded.password_hash.startswith("$argon2id$")


def test_03_unverified_account_blocked_and_reused_or_expired_token_rejected(auth_env):
    app, client, mail = auth_env
    pw = "coral forest lantern compass"

    csrf = extract_csrf(client.get("/signup").text)
    res = client.post("/signup", data={"email": "verify@example.com", "password": pw, "csrf_token": csrf})
    assert res.status_code == 201
    token = extract_link_token(mail.outbox[-1].body)

    # Unverified user cannot log in
    csrf = extract_csrf(client.get("/login").text)
    blocked = client.post("/login", data={"email": "verify@example.com", "password": pw, "csrf_token": csrf})
    assert blocked.status_code == 403
    assert "verify your email" in blocked.text.lower()

    # Expired token rejected
    with app.state.SessionLocal() as db:
        tok_row = db.scalar(select(AuthToken).where(AuthToken.token_hash == hash_opaque_token(token)))
        tok_row.expires_at = utcnow() - timedelta(minutes=1)
        db.commit()
    expired = client.get(f"/verify-email?token={token}")
    assert expired.status_code == 400

    # Restore expiration -> first use succeeds, second use (reused token) fails
    with app.state.SessionLocal() as db:
        tok_row = db.scalar(select(AuthToken).where(AuthToken.token_hash == hash_opaque_token(token)))
        tok_row.expires_at = utcnow() + timedelta(minutes=30)
        db.commit()
    first = client.get(f"/verify-email?token={token}")
    assert first.status_code == 200
    reused = client.get(f"/verify-email?token={token}")
    assert reused.status_code == 400


def test_04_wrong_password_and_brute_force_lockout(auth_env):
    app, client, mail = auth_env
    email = "lockout@example.com"
    pw = "granite meadow harbor lantern"
    signup_and_verify(client, mail, email, pw)

    csrf = extract_csrf(client.get("/login").text)
    for _ in range(5):
        r = client.post("/login", data={"email": email, "password": "wrong password attempt", "csrf_token": csrf})
        assert r.status_code == 401

    # 6th attempt triggers lockout (429 + Retry-After)
    locked = client.post("/login", data={"email": email, "password": pw, "csrf_token": csrf})
    assert locked.status_code == 429
    assert int(locked.headers.get("retry-after", "0")) > 0

    with app.state.SessionLocal() as db:
        events = [e.event_type for e in db.scalars(select(SecurityLog).where(SecurityLog.email == email)).all()]
        assert "login_failure" in events
        assert "login_locked" in events


def test_05_csrf_failure_blocks_state_changing_requests(auth_env):
    _, client, _ = auth_env
    # Missing CSRF token
    res_missing = client.post("/login", data={"email": "x@example.com", "password": "granite meadow harbor"})
    assert res_missing.status_code == 403

    # Forged CSRF token
    client.get("/login")
    res_forged = client.post(
        "/login",
        data={"email": "x@example.com", "password": "granite meadow harbor", "csrf_token": "forged-token"},
    )
    assert res_forged.status_code == 403


def test_06_totp_two_step_and_single_use_backup_codes(auth_env):
    app, client, mail = auth_env
    email = "totp@example.com"
    pw = "cedar valley compass lantern"
    signup_and_verify(client, mail, email, pw)

    # Log in and enable 2FA
    csrf = extract_csrf(client.get("/login").text)
    res = client.post("/login", data={"email": email, "password": pw, "csrf_token": csrf}, follow_redirects=False)
    assert res.status_code == 303

    setup_html = client.get("/2fa/setup").text
    csrf = extract_csrf(setup_html)
    m = re.search(r'name="secret"\s+value="([A-Z2-7]+)"', setup_html)
    assert m
    secret = m.group(1)

    totp_code = pyotp.TOTP(secret).now()
    enabled = client.post(
        "/2fa/enable",
        data={"secret": secret, "code": totp_code, "csrf_token": csrf},
    )
    assert enabled.status_code == 200
    backup_codes = re.findall(r'<div class="code-chip">([A-Z0-9]{4}-[A-Z0-9]{4})</div>', enabled.text)
    assert len(backup_codes) == 10

    # Verify backup codes are stored hashed only (never plaintext) and security email was sent
    with app.state.SessionLocal() as db:
        rows = db.scalars(select(BackupCode)).all()
        assert len(rows) == 10
        assert all(r.code_hash.startswith("$argon2id$") for r in rows)
    assert any("Two-step sign-in enabled" in m.subject for m in mail.outbox)

    # Log out and sign in again -> must ask for 2FA code
    client.post("/logout", data={"csrf_token": csrf})
    csrf = extract_csrf(client.get("/login").text)
    step1 = client.post("/login", data={"email": email, "password": pw, "csrf_token": csrf}, follow_redirects=False)
    assert step1.status_code == 303
    assert step1.headers["location"] == "/login/2fa"

    # Use first backup code to complete sign-in
    csrf = extract_csrf(client.get("/login/2fa").text)
    step2 = client.post("/login/2fa", data={"code": backup_codes[0], "csrf_token": csrf}, follow_redirects=False)
    assert step2.status_code == 303
    assert step2.headers["location"] == "/dashboard"

    # Reusing the same backup code on a new login must fail
    client.post("/logout", data={"csrf_token": csrf})
    csrf = extract_csrf(client.get("/login").text)
    client.post("/login", data={"email": email, "password": pw, "csrf_token": csrf}, follow_redirects=False)
    csrf = extract_csrf(client.get("/login/2fa").text)
    reuse = client.post("/login/2fa", data={"code": backup_codes[0], "csrf_token": csrf})
    assert reuse.status_code == 401


def test_07_password_reset_neutral_message_and_single_use_token(auth_env):
    _, client, mail = auth_env
    email = "reset@example.com"
    old_pw = "cobalt glacier summit lantern"
    new_pw = "velvet orchard horizon beacon"
    signup_and_verify(client, mail, email, old_pw)

    csrf = extract_csrf(client.get("/forgot-password").text)
    r_real = client.post("/forgot-password", data={"email": email, "csrf_token": csrf})
    r_fake = client.post("/forgot-password", data={"email": "nobody@example.com", "csrf_token": csrf})
    assert r_real.status_code == 200
    assert r_fake.status_code == 200
    assert "If an account with that email exists, we sent a password reset link." in r_real.text
    assert "If an account with that email exists, we sent a password reset link." in r_fake.text

    reset_token = extract_link_token(mail.outbox[-1].body)
    csrf = extract_csrf(client.get(f"/reset-password?token={reset_token}").text)
    ok = client.post("/reset-password", data={"token": reset_token, "password": new_pw, "csrf_token": csrf})
    assert ok.status_code == 200
    assert any("password was changed" in m.subject.lower() for m in mail.outbox)

    # Reusing the reset token must fail
    reused = client.post("/reset-password", data={"token": reset_token, "password": "another valid passphrase", "csrf_token": csrf})
    assert reused.status_code == 400


def test_08_logout_on_one_device_keeps_other_device_logged_in_and_rotates_session(auth_env):
    app, _, mail = auth_env
    email = "multidevice@example.com"
    pw = "willow lantern summit harbor"

    device_a = TestClient(app, base_url="https://testserver")
    device_b = TestClient(app, base_url="https://testserver")
    signup_and_verify(device_a, mail, email, pw)

    # Device A logs in
    csrf_a = extract_csrf(device_a.get("/login").text)
    res_a = device_a.post("/login", data={"email": email, "password": pw, "csrf_token": csrf_a}, follow_redirects=False)
    assert res_a.status_code == 303
    cookie_a_1 = device_a.cookies.get(SESSION_COOKIE)
    assert cookie_a_1
    set_cookie_hdr = res_a.headers.get("set-cookie", "").lower()
    assert "httponly" in set_cookie_hdr
    assert "secure" in set_cookie_hdr
    assert "samesite=lax" in set_cookie_hdr

    # Re-login on Device A rotates the session ID
    csrf_a = extract_csrf(device_a.get("/login").text)
    device_a.post("/login", data={"email": email, "password": pw, "csrf_token": csrf_a}, follow_redirects=False)
    cookie_a_2 = device_a.cookies.get(SESSION_COOKIE)
    assert cookie_a_2 != cookie_a_1

    # Device B logs in independently
    csrf_b = extract_csrf(device_b.get("/login").text)
    res_b = device_b.post("/login", data={"email": email, "password": pw, "csrf_token": csrf_b}, follow_redirects=False)
    assert res_b.status_code == 303

    assert device_a.get("/dashboard").status_code == 200
    assert device_b.get("/dashboard").status_code == 200

    # Logout on Device A ends Device A's session on the server
    csrf_a = extract_csrf(device_a.get("/dashboard").text)
    device_a.post("/logout", data={"csrf_token": csrf_a}, follow_redirects=False)

    # Device A is now logged out, while Device B remains authenticated
    assert device_a.get("/dashboard", follow_redirects=False).status_code == 302
    assert device_b.get("/dashboard").status_code == 200

    # Verify Device A's old session cookie is revoked on the server even if replayed
    device_a.cookies.set(SESSION_COOKIE, cookie_a_2)
    assert device_a.get("/dashboard", follow_redirects=False).status_code == 302

    # Verify inactivity expiration on Device B
    with app.state.SessionLocal() as db:
        for s in db.scalars(select(UserSession).where(UserSession.revoked_at.is_(None))).all():
            s.last_active_at = utcnow() - timedelta(minutes=45)
        db.commit()
    assert device_b.get("/dashboard", follow_redirects=False).status_code == 302
