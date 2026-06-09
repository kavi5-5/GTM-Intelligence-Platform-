/**
 * Proxies API calls to the GTM backend (bypasses page CORS).
 */
const DEFAULT_API = 'http://localhost:5000/api';

async function getApiBase() {
  const { apiBase } = await chrome.storage.sync.get({ apiBase: DEFAULT_API });
  return (apiBase || DEFAULT_API).replace(/\/$/, '');
}

async function apiRequest(method, path, body) {
  const base = await getApiBase();
  const url = `${base}${path.startsWith('/') ? path : `/${path}`}`;
  const opts = {
    method,
    headers: { 'Content-Type': 'application/json' },
  };
  if (body != null && method !== 'GET') {
    opts.body = JSON.stringify(body);
  }
  const res = await fetch(url, opts);
  const text = await res.text();
  let data;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = { raw: text };
  }
  if (!res.ok) {
    const err = new Error(data?.error || res.statusText || 'Request failed');
    err.status = res.status;
    err.data = data;
    throw err;
  }
  return data;
}

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg.type !== 'NW_API') return false;

  (async () => {
    try {
      const data = await apiRequest(msg.method || 'GET', msg.path, msg.body);
      sendResponse({ ok: true, data });
    } catch (e) {
      sendResponse({
        ok: false,
        error: e.message,
        status: e.status,
        data: e.data,
      });
    }
  })();

  return true;
});
