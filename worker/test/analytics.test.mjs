import assert from "node:assert/strict";
import { test } from "node:test";

import {
  breakdown,
  dailySeries,
  detectBrowser,
  detectDevice,
  dayOf,
  referrerLabel,
  totals,
} from "../src/analytics.js";
import { encode, normalizeCustom, randomSlug, RESERVED } from "../src/slugs.js";
import { hostOf, validateTarget } from "../src/urls.js";

test("detectDevice finds phones and tablets", () => {
  assert.equal(detectDevice("Mozilla/5.0 (Android 14; Mobile)"), "Mobile");
  assert.equal(detectDevice("Mozilla/5.0 (iPad; CPU OS 17_0)"), "Tablet");
  assert.equal(detectDevice("Mozilla/5.0 (Macintosh; Intel Mac OS X)"), "Desktop");
});

test("detectBrowser prefers edge over chrome", () => {
  assert.equal(detectBrowser("Chrome/120 Safari/537.36 Edg/120"), "Edge");
  assert.equal(detectBrowser("Chrome/120 Safari/537.36"), "Chrome");
  assert.equal(detectBrowser("curl/8.4.0"), "Other");
});

test("referrerLabel strips www and treats own host as direct", () => {
  assert.equal(referrerLabel("https://www.google.com/search"), "google.com");
  assert.equal(referrerLabel(""), "Direct");
  assert.equal(referrerLabel("https://qasir.test/x", "qasir.test"), "Direct");
});

test("dailySeries fills empty days", () => {
  const today = new Date("2026-12-27T12:00:00Z");
  const series = dailySeries([{ clicked_at: "2026-12-27T10:00:00+00:00" }], 3, today);
  assert.deepEqual(series.map((point) => point.day), ["2026-12-25", "2026-12-26", "2026-12-27"]);
  assert.equal(series[2].clicks, 1);
  assert.equal(series[0].clicks, 0);
});

test("breakdown sorts by volume and limits", () => {
  const clicks = [
    { referrer: "a.com" },
    { referrer: "a.com" },
    { referrer: "b.com" },
  ];
  const top = breakdown(clicks, "referrer", 1);
  assert.equal(top.length, 1);
  assert.equal(top[0].label, "a.com");
  assert.equal(top[0].clicks, 2);
});

test("totals counts distinct days and the last click", () => {
  const summary = totals([
    { clicked_at: "2026-12-26T10:00:00+00:00" },
    { clicked_at: "2026-12-27T10:00:00+00:00" },
    { clicked_at: "2026-12-27T11:00:00+00:00" },
  ]);
  assert.equal(summary.clicks, 3);
  assert.equal(summary.active_days, 2);
  assert.equal(summary.last_click, "2026-12-27T11:00:00+00:00");
});

test("dayOf keeps the date part", () => {
  assert.equal(dayOf("2026-12-27T10:00:00+00:00"), "2026-12-27");
});

test("encode produces base62 for small numbers", () => {
  assert.equal(encode(0), "0");
  assert.equal(encode(61), "Z");
  assert.equal(encode(62), "10");
});

test("randomSlug has the requested length", () => {
  assert.equal(randomSlug(9).length, 9);
});

test("normalizeCustom rejects reserved words and symbols", () => {
  assert.throws(() => normalizeCustom("api"), /reserved/);
  assert.throws(() => normalizeCustom("a b"), /lowercase/);
  assert.throws(() => normalizeCustom("ab"), /at least/);
  assert.equal(normalizeCustom("  Notes  "), "notes");
  assert.equal(normalizeCustom(""), null);
});

test("every reserved word is lowercase", () => {
  for (const word of RESERVED) {
    assert.equal(word, word.toLowerCase());
  }
});

test("validateTarget accepts https and rejects the rest", () => {
  assert.equal(validateTarget("https://example.com/a"), "https://example.com/a");
  assert.throws(() => validateTarget("javascript:alert(1)"), /http and https/);
  assert.throws(() => validateTarget(""), /Paste a URL/);
  assert.throws(() => validateTarget("https://example.com/a b"), /spaces/);
  assert.throws(() => validateTarget("https://qasir.test/x", 2048, "qasir.test"), /points at qasir/);
});

test("hostOf strips www", () => {
  assert.equal(hostOf("https://www.example.com/x"), "example.com");
  assert.equal(hostOf("nonsense"), null);
});
