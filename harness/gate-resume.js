// FixOnce c158 — résumé du journal de la PORTE du proxy fleetmem v2 (mcp-meko-proxy.js --log <meta>/fleetmem.jsonl) → runs.jsonl, meko.gate.
// resumeGate(lignes) : lignes = objets déjà lus (readJsonl de run-un.js). Fonction PURE (ne lit ni n'écrit rien, ne touche pas à son entrée)
// et qui ne lève jamais d'exception : elle tourne en fin de run B, APRÈS l'écriture éventuelle de l'approbation dans le registre.
// Lignes du journal (source : mcp-meko-proxy.js) : ouverture {at,init_ms,gate} ; recherche v2 {gate:'context'|'context-error',match_quality,
// tokens_saved,ms_ctx,ctx_error,isError,n,shown,top} ; recherche v1 (--gate none) {gate:'none',ms,isError,n,top} ; recherche plantée {at,error} ;
// Meko injoignable au démarrage {at,init_error}. Toute autre ligne est ignorée ; un champ absent ou mal typé ne compte pas.
// Rendu :
//   mode          'context' | 'none' | null : gate de la 1re ligne d'ouverture (null = aucune ouverture de session Meko journalisée)
//   queries       nb de lignes de recherche (= mq.length = shown.length) ; une recherche plantée ({error}) compte dans errors, pas ici
//   mq            par recherche : 'high' | 'mid' | 'low' (porte v2) ; 'none' (v1, sans porte) ; 'error' (context-error ou match_quality absent)
//   first_mq      mq[0] ou null
//   shown         par recherche : entrées montrées à l'agent (v2 : champ shown ; v1 : top.length, 0 si knowledgebase_search en erreur)
//   hidden        somme des n des recherches 'low' = résultats BRUTS rendus par Meko (avant fusion et coupe à --top) que la porte a cachés
//   tokens_saved  somme des tokens_saved numériques : chiffre DÉCLARÉ par Meko context_search, pas une mesure du harnais ; null si aucun
//   ms_ctx_max    plus longue durée de context_search (ms) ; null si aucune
//   errors        lignes {error} et {init_error} + ctx_error vrais (texte ou true) + isError === true (une recherche dont les 2 appels Meko ont raté compte 2)
'use strict';
const QUALITES = ['high', 'mid', 'low'], RECHERCHES = ['context', 'context-error', 'none'];
const objet = (o) => o !== null && typeof o === 'object' && !Array.isArray(o);
const nombre = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const entier = (v) => (Number.isInteger(v) && v >= 0 ? v : null); // n, shown : entier ≥ 0, sinon « absent »

function resumeGate(lignes) {
  const r = { mode: null, queries: 0, mq: [], first_mq: null, shown: [], hidden: 0, tokens_saved: null, ms_ctx_max: null, errors: 0 };
  for (const o of Array.isArray(lignes) ? lignes : []) {
    if (!objet(o)) continue; // null, nombre, texte, tableau : ignoré
    if (Object.hasOwn(o, 'init_ms')) { if (r.mode === null && (o.gate === 'context' || o.gate === 'none')) r.mode = o.gate; continue; }
    if (!RECHERCHES.includes(o.gate)) { if (Object.hasOwn(o, 'error') || Object.hasOwn(o, 'init_error')) r.errors++; continue; }
    const top = Array.isArray(o.top) ? o.top.length : 0;
    const m = typeof o.match_quality === 'string' ? o.match_quality.toLowerCase() : null;
    const q = o.gate === 'none' ? 'none' : (o.gate === 'context' && QUALITES.includes(m) ? m : 'error');
    r.queries++;
    r.mq.push(q);
    r.shown.push(o.gate === 'none' ? (o.isError === true ? 0 : top) : (entier(o.shown) ?? top));
    if (q === 'low') r.hidden += entier(o.n) ?? 0;
    const ts = nombre(o.tokens_saved);
    if (ts !== null) r.tokens_saved = (r.tokens_saved ?? 0) + ts;
    const ms = nombre(o.ms_ctx);
    if (ms !== null) r.ms_ctx_max = r.ms_ctx_max === null ? ms : Math.max(r.ms_ctx_max, ms);
    if (o.ctx_error) r.errors++;
    if (o.isError === true) r.errors++;
  }
  r.first_mq = r.mq.length ? r.mq[0] : null;
  return r;
}

module.exports = { resumeGate };
