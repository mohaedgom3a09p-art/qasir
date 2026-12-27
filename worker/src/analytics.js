import { hostOf } from "./urls.js";

const DEVICE_RULES = [
  ["Tablet", ["ipad", "tablet", "kindle", "silk/", "playbook"]],
  ["Mobile", ["mobi", "iphone", "ipod", "android", "blackberry", "windows phone"]],
];

const BROWSER_RULES = [
  ["Edge", ["edg/", "edgios/", "edga/"]],
  ["Opera", ["opr/", "opera"]],
  ["Samsung Internet", ["samsungbrowser"]],
  ["Firefox", ["firefox/", "fxios/"]],
  ["Chrome", ["chrome/", "crios/", "chromium/"]],
  ["Safari", ["safari/"]],
];

let lastStamp = 0;

export function nowIso() {
  let moment = Date.now();
  if (moment <= lastStamp) {
    moment = lastStamp + 1;
  }
  lastStamp = moment;
  return new Date(moment).toISOString();
}

export function detectDevice(userAgent) {
  const agent = String(userAgent || "").toLowerCase();
  for (const [label, markers] of DEVICE_RULES) {
    if (markers.some((marker) => agent.includes(marker))) return label;
  }
  return "Desktop";
}

export function detectBrowser(userAgent) {
  const agent = String(userAgent || "").toLowerCase();
  for (const [label, markers] of BROWSER_RULES) {
    if (markers.some((marker) => agent.includes(marker))) return label;
  }
  return "Other";
}

export function referrerLabel(referrer, ownHost = null) {
  const host = hostOf(referrer);
  if (!host) return "Direct";
  if (ownHost && host === ownHost.toLowerCase()) return "Direct";
  return host;
}

export function buildClick({ referrer, userAgent, ownHost }) {
  return {
    clicked_at: nowIso(),
    referrer: referrerLabel(referrer, ownHost),
    device: detectDevice(userAgent),
    browser: detectBrowser(userAgent),
  };
}

export function dayOf(isoStamp) {
  return String(isoStamp).slice(0, 10);
}

export function dailySeries(clicks, days = 30, today = new Date()) {
  const counts = new Map();
  for (const click of clicks) {
    const day = dayOf(click.clicked_at);
    counts.set(day, (counts.get(day) || 0) + 1);
  }
  const series = [];
  for (let offset = days - 1; offset >= 0; offset -= 1) {
    const moment = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate()));
    moment.setUTCDate(moment.getUTCDate() - offset);
    const key = moment.toISOString().slice(0, 10);
    series.push({ day: key, clicks: counts.get(key) || 0 });
  }
  return series;
}

export function breakdown(clicks, field, limit = 6) {
  const counts = new Map();
  for (const click of clicks) {
    const key = click[field] || "Direct";
    counts.set(key, (counts.get(key) || 0) + 1);
  }
  return [...counts.entries()]
    .map(([label, total]) => ({ label, clicks: total }))
    .sort((left, right) => right.clicks - left.clicks || left.label.localeCompare(right.label))
    .slice(0, limit);
}

export function totals(clicks) {
  const days = new Set(clicks.map((click) => dayOf(click.clicked_at)));
  const stamps = clicks.map((click) => click.clicked_at).sort();
  return {
    clicks: clicks.length,
    active_days: days.size,
    last_click: stamps.length ? stamps[stamps.length - 1] : null,
  };
}
