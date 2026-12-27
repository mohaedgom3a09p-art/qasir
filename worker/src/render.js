import { STYLES } from "./styles.js";
import { dailySeries, breakdown, totals } from "./analytics.js";

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function layout(title, body) {
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(title)}</title>
<link rel="stylesheet" href="/style.css">
<link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'%3E%3Crect width='64' height='64' rx='16' fill='%2308090d'/%3E%3Ctext x='32' y='45' font-family='monospace' font-size='38' font-weight='bold' fill='%236ee7b7' text-anchor='middle'%3Eq%3C/text%3E%3C/svg%3E">
</head>
<body>
${body}
<div class="toast" id="toast"></div>
<script>${CLIENT_SCRIPT}</script>
</body>
</html>`;
}

const CLIENT_SCRIPT = `
const toast = document.getElementById("toast");
function announce(message) {
  if (!toast) return;
  toast.textContent = message;
  toast.classList.add("show");
  window.clearTimeout(announce.timer);
  announce.timer = window.setTimeout(() => toast.classList.remove("show"), 2200);
}
async function copyText(value) {
  try {
    await navigator.clipboard.writeText(value);
    announce("Copied " + value);
  } catch (error) {
    announce("Copy failed, select the link manually.");
  }
}
document.addEventListener("click", async (event) => {
  const copyButton = event.target.closest("[data-copy]");
  if (copyButton) {
    event.preventDefault();
    await copyText(copyButton.dataset.copy);
    return;
  }
  const deleteButton = event.target.closest("[data-delete]");
  if (deleteButton) {
    event.preventDefault();
    const response = await fetch("/api/links/" + deleteButton.dataset.delete, { method: "DELETE" });
    if (response.ok) {
      announce("Deleted");
      window.setTimeout(() => window.location.reload(), 400);
    } else {
      announce("Could not delete that link.");
    }
    return;
  }
  const toggleButton = event.target.closest("[data-toggle]");
  if (toggleButton) {
    event.preventDefault();
    const response = await fetch("/api/links/" + toggleButton.dataset.toggle + "/toggle", { method: "POST" });
    if (response.ok) {
      const body = await response.json();
      announce(body.link.active ? "Link is live again" : "Link paused");
      window.setTimeout(() => window.location.reload(), 400);
    } else {
      announce("Could not change that link.");
    }
  }
});
const form = document.getElementById("createForm");
if (form) {
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const slot = document.getElementById("errorSlot");
    const button = document.getElementById("submitBtn");
    slot.textContent = "";
    button.disabled = true;
    button.textContent = "Working";
    try {
      const response = await fetch("/api/links", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          target: document.getElementById("target").value,
          slug: document.getElementById("slug").value,
          expires_in_days: document.getElementById("expires").value,
        }),
      });
      const body = await response.json();
      if (!response.ok) {
        slot.textContent = body.error || "Something went wrong.";
        return;
      }
      await copyText(body.link.short_url);
      window.setTimeout(() => window.location.reload(), 500);
    } catch (error) {
      slot.textContent = "Could not reach the server.";
    } finally {
      button.disabled = false;
      button.textContent = "Shorten";
    }
  });
}
`;

function sparkline(link, days = 14) {
  const series = dailySeries(
    Object.entries(link.days || {}).map(([day, count]) => ({
      clicked_at: `${day}T00:00:00+00:00`,
      count,
    })),
    days
  );
  const peak = Math.max(...series.map((point) => point.clicks), 0);
  const bars = series
    .map((point) => {
      const height = peak ? Math.max(4, Math.round((point.clicks / peak) * 100)) : 4;
      const hot = point.clicks > 0 ? "hot" : "";
      return `<i class="${hot}" style="height: ${height}%"></i>`;
    })
    .join("");
  return `<div class="spark">${bars}</div><div class="spark-label">${days} days</div>`;
}

export function dashboard(links, summary, baseUrl, slugLength) {
  const rows = links
    .map(
      (link) => `
    <article class="link-row ${link.active ? "" : "off"}">
      <div class="link-main">
        <div class="link-title">
          <a class="slug" href="/${escapeHtml(link.slug)}" target="_blank" rel="noopener">${escapeHtml(baseUrl)}/${escapeHtml(link.slug)}</a>
          ${link.active ? "" : '<span class="badge paused">paused</span>'}
          ${link.expires_at ? `<span class="badge">expires ${escapeHtml(String(link.expires_at).slice(0, 10))}</span>` : ""}
        </div>
        <a class="target" href="${escapeHtml(link.target)}" target="_blank" rel="noopener">${escapeHtml(link.target)}</a>
        <div class="meta">
          <span>${link.clicks || 0} clicks</span>
          <span>added ${escapeHtml(String(link.created_at).slice(0, 10))}</span>
        </div>
        <div class="actions">
          <button class="ghost" data-copy="${escapeHtml(baseUrl)}/${escapeHtml(link.slug)}">Copy</button>
          <a class="ghost" href="/stats/${escapeHtml(link.slug)}">Stats</a>
          <button class="ghost" data-toggle="${escapeHtml(link.slug)}">${link.active ? "Pause" : "Resume"}</button>
          <button class="ghost danger" data-delete="${escapeHtml(link.slug)}">Delete</button>
        </div>
      </div>
      <div>${sparkline(link)}</div>
    </article>`
    )
    .join("");

  const body = `
