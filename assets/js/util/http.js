/**
 * Minimal JSON fetch helpers with timeouts and typed errors.
 * Every outbound call goes through here so the UI can render one consistent
 * error shape regardless of which chain failed.
 */

export class HttpError extends Error {
  constructor(status, url, body = '') {
    super(`${status} from ${url}${body ? `: ${body.slice(0, 160)}` : ''}`);
    this.name = 'HttpError';
    this.status = status;
    this.url = url;
  }
}

async function request(url, init, timeout) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeout);
  try {
    const res = await fetch(url, { ...init, signal: controller.signal });
    if (!res.ok) throw new HttpError(res.status, url, await res.text().catch(() => ''));
    return res;
  } finally {
    clearTimeout(timer);
  }
}

export async function getJson(url, { timeout = 15000 } = {}) {
  const res = await request(url, { headers: { accept: 'application/json' } }, timeout);
  return res.json();
}

export async function postJson(url, body, { timeout = 15000 } = {}) {
  const res = await request(
    url,
    {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify(body),
    },
    timeout,
  );
  return res.json();
}

/** JSON-RPC 2.0 single call. Throws on transport or protocol errors. */
export async function rpc(url, method, params, options) {
  const payload = await postJson(url, { jsonrpc: '2.0', id: 1, method, params }, options);
  if (payload.error) {
    throw new Error(`${method}: ${payload.error.message || JSON.stringify(payload.error)}`);
  }
  return payload.result;
}
