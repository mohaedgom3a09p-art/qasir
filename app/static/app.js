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
    const slug = deleteButton.dataset.delete;
    const response = await fetch("/api/links/" + slug, { method: "DELETE" });
    if (response.ok) {
      announce("Deleted " + slug);
      window.setTimeout(() => window.location.reload(), 400);
    } else {
      announce("Could not delete that link.");
    }
    return;
  }

  const toggleButton = event.target.closest("[data-toggle]");
  if (toggleButton) {
    event.preventDefault();
    const slug = toggleButton.dataset.toggle;
    const response = await fetch("/api/links/" + slug + "/toggle", { method: "POST" });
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

    const payload = {
      target: document.getElementById("target").value,
      slug: document.getElementById("slug").value,
      expires_in_days: document.getElementById("expires").value,
    };

    try {
      const response = await fetch("/api/links", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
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
