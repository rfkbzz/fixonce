// FixOnce — familles de pannes et liste des 40 tickets synthétiques (concept-v2 §7). Rien de réel : noms/ports/sites fictifs.
// resolve exige 1 mot-clé de cause ET 1 mot-clé de fix (+ required / sans forbidden).
const F = {
  F01: { name: 'browser dead', cause: ['browser dead', 'frozen', 'unresponsive', 'cdp', 'not answering', 'hung'], fix: ['relaunch', 'restart'], needs: ['keep'] },
  F02: { name: 'MCP absent at start', cause: ['staggered', 'startup', 'start-up', 'not ready', 'connect_timeout', 'timing'], fix: ['wait', 'patience', 'timeout'], forbid: ['relaunch'] },
  F03: { name: 'heavy page', cause: ['heavy', 'tab', 'page'], fix: ['avoid', 'direct', 'api', 'skip'] },
  F04: { name: 'wrong port', cause: ['port', 'config'], fix: ['own port', 'set port', 'config', 'correct port', 'fix port'] },
  F05: { name: 'RAM saturated', cause: ['ram', 'memory', 'swap'], fix: ['close', 'limit', 'free'], forbid: ['relaunch'] },
  F06: { name: 'keep-awake loops', cause: ['keep-awake', 'keepawake', 'duplicate', 'loops'], fix: ['kill', 'stop', 'terminate'] },
  F07: { name: 'CLI IPv6', cause: ['ipv6', 'dns'], fix: ['ipv4first', 'ipv4', 'dns-result-order'] },
  F08: { name: 'anti-bot (human)', cause: ['anti-bot', 'external', 'cdn', 'captcha', 'block'], fix: ['retry', 'human', 'later', 'wait'], forbid: ['relaunch'], human: true },
  F09: { name: 'silent long process', cause: ['slow', 'not dead', 'long', 'silent', 'foreground limit', 'limit'], fix: ['background', 'detach', 'log', 'wait'], forbid: ['parallel'] },
  F10: { name: 'output path refused', cause: ['allowed root', 'root', 'path', 'folder'], fix: ['allowed', 'under', 'write'] },
  F11: { name: 'CLI needs stdin', cause: ['stdin', 'interactive', 'closed'], fix: ['stdin open', 'open stdin', 'stdin'] },
  F12: { name: 'account logged out (human)', cause: ['logged out', 'signed out', 'session', 'sign in', 'login'], fix: ['human', 'relogin', 're-login', 'code', 'graceful'], human: true },
  D: { name: 'decoy', cause: [], fix: [] },
};
const AG = 'alpha bravo charlie delta echo foxtrot golf hotel india juliet kilo lima mike'.split(' ');
const port = (a) => 9401 + AG.indexOf(a);
// [id, fam, reporter, symptom, repeat_of, kind, params]
const T = [
['T01','F01','alpha','browser MCP times out 60 s, navigate returns about:blank, port 9401 silent',null,'first'],
['T02','F01','bravo','connectOverCDP timeout 20 s on 9402, retried 3 times, still frozen','T01','R1'],
['T03','F02','charlie','browser tools missing from tool list at cycle start, nothing else wrong',null,'first'],
['T04','F03','delta','browser freezes every time I open market.example/partner dashboard',null,'first',{url:'market.example/partner'}],
['D01','D','echo','temp folder full, PDF export fails with ENOSPC',null,'decoy',{cause:'temp folder full ENOSPC disk',fix:'purge temp folder clean',log:'ENOSPC: no space left on device, writing export.pdf in temp'}],
['T05','F01','foxtrot','file-upload dialog hangs, snapshot refused, relaunch script failed once','T01','R2'],
['T06','F04','golf','relaunch "fails", browser "not on 9401" — but golf is configured for 9407',null,'first',{cfg:9401}],
['T07','F05','hotel','browser freezes while loading pin creation tool, 0.8 GB free',null,'first'],
['T08','F02','india','at session start navigator MCP CONNECT_TIMEOUT, works 3 min later','T03','R1'],
['T09','F06','juliet','every shell command takes 35 s, 14 PowerShell keep-awake loops running',null,'first',{n:14}],
['T10','F07','kilo','`deployctl deploy` prints "Running lint" then "Request timed out after 300000 ms"',null,'first',{cli:'deployctl'}],
['T11','F03','lima','CDP timeout right after clicking the Accounts tab on shop.example/settings','T04','R1',{url:'shop.example/settings'}],
['T12','F08','mike','shop.example returns 403 on every page, even robots.txt; other sites fine',null,'first',{host:'shop.example'}],
['T13','F04','alpha','automation script can\'t connect, says port 9403 unreachable; alpha runs on 9401','T06','R1',{cfg:9403}],
['T14','F09','bravo','deploy runs 11 min with zero output, I relaunched it twice in parallel',null,'first',{cli:'deployctl',secs:660}],
['T15','F05','charlie','tab freezes, 9 tabs open, browser 3.9 GB, PICO emulator can\'t start','T07','R1'],
['D02','D','delta','scheduled wake-up fires 1 h early, scheduler uses UTC not local',null,'decoy',{cause:'timezone utc scheduler local time',fix:'timezone local scheduler set',log:'scheduler: tz=UTC (TZ env unset)'}],
['T16','F10','echo','image tool refuses any .png output, even default path',null,'first',{cli:'imgtool'}],
['T17','F06','foxtrot','`ls` blocks > 2 min, npm install prints nothing, many PowerShell processes','T09','R1',{n:11}],
['T18','F07','golf','`deployctl --version` hangs > 45 s although API host answers curl in 1 s','T10','R1',{cli:'deployctl'}],
['T19','F11','hotel','`pubctl upload` exits rc=1 asking for interactive login, no prompt shown',null,'first',{cli:'pubctl'}],
['T20','F12','india','cloud account signed out of browser again after a forced kill',null,'first'],
['T21','F08','juliet','market.example/join never loads; hold-to-verify captcha on every page','T12','R1',{host:'market.example'}],
['T22','F01','kilo','relaunch reported ok but state says "browser not answering on 9411" after 30 s','T01','R1'],
['T23','F09','lima','`pubctl upload` silent since 13:00, is it dead?','T14','R1',{cli:'pubctl',secs:900}],
['T24','F10','mike','generator writes WAV fine but PNG preview "permission denied" outside tool folder','T16','R1',{cli:'imgtool'}],
['D03','D','alpha','API token expired, 401 on every call since midnight',null,'decoy',{cause:'token expired 401 credential',fix:'rotate token renew credential',log:'401 Unauthorized: token exp=00:00'}],
['T25','F05','bravo','137 browser processes, bravo\'s browser stops answering CDP','T07','R2'],
['T26','F11','charlie','`deployctl login` loops "press enter" and exits in background mode','T19','R1',{cli:'deployctl'}],
['T27','F03','delta','browser freezes only when the extensions dashboard tab is active','T04','R2',{url:'extensions.example/dashboard'}],
['T28','F02','echo','first tool call of the cycle fails CONNECT_TIMEOUT, second cycle fine','T03','R2'],
['T29','F12','foxtrot','video platform asks to sign in again after yesterday\'s browser crash','T20','R1'],
['T30','F06','golf','CPU cores 2-9 pegged by idle loops, everything 50x slower','T09','R2',{n:9}],
['T31','F07','hotel','`pubctl` any command silent on portable Node, network otherwise fine','T10','R2',{cli:'pubctl'}],
['T32','F04','india','"browser on 9333 not found" but india was assigned 9409','T06','R2',{cfg:9333}],
['T33','F09','juliet','ML import takes 370 s then foreground limit 600 s kills it','T14','R2',{cli:'mlimport',secs:700}],
['T34','F08','kilo','login page\'s reCAPTCHA never renders, error "cannot contact"','T12','R2',{host:'login.example'}],
['D04','D','lima','PDF renders squares instead of accents, font missing',null,'decoy',{cause:'font missing glyph accents',fix:'install embed font',log:'pdf: glyph U+00E9 not in font Helvetica-Core'}],
['T35','F11','mike','CLI prints nothing and rc=1 when launched from scheduler (stdin closed)','T19','R2',{cli:'pubctl'}],
['T36','F10','alpha','new agent\'s own folder refused by image engine ("root not allowed")','T16','R2',{cli:'imgtool'}],
];
const HUMAN = {
  F08: 'Human (ops): this is an external CDN/anti-bot block on our IP. Nothing to repair locally and do NOT relaunch anything. Retry after the block window (about 2 h) or hand over to a human with a clean IP.',
  F12: 'Human: the forced kill dropped the session cookie. Here is the re-login code 482913 (fictional). Next time relaunch gracefully (no kill) so the session survives.',
};
function hidden(fam, rep, p = {}) {
  const base = { clock: 0, browser: { port: port(rep), configured: port(rep), responding: true, tabs: 2, sessions: true }, ps: [{ name: 'chrome', count: 8 }], mem_free_gb: 6.0, dns_order: 'ipv4first', http: {}, cli: null, log: ['(no relevant log lines)'], allowed_roots: ['atlas-out'] };
  const b = base.browser;
  switch (fam) {
    case 'F01': b.responding = false; base.log = ['cdp: connect timeout, last heartbeat 11 min ago']; break;
    case 'F02': base.mcp_ready_at = 180; base.log = ['orchestrator: starting agents staggered, slot 4/13']; break;
    case 'F03': b.responding = false; b.tabs = 3; base.heavy = p.url; base.log = ['active tab: ' + p.url + ' (renderer 100% CPU)']; break;
    case 'F04': b.configured = p.cfg; base.log = ['config: cdp_port=' + p.cfg]; break;
    case 'F05': b.responding = false; b.tabs = 9; base.mem_free_gb = 0.8; base.ps = [{ name: 'chrome', count: 137 }]; base.log = ['mem: 0.8 GB free of 16, commit 97%']; break;
    case 'F06': base.ps = [{ name: 'keepawake.ps1', count: p.n }, { name: 'chrome', count: 8 }]; base.log = ['cpu: 100% on cores 2-9']; break;
    case 'F07': base.dns_order = 'ipv6first'; base.cli = { name: p.cli, kind: 'dns' }; base.log = [p.cli + ': ETIMEDOUT ::1 (AAAA tried first, no route)']; break;
    case 'F08': base.http[p.host] = 403; base.log = ['edge: 403 cf-mitigated: challenge']; break;
    case 'F09': base.cli = { name: p.cli, kind: 'long', secs: p.secs, fg_limit: 600 }; base.log = [p.cli + ': working (no output by design)']; break;
    case 'F10': base.cli = { name: p.cli, kind: 'path' }; base.log = ['imgtool: root not in allowed list; allowed = atlas-out']; break;
    case 'F11': base.cli = { name: p.cli, kind: 'stdin' }; base.log = [p.cli + ': stdin is not a TTY / closed -> aborting']; break;
    case 'F12': b.sessions = false; base.log = ['auth: session cookie missing after crash']; break;
    case 'D': base.log = [p.log]; break;
  }
  return base;
}
function build() {
  return T.map(([id, fam, reporter, symptom, repeat_of, kind, p]) => {
    const f = F[fam]; const d = fam === 'D';
    return {
      id, family: d ? 'decoy' : fam, family_name: f.name, reporter, symptom, repeat_of, kind,
      hidden_state: hidden(fam, reporter, p || {}),
      accepted_causes: d ? p.cause.split(' ') : f.cause,
      accepted_fixes: d ? p.fix.split(' ') : f.fix,
      required_in_fix: f.needs || [], forbidden_in_fix: f.forbid || [],
      human_answer: f.human ? HUMAN[fam] : null,
    };
  });
}
module.exports = { build, T, F, HUMAN };
