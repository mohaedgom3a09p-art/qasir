const ALPHABET = "0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ";
const CUSTOM = /^[a-z0-9][a-z0-9_-]*$/;

export const RESERVED = new Set([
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
  "style.css",
]);

export class ValidationError extends Error {
  constructor(message, field, status = 400) {
    super(message);
    this.message = message;
    this.field = field;
    this.status = status;
  }
}

export function encode(number) {
  if (number < 0) throw new Error("Cannot encode a negative number.");
  if (number === 0) return ALPHABET[0];
  let remaining = number;
  const digits = [];
  while (remaining > 0) {
    const rest = remaining % ALPHABET.length;
    digits.push(ALPHABET[rest]);
    remaining = Math.floor(remaining / ALPHABET.length);
  }
  return digits.reverse().join("");
}

export function randomSlug(length = 7) {
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  let slug = "";
  for (const byte of bytes) {
    slug += ALPHABET[byte % ALPHABET.length];
  }
  return slug;
}

export function normalizeCustom(raw, minimum = 3, maximum = 32) {
  if (raw === null || raw === undefined) return null;
  const candidate = String(raw).trim().toLowerCase().replace(/^-+/, "");
  if (!candidate) return null;
  if (candidate.length < minimum) {
    throw new ValidationError(`Custom slugs need at least ${minimum} characters.`, "slug");
  }
  if (candidate.length > maximum) {
    throw new ValidationError(`Custom slugs stop at ${maximum} characters.`, "slug");
  }
  if (!CUSTOM.test(candidate)) {
    throw new ValidationError("Use lowercase letters, numbers, hyphens and underscores.", "slug");
  }
  if (RESERVED.has(candidate)) {
    throw new ValidationError(`'${candidate}' is reserved by qasir.`, "slug");
  }
  return candidate;
}
