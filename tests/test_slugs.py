import pytest

from app.errors import ValidationError
from app.slugs import ALPHABET, decode, encode, normalize_custom, random_slug

RESERVED = frozenset({"api", "stats", "admin"})


def test_encode_zero_is_first_character():
    assert encode(0) == ALPHABET[0]


def test_encode_and_decode_round_trip():
    for number in (0, 1, 61, 62, 3843, 999_999):
        assert decode(encode(number)) == number


def test_encode_negative_raises():
    with pytest.raises(ValueError):
        encode(-1)


def test_random_slug_uses_requested_length_and_alphabet():
    slug = random_slug(9)
    assert len(slug) == 9
    assert set(slug).issubset(set(ALPHABET))


def test_random_slugs_do_not_repeat_in_bulk():
    batch = {random_slug(7) for _ in range(500)}
    assert len(batch) > 495


def test_normalize_custom_lowercases_and_trims():
    assert normalize_custom("  MyLink  ", RESERVED) == "mylink"


def test_normalize_custom_returns_none_for_empty():
    assert normalize_custom("   ", RESERVED) is None
    assert normalize_custom(None, RESERVED) is None


def test_normalize_custom_rejects_reserved():
    with pytest.raises(ValidationError):
        normalize_custom("api", RESERVED)


def test_normalize_custom_rejects_short_values():
    with pytest.raises(ValidationError):
        normalize_custom("ab", RESERVED)


def test_normalize_custom_rejects_long_values():
    with pytest.raises(ValidationError):
        normalize_custom("a" * 40, RESERVED)


def test_normalize_custom_rejects_symbols():
    with pytest.raises(ValidationError):
        normalize_custom("my link!", RESERVED)
