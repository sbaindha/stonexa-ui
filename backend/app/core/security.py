"""Password and JWT helpers for the Stonexa API.

These helpers do not replace database-backed user lookup or authorization.
Callers must verify the subject against an active user record and enforce roles.
"""
from datetime import datetime, timedelta, timezone
from typing import Any
from uuid import uuid4

from jose import JWTError, jwt
from passlib.context import CryptContext

from app.core.config import settings

_password_context = CryptContext(schemes=["pbkdf2_sha256"], deprecated="auto")
_ALGORITHM = "HS256"


def hash_password(password: str) -> str:
    """Return a salted password hash; reject weak/oversized input."""
    if not isinstance(password, str) or len(password) < 10:
        raise ValueError("Password must contain at least 10 characters")
    if len(password.encode("utf-8")) > 1024:
        raise ValueError("Password is too long")
    return _password_context.hash(password)


def verify_password(plain_password: str, password_hash: str) -> bool:
    """Constant-time password verification through Passlib."""
    if not isinstance(plain_password, str) or not isinstance(password_hash, str):
        return False
    try:
        return _password_context.verify(plain_password, password_hash)
    except (ValueError, TypeError):
        return False


def _create_token(subject: str, token_type: str, expires_delta: timedelta) -> str:
    if not isinstance(subject, str) or not subject.strip():
        raise ValueError("Token subject is required")
    now = datetime.now(timezone.utc)
    payload: dict[str, Any] = {
        "sub": subject.strip(),
        "type": token_type,
        "iat": now,
        "exp": now + expires_delta,
        "jti": str(uuid4()),
    }
    return jwt.encode(payload, settings.secret_key, algorithm=_ALGORITHM)


def create_access_token(subject: str) -> str:
    return _create_token(
        subject, "access", timedelta(minutes=settings.access_token_expire_minutes)
    )


def create_refresh_token(subject: str) -> str:
    return _create_token(subject, "refresh", timedelta(days=settings.refresh_token_expire_days))


def decode_token(token: str, expected_type: str = "access") -> dict[str, Any] | None:
    """Decode and validate a token, returning None for invalid/expired tokens."""
    if not isinstance(token, str) or not token.strip():
        return None
    try:
        payload = jwt.decode(token, settings.secret_key, algorithms=[_ALGORITHM])
        if payload.get("type") != expected_type or not payload.get("sub"):
            return None
        return payload
    except JWTError:
        return None
