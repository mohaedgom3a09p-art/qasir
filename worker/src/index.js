import { buildClick, dayOf, nowIso } from "./analytics.js";
import { dashboard, errorPage, statsPage } from "./render.js";
import { normalizeCustom, randomSlug, ValidationError } from "./slugs.js";
import { Store } from "./store.js";
import { STYLES } from "./styles.js";
import { hostOf, validateTarget } from "./urls.js";

const SLUG_LENGTH = 7;
const MAX_URL_LENGTH = 2048;
const SLUG_ATTEMPTS = 6;

function json(payload, status = 200) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8" },
  });
}

function html(body, status = 200) {
  return new Response(body, {
    status,
    headers: { "Content-Type": "text/html; charset=utf-8" },
  });
}

function baseUrl(request, env) {
  if (env.BASE_URL) return env.BASE_URL.replace(/\/$/, "");
  const url = new URL(request.url);
  return `${url.protocol}//${url.host}`;
}

function shortUrl(request, env, slug) {
  return `${baseUrl(request, env)}/${slug}`;
}

function linkPayload(link, request, env) {
  return {
    slug: link.slug,
    short_url: shortUrl(request, env, link.slug),
    target: link.target,
    title: link.title,
    created_at: link.created_at,
    expires_at: link.expires_at,
    active: Boolean(link.active),
    clicks: link.clicks || 0,
  };
}

function parseExpiry(payload) {
  const days = payload.expires_in_days;
  if (days === undefined || days === null || days === "" || Number(days) === 0) return null;
  const value = Number(days);
  if (!Number.isFinite(value) || value < 1 || value > 3650) {
    throw new ValidationError("Expiry runs from 1 to 3650 days.", "expires_in_days");
  }
  return new Date(Date.now() + value * 86400000).toISOString();
}

async function createLink(request, env, store) {
  const payload = await request.json().catch(() => ({}));
  const target = validateTarget(payload.target, MAX_URL_LENGTH, hostOf(baseUrl(request, env)));
  const custom = normalizeCustom(payload.slug);
  const expiresAt = parseExpiry(payload);
  const title = String(payload.title || "").trim().slice(0, 120) || hostOf(target) || "";

  for (let attempt = 0; attempt < (custom ? 1 : SLUG_ATTEMPTS); attempt += 1) {
    const slug = custom || randomSlug(SLUG_LENGTH);
    const existing = await store.getLink(slug);
    if (existing) {
      if (custom) throw new ValidationError(`'${custom}' is already taken.`, "slug", 409);
      continue;
    }
    const link = {
      slug,
      target,
      title,
      created_at: nowIso(),
      expires_at: expiresAt,
      active: true,
      clicks: 0,
      days: {},
    };
    await store.putLink(link);
    return link;
  }
  throw new ValidationError("Could not find a free slug. Try again.", null, 503);
}

async function handleApi(request, env, store, parts, method) {
  if (parts.length === 2 && method === "GET") {
    const links = await store.listLinks(200);
    return json({
      links: links.map((link) => linkPayload(link, request, env)),
      count: links.length,
    });
  }
  if (parts.length === 2 && method === "POST") {
    const link = await createLink(request, env, store);
    return json({ link: linkPayload(link, request, env) }, 201);
  }
  if (parts.length === 3) {
    const slug = parts[2];
    const link = await store.getLink(slug);
    if (!link) return json({ error: "That short link does not exist." }, 404);
    if (method === "GET") {
      return json({ link: linkPayload(link, request, env) });
    }
    if (method === "DELETE") {
      await store.deleteLink(slug);
      await store.clearClicks(slug);
      return json({ deleted: slug });
    }
  }
  if (parts.length === 4 && parts[3] === "toggle" && method === "POST") {
    const link = await store.getLink(parts[2]);
    if (!link) return json({ error: "That short link does not exist." }, 404);
    link.active = !link.active;
    await store.putLink(link);
    return json({ link: linkPayload(link, request, env) });
  }
  if (parts.length === 4 && parts[3] === "stats" && method === "GET") {
    const link = await store.getLink(parts[2]);
    if (!link) return json({ error: "That short link does not exist." }, 404);
    const clicks = await store.clicksFor(parts[2]);
    const payload = linkPayload(link, request, env);
    payload.clicks_detail = clicks.length;
    return json({ link: payload });
  }
  return json({ error: "Not found." }, 404);
}

export async function handle(request, env, ctx) {
  const url = new URL(request.url);
  const parts = url.pathname.split("/").filter(Boolean);
  const method = request.method;
  const store = new Store(env.LINKS);
  const waitUntil = ctx && ctx.waitUntil ? ctx.waitUntil.bind(ctx) : () => {};

  try {
    if (url.pathname === "/style.css") {
      return new Response(STYLES, {
        headers: { "Content-Type": "text/css; charset=utf-8", "Cache-Control": "public, max-age=3600" },
      });
    }

    if (url.pathname === "/health") {
      return json({ status: "ok", links: (await store.listLinks(200)).length });
    }

    if (parts[0] === "api") {
      return await handleApi(request, env, store, parts, method);
    }

    if (url.pathname === "/" && method === "GET") {
      const links = await store.listLinks(60);
      const summary = {
        total_links: links.length,
        active_links: links.filter((link) => link.active).length,
        total_clicks: links.reduce((sum, link) => sum + (link.clicks || 0), 0),
      };
      return html(dashboard(links, summary, baseUrl(request, env), SLUG_LENGTH));
    }

    if (parts[0] === "stats" && parts.length === 2 && method === "GET") {
      const link = await store.getLink(parts[1]);
      if (!link) return html(errorPage(404, "That short link does not exist."), 404);
      const clicks = await store.clicksFor(parts[1]);
      return html(statsPage(link, clicks, baseUrl(request, env)));
    }

    if (parts.length === 1 && method === "GET") {
      const link = await store.getLink(parts[0]);
      if (!link) return html(errorPage(404, "That short link does not exist."), 404);
      if (!link.active) return html(errorPage(404, "That link has been switched off."), 404);
      if (link.expires_at && link.expires_at <= nowIso()) {
        return html(errorPage(404, "That link has expired."), 404);
      }
      const click = buildClick({
        referrer: request.headers.get("Referer"),
        userAgent: request.headers.get("User-Agent"),
        ownHost: url.hostname,
      });
      waitUntil(
        store
          .recordClick(link.slug, click)
          .then(() => store.bumpLink(link.slug, dayOf(click.clicked_at)))
      );
      return new Response(null, { status: 302, headers: { Location: link.target } });
    }

    return html(errorPage(404, "Nothing lives at this address."), 404);
  } catch (error) {
    if (error instanceof ValidationError) {
      if (parts[0] === "api") {
        return json({ error: error.message, field: error.field }, error.status);
      }
      return html(errorPage(error.status, error.message), error.status);
    }
    return json({ error: "Something broke on our side." }, 500);
  }
}

export default {
  async fetch(request, env, ctx) {
    return handle(request, env, ctx);
  },
};

