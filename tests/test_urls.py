import pytest

from app.errors import ValidationError
from app.urls import host_of, validate_target


def test_accepts_https_url():
    assert validate_target("https://example.com/page") == "https://example.com/page"


def test_trims_surrounding_whitespace():
    assert validate_target("  https://example.com  ") == "https://example.com"


@pytest.mark.parametrize(
    "value",
    ["", "   ", "javascript:alert(1)", "data:text/html,hi", "file:///etc/passwd", "example.com"],
)
def test_rejects_bad_targets(value):
    with pytest.raises(ValidationError):
        validate_target(value)


def test_rejects_embedded_spaces():
    with pytest.raises(ValidationError):
        validate_target("https://example.com/a b")


def test_rejects_overlong_urls():
    with pytest.raises(ValidationError):
        validate_target("https://example.com/" + "a" * 2100)


def test_rejects_self_reference():
    with pytest.raises(ValidationError):
        validate_target("https://qasir.test/abc", base_host="qasir.test")


def test_rejects_non_string():
    with pytest.raises(ValidationError):
        validate_target(42)


def test_host_of_strips_www_and_port_less():
    assert host_of("https://www.example.com/x") == "example.com"
    assert host_of("https://sub.example.com") == "sub.example.com"
    assert host_of("") is None
