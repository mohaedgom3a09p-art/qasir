import os


class Config:
    DATABASE = os.environ.get("QASIR_DATABASE", "qasir.db")
    BASE_URL = os.environ.get("QASIR_BASE_URL", "http://localhost:5000")
    SECRET_KEY = os.environ.get("QASIR_SECRET_KEY", "qasir-development-key")
    CREATE_LIMIT = int(os.environ.get("QASIR_CREATE_LIMIT", "60"))
    CREATE_WINDOW = int(os.environ.get("QASIR_CREATE_WINDOW", "3600"))
    SLUG_LENGTH = int(os.environ.get("QASIR_SLUG_LENGTH", "7"))
    SLUG_ATTEMPTS = 6
    MAX_URL_LENGTH = 2048
    CUSTOM_SLUG_MIN = 3
    CUSTOM_SLUG_MAX = 32
    RECENT_CLICKS = 25
    RESERVED_SLUGS = frozenset(
        {
            "api",
            "app",
            "static",
            "stats",
            "health",
            "new",
            "admin",
            "login",
            "logout",
            "signup",
            "settings",
            "about",
            "docs",
            "favicon.ico",
            "robots.txt",
            "sitemap.xml",
        }
    )
