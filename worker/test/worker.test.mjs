import assert from "node:assert/strict";
import { test } from "node:test";

import { handle } from "../src/index.js";
import { MemoryKV, Store } from "../src/store.js";

function makeEnv() {
  return { LINKS: new MemoryKV(), BASE_URL: "https://qasir.test" };
}

function context() {
  const pending = [];
  return { waitUntil: (promise) => pending.push(promise), pending };
}

async function call(env, path, options = {}, ctx = context()) {
  const request = new Request(`https://qasir.test${path}`, options);
  const response = await handle(request, env, ctx);
  return { response, ctx };
}

async function createLink(env, payload = { target: "https://example.com/a/long/path" }) {
  const { response } = await call(env, "/api/links", {
    method: "POST",
    body: JSON.stringify(payload),
    headers: { "content-type": "application/json" },
  });
  return { status: response.status, body: await response.json() };
}

test("creating a link returns 201 with a seven character slug", async () => {
  const env = makeEnv();
  const { status, body } = await createLink(env);
  assert.equal(status, 201);
  assert.equal(body.link.slug.length, 7);
  assert.equal(body.link.short_url, `https://qasir.test/${body.link.slug}`);
  assert.equal(body.link.clicks, 0);
  assert.equal(body.link.active, true);
});

test("a custom slug is kept as given, lowercased", async () => {
  const env = makeEnv();
  const { body } = await createLink(env, { target: "https://example.com", slug: "My-Docs" });
  assert.equal(body.link.slug, "my-docs");
});

test("a duplicate custom slug is rejected with 409", async () => {
  const env = makeEnv();
  await createLink(env, { target: "https://example.com", slug: "dup" });
  const { status, body } = await createLink(env, { target: "https://other.com", slug: "dup" });
  assert.equal(status, 409);
  assert.match(body.error, /taken/);
});

test("a reserved slug is rejected", async () => {
  const env = makeEnv();
  const { status, body } = await createLink(env, { target: "https://example.com", slug: "api" });
  assert.equal(status, 400);
  assert.equal(body.field, "slug");
});

test("a javascript target is rejected", async () => {
  const env = makeEnv();
  const { status, body } = await createLink(env, { target: "javascript:alert(1)" });
  assert.equal(status, 400);
  assert.equal(body.field, "target");
});

test("a self referencing link is rejected", async () => {
  const env = makeEnv();
  const { status } = await createLink(env, { target: "https://qasir.test/abc" });
  assert.equal(status, 400);
});

test("expiry days are stored as a timestamp", async () => {
  const env = makeEnv();
  const { body } = await createLink(env, { target: "https://example.com", expires_in_days: 5 });
  assert.ok(body.link.expires_at);
  assert.ok(new Date(body.link.expires_at).getTime() > Date.now());
});

test("a redirect answers 302 to the target", async () => {
  const env = makeEnv();
  const { body } = await createLink(env);
  const { response } = await call(env, `/${body.link.slug}`);
  assert.equal(response.status, 302);
  assert.equal(response.headers.get("Location"), "https://example.com/a/long/path");
});

test("a redirect records the click", async () => {
  const env = makeEnv();
  const { body } = await createLink(env);
  const ctx = context();
  await call(env, `/${body.link.slug}`, { headers: { "Referer": "https://twitter.com/x" } }, ctx);
  await Promise.all(ctx.pending);
  const stored = await new Store(env.LINKS).getLink(body.link.slug);
  assert.equal(stored.clicks, 1);
  assert.equal(Object.values(stored.days)[0], 1);
});

test("the click keeps the referrer, device and browser", async () => {
  const env = makeEnv();
  const { body } = await createLink(env);
  const ctx = context();
  await call(
    env,
    `/${body.link.slug}`,
    { headers: { Referer: "https://www.google.com/search", "User-Agent": "Mozilla/5.0 (iPhone) Version/17.0 Mobile Safari/604.1" } },
    ctx
  );
  await Promise.all(ctx.pending);
  const clicks = await new Store(env.LINKS).clicksFor(body.link.slug);
  assert.equal(clicks[0].referrer, "google.com");
  assert.equal(clicks[0].device, "Mobile");
  assert.equal(clicks[0].browser, "Safari");
});

test("an unknown slug renders a 404 page", async () => {
  const env = makeEnv();
  const { response } = await call(env, "/nothing-here");
  assert.equal(response.status, 404);
  assert.match(await response.text(), /does not exist/);
});

test("a paused link stops redirecting", async () => {
  const env = makeEnv();
  const { body } = await createLink(env);
  await call(env, `/api/links/${body.link.slug}/toggle`, { method: "POST" });
  const { response } = await call(env, `/${body.link.slug}`);
  assert.equal(response.status, 404);
});

test("an expired link stops redirecting", async () => {
  const env = makeEnv();
  const { body } = await createLink(env);
  const store = new Store(env.LINKS);
  const link = await store.getLink(body.link.slug);
  link.expires_at = "2020-01-01T00:00:00+00:00";
  await store.putLink(link);
  const { response } = await call(env, `/${body.link.slug}`);
  assert.equal(response.status, 404);
});

test("listing returns newest first", async () => {
  const env = makeEnv();
  const first = await createLink(env, { target: "https://one.example" });
  const second = await createLink(env, { target: "https://two.example" });
  const { response } = await call(env, "/api/links");
  const body = await response.json();
  assert.equal(body.count, 2);
  assert.equal(body.links[0].slug, second.body.link.slug);
  assert.equal(body.links[1].slug, first.body.link.slug);
});

test("deleting removes the link and its clicks", async () => {
  const env = makeEnv();
  const { body } = await createLink(env);
  const ctx = context();
  await call(env, `/${body.link.slug}`, {}, ctx);
  await Promise.all(ctx.pending);
  await call(env, `/api/links/${body.link.slug}`, { method: "DELETE" });
  const { response } = await call(env, `/api/links/${body.link.slug}`);
  assert.equal(response.status, 404);
  assert.equal((await new Store(env.LINKS).clicksFor(body.link.slug)).length, 0);
});

test("the stats page renders the slug", async () => {
  const env = makeEnv();
  const { body } = await createLink(env);
  const { response } = await call(env, `/stats/${body.link.slug}`);
  assert.equal(response.status, 200);
  assert.match(await response.text(), new RegExp(body.link.slug));
});

test("the dashboard lists existing links", async () => {
  const env = makeEnv();
  const { body } = await createLink(env);
  const { response } = await call(env, "/");
  const text = await response.text();
  assert.equal(response.status, 200);
  assert.ok(text.includes(body.link.slug));
});

test("the stylesheet is served with a css content type", async () => {
  const env = makeEnv();
  const { response } = await call(env, "/style.css");
  assert.equal(response.status, 200);
  assert.match(response.headers.get("Content-Type"), /text\/css/);
});

test("health reports the link count", async () => {
  const env = makeEnv();
  await createLink(env);
  const { response } = await call(env, "/health");
  const body = await response.json();
  assert.equal(body.status, "ok");
  assert.equal(body.links, 1);
});

test("a bad json body is treated as an empty one", async () => {
  const env = makeEnv();
  const { response } = await call(env, "/api/links", {
    method: "POST",
    body: "{not json",
    headers: { "content-type": "application/json" },
  });
  assert.equal(response.status, 400);
});
