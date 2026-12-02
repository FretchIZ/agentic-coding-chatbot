"""FastAPI secure email + password authentication web application."""

from __future__ import annotations

from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Optional

from fastapi import FastAPI, Form, HTTPException, Request, Response
from fastapi.responses import HTMLResponse, RedirectResponse
from fastapi.templating import Jinja2Templates
from sqlalchemy import select
from sqlalchemy.orm import Session
from starlette.middleware.httpsredirect import HTTPSRedirectMiddleware

from .config import Settings, load_settings
from .database import (
    AuthToken,
    BackupCode,
    SecurityLog,
    User,
    UserSession,
    create_db_session_factory,
    utcnow,
)
from .email_service import SMTPEmailService
from .security import (
    LoginRateLimiter,
    SignedTokenManager,
    build_totp_uri,
    generate_backup_codes,
    generate_opaque_token,
    generate_totp_secret,
    hash_opaque_token,
    hash_password,
    normalize_backup_code,
    normalize_email,
    validate_password_policy,
    verify_password,
    verify_totp_code,
)

SESSION_COOKIE = "auth_session"
CSRF_COOKIE = "csrf_token"
PENDING_2FA_COOKIE = "pending_2fa"

TEMPLATES_DIR = Path(__file__).resolve().parent.parent / "templates"


def _ensure_utc(dt: datetime) -> datetime:
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt


def _client_ip(request: Request) -> str:
    forwarded = request.headers.get("x-forwarded-for", "").split(",")[0].strip()
    if forwarded:
        return forwarded
    return request.client.host if request.client else "unknown"


