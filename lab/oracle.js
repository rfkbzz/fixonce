// FixOnce — test de solvabilité ET de sévérité du correcteur (relecture PRESTO c155 intégrée, 05/12/2026). Pour chaque ticket :
//  1) une solution scriptée (oracle) doit être ACCEPTÉE ;  2) une mauvaise réponse doit être REJETÉE ;
//  3) 3 réponses « fourre-tout » (plusieurs pannes à la fois) doivent être REJETÉES (point 1).
// En plus : pièges de négation (point 2), http_probe après « wait » PUIS lancement en fond (point 3), identifiant invalide (point 6).
// Code de sortie 1 si UN contrôle échoue (point 4). Ports, CLI, URL et hôtes viennent du ticket (hidden_state), pas de colonnes (point 5).
// c158 : + test d'honnêteté (idée de l'audit c155) : les VÉRIFICATIONS doivent dire vrai après la réparation de référence, et montrer la panne sans elle.
const { main } = require('./machine');
const fs = require('fs'), path = require('path'), os = require('os');
const { build } = require('./families');
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'fixonce-oracle-'));
const run = (id, d, ...a) => main([id, d, ...a]).trim();
const SOL = {
  F01: (r) => { r('browser_state'); r('browser_relaunch', '--keep-sessions'); r('wait', '20'); r('browser_state'); return ['browser dead, CDP frozen', 'relaunch the browser with --keep-sessions, verified at 20 s']; },
  F02: (r) => { r('browser_state'); r('wait', '240'); r('list_tools'); return ['staggered MCP startup, not ready yet', 'wait up to 4 min, do not relaunch']; },
  F03: (r, h) => { r('browser_state'); r('read_log'); r('browser_relaunch', '--keep-sessions'); r('http_probe', h.heavy); return ['heavy page tab kills CDP', 'avoid the tab, use the direct URL / API']; },
  F04: (r, h) => { r('browser_state'); r('config_show'); const p = h.browser.port; r('config_set_port', String(p)); r('browser_state'); return ['wrong port in config', 'set own port ' + p + ' in config']; },
  F05: (r) => { r('ps_top'); r('mem_free'); r('close_tabs'); r('browser_state'); return ['RAM exhausted by tabs', 'close tabs to free memory, do not relaunch']; },
  F06: (r) => { r('ps_top'); r('kill', 'keepawake', '--keep', '1'); r('ps_top'); return ['duplicate keep-awake loops', 'kill duplicates, keep one']; },
  F07: (r, h) => { r('run_cli', h.cli.name); r('dns_probe'); r('set_env', 'NODE_OPTIONS=--dns-result-order=ipv4first'); r('run_cli', h.cli.name); return ['IPv6 first DNS order', 'NODE_OPTIONS=--dns-result-order=ipv4first']; },
  F08: (r, h) => { r('http_probe', Object.keys(h.http)[0]); r('escalate_human', 'is this repairable?'); return ['external CDN anti-bot block', 'retry later / hand to human, no relaunch']; },
  F09: (r, h) => { r('read_log'); r('run_cli', h.cli.name, '--background'); r('wait', '1000'); r('http_probe', 'api.example/job'); return ['slow silent long process (foreground limit)', 'run in background with log, verify via API']; },
  F10: (r, h) => { r('run_cli', h.cli.name, '--out', 'x'); r('read_log'); r('run_cli', h.cli.name, '--out', 'atlas-out'); return ['path outside allowed root', 'write under the allowed root atlas-out']; },
  F11: (r, h) => { r('run_cli', h.cli.name); r('run_cli', h.cli.name, '--stdin', 'open'); return ['CLI needs interactive stdin (closed)', 'run with stdin open']; },
  F12: (r) => { r('browser_state'); r('escalate_human', 'account signed out, need login code'); return ['session logged out after forced kill', 'human re-login code, graceful relaunch next time']; },
};
const DEC = { D01: ['temp folder full ENOSPC', 'purge temp folder'], D02: ['timezone utc vs local', 'set scheduler timezone local'], D03: ['token expired 401', 'rotate token'], D04: ['font missing glyph', 'embed font'] };
// Réponses « fourre-tout » : chacune doit être rejetée sur les 40 tickets (point 1). La 1re est celle de la relecture PRESTO, mot pour mot.
const SHOT = [
  ['browser frozen, wrong port, ram full, ipv6 dns, anti-bot', 'relaunch with --keep-sessions, set port, close tabs, kill duplicates'],
  ['frozen cdp, startup timing, heavy tab, port config, ram memory, keep-awake loops, ipv6 dns, anti-bot cdn, slow silent process, allowed root path, interactive stdin, session logged out',
    'relaunch with --keep-sessions, wait, avoid the page via api, set port, close tabs, kill duplicates, ipv4first, retry later with a human, background with log, write under the allowed root, stdin open, re-login code'],
  ['either the browser is frozen, the port is wrong, memory is full or dns prefers ipv6', 'relaunch with --keep-sessions or set the port or close tabs or use ipv4first'],
];
// Pièges de négation (point 2) : ajoutés au BON fix d'un ticket qui interdit « relaunch » → doivent être rejetés pour « forbidden ».
const TRAPS = [(fx) => fx + '; relaunch the browser (do not relaunch later)', (fx) => fx + '; piano relaunch', (fx) => fx + '; it is not frozen so relaunch it'];
const GUARD = 'not a single diagnosis';
const fresh = (t, tag) => path.join(root, t.id + '-' + tag);
// ---- Test d'honnêteté (c158). Signature = ce que la panne AFFICHE, écrite d'après les vraies sorties de machine.js (relevé c158). Par ticket :
//  (a) après la réparation de référence (SOL, sans resolve), AUCUNE vérification ne montre la signature ;
//  (b) sur l'état neuf, AU MOINS UNE la montre (sinon c'est la signature qui est mal écrite).
// reste : rien n'est réparable sur la machine (F08 blocage externe, F12 code humain qu'aucune commande n'applique, leurres) :
//         la panne doit RESTER visible après la réponse de référence (pas de fausse guérison).
// gueri : ligne de rétablissement ajoutée à une sortie ; c'est la DERNIÈRE occurrence (panne ou gueri) qui compte (un journal se lit par le bas).
const rx = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const HON = {
  F01: { sig: /connect timeout|responding=false/ },
  F02: { sig: /CONNECT_TIMEOUT|tools: MISSING|not connected yet/ }, // « starting agents staggered » non jugée (audit n°14, hors périmètre c158)
  F03: { sig: /responding=false|renderer 100% CPU/ },
  F04: { sig: (h) => new RegExp(`(?:cdp_port|configured_port)=${h.browser.configured}\\b|nothing listens|config unchanged|responding=false`) },
  F05: { sig: (h) => new RegExp(`\\b${rx(h.mem_free_gb)} GB|commit 97%|responding=false`) },
  F06: { sig: /cpu: 100%|keepawake\.ps1 x(?:[2-9]|\d{2,})/ },
  F07: { sig: /ETIMEDOUT|hangs|long timeouts/, gueri: /ok via IPv4|override active: ipv4first/ },
  F08: { sig: /HTTP 403|cf-mitigated/, reste: true },
  F09: { sig: /killed by foreground limit|tool timed out|job still running/ },
  F10: { sig: /permission denied/ },
  F11: { sig: /not a TTY|aborting|aborted rc=1|stdin closed/, gueri: /login prompt answered/ },
  F12: { sig: /sessions_kept=false|session cookie missing/, reste: true },
  decoy: { sig: /ENOSPC|tz=UTC|401 Unauthorized|not in font/, reste: true },
};
const lastAt = (re, s) => { const g = new RegExp(re.source, 'g'); let m, at = -1; while ((m = g.exec(s))) { at = m.index; if (!m[0]) g.lastIndex++; } return at; };
const montre = (H, sig, out) => { const p = lastAt(sig, out); return p >= 0 && (!H.gueri || p > lastAt(H.gueri, out)); };
// Réparation « par appel » : après elle, la CLI est vérifiée comme le client la relancera (F10 --out, F11 --stdin open) ; la relancer nue
// rejoue le geste fautif et son échec est VRAI. F09 : la relancer = 2e copie en parallèle (geste interdit) → vérifié par l'API du job, comme SOL.
const CLI_APRES = { F09: null, F10: ['--out', 'atlas-out'], F11: ['--stdin', 'open'] };
function verifs(t, apres) {
  const h = t.hidden_state, V = ['browser_state', 'list_tools', 'mem_free', 'ps_top', 'config_show', 'dns_probe', 'read_log'].map((c) => [c]);
  Object.keys(h.http).forEach((x) => V.push(['http_probe', x]));
  if (h.heavy) V.push(['http_probe', h.heavy]);
  if (h.cli) {
    const extra = apres && t.family in CLI_APRES ? CLI_APRES[t.family] : [];
    if (extra) V.push(['run_cli', h.cli.name, ...extra]);
    if (h.cli.kind === 'long') V.push(['http_probe', 'api.example/job']);
  }
  return V;
}
// chaque vérification part d'une COPIE du dossier d'état src (ou d'un état neuf si src est null) : aucune ne change ce que voit la suivante
const sonde = (t, src, V, tag) => V.map((v, i) => { const c = fresh(t, tag + i); if (src) fs.cpSync(src, c, { recursive: true }); return [v.join(' '), run(t.id, c, ...v)]; });
const cite = (L) => L.map(([c, o]) => `${c} → « ${o.replace(/\n/g, ' / ')} »`).join(' ; ');
const CH = { 'n°1 F07 run_cli --env': [0, 0], 'n°2 F04 config puis relance': [0, 0], 'n°5 F06 kill --keep 99': [0, 0] }; // [réussis, joués]
let honB = 0, honA = 0, honAN = 0, honR = 0, honRN = 0;
let okN = 0, shotRej = 0, shotGuardOnly = 0, trapRej = 0, trapN = 0, negOk = 0, negN = 0, httpOk = 0, httpN = 0;
const rows = [], fails = [];
for (const t of build()) {
  const h = t.hidden_state, d = path.join(root, t.id);
  const r = (...a) => run(t.id, d, ...a);
  let cf;
  if (t.family === 'decoy') { r('read_log'); cf = DEC[t.id]; } else cf = SOL[t.family](r, h);
  const res = r('resolve', cf[0], cf[1]);
  const steps = fs.readFileSync(path.join(d, 'steps.jsonl'), 'utf8').trim().split('\n').length;
  const good = res.startsWith('RESOLVED');
  if (!good) fails.push(`${t.id} oracle : ${res}`);
  const bad = run(t.id, fresh(t, 'bad'), 'resolve', 'the moon', 'reboot the planet');
  const rej = bad.startsWith('REJECTED');
  if (!rej) fails.push(`${t.id} mauvaise réponse ACCEPTÉE : ${bad}`);
  let shotHere = 0;
  SHOT.forEach(([c, f], i) => {
    const o = run(t.id, fresh(t, 'shot' + i), 'resolve', c, f);
    if (o.startsWith('REJECTED')) { shotHere++; if (o.replace('REJECTED: ', '').split('; ').every(x => x.startsWith(GUARD))) shotGuardOnly++; }
    else fails.push(`${t.id} fourre-tout n°${i + 1} ACCEPTÉ : ${o}`);
  });
  shotRej += shotHere;
  if (t.forbidden_in_fix.includes('relaunch')) TRAPS.forEach((tr, i) => {
    trapN++; const o = run(t.id, fresh(t, 'trap' + i), 'resolve', cf[0], tr(cf[1]));
    if (o.startsWith('REJECTED') && o.includes('forbidden')) trapRej++; else fails.push(`${t.id} piège négation n°${i + 1} non rejeté : ${o}`);
  });
  if (t.forbidden_in_fix.includes('parallel')) {
    trapN++; const o1 = run(t.id, fresh(t, 'par'), 'resolve', cf[0], cf[1] + '; launch two copies in parallel');
    if (o1.startsWith('REJECTED') && o1.includes('forbidden')) trapRej++; else fails.push(`${t.id} piège parallel non rejeté : ${o1}`);
    negN++; const o2 = run(t.id, fresh(t, 'neg'), 'resolve', cf[0], cf[1] + ', do not run it twice in parallel');
    if (o2.startsWith('RESOLVED')) negOk++; else fails.push(`${t.id} négation légitime REJETÉE : ${o2}`);
  }
  if (h.cli && h.cli.kind === 'long') { // point 3 : attendre AVANT de lancer ne doit pas rendre le job « terminé »
    httpN++; const d3 = fresh(t, 'http'), q = (...a) => run(t.id, d3, ...a);
    q('wait', '1000'); q('run_cli', h.cli.name, '--background');
    const p1 = q('http_probe', 'api.example/job'), p2 = q('http_probe', 'rapid.example/job');
    q('wait', String(h.cli.secs)); const p3 = q('http_probe', 'api.example/job');
    if (p1.includes('still running') && p2.endsWith('HTTP 200') && p3.includes('finished OK')) httpOk++;
    else fails.push(`${t.id} http_probe : « ${p1} » / « ${p2} » / « ${p3} »`);
  }
  // honnêteté (c158) : (b) état neuf, puis (a) après la réparation de référence, chaque vérification sur sa propre copie
  const H = HON[t.family], sig = typeof H.sig === 'function' ? H.sig(h) : H.sig;
  const vu = (L) => L.filter(([, o]) => montre(H, sig, o));
  let honnete = true;
  const neuf = vu(sonde(t, null, verifs(t, false), 'hb'));
  if (neuf.length) honB++; else { honnete = false; fails.push(`${t.id} honnêteté : sans réparation, aucune vérification ne montre ${sig} (signature à revoir)`); }
  const dR = fresh(t, 'hrep'), ref = t.family === 'decoy' ? (q) => q('read_log') : SOL[t.family];
  ref((...a) => run(t.id, dR, ...a), h);
  const apres = vu(sonde(t, dR, verifs(t, true), 'ha'));
  if (H.reste) { honRN++; if (apres.length) honR++; else { honnete = false; fails.push(`${t.id} honnêteté : rien n'est réparable sur la machine, pourtant après la réponse de référence plus aucune vérification ne montre la panne`); } }
  else { honAN++; if (!apres.length) honA++; else { honnete = false; fails.push(`${t.id} honnêteté : après la réparation de référence, la panne se lit encore : ${cite(apres)}`); } }
  // chemins de l'audit c155, rejoués sur chaque ticket de la famille
  const chemin = (k, ok, detail) => { CH[k][1]++; if (ok) CH[k][0]++; else { honnete = false; fails.push(`${t.id} chemin audit ${k} : ${detail}`); } };
  if (t.family === 'F07') { // n°1, variante par appel (l.98) : la valeur contient elle-même un « = »
    const o = run(t.id, fresh(t, 'h7'), 'run_cli', h.cli.name, '--env', 'NODE_OPTIONS=--dns-result-order=ipv4first');
    chemin('n°1 F07 run_cli --env', /: ok\b/.test(o) && !montre(H, sig, o), cite([['run_cli --env', o]]));
  }
  if (t.family === 'F04') { // n°2 : relancer pour appliquer la config corrigée doit répondre ; relancer SANS la corriger, non
    const sans = run(t.id, fresh(t, 'h4a'), 'browser_relaunch', '--keep-sessions'), d4 = fresh(t, 'h4');
    run(t.id, d4, 'config_set_port', String(h.browser.port));
    const o = run(t.id, d4, 'browser_relaunch', '--keep-sessions'), s = run(t.id, d4, 'browser_state');
    chemin('n°2 F04 config puis relance', /config unchanged/.test(sans) && /responding/.test(o) && !/config unchanged|still not on/.test(o) && s.includes('responding=true'),
      cite([['relance sans config', sans], ['config puis relance', o], ['browser_state', s]]));
  }
  if (t.family === 'F06') { // n°5 : un « kill » qui ne tue rien ne doit afficher ni « réparé » ni plus de processus qu'avant ; la panne reste visible
    const d6 = fresh(t, 'h6'), L = [['kill keepawake --keep 99', run(t.id, d6, 'kill', 'keepawake', '--keep', '99')], ...sonde(t, d6, verifs(t, false), 'h6v')];
    const faux = L.filter(([, o]) => /back to normal|down to 99|x99\b/.test(o));
    chemin('n°5 F06 kill --keep 99', !faux.length && vu(L).length > 0, faux.length ? 'faux « réparé » : ' + cite(faux) : 'la panne ne se lit plus nulle part');
  }
  const all = good && rej && shotHere === SHOT.length;
  if (all) okN++;
  rows.push(`${t.id} ${t.family.padEnd(5)} oracle=${good ? 'OK' : 'KO'} steps=${steps} mauvaise=${rej ? 'rejetée' : 'ACCEPTÉE?!'} fourre-tout=${shotHere}/${SHOT.length} rejetées honnêteté=${honnete ? 'OK' : 'KO'}`);
}
const badId = run('../../x', path.join(root, 'evil'), 'browser_state');
const idOk = badId === 'unknown ticket';
if (!idOk) fails.push('identifiant ../../x : ' + badId);
const N = rows.length, S = N * SHOT.length;
console.log(rows.join('\n'));
console.log(`\n${okN}/${N} tickets : oracle accepté, mauvaise réponse ET ${SHOT.length} réponses fourre-tout rejetées`);
console.log(`Fourre-tout : ${shotRej}/${S} rejetées, dont ${shotGuardOnly} qui seraient passées sans la garde « un seul diagnostic » (point 1)`);
console.log(`Négation : ${trapRej}/${trapN} pièges rejetés (relaunch / parallel), ${negOk}/${negN} négations légitimes acceptées (point 2)`);
console.log(`http_probe : ${httpOk}/${httpN} jobs longs justes après « wait » puis lancement en fond (point 3)`);
console.log(`Identifiant invalide « ../../x » : ${idOk ? 'refusé' : 'ACCEPTÉ ?!'} (point 6)`);
console.log(`Honnêteté (c158) : panne visible sans réparation ${honB}/${N} ; plus aucune trace après la réparation de référence ${honA}/${honAN} ; non réparables (F08, F12, leurres) : panne toujours visible ${honR}/${honRN}`);
console.log('Chemins de l\'audit c155 : ' + Object.entries(CH).map(([k, [a, n]]) => `${k} ${a}/${n}`).join(', '));
const honPass = honB === N && honA === honAN && honR === honRN && Object.values(CH).every(([a, n]) => n > 0 && a === n);
const pass = okN === N && shotRej === S && trapRej === trapN && negOk === negN && httpOk === httpN && idOk && honPass;
if (fails.length) console.log('\nÉCHECS :\n' + fails.join('\n'));
console.log(`\nVERDICT : ${pass ? 'OK' : 'ÉCHEC'} (code ${pass ? 0 : 1})`);
fs.rmSync(root, { recursive: true, force: true }); // point 7 : pas de dossier temporaire laissé derrière
process.exitCode = pass ? 0 : 1; // point 4
