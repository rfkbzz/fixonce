#!/usr/bin/env node
// FixOnce — LOT de runs mesurés, en SÉRIE stricte et REPRENABLE : relancer la même commande saute ce qui est déjà VALIDE dans runs.jsonl.
// Usage : node run-lot.js (--tickets T01,T02 | --tous) [--bras A[,B]] [--seeds 1] [--model haiku] [--delai 600]
//                         [--max N] [--jusqua HH:MM] [--essai]            |   node run-lot.js --csv
// Test sans claude : + --faux --dossier <dossier temporaire> [--faux-lent T02] [--faux-stop T04] (faux run ~1 s, rien dans harnais/).
// Plan = seed (dehors) × ticket (dans l'ordre donné) × bras (dedans) : A et B d'un ticket se suivent, l'ordre des tickets est gardé.
// Un run = `node run-un.js <ticket> --arm X --model M --seed S --timeout (délai+30)` : c'est run-un.js qui écrit SA ligne dans runs.jsonl
// (run-lot n'y écrit jamais). Délai dépassé (arbre tué : taskkill /T /F) ou run invalide (plantage, pas d'événement result, erreur claude,
// outil machine absent, témoin pas vierge, 3 sources divergentes) → runs-invalides.jsonl + UNE relance en fin de lot ; jamais compté valide.
// Arrêt propre : --max (runs lancés dans cet appel, relances comprises), --jusqua (aucun run ne démarre après ; heure passée depuis
// moins de 12 h = déjà passée, sinon demain), fichier STOP (testé avant chaque run). Journal court lot.log ; verrou lot.lock.
// Bras B : refusé tant que prompt-systeme-B.txt ou mcp-B.json manque ; clé Meko lue UNE fois (coffre.js lire meko.api-key) au 1er run B,
// passée aux seuls enfants B par MEKO_API_KEY (jamais sur disque, ni dans un journal, ni à l'écran ; masquée si elle apparaît).
'use strict';
const fs = require('fs'), path = require('path'), { spawn, spawnSync, execFileSync } = require('child_process');
const argv = process.argv.slice(2);
const has = (n) => argv.includes('--' + n);
const opt = (n, d) => { const i = argv.indexOf('--' + n); return i >= 0 && argv[i + 1] !== undefined ? argv[i + 1] : d; };
const HARNAIS = __dirname, LAB = path.join(__dirname, '..', 'lab'), ATLAS = path.join(__dirname, '..', '..', '..');
const TOOL = 'mcp__fixonce__machine', B_FICHIERS = ['prompt-systeme-B.txt', 'mcp-B.json'], FAUSSE_CLE = 'FAUSSE-CLE-MEKO-TEST';
const USAGE = 'usage: node run-lot.js (--tickets T01,T02 | --tous) [--bras A[,B]] [--seeds N] [--model haiku] [--delai 600] [--max N] [--jusqua HH:MM] [--essai]\n' +
  '       node run-lot.js --csv        (test : + --faux --dossier <tmp> [--faux-lent T02] [--faux-stop T04])';
