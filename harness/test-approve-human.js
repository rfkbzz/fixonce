#!/usr/bin/env node
// FixOnce c162 : test de askHuman (harness/ask-human.js) sans claude ni Meko, clavier simulé par des stream.PassThrough.
// Usage : node harness/test-approve-human.js  -> « 5/5 OK » (cas exigés) puis « n/n OK (extras) » ; code 0 seulement si TOUT passe.
'use strict';
const { PassThrough } = require('stream');
const { askHuman } = require('./ask-human');
const Q = 'Approve this fix and share it with the whole fleet? [y/N] ';

async function essai(nourrir, opts) {
  const input = new PassThrough(), output = new PassThrough();
  let vu = '';
  output.on('data', (d) => { vu += d; });
  const p = askHuman(Q, input, output, opts);
  nourrir(input);
  let t; // garde : un askHuman qui ne rend pas la main = ÉCHEC, jamais un test pendu
  const garde = new Promise((r) => { t = setTimeout(() => r('BLOQUÉ'), 3000); });
  const reponse = await Promise.race([p, garde]);
  clearTimeout(t);
  return { reponse, question: vu.includes(Q) };
}

const exiges = [
  ['« y »                 -> y', (i) => i.write('y\n'), 'y'],
  ['« YES »               -> y', (i) => i.write('YES\n'), 'y'],
  ['« n »                 -> n', (i) => i.write('n\n'), 'n'],
  ['ligne vide            -> n', (i) => i.write('\n'), 'n'],
  ['flux fermé sans ligne -> n', (i) => i.end(), 'n'],
];
const extras = [
  ['aucune ligne avant le délai (non-terminal, 0,2 s au lieu de 120 s) -> n', () => {}, 'n', { timeoutMs: 200 }],
  ['«  Yes » + Entrée Windows (\\r\\n)                      -> y', (i) => i.write('  Yes \r\n'), 'y'],
  ['« yes please » (seuls y / yes valent oui)            -> n', (i) => i.write('yes please\n'), 'n'],
  ['« y » puis Entrée 20 ms plus tard (2 morceaux)        -> y', (i) => { i.write('y'); setTimeout(() => i.write('\n'), 20); }, 'y'],
];

(async () => {
  let echecs = 0;
  for (const [liste, suffixe] of [[exiges, ''], [extras, ' (extras)']]) {
    let ok = 0;
    for (const [nom, nourrir, attendu, opts] of liste) {
      const { reponse, question } = await essai(nourrir, opts);
      const bon = reponse === attendu && question; // la question doit aussi avoir été affichée
      if (bon) ok++; else echecs++;
      console.log(`${bon ? 'OK   ' : 'ÉCHEC'} ${nom}${bon ? '' : `   (rendu : ${reponse}, question affichée : ${question})`}`);
    }
    console.log(`${ok}/${liste.length} OK${suffixe}`);
  }
  process.exit(echecs ? 1 : 0);
})();
