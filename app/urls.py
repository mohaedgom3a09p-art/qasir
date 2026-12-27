from urllib.parse import urlsplit

from .errors import ValidationError

ALLOWED_SCHEMES = frozenset({"http", "https"})


def validate_target(raw, maximum_length=2048, base_host=None):
    if not isinstance(raw, str):
        raise ValidationError("Send the URL as text.", field="target")
    value = raw.strip()
    if not value:
        raise ValidationError("Paste a URL to shorten.", field="target")
    if len(value) > maximum_length:
        raise ValidationError(
            f"URLs stop at {maximum_length} characters.", field="target"
        )
    if any(character.isspace() for character in value):
        raise ValidationError("Remove the spaces from the URL.", field="target")
    parts = urlsplit(value)
    if parts.scheme.lower() not in ALLOWED_SCHEMES:
        raise ValidationError("Only http and https links work here.", field="target")
    if not parts.netloc:
        raise ValidationError("That URL has no domain.", field="target")
    host = parts.netloc.rsplit("@", 1)[-1].split(":")[0].lower()
    if "." not in host and host != "localhost":
        raise ValidationError("That domain looks incomplete.", field="target")
    if base_host and host == base_host.lower():
        raise ValidationError("That link already points at qasir.", field="target")
    return value


def host_of(url):
    if not url:
        return None
    host = urlsplit(url).netloc.lower()
    if host.startswith("www."):
        host = host[4:]
    return host or None
