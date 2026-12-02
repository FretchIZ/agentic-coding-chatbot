"""Security primitives using well-maintained libraries (pwdlib, pyotp, itsdangerous)."""

from __future__ import annotations

import hashlib
import hmac
import secrets
import time
import urllib.request
from collections import defaultdict, deque
from typing import Optional

import pyotp
from itsdangerous import BadSignature, SignatureExpired, URLSafeTimedSerializer
from pwdlib import PasswordHash
from pwdlib.hashers.argon2 import Argon2Hasher
from pwdlib.hashers.bcrypt import BcryptHasher

# Step 3: Argon2id primary hasher with bcrypt fallback (never roll password hashing from scratch).
password_hasher = PasswordHash((Argon2Hasher(), BcryptHasher()))

# Step 4: Curated set of common and widely leaked >=12-char passwords (all lowercase).
COMMON_OR_LEAKED_PASSWORDS = frozenset(
    {
        "123456789012",
        "1234567890123",
        "12345678901234",
        "password1234",
        "password12345",
        "password123456",
        "qwertyuiop12",
        "qwertyuiopas",
        "qwerty123456",
        "letmein12345",
        "welcome12345",
        "iloveyou1234",
        "admin1234567",
        "administrator",
        "correcthorsebatterystaple",
        "changeme1234",
        "trustno12345",
        "baseball1234",
        "football1234",
        "superman1234",
        "princess1234",
        "sunshine1234",
        "aaaaaaaaaaaa",
        "000000000000",
        "111111111111",
        "abcdefghijkl",
        "zxcvbnmasdfg",
        "passw0rd1234",
        "mysecretpassword",
        "thisismypassword",
    }
)


def normalize_email(email: str) -> str:
    return (email or "").strip().lower()


def hash_password(plain_password: str) -> str:
    """Hash a password with Argon2id via pwdlib."""
    return password_hasher.hash(plain_password)


def verify_password(plain_password: str, stored_hash: str) -> tuple[bool, Optional[str]]:
    """Verify password against Argon2id or bcrypt fallback; returns (valid, upgraded_hash)."""
    try:
        return password_hasher.verify_and_update(plain_password, stored_hash)
    except Exception:
        return False, None


def is_password_leaked_hibp(plain_password: str, timeout: float = 2.0) -> bool:
    """Optional k-anonymity Have I Been Pwned range check (sends only first 5 SHA-1 hex chars)."""
    sha1 = hashlib.sha1(plain_password.encode("utf-8")).hexdigest().upper()
    prefix, suffix = sha1[:5], sha1[5:]
    try:
        req = urllib.request.Request(
            f"https://api.pwnedpasswords.com/range/{prefix}",
            headers={"User-Agent": "Nesteir-Python-Auth"},
        )
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            body = resp.read().decode("utf-8", errors="ignore")
        for line in body.splitlines():
            parts = line.split(":")
            if parts and hmac.compare_digest(parts[0].strip().upper(), suffix):
                return True
    except Exception:
        # Fail open on network outage so offline dev/CI stays usable; local blocklist still applies.
        return False
    return False


def validate_password_policy(
    plain_password: str,
    email: str = "",
    enable_hibp_check: bool = False,
) -> Optional[str]:
    """Step 4: >=12 chars, reject common/leaked passwords, do NOT require special characters."""
    if not plain_password or len(plain_password) < 12:
        return "Password must be at least 12 characters long."
    if len(plain_password) > 128:
        return "Password must be at most 128 characters long."

    lowered = plain_password.strip().lower()
    if lowered in COMMON_OR_LEAKED_PASSWORDS:
        return "This password is too common or has appeared in data breaches. Choose a unique passphrase."

    if len(set(lowered)) <= 2:
        return "This password is too repetitive. Choose a unique passphrase."

    if email:
        local_part = normalize_email(email).split("@")[0]
        if len(local_part) >= 4 and local_part in lowered:
            return "Password must not contain your email address."

    if enable_hibp_check and is_password_leaked_hibp(plain_password):
        return "This password has appeared in a known data breach. Please choose a different one."

    return None


