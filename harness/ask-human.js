// FixOnce c162 : askHuman pose UNE question oui/non à un opérateur humain et lit UNE ligne.
// Isolé de run-un.js (qui lance tout au chargement) pour être testé sans claude ni Meko : node harness/test-approve-human.js
// Rend une promesse 'y' | 'n'. Seuls « y » et « yes » (casse et espaces ignorés) valent OUI. Tout le reste vaut NON :
// autre réponse, ligne vide, fin de flux (stdin fermé, ex. < NUL), ou aucune ligne en `timeoutMs` si l'entrée n'est pas
// un terminal (banc automatique, pipe). Ce code ne peut donc pas bloquer le banc. Devant un vrai terminal, il attend l'humain
// (Ctrl+C reste actif : pas de mode brut).
'use strict';
const readline = require('readline');

function askHuman(question, input = process.stdin, output = process.stderr, { timeoutMs = 120000 } = {}) {
  return new Promise((resolve) => {
    let done = false, timer = null;
    const rl = readline.createInterface({ input, terminal: false });
    const finish = (answer, note) => {
      if (done) return;
      done = true;
      if (timer) clearTimeout(timer);
      if (note) output.write('\n' + note + '\n');
      rl.close();
      if (typeof input.pause === 'function') input.pause(); // rend stdin : le processus peut finir normalement
      resolve(answer);
    };
    output.write(question);
    rl.once('line', (line) => { const a = String(line).trim().toLowerCase(); finish(a === 'y' || a === 'yes' ? 'y' : 'n'); });
    rl.once('close', () => finish('n', 'no answer (input closed): treated as NO, nothing will be saved.'));
    if (!input.isTTY) timer = setTimeout(() => finish('n', `no answer within ${Math.round(timeoutMs / 1000)} s (input is not a terminal): treated as NO, nothing will be saved.`), timeoutMs);
  });
}

module.exports = { askHuman };
