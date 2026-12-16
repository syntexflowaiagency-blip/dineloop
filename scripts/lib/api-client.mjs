/**
 * Minimal cookie-aware HTTP client for the live/HTTP API checks.
 * No dependencies: Node 20+ fetch already parses responses; set-cookie uses
 * `getSetCookie()`.
 */
export class ApiClient {
  constructor(baseUrl) {
    this.base = String(baseUrl).replace(/\/$/, '');
    this.cookies = new Map();
  }

  cookieHeader() {
    return [...this.cookies.entries()].map(([name, value]) => `${name}=${value}`).join('; ');
  }

  snapshotCookies() {
    return new Map(this.cookies);
  }

  restoreCookies(snapshot) {
    this.cookies = new Map(snapshot);
  }

  storeCookies(response) {
    const rawCookies = typeof response.headers.getSetCookie === 'function'
      ? response.headers.getSetCookie()
      : [];
    for (const raw of rawCookies) {
      const pair = raw.split(';')[0] ?? '';
      const index = pair.indexOf('=');
      if (index <= 0) continue;
      const name = pair.slice(0, index).trim();
      const value = pair.slice(index + 1).trim();
      if (!name) continue;
      if (/max-age=0/i.test(raw) || value === '') this.cookies.delete(name);
      else this.cookies.set(name, value);
    }
  }

  async request(pathname, { method = 'GET', body, headers = {}, cookie } = {}) {
    const finalHeaders = { ...headers };
    if (body !== undefined) finalHeaders['Content-Type'] = 'application/json';
    const cookieValue = cookie ?? this.cookieHeader();
    if (cookieValue) finalHeaders.Cookie = cookieValue;
    const response = await fetch(`${this.base}${pathname}`, {
      method,
      headers: finalHeaders,
      body: body === undefined ? undefined : JSON.stringify(body),
      redirect: 'manual',
    });
    this.storeCookies(response);
    const text = await response.text();
    let json = null;
    try {
      json = text ? JSON.parse(text) : null;
    } catch {
      json = null;
    }
    return { status: response.status, ok: response.ok, json, text, headers: response.headers };
  }

  get(pathname, options = {}) {
    return this.request(pathname, { ...options, method: 'GET' });
  }

  post(pathname, body, options = {}) {
    return this.request(pathname, { ...options, method: 'POST', body });
  }

  login(email, password) {
    return this.post('/api/auth/login', { username: email, password });
  }

  logout() {
    return this.post('/api/auth/logout', {});
  }

  state(query = '') {
    return this.get(`/api/state${query}`);
  }

  mutate(mutation, options = {}) {
    return this.post('/api/mutations', mutation, options);
  }
}

export function sleep(milliseconds) {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

export async function waitForHealth(baseUrl, { attempts = 90, delay = 1000 } = {}) {
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      const response = await fetch(`${baseUrl.replace(/\/$/, '')}/api/health`);
      if (response.ok) {
        const body = await response.json();
        if (body?.ok) return body;
      }
    } catch {
      // Server still starting.
    }
    if (attempt < attempts) await sleep(delay);
  }
  throw new Error(`Server at ${baseUrl} did not become healthy.`);
}
