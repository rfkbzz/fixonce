// FixOnce — serveur MCP stdio SANS dépendance qui expose UN seul outil compact à l'agent du bras B : fleet_memory_search {query}.
// v2 (c157) : PORTE context_search. À chaque requête, le proxy appelle EN PARALLÈLE Meko context_search (match_quality high|mid|low,
// token_savings) et knowledgebase_search (seul endroit où une mémoire promue reste visible, c154 : il rend le TEXTE de la fiche approuvée).
// Test c156 (harness/c156-context-search.txt) : context_search classe juste 6/7 (high sur les répétitions, low sur les leurres, mid sur
// 1 leurre proche) là où knowledgebase_search met la mauvaise famille en tête sur 4 leurres sur 4. D'où ce que l'agent reçoit :
//   high → la fiche approuvée, à appliquer PUIS vérifier ; mid → des indices à comparer à SES lignes EVIDENCE avant tout usage ;
//   low  → rien (« diagnose from scratch ») : les voisins faux de knowledgebase_search ne sont PAS montrés.
// Plusieurs approbations du même fix (même texte, document_id différents) sont fusionnées : l'agent lit la fiche une fois.
// --gate none = comportement v1 EXACT (knowledgebase_search seul, même texte) pour rejouer les campagnes c154-c155.
// Journal (--log) : une ligne par requête avec gate, match_quality, tokens_saved, token_savings, ms_ctx, ms_kb, n, shown.
// Usage : node mcp-meko-proxy.js <datapack_id> <conversation_id> [--log f.jsonl] [--max 800] [--top 3] [--gate context|none] [--agent id]
// Clé : variable d'environnement MEKO_API_KEY ; JAMAIS écrite sur disque (journal nettoyé par scrub()).
'use strict';
const fs = require('fs');
const M = require('./meko-client');
const argv = process.argv.slice(2);
const opt = (k, d) => { const i = argv.indexOf('--' + k); return i >= 0 ? argv[i + 1] : d; };
const [datapack, conversation] = argv;
const LOG = opt('log', null), MAX = +opt('max', 800), TOP = +opt('top', 3);
const GATE = opt('gate', 'context') === 'none' ? 'none' : 'context', AGENT = opt('agent', 'fixonce:fleet');
let key = process.env.MEKO_API_KEY || '';
const DESC_V1 = 'Search the fleet memory: past incidents whose fix was verified and approved (SYMPTOM / EVIDENCE / ROOT CAUSE / FIX / VERIFY). Returns the closest entries with their document_id.';
const DESC_V2 = 'Search the fleet memory: past incidents whose fix was verified and approved (SYMPTOM / EVIDENCE / ROOT CAUSE / FIX / VERIFY). Says how strong the match is (strong / partial / none) and returns only entries worth reading, with their document_id.';
const TOOL = {
  name: 'fleet_memory_search',
  description: GATE === 'none' ? DESC_V1 : DESC_V2,
  inputSchema: { type: 'object', properties: { query: { type: 'string', description: 'the ticket symptom' } }, required: ['query'], additionalProperties: false },
};
const UNAVAILABLE = 'Fleet memory unavailable right now. Diagnose from scratch.';
const NONE = 'No matching entry in the fleet memory.';
const HEAD = {
  high: 'Fleet memory: STRONG match (Meko context_search, match_quality=high). An approved, verified fix for this incident is below: apply it, then run its VERIFY checks. If your own evidence contradicts it, diagnose normally.',
  mid: 'Fleet memory: PARTIAL match (match_quality=mid). The entries below may be a DIFFERENT incident with a similar symptom: run your own checks first and reuse a fix only if its EVIDENCE lines match yours.',
  unknown: 'Fleet memory (match quality unavailable): closest entries below. Reuse a fix only if its EVIDENCE lines match your own checks.',
};
const send = (o) => process.stdout.write(JSON.stringify(o) + '\n');
const log = (o) => { if (LOG) try { fs.appendFileSync(LOG, M.scrub(JSON.stringify(o), key) + '\n'); } catch {} };
let ready = null, mk = null;
function meko() { // une session Meko par processus, ouverte dès le démarrage (le 1er appel à froid peut prendre 3-45 s)
  if (!ready) ready = (async () => { if (!key) key = M.lireCle(); mk = M.client(key); const ms = await mk.init('fixonce-fleetmem'); log({ at: new Date().toISOString(), init_ms: ms, gate: GATE }); return mk; })();
  return ready;
}
const deballe = (p) => { if (p && typeof p.result === 'string') { try { return JSON.parse(p.result); } catch {} } return p; };
const entries = (r) => { const p = deballe(r.p); const res = p && Array.isArray(p.results) ? p.results : []; return res.map((x) => ({ document_id: x.document_id || x.id, text: String(x.chunk_text || x.text || '').replace(/\s+\n/g, '\n').trim() })); };
const fmt = (top) => top.map((t, i) => `[${i + 1}] document_id ${t.document_id}\n${t.text.length > MAX ? t.text.slice(0, MAX) + ' …' : t.text}`).join('\n\n');
function fusion(list) { // même fix approuvé plusieurs fois = même texte sous plusieurs document_id : un seul exemplaire
  const vus = new Set(), res = [];
  for (const t of list) { const k = t.text.slice(0, 400); if (!t.text || vus.has(k)) continue; vus.add(k); res.push(t); }
  return res;
}
const sur = (pr) => pr.catch((e) => ({ isError: true, err: M.scrub(String(e && e.message || e), key), p: null, ms: null }));
async function searchV1(c, query) { // v1 inchangé (campagnes c154-c155)
  const r = await c.call('knowledgebase_search', { query, conversation_id: conversation, datapack_id: datapack, limit: TOP });
  const all = entries(r), top = all.slice(0, TOP);
  log({ at: new Date().toISOString(), gate: 'none', query: query.slice(0, 300), ms: r.ms, isError: r.isError, n: all.length, top: top.map((t) => [t.document_id, t.text.length]) });
  if (r.isError) return { isError: true, text: UNAVAILABLE };
  if (!top.length) return { text: NONE };
  return { text: fmt(top) };
}
async function search(query) {
  const c = await meko();
  if (GATE === 'none') return searchV1(c, query);
  const [rc, rk] = await Promise.all([
    sur(c.call('context_search', { query, conversation_id: conversation, datapack_id: datapack, agent_id: AGENT, limit: TOP })),
    sur(c.call('knowledgebase_search', { query, conversation_id: conversation, datapack_id: datapack, limit: TOP })),
  ]);
  const pc = (!rc.isError && deballe(rc.p)) || {};
  const mq0 = typeof pc.match_quality === 'string' ? pc.match_quality.toLowerCase() : null;
  const mq = ['high', 'mid', 'low'].includes(mq0) ? mq0 : null;
  const ts = pc.token_savings && typeof pc.token_savings === 'object' ? pc.token_savings : null;
  const all = rk.isError ? [] : entries(rk);
  const top = fusion(all).slice(0, TOP);
  const shown = mq === 'low' ? 0 : top.length;
  log({ at: new Date().toISOString(), gate: mq ? 'context' : 'context-error', query: query.slice(0, 300), match_quality: mq,
    agent_hint: pc.agent_hint ? String(pc.agent_hint).slice(0, 120) : null, tokens_saved: ts && typeof ts.tokens_saved === 'number' ? ts.tokens_saved : null,
    token_savings: ts, ms_ctx: rc.ms, ms_kb: rk.ms, ctx_error: rc.isError ? (rc.err || true) : false, isError: !!rk.isError, n: all.length, shown,
    top: top.slice(0, shown).map((t) => [t.document_id, t.text.length]),
    hidden_top: top.slice(shown).map((t) => [t.document_id, t.text.length]) }); // c158 : ce que la porte a CACHÉ → faux négatifs mesurables
  if (mq === 'low') return { text: NONE + ' (match_quality=low) Diagnose from scratch.' };
  if (rk.isError && !mq) return { isError: true, text: UNAVAILABLE };
  if (!top.length) return { text: NONE + (mq ? ` (match_quality=${mq})` : '') };
  return { text: HEAD[mq || 'unknown'] + '\n\n' + fmt(top) };
}
async function handle(m) {
  const { id, method, params } = m;
  if (method === 'initialize') return send({ jsonrpc: '2.0', id, result: { protocolVersion: (params && params.protocolVersion) || '2025-03-26', capabilities: { tools: {} }, serverInfo: { name: 'fleetmem', version: GATE === 'none' ? '1.0.0' : '2.0.0' } } });
  if (id === undefined || id === null) return; // notifications
  if (method === 'ping') return send({ jsonrpc: '2.0', id, result: {} });
  if (method === 'tools/list') return send({ jsonrpc: '2.0', id, result: { tools: [TOOL] } });
  if (method === 'tools/call') {
    const name = params && params.name, q = params && params.arguments && params.arguments.query;
    if (name !== TOOL.name) return send({ jsonrpc: '2.0', id, error: { code: -32602, message: 'unknown tool: ' + name } });
    if (typeof q !== 'string' || !q.trim()) return send({ jsonrpc: '2.0', id, result: { content: [{ type: 'text', text: 'query (string) is required' }], isError: true } });
    let r; try { r = await search(q.trim()); } catch (e) { log({ at: new Date().toISOString(), error: M.scrub(String(e && e.message || e), key) }); r = { isError: true, text: UNAVAILABLE }; }
    return send({ jsonrpc: '2.0', id, result: { content: [{ type: 'text', text: r.text }], isError: !!r.isError } });
  }
  return send({ jsonrpc: '2.0', id, error: { code: -32601, message: 'method not found: ' + method } });
}
if (!datapack || !conversation) { process.stderr.write('usage: node mcp-meko-proxy.js <datapack_id> <conversation_id> [--log f] [--max 800] [--top 3] [--gate context|none] [--agent id]\n'); process.exit(2); }
meko().catch((e) => log({ at: new Date().toISOString(), init_error: M.scrub(String(e && e.message || e), key) }));
let buf = '', pending = 0, ended = false;
const maybeExit = () => { if (ended && pending === 0) setTimeout(() => process.exit(0), 50); };
process.stdin.setEncoding('utf8');
process.stdin.on('data', (d) => { buf += d; let i; while ((i = buf.indexOf('\n')) >= 0) { const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1); if (!line) continue; let m; try { m = JSON.parse(line); } catch { continue; } pending++; Promise.resolve(handle(m)).finally(() => { pending--; maybeExit(); }); } });
process.stdin.on('end', () => { ended = true; maybeExit(); });
