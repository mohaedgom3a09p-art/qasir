import { ValidationError } from "./slugs.js";

const ALLOWED_SCHEMES = new Set(["http:", "https:"]);

export function validateTarget(raw, maximumLength = 2048, baseHost = null) {
  if (typeof raw !== "string") {
    throw new ValidationError("Send the URL as text.", "target");
  }
  const value = raw.trim();
  if (!value) {
    throw new ValidationError("Paste a URL to shorten.", "target");
  }
  if (value.length > maximumLength) {
    throw new ValidationError(`URLs stop at ${maximumLength} characters.`, "target");
  }
  if (/\s/.test(value)) {
    throw new ValidationError("Remove the spaces from the URL.", "target");
  }
  let parsed;
  try {
    parsed = new URL(value);
  } catch (error) {
    throw new ValidationError("That does not look like a URL.", "target");
  }
  if (!ALLOWED_SCHEMES.has(parsed.protocol)) {
    throw new ValidationError("Only http and https links work here.", "target");
  }
  if (!parsed.hostname) {
    throw new ValidationError("That URL has no domain.", "target");
  }
  if (!parsed.hostname.includes(".") && parsed.hostname !== "localhost") {
    throw new ValidationError("That domain looks incomplete.", "target");
  }
  if (baseHost && parsed.hostname.toLowerCase() === baseHost.toLowerCase()) {
    throw new ValidationError("That link already points at qasir.", "target");
  }
  return value;
}

export function hostOf(value) {
  if (!value) return null;
  try {
    const host = new URL(value).hostname.toLowerCase();
    return host.startsWith("www.") ? host.slice(4) : host;
  } catch (error) {
    return null;
  }
}
