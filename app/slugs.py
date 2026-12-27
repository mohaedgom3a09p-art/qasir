import re
import secrets
import string

from .errors import ValidationError

ALPHABET = string.digits + string.ascii_lowercase + string.ascii_uppercase
CUSTOM_PATTERN = re.compile(r"^[a-z0-9][a-z0-9_-]*$")


def encode(number):
    if number < 0:
        raise ValueError("Cannot encode a negative number.")
    if number == 0:
        return ALPHABET[0]
    base = len(ALPHABET)
    digits = []
    while number:
        number, remainder = divmod(number, base)
        digits.append(ALPHABET[remainder])
    return "".join(reversed(digits))


def decode(value):
    base = len(ALPHABET)
    total = 0
    for character in value:
        index = ALPHABET.find(character)
        if index < 0:
            raise ValueError("Slug contains characters outside the alphabet.")
        total = total * base + index
    return total


def random_slug(length=7):
    return "".join(secrets.choice(ALPHABET) for _ in range(length))


def normalize_custom(raw, reserved, minimum=3, maximum=32):
    if raw is None:
        return None
    candidate = raw.strip().lower().lstrip("-")
    if not candidate:
        return None
    if len(candidate) < minimum:
        raise ValidationError(
            f"Custom slugs need at least {minimum} characters.", field="slug"
        )
    if len(candidate) > maximum:
        raise ValidationError(
            f"Custom slugs stop at {maximum} characters.", field="slug"
        )
    if not CUSTOM_PATTERN.match(candidate):
        raise ValidationError(
            "Use lowercase letters, numbers, hyphens and underscores.", field="slug"
        )
    if candidate in reserved:
        raise ValidationError(f"'{candidate}' is reserved by qasir.", field="slug")
    return candidate
