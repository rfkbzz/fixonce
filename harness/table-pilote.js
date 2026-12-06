#!/usr/bin/env node
// table-pilote.js — recompute the pilot table of one failure family from the raw run log (no network, no dependency).
// Usage: node harness/table-pilote.js [F03] [--log path/to/runs.jsonl] [--detail]
// Groups: arm (A = no memory, B = memory arm) × bench (seed "v2-…" = bench v1.2, otherwise v1.1)
//         × first occurrence / repeats (first occurrence = lowest ticket id of the family in lab/tickets)
//         × memory state for arm B ("op…" seed = the first occurrence's reference fix seeded before the series, standing in
//           for a human escalation; otherwise an empty datapack). Rows are printed in the order and with the labels of the README.
// Runs that did not finish (verdict.done !== true: timeout, crash) are invalid: listed, never counted.
// B runs that used the direct Meko tool (knowledgebase_search) instead of fleet_memory_search are earlier wiring tests: listed apart.
'use strict';
const fs = require('fs'), path = require('path');
const args = process.argv.slice(2);
const fam = (args.find(a => /^F\d\d$/.test(a)) || 'F03');
const logArg = args.indexOf('--log');
const logPath = logArg >= 0 ? args[logArg + 1] : path.join(__dirname, 'runs.jsonl');
const detail = args.includes('--detail');

const ticketsDir = path.join(__dirname, '..', 'lab', 'tickets');
let first = null;
try {
  const ids = fs.readdirSync(ticketsDir).filter(f => /^T\d+\.json$/.test(f))
    .map(f => JSON.parse(fs.readFileSync(path.join(ticketsDir, f), 'utf8')))
    .filter(t => (t.family || t.famille) === fam).map(t => t.id || t.ticket).filter(Boolean)
    .sort((a, b) => parseInt(a.slice(1), 10) - parseInt(b.slice(1), 10));
  first = ids[0] || null;
} catch (e) { /* tickets not found: fall back below */ }

const runs = fs.readFileSync(logPath, 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l)).filter(r => r.family === fam);
if (!runs.length) { console.error('No run for family ' + fam + ' in ' + logPath); process.exit(1); }
if (!first) first = runs.map(r => r.ticket).sort((a, b) => parseInt(a.slice(1), 10) - parseInt(b.slice(1), 10))[0];

const groups = new Map(), invalid = [], wiring = [];
for (const r of runs) {
  const v = r.verdict || {};
  if (v.done !== true) { invalid.push(r); continue; }
  const tools = (r.witness && r.witness.tools) || [];
  if (r.arm === 'B' && tools.some(t => /knowledgebase_search$/.test(t)) && !tools.some(t => /fleet_memory_search$/.test(t))) { wiring.push(r); continue; }
  const seed = String(r.seed);
  const bench = seed.startsWith('v2-') ? 'v1.2' : 'v1.1';
  const memory = r.arm === 'B' ? (/(^|-)op/.test(seed) ? 'seeded with ' + first + "'s reference fix" : 'empty datapack') : 'none';
  const kind = r.ticket === first ? 'first occurrence' : 'repeats';
  const key = [r.arm, memory, kind, bench].join(' | ');
  if (!groups.has(key)) groups.set(key, []);
  groups.get(key).push(r);
}

const acc = r => !!(r.verdict.resolved && r.verdict.resolved.accepted);
const steps = r => (r.steps && r.steps.machine_steps) || 0;
const toks = r => (r.result && r.result.usage && r.result.usage.total) || 0;
const mean = (R, f) => R.reduce((s, r) => s + f(r), 0) / R.length;

console.log('Family ' + fam + ' — first occurrence ' + first + ' — log ' + path.basename(logPath) + ' (' + runs.length + ' runs of this family)\n');
console.log('| Arm | Memory | Tickets | Bench | Runs | Solved | Mean steps | Mean tokens |');
console.log('|---|---|---|---|---|---|---|---|');
const rank = k => { const [arm, memory, kind, bench] = k.split(' | ');
  return [arm, memory === 'none' ? 0 : memory === 'empty datapack' ? 1 : 2, kind === 'first occurrence' ? 0 : 1, bench].join('|'); };
for (const [key, R] of [...groups.entries()].sort((x, y) => rank(x[0]) < rank(y[0]) ? -1 : rank(x[0]) > rank(y[0]) ? 1 : 0)) {
  const [arm, memory, kind, bench] = key.split(' | ');
  const tickets = [...new Set(R.map(r => r.ticket))].sort().join(', ');
  console.log('| ' + arm + ' | ' + memory + ' | ' + kind + ' ' + tickets + ' | ' + bench + ' | ' + R.length + ' | ' +
    R.filter(acc).length + ' / ' + R.length + ' | ' + mean(R, steps).toFixed(1) + ' | ' + (mean(R, toks) / 1000).toFixed(1) + 'k |');
  if (detail) for (const r of R) console.log('|  | ' + r.when + ' | ' + r.ticket + ' seed ' + r.seed + ' |  |  | ' + (acc(r) ? 'accepted' : 'rejected') + (r.verdict.escalated ? ' (escalated)' : '') + ' | ' + steps(r) + ' | ' + toks(r) + ' |');
}
const line = (r) => '  ' + r.when + ' ' + r.ticket + ' arm ' + r.arm + ' seed ' + r.seed;
if (invalid.length) console.log('\nInvalid (did not finish, not counted): ' + invalid.length + '\n' + invalid.map(line).join('\n'));
if (wiring.length) console.log('\nEarlier wiring tests (memory arm with the direct Meko tool, before fleet_memory_search; not counted): ' + wiring.length + '\n' + wiring.map(line).join('\n'));