let CLE_MEKO = null, enfant = null, verrou = null;
const masque = (t) => (CLE_MEKO ? String(t).split(CLE_MEKO).join('***') : String(t));
const die = (m) => { console.error(masque(m)); process.exit(2); };
const cle = (o) => [o.ticket, o.arm, String(o.seed == null ? '1' : o.seed), o.model].join('|'); // ligne sans seed = seed 1
const taille = (f) => { try { return fs.statSync(f).size; } catch { return 0; } };
const parse = (txt) => txt.split(/\r?\n/).filter((l) => l.trim()).map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean);
const lireJsonl = (f) => (fs.existsSync(f) ? parse(fs.readFileSync(f, 'utf8')) : []);
const lireAjout = (f, depuis) => { try { return parse(fs.readFileSync(f).slice(depuis).toString('utf8')); } catch { return []; } };
const horo = () => { const d = new Date(), z = (n) => String(n).padStart(2, '0'); return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())} ${z(d.getHours())}:${z(d.getMinutes())}:${z(d.getSeconds())}`; };

// Un run est VALIDE seulement si claude a fini normalement, sur un témoin vierge qui avait l'outil, avec 3 sources d'étapes égales.
function raisonInvalide(s) {
  if (!s || typeof s !== 'object') return 'ligne illisible';
  if (s.spawnError) return 'claude non lancé ou coupé : ' + String(s.spawnError).slice(0, 120);
  if (s.signal) return 'claude tué (' + s.signal + ')';
  const r = s.result || {};
  if (typeof r.subtype !== 'string') return `aucun événement result : claude a planté (code ${s.exit})`;
  if (r.is_error && r.subtype !== 'error_max_budget_usd') return `claude en erreur (${r.subtype}) : ${String(r.text || '').slice(0, 100)}`;
  const w = s.witness || {}, tools = Array.isArray(w.tools) ? w.tools : [], mcp = Array.isArray(w.mcp) ? w.mcp : [];
  if (!tools.includes(TOOL)) return 'outil machine absent du témoin (MCP : ' + (mcp.map((m) => m.name + '=' + m.status).join(', ') || '?') + ')';
  if ((w.skills || 0) > 0 || (w.slash_commands || 0) > 0) return `témoin pas vierge (skills ${w.skills}, commandes ${w.slash_commands})`;
  if (s.arm === 'A' && tools.length !== 1) return 'témoin A pas vierge : ' + tools.join(', ');
  if (s.arm === 'B' && !mcp.some((m) => m.name === 'meko' && m.status === 'connected')) return 'bras B sans Meko connecté';
  const st = s.steps || {}, a = (st.by_tool || {})[TOOL] || 0, b = st.server_calls || 0, c = st.machine_steps || 0;
  if (a !== b || b !== c) return `3 sources divergentes (flux ${a}, serveur ${b}, machine ${c})`;
  return null;
}
const tokens = (s) => { const u = (s.result && s.result.usage) || {}; return ['in', 'cache_write', 'cache_read', 'out'].reduce((t, k) => t + (Number(u[k]) || 0), 0); };
const verdict = (s) => { const r = s.verdict && s.verdict.resolved; return !r ? 'non résolu' : r.accepted === true ? 'accepté' : 'refusé'; };

function etat(F) { // valides : 1re ligne valide par clé ; invalides : essais ratés (runs-invalides.jsonl + lignes invalides de runs.jsonl non déjà notées)
  const valides = new Map(), invalides = new Map(), notees = new Set();
  const ajoute = (k, r) => { if (!invalides.has(k)) invalides.set(k, []); invalides.get(k).push(r); };
  for (const e of lireJsonl(F.inval)) { ajoute(cle(e), e.raison); if (e.run) notees.add(e.run); }
  for (const s of lireJsonl(F.runs)) { const r = raisonInvalide(s), k = cle(s); if (!r) { if (!valides.has(k)) valides.set(k, s); } else if (!notees.has(s.run)) ajoute(k, r); }
  return { valides, invalides };
}

function tuerArbre(pid) {
  if (process.platform === 'win32') spawnSync('taskkill', ['/T', '/F', '/PID', String(pid)], { stdio: 'ignore', windowsHide: true, timeout: 120000 });
  else try { process.kill(pid, 'SIGKILL'); } catch { /* déjà mort */ }
}
function executer(args, env, delaiMs, onPid) { // lance node <args>, tue l'ARBRE si le délai est dépassé
  return new Promise((resolve) => {
    let out = '', err = '', tue = false, fini = false, t2 = null;
    const c = spawn(process.execPath, args, { cwd: HARNAIS, env, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
    enfant = c; onPid(c.pid);
    c.stdout.setEncoding('utf8'); c.stderr.setEncoding('utf8');
    c.stdout.on('data', (d) => { if (out.length < 4e6) out += d; });
    c.stderr.on('data', (d) => { if (err.length < 1e5) err += d; });
    const finir = (code, signal) => { if (fini) return; fini = true; clearTimeout(t); clearTimeout(t2); enfant = null; onPid(null); resolve({ code, signal, out, err, tue }); };
    const t = setTimeout(() => { tue = true; tuerArbre(c.pid); t2 = setTimeout(() => finir(null, 'tué'), 30000); }, delaiMs);
    c.on('error', (e) => { err += '\n' + e.message; finir(null, null); });
    c.on('close', finir);
  });
}

const vivant = (pid) => { if (!pid) return false; try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } };
function prendreVerrou(f, stop) {
  if (fs.existsSync(f)) {
    let v = {}; try { v = JSON.parse(fs.readFileSync(f, 'utf8')); } catch { /* verrou abîmé = périmé */ }
    if (vivant(v.pid)) die(`Un lot tourne déjà (PID ${v.pid}, depuis ${v.depuis}). Arrêt propre : crée ${stop}. (Si c'est faux : supprime ${f})`);
    if (vivant(v.enfant)) die(`Un run orphelin d'un lot coupé tourne encore (PID ${v.enfant}) : attends sa fin, ou taskkill /T /F /PID ${v.enfant}. (Si c'est faux : supprime ${f})`);
    fs.unlinkSync(f);
  }
  verrou = { f, pid: process.pid, depuis: new Date().toISOString(), enfant: null };
  try { fs.writeFileSync(f, JSON.stringify(verrou), { flag: 'wx' }); } catch { verrou = null; die('Un autre lot vient de démarrer (' + f + ').'); }
}
const majVerrou = (pid) => { if (verrou) { verrou.enfant = pid; try { fs.writeFileSync(verrou.f, JSON.stringify(verrou)); } catch { /* sans effet sur le run */ } } };
process.on('exit', () => { if (verrou) try { const v = JSON.parse(fs.readFileSync(verrou.f, 'utf8')); if (v.pid === process.pid) fs.unlinkSync(verrou.f); } catch { /* déjà libre */ } });
for (const sig of ['SIGINT', 'SIGTERM', 'SIGHUP', 'SIGBREAK']) process.on(sig, () => { if (enfant) tuerArbre(enfant.pid); console.error(`run-lot : interrompu (${sig}), run en cours tué (il sera relancé au prochain appel).`); process.exit(130); });

