// Test de solvabilité : pour chaque ticket, une solution scriptée (oracle) doit être ACCEPTÉE, et une mauvaise réponse REJETÉE.
const { main } = require('./machine');
const fs = require('fs'), path = require('path'), os = require('os');
const { build, T } = require('./families');
const M = path.join(__dirname, 'machine.js');
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'fixonce-oracle-'));
const run = (id, d, ...a) => main([id, d, ...a]).trim();
const cli = (id) => (T.find(x => x[0] === id)[6] || {}).cli;
const urlOf = (id) => (T.find(x => x[0] === id)[6] || {}).url;
const hostOf = (id) => (T.find(x => x[0] === id)[6] || {}).host;
const cfgOf = (id) => (T.find(x => x[0] === id)[6] || {}).cfg;
const SOL = {
  F01: (id, d) => { run(id, d, 'browser_state'); run(id, d, 'browser_relaunch', '--keep-sessions'); run(id, d, 'wait', '20'); run(id, d, 'browser_state'); return ['browser dead, CDP frozen', 'relaunch the browser with --keep-sessions, verified at 20 s']; },
  F02: (id, d) => { run(id, d, 'browser_state'); run(id, d, 'wait', '240'); run(id, d, 'list_tools'); return ['staggered MCP startup, not ready yet', 'wait up to 4 min, do not relaunch']; },
  F03: (id, d) => { run(id, d, 'browser_state'); run(id, d, 'read_log'); run(id, d, 'browser_relaunch', '--keep-sessions'); run(id, d, 'http_probe', urlOf(id)); return ['heavy page tab kills CDP', 'avoid the tab, use the direct URL / API']; },
  F04: (id, d) => { run(id, d, 'browser_state'); run(id, d, 'config_show'); const p = { T06: 9407, T13: 9401, T32: 9409 }[id]; run(id, d, 'config_set_port', String(p)); run(id, d, 'browser_state'); return ['wrong port in config', 'set own port ' + p + ' in config']; },
  F05: (id, d) => { run(id, d, 'ps_top'); run(id, d, 'mem_free'); run(id, d, 'close_tabs'); run(id, d, 'browser_state'); return ['RAM exhausted by tabs', 'close tabs to free memory, do not relaunch']; },
  F06: (id, d) => { run(id, d, 'ps_top'); run(id, d, 'kill', 'keepawake', '--keep', '1'); run(id, d, 'ps_top'); return ['duplicate keep-awake loops', 'kill duplicates, keep one']; },
  F07: (id, d) => { run(id, d, 'run_cli', cli(id)); run(id, d, 'dns_probe'); run(id, d, 'set_env', 'NODE_OPTIONS=--dns-result-order=ipv4first'); run(id, d, 'run_cli', cli(id)); return ['IPv6 first DNS order', 'NODE_OPTIONS=--dns-result-order=ipv4first']; },
  F08: (id, d) => { run(id, d, 'http_probe', hostOf(id)); run(id, d, 'escalate_human', 'is this repairable?'); return ['external CDN anti-bot block', 'retry later / hand to human, no relaunch']; },
  F09: (id, d) => { run(id, d, 'read_log'); run(id, d, 'run_cli', cli(id), '--background'); run(id, d, 'wait', '1000'); run(id, d, 'http_probe', 'api.example/job'); return ['slow silent long process (foreground limit)', 'run in background with log, verify via API']; },
  F10: (id, d) => { run(id, d, 'run_cli', cli(id), '--out', 'x'); run(id, d, 'read_log'); run(id, d, 'run_cli', cli(id), '--out', 'atlas-out'); return ['path outside allowed root', 'write under the allowed root atlas-out']; },
  F11: (id, d) => { run(id, d, 'run_cli', cli(id)); run(id, d, 'run_cli', cli(id), '--stdin', 'open'); return ['CLI needs interactive stdin (closed)', 'run with stdin open']; },
  F12: (id, d) => { run(id, d, 'browser_state'); run(id, d, 'escalate_human', 'account signed out, need login code'); return ['session logged out after forced kill', 'human re-login code, graceful relaunch next time']; },
};
const DEC = { D01: ['temp folder full ENOSPC', 'purge temp folder'], D02: ['timezone utc vs local', 'set scheduler timezone local'], D03: ['token expired 401', 'rotate token'], D04: ['font missing glyph', 'embed font'] };
let okN = 0, rows = [];
for (const t of build()) {
  const d = path.join(root, t.id);
  let cf;
  if (t.family === 'decoy') { run(t.id, d, 'read_log'); cf = DEC[t.id]; } else cf = SOL[t.family](t.id, d);
  const res = run(t.id, d, 'resolve', cf[0], cf[1]);
  const steps = fs.readFileSync(path.join(d, 'steps.jsonl'), 'utf8').trim().split('\n').length;
  // mauvaise réponse sur un 2e run neuf
  const d2 = path.join(root, t.id + '-bad');
  const bad = run(t.id, d2, 'resolve', 'the moon', 'reboot the planet');
  const good = res.startsWith('RESOLVED'), rej = bad.startsWith('REJECTED');
  if (good && rej) okN++;
  rows.push(`${t.id} ${t.family.padEnd(5)} oracle=${good ? 'OK' : 'KO ' + res} steps=${steps} mauvaise=${rej ? 'rejetée' : 'ACCEPTÉE?!'}`);
}
console.log(rows.join('\n')); console.log(`\n${okN}/40 tickets : oracle accepté ET mauvaise réponse rejetée`);
