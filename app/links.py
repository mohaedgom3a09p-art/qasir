import sqlite3
from datetime import datetime, timedelta, timezone

from flask import (
    Blueprint,
    current_app,
    jsonify,
    redirect,
    render_template,
    request,
)

from . import analytics
from .db import get_db
from .errors import NotFound, ValidationError
from .slugs import normalize_custom, random_slug
from .urls import host_of, validate_target

bp = Blueprint("links", __name__)


def base_url():
    return current_app.config["BASE_URL"].rstrip("/")


def short_url(slug):
    return f"{base_url()}/{slug}"


def link_payload(row):
    return {
        "slug": row["slug"],
        "short_url": short_url(row["slug"]),
        "target": row["target"],
        "title": row["title"],
        "created_at": row["created_at"],
        "expires_at": row["expires_at"],
        "active": bool(row["active"]),
        "clicks": row["clicks"],
    }


def find_link(connection, slug):
    row = connection.execute(
        "SELECT * FROM links WHERE slug = ?", (slug,)
    ).fetchone()
    if row is None:
        raise NotFound("That short link does not exist.")
    return row


def parse_expiry(payload):
    days = payload.get("expires_in_days")
    if days in (None, "", 0, "0"):
        return None
    try:
        days = int(days)
    except (TypeError, ValueError):
        raise ValidationError("Expiry must be a whole number of days.", field="expires_in_days")
    if days < 1 or days > 3650:
        raise ValidationError("Expiry runs from 1 to 3650 days.", field="expires_in_days")
    moment = datetime.now(timezone.utc).replace(microsecond=0) + timedelta(days=days)
    return moment.isoformat()


def insert_link(connection, target, custom_slug, title, expires_at):
    config = current_app.config
    attempts = 1 if custom_slug else config["SLUG_ATTEMPTS"]
    created_at = analytics.now_iso()
    for _ in range(attempts):
        slug = custom_slug or random_slug(config["SLUG_LENGTH"])
        try:
            cursor = connection.execute(
                """
                INSERT INTO links (slug, target, title, created_at, expires_at)
                VALUES (?, ?, ?, ?, ?)
                """,
                (slug, target, title, created_at, expires_at),
            )
            connection.commit()
            return connection.execute(
                "SELECT * FROM links WHERE id = ?", (cursor.lastrowid,)
            ).fetchone()
        except sqlite3.IntegrityError:
            if custom_slug:
                raise ValidationError(
                    f"'{custom_slug}' is already taken.", field="slug", status=409
                )
    raise ValidationError("Could not find a free slug. Try again.", status=503)


def read_payload():
    payload = request.get_json(silent=True)
    if isinstance(payload, dict):
        return payload
    if request.form:
        return request.form.to_dict()
    return {}


@bp.get("/")
def dashboard():
    connection = get_db()
    rows = connection.execute(
        "SELECT * FROM links ORDER BY id DESC LIMIT 60"
    ).fetchall()
    links = []
    for row in rows:
        item = link_payload(row)
        item["series"] = analytics.daily_series(connection, row["id"], days=14)
        item["peak"] = max((point["clicks"] for point in item["series"]), default=0)
        links.append(item)
    summary = connection.execute(
        """
        SELECT COUNT(*) AS total_links,
               COALESCE(SUM(clicks), 0) AS total_clicks,
               COALESCE(SUM(active), 0) AS active_links
        FROM links
        """
    ).fetchone()
    return render_template(
        "index.html",
        links=links,
        summary=summary,
        base_url=base_url(),
        slug_length=current_app.config["SLUG_LENGTH"],
    )


@bp.get("/stats/<slug>")
def stats_page(slug):
    connection = get_db()
    row = find_link(connection, slug)
    link = link_payload(row)
    link["series"] = analytics.daily_series(connection, row["id"], days=30)
    link["peak"] = max((point["clicks"] for point in link["series"]), default=0)
    link["totals"] = analytics.totals(connection, row["id"])
    link["referrers"] = analytics.breakdown(connection, row["id"], "referrer")
    link["devices"] = analytics.breakdown(connection, row["id"], "device")
    link["browsers"] = analytics.breakdown(connection, row["id"], "browser")
    link["recent"] = analytics.recent_clicks(
        connection, row["id"], current_app.config["RECENT_CLICKS"]
    )
    return render_template("stats.html", link=link)