function cleMeko(faux) { // lue UNE seule fois par lot, au 1er run B ; jamais écrite ni affichée
  if (CLE_MEKO) return CLE_MEKO;
  if (faux) return (CLE_MEKO = FAUSSE_CLE); // --faux : jamais la vraie clé
  let v = (process.env.MEKO_API_KEY || '').trim(); // d'abord l'environnement (cas général, dépôt public)
  const coffre = path.join(ATLAS, 'outils', 'coffre.js'); // sinon le coffre local de l'auteur, s'il existe
  if (!v && fs.existsSync(coffre)) { try { v = execFileSync(process.execPath, [coffre, 'lire', 'meko.api-key'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 300000, windowsHide: true }).trim(); } catch { v = ''; } }
  if (!v || /\s/.test(v)) throw new Error('Meko API key missing: set MEKO_API_KEY in the environment (arm B impossible, batch stopped).');
  return (CLE_MEKO = v);
}

function apiMs(s) { // run-un.js garde duration_api_ms depuis v1.1 ; runs plus anciens : on le lit dans le flux brut s'il existe encore
  if (s.result && s.result.duration_api_ms != null) return s.result.duration_api_ms;
  try {
    const l = fs.readFileSync(path.join(s.run, 'meta', 'stream.jsonl'), 'utf8').trim().split(/\r?\n/);
    for (let i = l.length - 1; i >= 0; i--) { try { const e = JSON.parse(l[i]); if (e.type === 'result') return e.duration_api_ms != null ? e.duration_api_ms : ''; } catch { /* ligne non JSON */ } }
  } catch { /* flux effacé */ }
  return '';
}
function exporterCsv(F) {
  const cols = ['ticket', 'famille', 'bras', 'seed', 'modele', 'accepte', 'etapes', 'tokens_total', 'duration_api_ms', 'cout_usd', 'duration_ms', 'wall_ms'];
  const cell = (v) => { v = v == null ? '' : String(v); return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
  const vus = new Set(), lignes = []; let inval = 0, doublons = 0, sansApi = 0;
  for (const s of lireJsonl(F.runs)) {
    if (raisonInvalide(s)) { inval++; continue; }
    const k = cle(s); if (vus.has(k)) { doublons++; continue; } vus.add(k);
    const r = s.result || {}, api = apiMs(s); if (api === '') sansApi++;
    lignes.push([s.ticket, s.family, s.arm, s.seed == null ? '1' : s.seed, s.model, verdict(s) === 'accepté' ? 1 : 0, (s.steps || {}).machine_steps, tokens(s), api, r.cost_usd, r.duration_ms, s.wall_ms]);
  }
  fs.writeFileSync(F.csv, [cols, ...lignes].map((l) => l.map(cell).join(',')).join('\n') + '\n');
  console.log(`CSV : ${lignes.length} runs valides → ${F.csv}` + (inval ? ` ; ${inval} ligne(s) invalide(s) ignorée(s)` : '') + (doublons ? ` ; ${doublons} doublon(s) ignoré(s) (1re ligne valide gardée)` : '') + (sansApi ? ` ; duration_api_ms vide pour ${sansApi} (flux effacé)` : ''));
}

function fauxEnfant() { // remplace run-un.js en --faux : même format de ligne, écrit dans --dossier
  const tid = opt('faux-enfant'), arm = opt('arm', 'A'), seed = opt('seed', '1'), model = opt('model', 'haiku'), D = opt('dossier');
  if (has('lent')) { // dépasse le délai : un petit-enfant (comme claude.exe) + attente sans fin → le lot doit tuer l'ARBRE
    const p = process.platform === 'win32' ? spawn('ping', ['-n', '3600', '127.0.0.1'], { stdio: 'ignore', windowsHide: true }) : spawn('sleep', ['3600'], { stdio: 'ignore' });
    fs.appendFileSync(path.join(D, 'faux-petits-enfants.txt'), p.pid + '\n');
    setInterval(() => {}, 1 << 30);
    return;
  }
  setTimeout(() => {
    const n = Number(tid.slice(1)) + 100 * Number(seed) + (arm === 'B' ? 50 : 0), steps = 10 + (n % 7);
    const run = path.join(D, 'runs', `${tid}-${arm}-${seed}-${Date.now()}`); fs.mkdirSync(path.join(run, 'meta'), { recursive: true });
    fs.writeFileSync(path.join(run, 'meta', 'stream.jsonl'), JSON.stringify({ type: 'result', subtype: 'success', duration_api_ms: 15000 + n }) + '\n');
    const u = { in: 10 + n, cache_write: 4000 + n, cache_read: 20000 + n, out: 1500 + n };
    const sum = { when: new Date().toISOString(), faux: true, ticket: tid, family: JSON.parse(fs.readFileSync(path.join(LAB, 'tickets', tid + '.json'), 'utf8')).family, arm, seed, model, run,
      exit: 0, signal: null, spawnError: null, wall_ms: 1000,
      witness: { tools: arm === 'B' ? [TOOL, 'mcp__meko__memory_search'] : [TOOL], mcp: [{ name: 'fixonce', status: 'connected' }].concat(arm === 'B' ? [{ name: 'meko', status: 'connected' }] : []), skills: 0, slash_commands: 0 },
      result: { subtype: 'success', is_error: false, num_turns: steps + 1, duration_ms: 20000 + n, cost_usd: 0.002, usage: { ...u, total: u.in + u.cache_write + u.cache_read + u.out }, denials: [], text: 'faux run' },
      steps: { tool_uses: steps, by_tool: { [TOOL]: steps }, server_calls: steps, machine_steps: steps },
      verdict: { resolved: { accepted: n % 3 !== 0, reason: '', steps }, escalated: false, done: true },
      env_meko: !!process.env.MEKO_API_KEY }; // présence seulement, jamais la valeur
    fs.appendFileSync(path.join(D, 'runs.jsonl'), JSON.stringify(sum) + '\n');
    if (has('creer-stop')) fs.writeFileSync(path.join(D, 'STOP'), 'créé par le faux run ' + tid + '\n'); // simule « STOP posé pendant un run »
    console.log(JSON.stringify(sum, null, 1));
  }, 1000);
}

async function main() {
  const faux = has('faux');
  let D = HARNAIS;
  if (faux) {
    if (!opt('dossier')) die('--faux exige --dossier <dossier temporaire> (jamais le vrai harnais).');
    D = path.resolve(opt('dossier'));
    if (D.toLowerCase() === path.resolve(HARNAIS).toLowerCase()) die('--faux : --dossier ne peut pas être le vrai harnais.');
    fs.mkdirSync(D, { recursive: true });
  } else if (has('dossier')) die('--dossier ne sert qu\'avec --faux (run-un.js écrit toujours dans harnais/runs.jsonl).');
  const F = { runs: path.join(D, 'runs.jsonl'), inval: path.join(D, 'runs-invalides.jsonl'), log: path.join(D, 'lot.log'), stop: path.join(D, 'STOP'), csv: path.join(D, 'runs.csv'), lock: path.join(D, 'lot.lock') };
  if (has('csv')) return exporterCsv(F);

  const dispo = fs.readdirSync(path.join(LAB, 'tickets')).filter((f) => /^[A-Z]\d{2}\.json$/.test(f)).map((f) => f.slice(0, -5)).sort();
  const tickets = has('tous') ? dispo : opt('tickets') ? opt('tickets').split(',').map((s) => s.trim().toUpperCase()).filter(Boolean) : die(USAGE);
  const inconnus = tickets.filter((t) => !dispo.includes(t)); if (inconnus.length) die('Ticket(s) inconnu(s) : ' + inconnus.join(', ') + ' (pas dans lab/tickets/).');
  const bras = [...new Set(opt('bras', 'A').split(',').map((s) => s.trim().toUpperCase()).filter(Boolean))];
  const nSeeds = Number(opt('seeds', '1')), model = opt('model', 'haiku'), delai = Number(opt('delai', '600'));
  const max = has('max') ? Number(opt('max')) : Infinity;
  if (!Number.isInteger(nSeeds) || nSeeds < 1) die('--seeds : un entier ≥ 1.');
  if (!(delai > 0)) die('--delai : des secondes, > 0.');
  if (has('max') && !(Number.isInteger(max) && max >= 0)) die('--max : un entier ≥ 0.');
  let fin = null;
  if (has('jusqua')) {
    const m = /^(\d{1,2}):(\d{2})$/.exec(opt('jusqua', '')); if (!m || +m[1] > 23 || +m[2] > 59) die('--jusqua : HH:MM (heure locale).');
    fin = new Date(); fin.setHours(+m[1], +m[2], 0, 0);
    if (fin <= Date.now() && Date.now() - fin >= 12 * 3600e3) fin.setDate(fin.getDate() + 1); // 23:00 → 06:00 = demain matin
  }
  for (const b of bras) {
    if (!/^[A-Z]$/.test(b)) die('Bras invalide : ' + b + ' (une lettre : A, B…).');
    if (b === 'B') {
      const ou = faux ? D : HARNAIS, manque = B_FICHIERS.filter((f) => !fs.existsSync(path.join(ou, f)));
      if (manque.length) die(`Bras B refusé : pas encore prêt, il manque ${manque.map((f) => path.join(ou, f)).join(' et ')} (prompt système et config MCP Meko du bras B). Le coffre n'a pas été lu. Lance --bras A seul, ou prépare d'abord ces fichiers.`);
    } else if (!faux && !fs.existsSync(path.join(HARNAIS, `prompt-systeme-${b}.txt`))) die(`Bras ${b} refusé : ${path.join(HARNAIS, 'prompt-systeme-' + b + '.txt')} manque.`);
  }
  const plan = [];
  for (let s = 1; s <= nSeeds; s++) for (const t of tickets) for (const b of bras) plan.push({ ticket: t, arm: b, seed: String(s), model });
  const nom = (p) => `${p.ticket} ${p.arm} s${p.seed}`;
  const E0 = etat(F);

  if (has('essai')) {
    console.log(`Plan : ${plan.length} runs = ${tickets.length} ticket(s) × bras ${bras.join(',')} × ${nSeeds} seed(s), modèle ${model} ; ordre seed > ticket > bras ; délai ${delai} s.` + (faux ? ' [--faux : ' + D + ']' : ''));
    let fait = 0, neuf = 0, inv = 0;
    for (const p of plan) {
      const s = E0.valides.get(cle(p)), ko = E0.invalides.get(cle(p));
      if (s) { fait++; console.log(`  ${nom(p)}  fait (${verdict(s)}, ${(s.steps || {}).machine_steps} ét., ${tokens(s)} tok)`); }
      else if (ko) { inv++; console.log(`  ${nom(p)}  invalide ×${ko.length} (${ko[ko.length - 1]}) → à relancer`); }
      else { neuf++; console.log(`  ${nom(p)}  à lancer`); }
    }
    console.log(`Bilan : ${fait} fait(s), ${neuf} à lancer, ${inv} invalide(s) à relancer.` + (fs.existsSync(F.stop) ? ` ATTENTION : ${F.stop} existe (un lot refuserait de démarrer).` : '') + ' Rien n\'a été lancé (--essai).');
    return;
  }

  if (fs.existsSync(F.stop)) die(`Fichier STOP présent (${F.stop}) : supprime-le pour lancer un lot.`);
  prendreVerrou(F.lock, F.stop);
  const journal = (l) => { l = masque(`${horo()}  ${l}`); fs.appendFileSync(F.log, l + '\n'); console.log(l); };
  const aFaire = plan.filter((p) => !E0.valides.has(cle(p)));
  journal(`— lot : ${aFaire.length} à lancer / ${plan.length} (${plan.length - aFaire.length} déjà faits) ; délai ${delai} s` + (has('max') ? ` ; max ${max}` : '') + (fin ? ` ; jusqu'à ${fin.toLocaleString('fr-FR')}` : '') + (faux ? ' ; FAUX runs' : ''));
  let lances = 0, nValides = 0, nInvalides = 0;
  const raisonArret = () => {
    if (fs.existsSync(F.stop)) return `fichier STOP trouvé (${F.stop}) : arrêt propre. Supprime-le puis relance la même commande pour reprendre.`;
    if (lances >= max) return `--max ${max} atteint : arrêt propre.`;
    if (fin && Date.now() >= fin.getTime()) return `--jusqua ${opt('jusqua')} atteint : aucun nouveau run ne démarre.`;
    return null;
  };
  async function lancer(p, relance) {
    const env = { ...process.env }; delete env.MEKO_API_KEY;
    if (p.arm === 'B') env.MEKO_API_KEY = cleMeko(faux); // seul passage de la clé : l'environnement de l'enfant B
    const args = faux
      ? [__filename, '--faux-enfant', p.ticket, '--arm', p.arm, '--seed', p.seed, '--model', p.model, '--dossier', D].concat(p.ticket === opt('faux-lent') ? ['--lent'] : [], p.ticket === opt('faux-stop') ? ['--creer-stop'] : [])
      : [path.join(HARNAIS, 'run-un.js'), p.ticket, '--arm', p.arm, '--model', p.model, '--seed', p.seed, '--timeout', String(delai + 30)];
    const avant = taille(F.runs), t0 = Date.now();
    const r = await executer(args, env, delai * 1000, majVerrou);
    const duree = Date.now() - t0;
    let s = null; try { s = JSON.parse(r.out); } catch { /* pas de résumé sur stdout */ }
    if (!s || cle(s) !== cle(p)) s = lireAjout(F.runs, avant).filter((x) => cle(x) === cle(p)).pop() || null; // la ligne écrite pendant CE run
    let raison;
    if (s && !raisonInvalide(s)) raison = null;
    else if (r.tue) raison = `délai dépassé (${delai} s) : arbre du processus tué`;
    else if (s) raison = raisonInvalide(s);
    else raison = `run-un.js a planté (code ${r.code}) : ` + (masque(r.err).trim().split(/\r?\n/).slice(-2).join(' | ').slice(0, 200) || 'aucun résumé');
    const quoi = `${nom(p)}${relance ? ' (relance)' : ''}`;
    if (!raison) { nValides++; journal(`${quoi}  ${verdict(s)}  ${(s.steps || {}).machine_steps} ét.  ${tokens(s)} tok  ${Math.round(duree / 1000)} s`); return true; }
    nInvalides++;
    fs.appendFileSync(F.inval, masque(JSON.stringify({ when: new Date().toISOString(), ticket: p.ticket, arm: p.arm, seed: p.seed, model: p.model, raison, duree_s: Math.round(duree / 1000), relance, run: (s && s.run) || null })) + '\n');
    journal(`${quoi}  INVALIDE : ${raison}  - ét.  - tok  ${Math.round(duree / 1000)} s` + (relance ? '  (déjà relancé une fois : laissé de côté)' : '  → relance en fin de lot'));
    return false;
  }
  const aRelancer = [];
  async function passe(liste, relance) {
    for (const p of liste) {
      const arret = raisonArret(); if (arret) return arret;
      if (etat(F).valides.has(cle(p))) continue; // devenu valide entre-temps (run orphelin terminé…) : pas de doublon
      lances++;
      if (!(await lancer(p, relance)) && !relance) aRelancer.push(p);
    }
    return null;
  }
  let arret = await passe(aFaire, false);
  if (!arret && aRelancer.length) { journal(`— relance unique des ${aRelancer.length} invalide(s) : ${aRelancer.map(nom).join(', ')}`); arret = await passe(aRelancer, true); }
  const reste = plan.filter((p) => !etat(F).valides.has(cle(p))).length;
  journal(`— fin : ${lances} lancé(s) (${nValides} valide(s), ${nInvalides} invalide(s)) ; reste ${reste} à faire sur ${plan.length} ; ` + (arret || 'plan parcouru.'));
}

if (has('faux-enfant')) fauxEnfant();
else main().catch((e) => { console.error('run-lot : ' + masque(e && e.message ? e.message : e)); process.exit(1); });
