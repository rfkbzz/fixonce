// FixOnce — client MCP HTTP minimal pour Meko (sans dépendance). UNE session par processus (le 1er appel peut prendre 3-45 s à froid).
// The key is read from the MEKO_API_KEY environment variable; it is NEVER written to disk (outputs are cleaned by scrub()).
'use strict';
const URL_MCP = 'https://mcp.mekodata.ai/mcp';
function lireCle() { // lireCle = read the key
  const k = (process.env.MEKO_API_KEY || '').trim();
  if (!k) { console.error('MEKO_API_KEY is not set: get a free key from Meko and export it in this shell.'); process.exit(3); }
  return k;
}
function client(key) {
  const H = { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream', Authorization: 'Bearer ' + key, 'User-Agent': 'meko-mcp-installer/1.0' };
  let sess = null, rid = 10;
  async function rpc(method, params) {
    const h = { ...H }; if (sess) h['Mcp-Session-Id'] = sess;
    const r = await fetch(URL_MCP, { method: 'POST', headers: h, body: JSON.stringify({ jsonrpc: '2.0', id: rid++, method, params }), signal: AbortSignal.timeout(120000) });
    if (!sess && r.headers.get('mcp-session-id')) sess = r.headers.get('mcp-session-id');
    return { status: r.status, text: await r.text() };
  }
  const parse = (t) => { const i = t.indexOf('data: '); try { return JSON.parse(i >= 0 ? t.slice(i + 6) : t); } catch { return null; } };
  async function init(name) {
    const t0 = Date.now();
    await rpc('initialize', { protocolVersion: '2025-03-26', capabilities: {}, clientInfo: { name: name || 'fixonce-harness', version: '1' } });
    await fetch(URL_MCP, { method: 'POST', headers: { ...H, 'Mcp-Session-Id': sess }, body: JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }) });
    return Date.now() - t0;
  }
  async function call(name, args) {
    const t0 = Date.now();
    let r, j, err = null;
    try { r = await rpc('tools/call', { name, arguments: args }); j = parse(r.text); } catch (e) { err = String(e && e.message || e); }
    const c = j && j.result && j.result.content && j.result.content[0] && j.result.content[0].text;
    let p; try { p = JSON.parse(c); } catch { p = c || (j && j.error) || null; }
    const isError = !!(err || !j || j.error || (j.result && j.result.isError) || (p && typeof p === 'object' && p.error));
    return { tool: name, ms: Date.now() - t0, p, isError, err };
  }
  return { init, call };
}
const scrub = (s, key) => (key && s ? String(s).split(key).join('<KEY>') : s);
module.exports = { URL_MCP, lireCle, client, scrub };