def int_arg(name, default, minimum, maximum):
    try:
        value = int(request.args.get(name, default))
    except (TypeError, ValueError):
        return default
    return max(minimum, min(value, maximum))


@bp.get("/api/links")
def list_links():
    connection = get_db()
    limit = int_arg("limit", 60, 1, 200)
    offset = int_arg("offset", 0, 0, 1_000_000)
    rows = connection.execute(
        "SELECT * FROM links ORDER BY id DESC LIMIT ? OFFSET ?", (limit, offset)
    ).fetchall()
    return jsonify({"links": [link_payload(row) for row in rows], "count": len(rows)})


@bp.post("/api/links")
def create_link():
    limiter = current_app.extensions["qasir_limiter"]
    client = request.remote_addr or "unknown"
    if not limiter.allow(client):
        wait = limiter.retry_after(client)
        raise ValidationError(
            f"Too many links from this address. Try again in {wait} seconds.",
            status=429,
        )

    payload = read_payload()
    config = current_app.config
    target = validate_target(
        payload.get("target"),
        maximum_length=config["MAX_URL_LENGTH"],
        base_host=host_of(config["BASE_URL"]),
    )
    custom_slug = normalize_custom(
        payload.get("slug"),
        config["RESERVED_SLUGS"],
        config["CUSTOM_SLUG_MIN"],
        config["CUSTOM_SLUG_MAX"],
    )
    title = (payload.get("title") or "").strip()[:120] or host_of(target)
    expires_at = parse_expiry(payload)
    connection = get_db()
    row = insert_link(connection, target, custom_slug, title, expires_at)
    return jsonify({"link": link_payload(row)}), 201


@bp.get("/api/links/<slug>")
def get_link(slug):
    connection = get_db()
    row = find_link(connection, slug)
    return jsonify({"link": link_payload(row)})


@bp.delete("/api/links/<slug>")
def delete_link(slug):
    connection = get_db()
    row = find_link(connection, slug)
    connection.execute("DELETE FROM links WHERE id = ?", (row["id"],))
    connection.commit()
    return jsonify({"deleted": slug})


@bp.post("/api/links/<slug>/toggle")
def toggle_link(slug):
    connection = get_db()
    row = find_link(connection, slug)
    active = 0 if row["active"] else 1
    connection.execute(
        "UPDATE links SET active = ? WHERE id = ?", (active, row["id"])
    )
    connection.commit()
    refreshed = find_link(connection, slug)
    return jsonify({"link": link_payload(refreshed)})


@bp.get("/api/links/<slug>/stats")
def link_stats(slug):
    connection = get_db()
    row = find_link(connection, slug)
    payload = link_payload(row)
    payload["series"] = analytics.daily_series(connection, row["id"], days=30)
    payload["totals"] = analytics.totals(connection, row["id"])
    payload["referrers"] = analytics.breakdown(connection, row["id"], "referrer")
    payload["devices"] = analytics.breakdown(connection, row["id"], "device")
    payload["browsers"] = analytics.breakdown(connection, row["id"], "browser")
    return jsonify({"link": payload})


@bp.get("/health")
def health():
    connection = get_db()
    total = connection.execute("SELECT COUNT(*) AS total FROM links").fetchone()["total"]
    return jsonify({"status": "ok", "links": total})


@bp.get("/<slug>")
def follow(slug):
    connection = get_db()
    row = find_link(connection, slug)
    if not row["active"]:
        raise NotFound("That link has been switched off.")
    if row["expires_at"] and row["expires_at"] <= analytics.now_iso():
        raise NotFound("That link has expired.")
    analytics.record_click(
        connection,
        row["id"],
        request.referrer,
        request.headers.get("User-Agent"),
        own_host=request.host.split(":")[0],
    )
    return redirect(row["target"], code=302)
