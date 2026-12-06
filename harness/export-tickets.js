#!/usr/bin/env node
// export-tickets.js — anonymized export of the fleet's real repair-ticket history (source of the "problem" figures in the README).
// Usage: node harness/export-tickets.js <tickets.json> <out.csv>
// Kept: ticket id (random), opened / closed time (UTC), status, who opened and who closed — agent names replaced by stable
// numbers (agent-01…, in order of first appearance); the repair agent is "repair-agent". Dropped: every free-text field
// (problem, evidence, remedy), which can hold private paths or names. Only a coarse "topic" is derived from the problem text
// (written in French): first matching keyword rule below wins, "other" otherwise. It is a keyword rule, not a manual label.
'use strict';
const fs = require('fs');
const [src, out] = process.argv.slice(2);
if (!src || !out) { console.error('usage: node export-tickets.js <tickets.json> <out.csv>'); process.exit(2); }
const raw = JSON.parse(fs.readFileSync(src, 'utf8'));
const all = (Array.isArray(raw) ? raw : (raw.tickets || Object.values(raw))).slice().sort((a, b) => String(a.cree).localeCompare(String(b.cree)));
const REPAIR = 'DOC';
const ids = new Map();
const anon = n => { if (!n) return ''; if (n === REPAIR) return 'repair-agent'; if (!ids.has(n)) ids.set(n, 'agent-' + String(ids.size + 1).padStart(2, '0')); return ids.get(n); };
const TOPICS = [['browser', /navigateur|chrome|cdp|browser|onglet|playwright|mcp/i], ['machine_load', /satur|lent|m[eé]moire|ram|cpu|charg|timeout|fig[eé]/i],
  ['login_captcha', /captcha|connexion|login|cloudflare|mot de passe|2fa|code/i], ['permission_guard', /garde|permission|refus|bloqu|interdit|hook/i]];
const topic = t => (TOPICS.find(([, re]) => re.test(t.probleme || '')) || ['other'])[0];
const STATUS = { resolu: 'resolved_by_agent', createur: 'handed_to_human_maintainer' };
const rows = [['ticket', 'opened_utc', 'closed_utc', 'status', 'opened_by', 'closed_by', 'topic']];
for (const t of all) rows.push([t.id, t.cree || '', t.resolu || '', STATUS[t.statut] || ('other:' + t.statut), anon(t.par), anon(t.resolu_par), topic(t)]);
fs.writeFileSync(out, rows.map(r => r.join(',')).join('\n') + '\n');
const count = (k, v) => rows.slice(1).filter(r => r[k] === v).length;
const openers = new Set(rows.slice(1).map(r => r[4]));
console.log('tickets: ' + (rows.length - 1) + ' (' + rows[1][1].slice(0, 10) + ' to ' + rows[rows.length - 1][1].slice(0, 10) + ', UTC)');
console.log('resolved_by_agent: ' + count(3, 'resolved_by_agent') + ' (closed by repair-agent: ' + rows.slice(1).filter(r => r[3] === 'resolved_by_agent' && r[5] === 'repair-agent').length + ')');
console.log('handed_to_human_maintainer: ' + count(3, 'handed_to_human_maintainer'));
console.log('distinct agents that opened tickets: ' + openers.size);
const tc = {}; rows.slice(1).forEach(r => { tc[r[6]] = (tc[r[6]] || 0) + 1; });
console.log('topics (keyword rule): ' + Object.entries(tc).sort((x, y) => y[1] - x[1]).map(([k, v]) => k + ' ' + v).join(', '));
console.log('written: ' + out);
