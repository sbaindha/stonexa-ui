"""Authentication helpers — Step 2 (Users/Roles) implements JWT + refresh tokens.

Expected API: password hashing (passlib/bcrypt), create_access_token,
create_refresh_token, get_current_user dependency. Stubs raise until then so
nothing silently pretends to be secure.
"""


def hash_password(password: str) -> str:
    raise NotImplementedError("Step 2: password hashing (passlib/bcrypt)")


def create_access_token(subject: str) -> str:
    raise NotImplementedError("Step 2: JWT access token (python-jose)")


def create_refresh_token(subject: str) -> str:
    raise NotImplementedError("Step 2: JWT refresh token (python-jose)")
