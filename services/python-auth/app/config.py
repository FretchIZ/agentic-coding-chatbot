"""Environment-driven configuration for the Python secure authentication app."""

from __future__ import annotations

import os
import secrets
from dataclasses import dataclass


@dataclass(frozen=True)
class Settings:
    secret_key: str
    database_url: str
    app_base_url: str
    app_name: str
    force_https: bool
    cookie_secure: bool
    session_idle_minutes: int
    session_max_hours: int
    token_ttl_minutes: int
    rate_limit_max_attempts: int
    rate_limit_window_minutes: int
    enable_hibp_check: bool
    email_from: str
    smtp_host: str
    smtp_port: int
    smtp_user: str
    smtp_password: str


def load_settings() -> Settings:
    """Load all secrets and settings from environment variables."""
    secret_key = os.getenv("AUTH_SECRET_KEY", "").strip()
    if not secret_key:
        # Ephemeral per-process key only for local dev/testing; production MUST set AUTH_SECRET_KEY.
        if os.getenv("ENV", "development").lower() == "production":
            raise RuntimeError("AUTH_SECRET_KEY environment variable must be set in production.")
        secret_key = secrets.token_urlsafe(48)

    force_https = os.getenv("FORCE_HTTPS", "true").lower() in ("1", "true", "yes")
    cookie_secure = os.getenv("COOKIE_SECURE", "true" if force_https else "false").lower() in (
        "1",
        "true",
        "yes",
    )

    return Settings(
        secret_key=secret_key,
        database_url=os.getenv("DATABASE_URL", "sqlite:///./auth.db"),
        app_base_url=os.getenv("APP_BASE_URL", "https://localhost:8000").rstrip("/"),
        app_name=os.getenv("APP_NAME", "Nesteir"),
        force_https=force_https,
        cookie_secure=cookie_secure,
        session_idle_minutes=int(os.getenv("SESSION_IDLE_MINUTES", "30")),
        session_max_hours=int(os.getenv("SESSION_MAX_HOURS", "24")),
        token_ttl_minutes=int(os.getenv("TOKEN_TTL_MINUTES", "30")),
        rate_limit_max_attempts=int(os.getenv("RATE_LIMIT_MAX_ATTEMPTS", "5")),
        rate_limit_window_minutes=int(os.getenv("RATE_LIMIT_WINDOW_MINUTES", "15")),
        enable_hibp_check=os.getenv("ENABLE_HIBP_CHECK", "false").lower() in ("1", "true", "yes"),
        email_from=os.getenv("EMAIL_FROM", "security@example.com"),
        smtp_host=os.getenv("SMTP_HOST", ""),
        smtp_port=int(os.getenv("SMTP_PORT", "587")),
        smtp_user=os.getenv("SMTP_USER", ""),
        smtp_password=os.getenv("SMTP_PASSWORD", ""),
    )
