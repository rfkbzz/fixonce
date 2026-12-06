#!/usr/bin/env node
// FixOnce — datapack de campagne du bras B (neuf et VIDE au départ, rempli seulement par les fix approuvés, dans l'ordre des tickets).
// Usage : node harness/meko-campagne.js creer <nom> [--fichier campagne-B.json]  → crée le datapack, écrit le registre (id, approbations : [])
//         node harness/meko-campagne.js voir [--fichier …]                        → imprime le registre
//         node harness/meko-campagne.js supprimer [--fichier …]                   → supprime le datapack Meko (registre gardé, marqué deleted)
'use strict';
const fs = require('fs'), path = require('path');
const { lireCle, client, scrub } = require('./meko-client');
const argv = process.argv.slice(2);
const opt = (n, d) => { const i = argv.indexOf('--' + n); return i >= 0 ? argv[i + 1] : d; };
const file = path.resolve(__dirname, opt('fichier', 'campagne-B.json'));
const cmd = argv[0];
(async () => {
  if (cmd === 'voir') { console.log(fs.readFileSync(file, 'utf8')); return; }
  const key = lireCle(); const mk = client(key); await mk.init('fixonce-campagne');
  if (cmd === 'creer') {
    const name = argv[1];
    if (!name || name.startsWith('--')) throw new Error('nom du datapack manquant');
    if (fs.existsSync(file)) { const old = JSON.parse(fs.readFileSync(file, 'utf8')); if (!old.deleted) throw new Error('registre déjà actif : ' + file + ' (datapack ' + old.datapack_id + ') — supprimer d\'abord'); }
    const cv = await mk.call('conversation_create', { agent_id: 'fixonce:harness', title: 'FixOnce campaign setup ' + name });
    const cid = cv.p && (cv.p.conversation_id || cv.p.id);
    if (!cid) throw new Error('conversation_create : ' + JSON.stringify(cv.p).slice(0, 200));
    const dp = await mk.call('datapack_create', { name, conversation_id: cid });
    const dpid = dp.p && (dp.p.datapack_id || dp.p.id);
    if (!dpid) throw new Error('datapack_create : ' + JSON.stringify(dp.p).slice(0, 200));
    const reg = { name, datapack_id: dpid, setup_conversation: cid, created: new Date().toISOString(), deleted: false, approvals: [] };
    fs.writeFileSync(file, JSON.stringify(reg, null, 1));
    console.log(scrub(JSON.stringify(reg, null, 1), key));
  } else if (cmd === 'supprimer') {
    const reg = JSON.parse(fs.readFileSync(file, 'utf8'));
    const del = await mk.call('datapack_delete', { datapack_id: reg.datapack_id, conversation_id: reg.setup_conversation });
    reg.deleted = !del.isError; reg.deleted_at = new Date().toISOString();
    fs.writeFileSync(file, JSON.stringify(reg, null, 1));
    console.log(scrub(JSON.stringify({ delete: del.p, deleted: reg.deleted }), key));
  } else {
    console.error('usage: node harness/meko-campagne.js creer <nom> | voir | supprimer [--fichier campagne-B.json]'); process.exit(2);
  }
})().catch((e) => { console.error('ERREUR', e.message); process.exit(1); });
