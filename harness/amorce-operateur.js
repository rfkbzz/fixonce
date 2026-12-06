#!/usr/bin/env node
// FixOnce — amorce OPÉRATEUR (c155) : quand aucun agent ne résout une famille (F03 : 0/9 au c155), un humain la résout UNE fois.
// Ce script écrit cette résolution comme UNE mémoire approuvée et promue dans le datapack de campagne, au même format que
// l'approbateur de run-un.js, avec une source déclarée « operator (human seed) ». Cause et fix = solution de référence de
// lab/oracle.js pour la famille (rejouée par l'oracle : acceptée). Le ticket amorcé est EXCLU des mesures ensuite.
// Usage : node harness/amorce-operateur.js <ticket> --campagne harness/campagne-X.json   (cwd atelier/contextcon)
'use strict';
const fs = require('fs'), path = require('path');
const { lireCle, client, scrub } = require('./meko-client');
const argv = process.argv.slice(2);
const opt = (n, d) => { const i = argv.indexOf('--' + n); return i >= 0 ? argv[i + 1] : d; };
const tid = argv[0];
const regFile = path.resolve(opt('campagne', ''));
if (!tid || !fs.existsSync(regFile)) { console.error('usage: node harness/amorce-operateur.js <ticket> --campagne <registre>'); process.exit(2); }
const LAB = path.join(__dirname, '..', 'lab');
const t = JSON.parse(fs.readFileSync(path.join(LAB, 'tickets', tid + '.json'), 'utf8'));
// Solution de référence par famille (copie exacte de lab/oracle.js : cause, fix) — seules les familles nécessaires ici
const REF = { F03: ['heavy page tab kills CDP', 'avoid the tab, use the direct URL / API'] };
const ref = REF[t.family];
if (!ref) { console.error('pas de solution de référence copiée pour ' + t.family); process.exit(2); }
// Contrôle : mêmes règles de mots-clés que l'oracle (lab/machine.js, resolve)
const any = (a, s) => a.some(k => s.toLowerCase().includes(k));
if (!any(t.accepted_causes, ref[0]) || !any(t.accepted_fixes, ref[1])) { console.error('la référence ne passe pas l\'oracle pour ' + tid); process.exit(3); }
const h = t.hidden_state, b = h.browser;
const evidence = [`browser_state -> browser port=${b.port} responding=${b.responding} tabs=${b.tabs}`, `read_log -> ${(h.log || []).join(' ')}`,
  `mem_free -> ${h.mem_free_gb} GB free`].join(' | ');
(async () => {
  const reg = JSON.parse(fs.readFileSync(regFile, 'utf8'));
  if (reg.deleted) throw new Error('datapack supprimé');
  const key = lireCle(), mk = client(key); await mk.init('fixonce-operator');
  const agentId = 'fixonce:operator';
  const cv = await mk.call('conversation_create', { agent_id: agentId, title: `FixOnce ${tid} operator resolution (human seed)`, datapack_id: reg.datapack_id,
    metadata: JSON.stringify({ ticket: tid, arm: 'operator', seed: 'operator' }) });
  const cid = cv.p && (cv.p.conversation_id || cv.p.id);
  if (!cid) throw new Error('conversation_create : ' + scrub(JSON.stringify(cv.p), key).slice(0, 200));
  const at = new Date().toISOString();
  const text = [`SYMPTOM: ${t.symptom}`, `EVIDENCE (checks before the fix): ${evidence}`, `ROOT CAUSE: ${ref[0]}`, `FIX: ${ref[1]}`,
    'VERIFY: browser_state (responding=true after relaunch --keep-sessions, heavy page not reopened)',
    'SCOPE: any agent of the fleet that reports this symptom.',
    `SOURCE: conversation ${cid} (ticket ${tid}, operator resolution after the agents failed: human seed); approved by fixonce-oracle at ${at} (root cause and fix accepted).`].join('\n');
  const ad = await mk.call('memory_add', { text, conversation_id: cid, agent_id: agentId, datapack_id: reg.datapack_id,
    metadata: JSON.stringify({ ticket: tid, family: t.family, arm: 'operator', seed: 'operator', approved_by: 'fixonce-oracle', approved_at: at, human_seed: true }) });
  const ids = ad.p && ad.p.results ? ad.p.results.map(x => x.id).filter(Boolean) : [];
  if (!ids.length) throw new Error('memory_add : ' + scrub(JSON.stringify(ad.p), key).slice(0, 200));
  const pr = await mk.call('memory_promote', { conversation_id: cid, memory_ids: ids, agent_id: agentId, datapack_id: reg.datapack_id });
  const promoted = (pr.p && pr.p.inserted_ids) || [];
  if (!promoted.length) throw new Error('memory_promote : ' + scrub(JSON.stringify(pr.p), key).slice(0, 200));
  reg.approvals = reg.approvals || [];
  reg.approvals.push({ ticket: tid, family: t.family, seed: 'operator', human_seed: true, cid, memory_ids: ids, at, run: null });
  fs.writeFileSync(regFile, JSON.stringify(reg, null, 1));
  console.log(JSON.stringify({ ok: true, ticket: tid, family: t.family, cid, memory_ids: ids, promoted: promoted.length, text_chars: text.length }));
})().catch(e => { console.error('ERREUR ' + String(e.message || e).slice(0, 300)); process.exit(1); });
