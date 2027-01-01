from app.core.security import (
    create_access_token,
    create_refresh_token,
    decode_token,
    hash_password,
    verify_password,
)


def test_password_hash_is_salted_and_verifiable():
    password = "GraniteFlow!2027"
    first = hash_password(password)
    second = hash_password(password)
    assert first != second
    assert verify_password(password, first)
    assert not verify_password("wrong-password", first)


def test_password_policy_rejects_short_and_oversized_passwords():
    try:
        hash_password("short")
        assert False, "short password should be rejected"
    except ValueError:
        pass
    try:
        hash_password("x" * 1025)
        assert False, "oversized password should be rejected"
    except ValueError:
        pass


def test_access_and_refresh_tokens_are_type_separated():
    access = create_access_token("user-123")
    refresh = create_refresh_token("user-123")
    assert decode_token(access, "access")["sub"] == "user-123"
    assert decode_token(refresh, "refresh")["sub"] == "user-123"
    assert decode_token(access, "refresh") is None
    assert decode_token(refresh, "access") is None


def test_invalid_or_empty_tokens_fail_closed():
    assert decode_token("") is None
    assert decode_token("not-a-jwt") is None