<div class="shell">
  <header class="top">
    <div class="brand">
      <div class="mark">q</div>
      <div>
        <h1>qasir</h1>
        <p>short links, honest numbers</p>
      </div>
    </div>
    <div class="pill">${summary.total_links} links · ${summary.total_clicks} clicks</div>
  </header>

  <section class="card create">
    <form id="createForm" autocomplete="off">
      <div class="field">
        <input id="target" name="target" type="text" placeholder="Paste a long URL" required>
      </div>
      <button class="primary" id="submitBtn" type="submit">Shorten</button>
      <div class="advanced">
        <input id="slug" name="slug" type="text" placeholder="Custom slug, optional">
        <input id="expires" name="expires_in_days" type="number" min="1" max="3650" placeholder="Expires in days, optional">
      </div>
    </form>
    <p class="hint">${slugLength} characters by default. Custom slugs take lowercase letters, numbers, hyphens and underscores.</p>
    <div class="error-slot" id="errorSlot"></div>
  </section>

  <div class="summary">
    <div class="stat"><span>Links</span><strong>${summary.total_links}</strong></div>
    <div class="stat"><span>Live</span><strong>${summary.active_links}</strong></div>
    <div class="stat"><span>Clicks</span><strong>${summary.total_clicks}</strong></div>
  </div>

  <div class="section-head">
    <h2>Your links</h2>
    <span class="pill">${escapeHtml(baseUrl)}</span>
  </div>

  ${links.length ? rows : '<div class="empty">No links yet. Paste one above and it lands here with its own click counter.</div>'}

  <footer>qasir · Cloudflare Workers and KV · no third parties watching your traffic</footer>
</div>`;
  return layout("qasir · short links with honest numbers", body);
}

export function statsPage(link, clicks, baseUrl) {
  const series = dailySeries(clicks, 30);
  const peak = Math.max(...series.map((point) => point.clicks), 0);
  const chart = link.clicks
    ? `<div class="chart">${series
        .map((point) => {
          const height = peak ? Math.max(3, Math.round((point.clicks / peak) * 100)) : 3;
          return `<i style="height: ${height}%" title="${point.day} · ${point.clicks}"></i>`;
        })
        .join("")}</div>`
    : '<div class="chart-empty">No clicks recorded yet.</div>';

  const block = (title, rows) => `
    <div class="breakdown">
      <h3>${title}</h3>
      ${
        rows.length
          ? rows
              .map(
                (row) => `
        <div class="bar-row">
          <div class="label"><b style="width: ${Math.round((row.clicks / rows[0].clicks) * 100)}%"></b><span>${escapeHtml(row.label)}</span></div>
          <div class="value">${row.clicks}</div>
        </div>`
              )
              .join("")
          : '<div class="bar-row"><div class="label"><span>Nothing yet</span></div><div class="value">0</div></div>'
      }
    </div>`;

  const summary = totals(clicks);
  const recent = [...clicks]
    .sort((left, right) => String(right.clicked_at).localeCompare(String(left.clicked_at)))
    .slice(0, 25)
    .map(
      (click) => `<tr><td>${escapeHtml(String(click.clicked_at).slice(0, 16).replace("T", " "))}</td><td>${escapeHtml(click.referrer)}</td><td>${escapeHtml(click.device)}</td><td>${escapeHtml(click.browser)}</td></tr>`
    )
    .join("");

  const body = `
<div class="shell">
  <a class="back" href="/">← all links</a>
  <div class="headline">
    <h1>${escapeHtml(baseUrl)}/${escapeHtml(link.slug)}</h1>
    <p>${escapeHtml(link.target)}</p>
    <div class="actions" style="margin-top:14px">
      <button class="ghost" data-copy="${escapeHtml(baseUrl)}/${escapeHtml(link.slug)}">Copy short link</button>
      <a class="ghost" href="${escapeHtml(link.target)}" target="_blank" rel="noopener">Open target</a>
    </div>
  </div>
  <div class="summary">
    <div class="stat"><span>Clicks</span><strong>${summary.clicks}</strong></div>
    <div class="stat"><span>Active days</span><strong>${summary.active_days}</strong></div>
    <div class="stat"><span>Last click</span><strong style="font-size:16px">${summary.last_click ? escapeHtml(String(summary.last_click).slice(0, 16).replace("T", " ")) : "—"}</strong></div>
  </div>
  <div class="grid-2">
    <section class="card">
      <div class="section-head"><h2>Last 30 days</h2><span class="pill">${link.clicks || 0} total</span></div>
      ${chart}
    </section>
    <section class="card">
      ${block("Top referrers", breakdown(clicks, "referrer"))}
      ${block("Devices", breakdown(clicks, "device"))}
      ${block("Browsers", breakdown(clicks, "browser"))}
    </section>
  </div>
  <section class="card">
    <div class="section-head"><h2>Recent clicks</h2></div>
    ${
      recent
        ? `<table><thead><tr><th>When</th><th>Referrer</th><th>Device</th><th>Browser</th></tr></thead><tbody>${recent}</tbody></table>`
        : '<div class="empty">Clicks show up here the moment someone follows the link.</div>'
    }
  </section>
  <footer>qasir · Cloudflare Workers and KV</footer>
</div>`;
  return layout(`${link.slug} · qasir stats`, body);
}

export function errorPage(code, message) {
  const body = `
<div class="shell">
  <div class="error-page">
    <div class="code">${code}</div>
    <p>${escapeHtml(message)}</p>
    <a class="ghost" href="/">Back to qasir</a>
  </div>
</div>`;
  return layout(`${code} · qasir`, body);
}
