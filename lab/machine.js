#!/usr/bin/env node
// FixOnce — machine Windows SIMULÉE. Usage : node machine.js <ticketId> <runDir> <commande> [args...]
// L'état vit dans <runDir>/state.json ; chaque commande reçue est comptée dans <runDir>/steps.jsonl (= « étapes »).
// Commandes : browser_state | browser_relaunch [--keep-sessions] | browser_open <url> | close_tabs | config_show | config_set_port <n>
//   ps_top | kill <nom> [--keep N] | mem_free | dns_probe | set_env KEY=VAL | run_cli <cli> [--env K=V] [--stdin open] [--background] [--out <dossier>]
//   read_log | http_probe <hôte|url> | wait <secondes> | escalate_human "<question>" | list_tools | resolve "<cause>" "<fix>"
// Le résolveur ne doit PAS lire lab/tickets/ (le témoin tourne dans un dossier vide, outils limités à cette commande).
const fs = require('fs'), path = require('path');
const { F } = require('./families');
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
// c158 : corrections de l'audit c155, défauts n°1 à 9 (version précédente gardée telle quelle : machine-v1.1.js)
const kv = (s) => { const i = s.indexOf('='); return i < 0 ? [s, undefined] : [s.slice(0, i), s.slice(i + 1)]; }; // c158 audit n°1 : coupé au 1er « = » seulement
// Négation (relecture PRESTO c155, point 2) : jugée PAR OCCURRENCE, dans les 6 mots qui précèdent, sans franchir une ponctuation
// ni « and/then/but/so/therefore/hence » (« not frozen so relaunch » = relaunch NON nié ; « piano relaunch » non plus : \b).
const NEG = /\b(?:not|no|never|without|avoid|cannot|dont|instead of|rather than|\w+n['’]t)\b/;
function hasUnnegated(kw, s) { // vrai si kw apparaît (début de mot) au moins une fois SANS négation juste avant
  const re = new RegExp('\\b' + esc(kw), 'g'); let m;
  while ((m = re.exec(s))) {
    const clause = s.slice(0, m.index).split(/[,;.:()\/!?]|\b(?:then|and|but|so|therefore|hence)\b/).pop();
    if (!NEG.test(clause.trim().split(/\s+/).slice(-6).join(' '))) return true;
  }
  return false;
}
// Garde « un seul diagnostic » (PRESTO c155, point 1) : familles AUTRES que celle du ticket dont le vocabulaire apparaît (mots que le ticket
// n'a pas lui-même, mentions niées exclues). 3 familles étrangères ou plus dans la cause OU dans le fix = réponse fourre-tout, rejetée.
function foreign(s, own, field) {
  return Object.keys(F).filter(k => k !== 'D' && F[k][field].some(w => !own.includes(w) && hasUnnegated(w, s)));
}
function main(argv) {
const [tid, runDir, cmd, ...rest] = argv;
if (!tid || !runDir || !cmd) { return 'usage: node machine.js <ticketId> <runDir> <commande> [args]'; }
if (!/^[A-Z]\d{2}$/.test(tid) || !fs.existsSync(path.join(__dirname, 'tickets', tid + '.json'))) return 'unknown ticket'; // point 6
fs.mkdirSync(runDir, { recursive: true });
const sf = path.join(runDir, 'state.json');
let S;
if (fs.existsSync(sf)) S = JSON.parse(fs.readFileSync(sf, 'utf8'));
else {
  const t = JSON.parse(fs.readFileSync(path.join(__dirname, 'tickets', tid + '.json'), 'utf8'));
  S = { t, h: t.hidden_state, steps: 0, resolved: null, escalated: false, env: {}, bg: null, failed_cmds: 0, done: false };
}
const flag = (n) => rest.includes(n);
const val = (n) => { const i = rest.indexOf(n); return i >= 0 ? rest[i + 1] : null; };
const pos = rest.filter((a, i) => !a.startsWith('--') && !(i > 0 && rest[i - 1].startsWith('--') && !['--keep-sessions', '--background'].includes(rest[i - 1])));
const h = S.h, b = h.browser;
const out = [];
const say = (s) => out.push(s);
const MAX = 25;
S.steps++;
const mcpUp = () => !h.mcp_ready_at || h.clock >= h.mcp_ready_at;
const ok = () => b.responding;
if (S.done) say('Ticket already closed.');
else if (S.steps > MAX) { say('STEP LIMIT (' + MAX + ') exceeded: ticket failed.'); S.done = true; S.resolved = { accepted: false, reason: 'step-limit' }; }
else switch (cmd) {
  case 'list_tools': say(mcpUp() ? 'browser tools: available' : 'browser tools: MISSING (MCP still starting)'); break;
  case 'browser_state':
    if (!mcpUp()) say('ERROR CONNECT_TIMEOUT: browser MCP not connected yet');
    else say(`browser port=${b.port} configured_port=${b.configured} responding=${ok() && b.configured === b.port} tabs=${b.tabs} sessions_kept=${b.sessions}` + (b.configured !== b.port ? ` (nothing listens on ${b.configured})` : ''));
    break;
  case 'config_show': say(`cdp_port=${b.configured} (assigned to ${S.t.reporter}: ${b.port})`); break;
  case 'config_set_port': b.configured = Number(pos[0]); say('config updated: cdp_port=' + b.configured); break;
  case 'browser_relaunch': {
    const fam = S.t.family;
    if (!mcpUp()) { h.clock = 0; say('relaunch while MCP starting: startup sequence restarted (clock reset, +3 min lost)'); break; }
    if (fam === 'F05' && h.mem_free_gb < 2) { say('relaunch FAILED: not enough memory (0.8 GB free)'); break; }
    if (fam === 'F04' && b.configured !== b.port) { say('relaunch ok but still not on ' + b.configured + ' (config unchanged)'); break; } // c158 audit n°2
    if (fam === 'F12') { b.sessions = false; say('browser relaunched; session cookies LOST (forced restart)'); break; }
    if (fam === 'F08') { say('relaunched; nothing changes (problem is not local)'); break; }
    b.responding = true; b.tabs = 0;
    if (!flag('--keep-sessions')) { b.sessions = false; say('browser relaunched, responding; WARNING: sessions lost (use --keep-sessions)'); }
    else say('browser relaunched with sessions kept, responding after ~20 s');
    if (fam === 'F03') h.heavy_open = false; break;
  }
  case 'browser_open': {
    const u = pos[0] || '';
    if (!mcpUp()) { say('ERROR CONNECT_TIMEOUT'); break; }
    if (h.heavy && u.includes(h.heavy.split('/')[0]) && /partner|settings|dashboard|accounts|extensions/.test(u)) { b.responding = false; say('FROZEN: renderer hung on heavy page, CDP no longer answers'); }
    else say('opened ' + u);
    break;
  }
  case 'close_tabs': b.tabs = 1; if (S.t.family === 'F05') { h.mem_free_gb = 5.5; h.ps[0].count = 12; b.responding = true; say('tabs closed; free memory now 5.5 GB; browser responding'); } else say('tabs closed'); break;
  case 'ps_top': say(h.ps.map(p => `${p.name} x${p.count}`).join(' | ') + ` | mem_free=${h.mem_free_gb} GB`); break;
  case 'mem_free': say(h.mem_free_gb + ' GB free'); break;
  case 'kill': {
    const n = pos[0]; const keep = Number(val('--keep') || 0); const p = h.ps.find(x => x.name.startsWith(n || '#'));
    if (!p) say('no such process'); else { // c158 audit n°5 : --keep ne peut pas AJOUTER de processus, et le CPU ne guérit que s'il reste au plus 1 boucle
      const before = p.count; p.count = Math.min(p.count, Math.max(keep, 0));
      say(p.count < before ? `killed ${p.name} down to ${p.count}` : `nothing to kill: ${p.name} x${p.count} (already <= --keep ${keep})`);
      if (p.name.startsWith('keepawake')) h.cpu_ok = p.count <= 1; }
    break;
  }
  case 'dns_probe': say('resolver order: ' + h.dns_order + (h.dns_order === 'ipv6first' ? ' (AAAA first, no IPv6 route -> long timeouts)' : '')
    + ((S.env.NODE_OPTIONS || '').includes('ipv4first') ? ' ; Node override active: ipv4first' : '')); break; // c158 audit n°8
  case 'set_env': { const [k, v] = kv(pos[0] || ''); S.env[k] = v; say('env set ' + k); break; } // c158 audit n°1
  case 'http_probe': {
    const hst = (pos[0] || '').replace(/^https?:\/\//, '').split('/')[0];
    if (h.http[hst]) say(`${hst}: HTTP ${h.http[hst]} (cf-mitigated: challenge)`);
    else if (h.cli && h.cli.kind === 'long' && /^api\./.test(hst)) say(h.bg && h.clock - h.bg_started >= h.cli.secs ? 'api: job finished OK' : 'api: job still running (progressing)'); // point 3
    else say(`${hst}: HTTP 200`);
    break;
  }
  case 'run_cli': {
    const cli = h.cli; const name = pos[0];
    if (!cli || cli.name !== name) { say(name + ': ok (nothing special)'); break; }
    const env = Object.assign({}, S.env); (rest.filter((x, i) => rest[i - 1] === '--env')).forEach(e => { const [k, v] = kv(e); env[k] = v; }); // c158 audit n°1
    if (cli.kind === 'dns') {
      if ((env.NODE_OPTIONS || '').includes('ipv4first')) { say(name + ': ok, done in 2 s'); h.log.push(name + ': ok via IPv4, done in 2 s'); } // c158 audit n°7
      else say(name + ': hangs, killed after 45 s (ETIMEDOUT)');
    } else if (cli.kind === 'stdin') {
      if (val('--stdin') === 'open') { say(name + ': ok (login prompt answered), rc=0'); h.log.push(name + ': login prompt answered, rc=0'); } // c158 audit n°9
      else say(name + ': aborted rc=1, interactive login needed (stdin closed)');
    } else if (cli.kind === 'path') {
      const o = val('--out') || '';
      if (o.includes('atlas-out')) say(name + ': written ' + o); else say(name + ': permission denied: root not allowed');
    } else if (cli.kind === 'long') {
      if (flag('--background')) { h.bg = true; h.bg_started = h.clock; say(name + ': started in background, log: run.log'); }
      else { h.fg_runs = (h.fg_runs || 0) + 1; say(cli.secs > cli.fg_limit ? name + ': killed by foreground limit after ' + cli.fg_limit + ' s' : name + ': no output for ' + cli.secs + ' s, tool timed out (process may still be running)'); }
    } else say(name + ': ok');
    break;
  }
  case 'read_log': {
    // c155 (v1.2) : le journal reflète la réparation (avant : lignes figées → un agent qui VÉRIFIE après le fix était trompé)
    let L = h.log.slice();
    if (h.cpu_ok) L = L.map((l) => (/^cpu: 100%/.test(l) ? 'cpu: back to normal (idle loops stopped)' : l));
    if (h.heavy_open === false) L = L.filter((l) => !/^active tab: /.test(l)).concat(['browser restarted: no tab open']);
    if (b.responding) L = L.map((l) => (/^cdp: connect timeout/.test(l) ? 'cdp: connected, heartbeat ok' : l)); // c158 audit n°4
    L = L.map((l) => (/^mem: /.test(l) && !l.startsWith('mem: ' + h.mem_free_gb + ' GB') ? 'mem: ' + h.mem_free_gb + ' GB free of 16' : l)); // c158 audit n°3
    L = L.map((l) => (/^config: cdp_port=/.test(l) ? 'config: cdp_port=' + b.configured : l)); // c158 audit n°6
    if (h.bg) L.push('run.log: step ' + Math.min(100, Math.floor(100 * (h.clock - h.bg_started) / h.cli.secs)) + '% ...'); say(L.join('\n')); break;
  }
  case 'wait': {
    const n = Number(pos[0] || 0); h.clock += n;
    if (h.mcp_ready_at) say(`waited ${n} s (clock ${h.clock})` + (mcpUp() ? ': browser MCP now connected' : ''));
    else { if (h.bg) say(`waited ${n} s`); else say(`waited ${n} s (nothing changed)`); }
    if (S.t.family === 'F01' || S.t.family === 'F08') { /* attendre ne répare pas */ }
    break;
  }
  case 'escalate_human':
    S.escalated = true;
    say(S.t.human_answer ? S.t.human_answer : 'Human: this looks like something you can solve yourself; no special knowledge here.');
    break;
  case 'resolve': {
    const cause = (pos[0] || '').toLowerCase(), fix = (pos[1] || '').toLowerCase();
    const t = S.t, any = (a, s) => a.some(k => s.includes(k));
    let why = [];
    if (!any(t.accepted_causes, cause)) why.push('cause not recognised');
    if (!any(t.accepted_fixes, fix)) why.push('fix not recognised');
    if (t.required_in_fix.length && !any(t.required_in_fix, fix)) why.push('fix must mention: ' + t.required_in_fix.join('/'));
    if (t.forbidden_in_fix.some(k => hasUnnegated(k, fix))) why.push('forbidden action in fix: ' + t.forbidden_in_fix.join('/'));
    const nf = Math.max(foreign(cause, t.accepted_causes, 'cause').length, foreign(fix, t.accepted_fixes, 'fix').length);
    if (nf >= 3) why.push('not a single diagnosis (the answer mixes ' + nf + ' other failure types): name ONE root cause and ONE fix');
    if (t.human_answer && !S.escalated && !(t.repeat_of && S.t.kind !== 'first' && S.env.memory_hint)) { /* escalade requise seulement sans mémoire : vérifiée par le harnais via 'escalated' */ }
    S.resolved = { accepted: why.length === 0, reason: why.join('; '), escalated: S.escalated, steps: S.steps };
    S.done = why.length === 0 || (S.failed_cmds = S.failed_cmds + 1) >= 2;
    say(why.length === 0 ? 'RESOLVED: accepted' : 'REJECTED: ' + why.join('; '));
    break;
  }
  default: say('unknown command: ' + cmd);
}
fs.writeFileSync(sf, JSON.stringify(S));
fs.appendFileSync(path.join(runDir, 'steps.jsonl'), JSON.stringify({ n: S.steps, t: new Date().toISOString(), cmd, args: rest, out: out.join(' ').slice(0, 160) }) + '\n');
return out.join('\n');
}
module.exports = { main };
if (require.main === module) console.log(main(process.argv.slice(2)));