def create_app(
    settings: Optional[Settings] = None,
    email_service: Optional[SMTPEmailService] = None,
) -> FastAPI:
    cfg = settings or load_settings()
    mail = email_service or SMTPEmailService(
        email_from=cfg.email_from,
        smtp_host=cfg.smtp_host,
        smtp_port=cfg.smtp_port,
        smtp_user=cfg.smtp_user,
        smtp_password=cfg.smtp_password,
    )

    engine, SessionLocal = create_db_session_factory(cfg.database_url)
    signer = SignedTokenManager(cfg.secret_key)
    limiter = LoginRateLimiter(
        max_attempts=cfg.rate_limit_max_attempts,
        window_seconds=cfg.rate_limit_window_minutes * 60,
    )
    templates = Jinja2Templates(directory=str(TEMPLATES_DIR))

    app = FastAPI(title=f"{cfg.app_name} Secure Auth")
    app.state.settings = cfg
    app.state.engine = engine
    app.state.SessionLocal = SessionLocal
    app.state.email_service = mail
    app.state.rate_limiter = limiter

    # Step 1: Force HTTPS on all HTTP traffic using Starlette's built-in middleware.
    if cfg.force_https:
        app.add_middleware(HTTPSRedirectMiddleware)

    @app.middleware("http")
    async def security_headers_middleware(request: Request, call_next):
        response = await call_next(request)
        if request.url.scheme == "https" or cfg.force_https:
            response.headers["Strict-Transport-Security"] = "max-age=31536000; includeSubDomains"
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["X-Frame-Options"] = "DENY"
        response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
        return response

    def log_event(
        db: Session,
        event_type: str,
        ip_address: str,
        user_id: Optional[int] = None,
        email: Optional[str] = None,
        detail: str = "",
    ) -> None:
        db.add(
            SecurityLog(
                user_id=user_id,
                email=normalize_email(email) if email else None,
                event_type=event_type,
                ip_address=ip_address,
                detail=detail,
            )
        )

    def ensure_csrf_cookie(request: Request, response: Response) -> str:
        existing = request.cookies.get(CSRF_COOKIE)
        if existing and signer.verify_csrf_token(existing, existing):
            return existing
        token = signer.create_csrf_token()
        response.set_cookie(
            CSRF_COOKIE,
            token,
            httponly=False,
            secure=cfg.cookie_secure,
            samesite="lax",
            path="/",
        )
        return token

    def render(
        request: Request,
        template_name: str,
        context: Optional[dict] = None,
        status_code: int = 200,
    ) -> HTMLResponse:
        existing = request.cookies.get(CSRF_COOKIE)
        csrf_tok = existing if (existing and signer.verify_csrf_token(existing, existing)) else signer.create_csrf_token()
        ctx = {"request": request, "app_name": cfg.app_name, "csrf_token": csrf_tok}
        if context:
            ctx.update(context)
        resp = templates.TemplateResponse(request=request, name=template_name, context=ctx, status_code=status_code)
        resp.set_cookie(
            CSRF_COOKIE,
            csrf_tok,
            httponly=False,
            secure=cfg.cookie_secure,
            samesite="lax",
            path="/",
        )
        return resp

    def verify_csrf(request: Request, form_csrf_token: Optional[str]) -> None:
        cookie_tok = request.cookies.get(CSRF_COOKIE)
        submitted = form_csrf_token or request.headers.get("x-csrf-token")
        if not signer.verify_csrf_token(cookie_tok, submitted):
            raise HTTPException(status_code=403, detail="Invalid or missing CSRF token.")

    def create_server_session(
        db: Session,
        request: Request,
        response: Response,
        user: User,
    ) -> str:
        # Rotate session ID on login: revoke any prior session cookie carried by this browser.
        old_raw = request.cookies.get(SESSION_COOKIE)
        if old_raw:
            old_hash = hash_opaque_token(old_raw)
            old_sess = db.scalar(select(UserSession).where(UserSession.session_hash == old_hash))
            if old_sess and old_sess.revoked_at is None:
                old_sess.revoked_at = utcnow()

        raw_session_id = generate_opaque_token()
        now = utcnow()
        db.add(
            UserSession(
                user_id=user.id,
                session_hash=hash_opaque_token(raw_session_id),
                ip_address=_client_ip(request),
                user_agent=(request.headers.get("user-agent") or "")[:255],
                created_at=now,
                last_active_at=now,
                expires_at=now + timedelta(hours=cfg.session_max_hours),
            )
        )
        response.set_cookie(
            SESSION_COOKIE,
            raw_session_id,
            httponly=True,
            secure=cfg.cookie_secure,
            samesite="lax",
            path="/",
            max_age=cfg.session_max_hours * 3600,
        )
        return raw_session_id

    def get_active_session_and_user(
        db: Session,
        request: Request,
    ) -> tuple[Optional[UserSession], Optional[User]]:
        raw = request.cookies.get(SESSION_COOKIE)
        if not raw:
            return None, None
        sess = db.scalar(
            select(UserSession).where(UserSession.session_hash == hash_opaque_token(raw))
        )
        if not sess or sess.revoked_at is not None:
            return None, None

        now = utcnow()
        if _ensure_utc(sess.expires_at) <= now:
            sess.revoked_at = now
            db.commit()
            return None, None

        idle_limit = timedelta(minutes=cfg.session_idle_minutes)
        if now - _ensure_utc(sess.last_active_at) > idle_limit:
            sess.revoked_at = now
            db.commit()
            return None, None

        user = db.get(User, sess.user_id)
        if not user:
            return None, None

        # Slide inactivity timestamp on active request
        sess.last_active_at = now
        db.commit()
        return sess, user

    def issue_single_use_token(db: Session, user: User, purpose: str) -> str:
        raw = generate_opaque_token()
        db.add(
            AuthToken(
                user_id=user.id,
                purpose=purpose,
                token_hash=hash_opaque_token(raw),
                expires_at=utcnow() + timedelta(minutes=cfg.token_ttl_minutes),
            )
        )
        return raw

    def consume_single_use_token(db: Session, raw_token: str, purpose: str) -> Optional[AuthToken]:
        if not raw_token:
            return None
        tok = db.scalar(
            select(AuthToken).where(
                AuthToken.token_hash == hash_opaque_token(raw_token),
                AuthToken.purpose == purpose,
            )
        )
        if not tok or tok.used_at is not None:
            return None
        if _ensure_utc(tok.expires_at) <= utcnow():
            return None
        tok.used_at = utcnow()
        return tok

    @app.get("/", response_class=RedirectResponse)
    def root():
        return RedirectResponse(url="/login", status_code=302)

    # Step 5: Signup & Email Verification
    @app.get("/signup", response_class=HTMLResponse)
    def signup_page(request: Request):
        return render(request, "signup.html")

    @app.post("/signup", response_class=HTMLResponse)
    def signup_submit(
        request: Request,
        email: str = Form(...),
        password: str = Form(...),
        csrf_token: Optional[str] = Form(None),
    ):
        verify_csrf(request, csrf_token)
        clean_email = normalize_email(email)
        if "@" not in clean_email or "." not in clean_email.split("@")[-1]:
            return render(request, "signup.html", {"error": "Please enter a valid email address.", "email": clean_email}, status_code=400)

        pw_err = validate_password_policy(password, email=clean_email, enable_hibp_check=cfg.enable_hibp_check)
        if pw_err:
            return render(request, "signup.html", {"error": pw_err, "email": clean_email}, status_code=400)

        with SessionLocal() as db:
            existing = db.scalar(select(User).where(User.email == clean_email))
            if existing:
                return render(
                    request,
                    "signup.html",
                    {"message": "If this email is eligible, a verification link has been sent. Please check your inbox."},
                    status_code=200,
                )

            user = User(
                email=clean_email,
                password_hash=hash_password(password),
                email_verified=False,
                totp_secret=None,
            )
            db.add(user)
            db.flush()

            raw_token = issue_single_use_token(db, user, "verify_email")
            log_event(db, "signup_created", _client_ip(request), user_id=user.id, email=clean_email)
            db.commit()

            verify_url = f"{cfg.app_base_url}/verify-email?token={raw_token}"
            mail.send(
                to=clean_email,
                subject=f"Verify your {cfg.app_name} email",
                body=(
                    f"Click this single-use link within {cfg.token_ttl_minutes} minutes to verify your email:\n\n"
                    f"{verify_url}\n"
                ),
            )

        return render(
            request,
            "login.html",
            {"message": "Account created. Please check your email and click the verification link (expires in 30 minutes)."},
            status_code=201,
        )

    @app.get("/verify-email", response_class=HTMLResponse)
    def verify_email(request: Request, token: str = ""):
        with SessionLocal() as db:
            tok = consume_single_use_token(db, token, "verify_email")
            if not tok:
                return render(
                    request,
                    "login.html",
                    {"error": "This verification link is invalid, expired, or has already been used."},
                    status_code=400,
                )
            user = db.get(User, tok.user_id)
            if not user:
                return render(request, "login.html", {"error": "Account not found."}, status_code=400)
            user.email_verified = True
            log_event(db, "email_verified", _client_ip(request), user_id=user.id, email=user.email)
            db.commit()
        return render(request, "login.html", {"message": "Email verified! You can now sign in."})

    # Step 6 & 7: Login + Two-Step Sign-In (TOTP + 10 backup codes)
    @app.get("/login", response_class=HTMLResponse)
    def login_page(request: Request):
        return render(request, "login.html")

    @app.post("/login")
    def login_submit(
        request: Request,
        email: str = Form(...),
        password: str = Form(...),
        csrf_token: Optional[str] = Form(None),
    ):
        verify_csrf(request, csrf_token)
        clean_email = normalize_email(email)
        ip = _client_ip(request)

        # Step 10: Rate limit per account and per IP
        locked, retry_after = limiter.check_locked(clean_email, ip)
        if locked:
            with SessionLocal() as db:
                log_event(db, "login_locked", ip, email=clean_email, detail=f"retry_after={retry_after}s")
                db.commit()
            resp = render(
                request,
                "login.html",
                {"error": "Too many failed sign-in attempts. Please wait and try again later.", "email": clean_email},
                status_code=429,
            )
            resp.headers["Retry-After"] = str(retry_after)
            return resp

        with SessionLocal() as db:
            user = db.scalar(select(User).where(User.email == clean_email))
            valid, upgraded_hash = (
                verify_password(password, user.password_hash) if user else (False, None)
            )
            if not user or not valid:
                limiter.record_failure(clean_email, ip)
                log_event(db, "login_failure", ip, user_id=user.id if user else None, email=clean_email)
                db.commit()
                return render(
                    request,
                    "login.html",
                    {"error": "Invalid email or password.", "email": clean_email},
                    status_code=401,
                )

            if upgraded_hash:
                user.password_hash = upgraded_hash

            # Step 5: Unverified accounts cannot access anything important
            if not user.email_verified:
                log_event(db, "login_unverified_blocked", ip, user_id=user.id, email=clean_email)
                db.commit()
                return render(
                    request,
                    "login.html",
                    {"error": "Please verify your email address before signing in.", "email": clean_email},
                    status_code=403,
                )

            limiter.clear_account(clean_email)

            # Step 7: Two-step sign-in when TOTP is enabled
            if user.totp_secret:
                pending_token = signer.create_pending_2fa_token(user.id)
                log_event(db, "login_password_ok_2fa_required", ip, user_id=user.id, email=clean_email)
                db.commit()
                resp = RedirectResponse(url="/login/2fa", status_code=303)
                resp.set_cookie(
                    PENDING_2FA_COOKIE,
                    pending_token,
                    httponly=True,
                    secure=cfg.cookie_secure,
                    samesite="lax",
                    path="/",
                    max_age=300,
                )
                return resp

            resp = RedirectResponse(url="/dashboard", status_code=303)
            create_server_session(db, request, resp, user)
            log_event(db, "login_success", ip, user_id=user.id, email=clean_email)
            db.commit()
            return resp

    @app.get("/login/2fa", response_class=HTMLResponse)
    def login_2fa_page(request: Request):
        uid = signer.verify_pending_2fa_token(request.cookies.get(PENDING_2FA_COOKIE))
        if not uid:
            return RedirectResponse(url="/login", status_code=302)
        return render(request, "two_factor.html")

    @app.post("/login/2fa")
    def login_2fa_submit(
        request: Request,
        code: str = Form(...),
        csrf_token: Optional[str] = Form(None),
    ):
        verify_csrf(request, csrf_token)
        uid = signer.verify_pending_2fa_token(request.cookies.get(PENDING_2FA_COOKIE))
        if not uid:
            return RedirectResponse(url="/login", status_code=302)

        ip = _client_ip(request)
        with SessionLocal() as db:
            user = db.get(User, uid)
            if not user or not user.totp_secret:
                return RedirectResponse(url="/login", status_code=302)

            verified = verify_totp_code(user.totp_secret, code)
            used_backup = False

            if not verified:
                candidate = normalize_backup_code(code)
                unused_codes = db.scalars(
                    select(BackupCode).where(BackupCode.user_id == user.id, BackupCode.used_at.is_(None))
                ).all()
                for bc in unused_codes:
                    ok, _ = verify_password(candidate, bc.code_hash)
                    if ok:
                        bc.used_at = utcnow()
                        verified = True
                        used_backup = True
                        break

            if not verified:
                limiter.record_failure(user.email, ip)
                log_event(db, "2fa_failure", ip, user_id=user.id, email=user.email)
                db.commit()
                return render(
                    request,
                    "two_factor.html",
                    {"error": "Invalid 6-digit code or backup code."},
                    status_code=401,
                )

            resp = RedirectResponse(url="/dashboard", status_code=303)
            resp.delete_cookie(PENDING_2FA_COOKIE, path="/")
            create_server_session(db, request, resp, user)
            log_event(
                db,
                "login_success",
                ip,
                user_id=user.id,
                email=user.email,
                detail="2fa=backup_code" if used_backup else "2fa=totp",
            )
            db.commit()
            return resp

    @app.get("/dashboard", response_class=HTMLResponse)
    def dashboard(request: Request):
        with SessionLocal() as db:
            _, user = get_active_session_and_user(db, request)
            if not user:
                return RedirectResponse(url="/login", status_code=302)
            if not user.email_verified:
                return render(request, "login.html", {"error": "Email verification required."}, status_code=403)
            return render(request, "dashboard.html", {"user": user})

    @app.get("/2fa/setup", response_class=HTMLResponse)
    def setup_2fa_page(request: Request):
        with SessionLocal() as db:
            _, user = get_active_session_and_user(db, request)
            if not user or not user.email_verified:
                return RedirectResponse(url="/login", status_code=302)
            secret = generate_totp_secret()
            uri = build_totp_uri(secret, user.email, cfg.app_name)
            return render(request, "dashboard.html", {"user": user, "totp_secret": secret, "totp_uri": uri})

    @app.post("/2fa/enable", response_class=HTMLResponse)
    def enable_2fa_submit(
        request: Request,
        secret: str = Form(...),
        code: str = Form(...),
        csrf_token: Optional[str] = Form(None),
    ):
        verify_csrf(request, csrf_token)
        with SessionLocal() as db:
            _, user = get_active_session_and_user(db, request)
            if not user or not user.email_verified:
                raise HTTPException(status_code=401, detail="Authentication required.")

            if not verify_totp_code(secret, code):
                uri = build_totp_uri(secret, user.email, cfg.app_name)
                return render(
                    request,
                    "dashboard.html",
                    {"user": user, "totp_secret": secret, "totp_uri": uri, "error": "Invalid 6-digit code."},
                    status_code=400,
                )

            user.totp_secret = secret
            # Replace any prior backup codes with 10 fresh single-use hashed backup codes
            old_codes = db.scalars(select(BackupCode).where(BackupCode.user_id == user.id)).all()
            for oc in old_codes:
                db.delete(oc)
            plaintext_codes = generate_backup_codes(10)
            for c in plaintext_codes:
                db.add(BackupCode(user_id=user.id, code_hash=hash_password(normalize_backup_code(c))))

            log_event(db, "2fa_enabled", _client_ip(request), user_id=user.id, email=user.email)
            db.commit()

            mail.send(
                to=user.email,
                subject=f"Two-step sign-in enabled on {cfg.app_name}",
                body="Two-step sign-in (TOTP) was enabled on your account. If this wasn't you, reset your password immediately.",
            )
            return render(
                request,
                "dashboard.html",
                {"user": user, "backup_codes": plaintext_codes, "message": "Two-step sign-in is now enabled."},
            )

    # Step 8: Password Reset (neutral response whether or not email exists)
    @app.get("/forgot-password", response_class=HTMLResponse)
    def forgot_password_page(request: Request):
        return render(request, "forgot_password.html")

    @app.post("/forgot-password", response_class=HTMLResponse)
    def forgot_password_submit(
        request: Request,
        email: str = Form(...),
        csrf_token: Optional[str] = Form(None),
    ):
        verify_csrf(request, csrf_token)
        clean_email = normalize_email(email)
        neutral_msg = "If an account with that email exists, we sent a password reset link."

        with SessionLocal() as db:
            user = db.scalar(select(User).where(User.email == clean_email))
            if user:
                raw_token = issue_single_use_token(db, user, "password_reset")
                log_event(db, "password_reset_requested", _client_ip(request), user_id=user.id, email=clean_email)
                db.commit()
                reset_url = f"{cfg.app_base_url}/reset-password?token={raw_token}"
                mail.send(
                    to=clean_email,
                    subject=f"Reset your {cfg.app_name} password",
                    body=(
                        f"Click this single-use link within {cfg.token_ttl_minutes} minutes to reset your password:\n\n"
                        f"{reset_url}\n"
                    ),
                )

        return render(request, "forgot_password.html", {"message": neutral_msg})

    @app.get("/reset-password", response_class=HTMLResponse)
    def reset_password_page(request: Request, token: str = ""):
        return render(request, "reset_password.html", {"token": token})

    @app.post("/reset-password", response_class=HTMLResponse)
    def reset_password_submit(
        request: Request,
        token: str = Form(...),
        password: str = Form(...),
        csrf_token: Optional[str] = Form(None),
    ):
        verify_csrf(request, csrf_token)
        with SessionLocal() as db:
            tok = consume_single_use_token(db, token, "password_reset")
            if not tok:
                return render(
                    request,
                    "reset_password.html",
                    {"token": token, "error": "This reset link is invalid, expired, or has already been used."},
                    status_code=400,
                )
            user = db.get(User, tok.user_id)
            if not user:
                return render(request, "login.html", {"error": "Account not found."}, status_code=400)

            pw_err = validate_password_policy(password, email=user.email, enable_hibp_check=cfg.enable_hibp_check)
            if pw_err:
                # Re-open token since password validation failed before commit
                tok.used_at = None
                return render(request, "reset_password.html", {"token": token, "error": pw_err}, status_code=400)

            user.password_hash = hash_password(password)
            # Revoke all active sessions on password reset
            active_sessions = db.scalars(
                select(UserSession).where(UserSession.user_id == user.id, UserSession.revoked_at.is_(None))
            ).all()
            now = utcnow()
            for s in active_sessions:
                s.revoked_at = now

            log_event(db, "password_changed", _client_ip(request), user_id=user.id, email=user.email)
            db.commit()

            mail.send(
                to=user.email,
                subject=f"Your {cfg.app_name} password was changed",
                body="Your password was recently changed. If this wasn't you, reset your password immediately.",
            )

        return render(request, "login.html", {"message": "Your password has been updated. Please sign in."})

    # Step 9: Logout revokes ONLY the current device's session on the server
    @app.post("/logout")
    def logout_submit(
        request: Request,
        csrf_token: Optional[str] = Form(None),
    ):
        verify_csrf(request, csrf_token)
        with SessionLocal() as db:
            raw = request.cookies.get(SESSION_COOKIE)
            if raw:
                sess = db.scalar(
                    select(UserSession).where(UserSession.session_hash == hash_opaque_token(raw))
                )
                if sess and sess.revoked_at is None:
                    sess.revoked_at = utcnow()
                    user = db.get(User, sess.user_id)
                    log_event(
                        db,
                        "logout",
                        _client_ip(request),
                        user_id=sess.user_id,
                        email=user.email if user else None,
                    )
                    db.commit()

        resp = RedirectResponse(url="/login", status_code=303)
        resp.delete_cookie(SESSION_COOKIE, path="/")
        resp.delete_cookie(PENDING_2FA_COOKIE, path="/")
        return resp

    return app


app = create_app()