def generate_opaque_token() -> str:
    """Generate a cryptographically random URL-safe token."""
    return secrets.token_urlsafe(32)


def hash_opaque_token(raw_token: str) -> str:
    """Store only SHA-256 hashes of random tokens and session IDs in the database."""
    return hashlib.sha256(raw_token.encode("utf-8")).hexdigest()


# Step 7: TOTP + 10 single-use backup codes using pyotp
def generate_totp_secret() -> str:
    return pyotp.random_base32()


def build_totp_uri(secret: str, email: str, issuer: str) -> str:
    return pyotp.TOTP(secret).provisioning_uri(name=email, issuer_name=issuer)


def verify_totp_code(secret: str, code: str) -> bool:
    cleaned = (code or "").strip().replace(" ", "")
    if not cleaned.isdigit() or len(cleaned) != 6:
        return False
    return pyotp.TOTP(secret).verify(cleaned, valid_window=1)


def generate_backup_codes(count: int = 10) -> list[str]:
    """Generate 10 human-readable single-use backup codes (e.g. ABCD-EFGH)."""
    alphabet = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ"
    codes: list[str] = []
    for _ in range(count):
        left = "".join(secrets.choice(alphabet) for _ in range(4))
        right = "".join(secrets.choice(alphabet) for _ in range(4))
        codes.append(f"{left}-{right}")
    return codes


def normalize_backup_code(code: str) -> str:
    return (code or "").strip().upper().replace(" ", "")


class SignedTokenManager:
    """Step 11 & Step 7: CSRF tokens and short-lived pending-2FA cookies via itsdangerous."""

    def __init__(self, secret_key: str):
        self._csrf = URLSafeTimedSerializer(secret_key, salt="csrf-token")
        self._pending_2fa = URLSafeTimedSerializer(secret_key, salt="pending-2fa")

    def create_csrf_token(self) -> str:
        return self._csrf.dumps({"n": secrets.token_urlsafe(16)})

    def verify_csrf_token(self, cookie_token: Optional[str], submitted_token: Optional[str], max_age: int = 7200) -> bool:
        if not cookie_token or not submitted_token:
            return False
        if not hmac.compare_digest(cookie_token, submitted_token):
            return False
        try:
            self._csrf.loads(cookie_token, max_age=max_age)
            return True
        except (BadSignature, SignatureExpired):
            return False

    def create_pending_2fa_token(self, user_id: int) -> str:
        return self._pending_2fa.dumps({"uid": user_id})

    def verify_pending_2fa_token(self, token: Optional[str], max_age: int = 300) -> Optional[int]:
        if not token:
            return None
        try:
            data = self._pending_2fa.loads(token, max_age=max_age)
            uid = data.get("uid")
            return int(uid) if uid is not None else None
        except (BadSignature, SignatureExpired, ValueError, TypeError):
            return None


class LoginRateLimiter:
    """Step 10: Track failed login attempts per account and per IP with temporary lockout."""

    def __init__(self, max_attempts: int = 5, window_seconds: int = 900):
        self.max_attempts = max_attempts
        self.window_seconds = window_seconds
        self._events: dict[str, deque[float]] = defaultdict(deque)

    def _prune(self, key: str, now: float) -> deque[float]:
        q = self._events[key]
        cutoff = now - self.window_seconds
        while q and q[0] <= cutoff:
            q.popleft()
        return q

    def check_locked(self, email: str, ip_address: str, now: Optional[float] = None) -> tuple[bool, int]:
        ts = now if now is not None else time.time()
        for key in (f"email:{normalize_email(email)}", f"ip:{ip_address}"):
            q = self._prune(key, ts)
            if len(q) >= self.max_attempts:
                retry_after = max(1, int(self.window_seconds - (ts - q[0])))
                return True, retry_after
        return False, 0

    def record_failure(self, email: str, ip_address: str, now: Optional[float] = None) -> None:
        ts = now if now is not None else time.time()
        for key in (f"email:{normalize_email(email)}", f"ip:{ip_address}"):
            q = self._prune(key, ts)
            q.append(ts)

    def clear_account(self, email: str) -> None:
        self._events.pop(f"email:{normalize_email(email)}", None)
