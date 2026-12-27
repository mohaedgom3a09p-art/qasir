const LINK_PREFIX = "link:";
const CLICK_PREFIX = "click:";

function suffix() {
  return Math.random().toString(36).slice(2, 10);
}

export class Store {
  constructor(kv) {
    this.kv = kv;
  }

  async getLink(slug) {
    const raw = await this.kv.get(`${LINK_PREFIX}${slug}`);
    return raw ? JSON.parse(raw) : null;
  }

  async putLink(link) {
    await this.kv.put(`${LINK_PREFIX}${link.slug}`, JSON.stringify(link));
    return link;
  }

  async deleteLink(slug) {
    await this.kv.delete(`${LINK_PREFIX}${slug}`);
  }

  async listLinks(limit = 60) {
    const keys = [];
    let cursor = undefined;
    do {
      const page = await this.kv.list({ prefix: LINK_PREFIX, cursor });
      keys.push(...page.keys.map((key) => key.name));
      cursor = page.list_complete ? undefined : page.cursor;
    } while (cursor && keys.length < 500);
    const links = await Promise.all(
      keys.map((name) => this.getLink(name.slice(LINK_PREFIX.length)))
    );
    return links
      .filter(Boolean)
      .sort((left, right) => String(right.created_at).localeCompare(String(left.created_at)))
      .slice(0, limit);
  }

  async recordClick(slug, click) {
    const key = `${CLICK_PREFIX}${slug}:${click.clicked_at}:${suffix()}`;
    await this.kv.put(key, JSON.stringify(click));
  }

  async clicksFor(slug, cap = 2000) {
    const prefix = `${CLICK_PREFIX}${slug}:`;
    const keys = [];
    let cursor = undefined;
    do {
      const page = await this.kv.list({ prefix, cursor });
      keys.push(...page.keys.map((key) => key.name));
      cursor = page.list_complete ? undefined : page.cursor;
    } while (cursor && keys.length < cap);
    const values = await Promise.all(keys.map((name) => this.kv.get(name)));
    return values.filter(Boolean).map((raw) => JSON.parse(raw));
  }

  async bumpLink(slug, day) {
    const link = await this.getLink(slug);
    if (!link) return null;
    link.clicks = (link.clicks || 0) + 1;
    link.days = link.days || {};
    link.days[day] = (link.days[day] || 0) + 1;
    return this.putLink(link);
  }

  async clearClicks(slug) {
    const prefix = `${CLICK_PREFIX}${slug}:`;
    let cursor = undefined;
    do {
      const page = await this.kv.list({ prefix, cursor });
      await Promise.all(page.keys.map((key) => this.kv.delete(key.name)));
      cursor = page.list_complete ? undefined : page.cursor;
    } while (cursor);
  }
}

export class MemoryKV {
  constructor() {
    this.values = new Map();
  }

  async get(key) {
    return this.values.has(key) ? this.values.get(key) : null;
  }

  async put(key, value) {
    this.values.set(key, value);
  }

  async delete(key) {
    this.values.delete(key);
  }

  async list({ prefix = "", cursor } = {}) {
    const names = [...this.values.keys()].filter((name) => name.startsWith(prefix)).sort();
    const start = cursor ? Number(cursor) : 0;
    const pageSize = 1000;
    const slice = names.slice(start, start + pageSize);
    const complete = start + pageSize >= names.length;
    return {
      keys: slice.map((name) => ({ name })),
      list_complete: complete,
      cursor: complete ? undefined : String(start + pageSize),
    };
  }
}
