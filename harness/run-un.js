#!/usr/bin/env node
// FixOnce — UN run mesuré : `claude -p` dans un témoin VIERGE (%TEMP%, aucun outil intégré), seul outil = la machine en MCP local.
// Usage : node run-un.js <ticketId> [--arm A|B] [--model haiku] [--seed 1] [--timeout 300] [--budget 0.50] [--prompt <fichier système>]
//         [--campagne <registre B>]  (bras B : défaut harness/campagne-B.json, créé par `node harness/meko-campagne.js creer <nom>`)
// Sorties : <run>/meta/stream.jsonl (flux brut), <run>/meta/resume.json, + 1 ligne dans harness/runs.jsonl. Imprime le résumé.
// Recette du témoin (claude 2.1.316, --help lu au c150) : cwd vide hors de l'arbre atlas ; --tools "" (aucun outil intégré) ;
// --strict-mcp-config + --mcp-config (seul notre serveur) ; --setting-sources "" ; --disable-slash-commands (aucune skill) ;
// --system-prompt (prompt maîtrisé, identique entre runs) ; --allowedTools mcp__fixonce__machine + --permission-mode dontAsk
// + --permission-prompts none (rien ne peut rester bloqué sur une autorisation) ; --no-session-persistence ; --max-budget-usd.
// Bras B (c154) : + serveur Meko HTTP (clé en variable d'environnement, jamais sur disque) réduit à UN outil visible,
// knowledgebase_search (les 56 autres en --disallowedTools : c153, tour ÷5). Mesuré c154 : une mémoire promue SORT de memory_search
// et n'est trouvable que par knowledgebase_search (harness/c154-promote.json). L'agent ne peut rien écrire dans Meko :
// c'est le HARNAIS qui ouvre la conversation (conversation_create), y verse la trace de chaque étape (conversation_add_message),
// et, SEULEMENT si l'oracle accepte la cause et le fix, écrit la mémoire SYMPTOM / ROOT CAUSE / FIX / VERIFY / SCOPE / SOURCE
// (memory_add) puis la promeut dans la base partagée (memory_promote) = l'approbateur. Pas d'auto-approbation possible (S5).
'use strict';
const fs = require('fs'), path = require('path'), os = require('os'), { spawnSync, execFileSync } = require('child_process');
const { resumeGate } = require('./gate-resume'); // c158 : journal de la porte du proxy (meta/fleetmem.jsonl) résumé dans meko.gate
const argv = process.argv.slice(2);
const opt = (n, d) => { const i = argv.indexOf('--' + n); return i >= 0 ? argv[i + 1] : d; };
const tid = argv[0];
if (!tid || tid.startsWith('--')) { console.error('usage: node run-un.js <ticketId> [--arm A|B] [--model haiku] [--seed 1]'); process.exit(2); }
const arm = opt('arm', 'A'), model = opt('model', 'haiku'), seed = opt('seed', '1');
const timeoutS = Number(opt('timeout', '300')), budget = opt('budget', '0.50');
const isB = arm === 'B';
// --mem proxy (défaut, c154 fin) : serveur stdio fleetmem = 1 outil compact, ids liés côté serveur ; --mem http : Meko direct (v1-v3 du c154)
const MEM = opt('mem', 'proxy');
// --approve oracle (défaut, inchangé) | human (c162, démo) : si l'oracle accepte, un opérateur humain relit la fiche et répond y/N au clavier
const APPROVE = opt('approve', 'oracle'), humanGate = APPROVE === 'human';
if (!['oracle', 'human'].includes(APPROVE)) { console.error('--approve oracle|human (reçu : ' + APPROVE + ')'); process.exit(2); }
if (humanGate && !isB) { console.error('--approve human : seulement avec --arm B (le bras A n\'écrit aucune mémoire)'); process.exit(2); }
const sysFile = opt('prompt', path.join(__dirname, 'prompt-systeme-' + (isB && MEM !== 'http' ? 'B-proxy' : arm) + '.txt'));
const LAB = path.join(__dirname, '..', 'lab');
const ticket = JSON.parse(fs.readFileSync(path.join(LAB, 'tickets', tid + '.json'), 'utf8'));
const KB_TOOL = MEM === 'http' ? 'mcp__meko__knowledgebase_search' : 'mcp__fleetmem__fleet_memory_search';
const CHECKS = ['browser_state', 'mem_free', 'ps_top', 'config_show', 'dns_probe', 'http_probe', 'read_log', 'run_cli', 'list_tools'];
const REPAIRS = ['browser_relaunch', 'close_tabs', 'config_set_port', 'kill', 'set_env', 'browser_open'];
const norm = (s) => String(s || '').toLowerCase().replace(/-/g, '');
const readJsonl = (f) => (fs.existsSync(f) ? fs.readFileSync(f, 'utf8').split('\n').filter(Boolean).map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean) : []);

(async () => {
  // claude : chemin absolu de l'exécutable (pas de shell → les arguments vides "" passent tels quels)
  let claudeBin = opt('claude', null);
  if (!claudeBin) {
    const found = execFileSync('where.exe', ['claude'], { encoding: 'utf8' }).split(/\r?\n/).map(s => s.trim()).filter(Boolean);
    claudeBin = found.find(f => /\.exe$/i.test(f));
    if (!claudeBin) { console.error('claude.exe introuvable (where claude = ' + found.join(' ; ') + ')'); process.exit(3); }
  }

  const root = fs.mkdtempSync(path.join(os.tmpdir(), `fixonce-${tid}-${arm}-${seed}-`));
  const work = path.join(root, 'work'); // cwd du témoin : VIDE
  const meta = path.join(root, 'meta'); // état machine, config MCP, journaux : hors du cwd
  fs.mkdirSync(work); fs.mkdirSync(meta);
  const servers = { fixonce: { type: 'stdio', command: process.execPath, args: [path.join(__dirname, 'mcp-machine.js'), tid, meta] } };
  let SYS = fs.readFileSync(sysFile, 'utf8').trim();
  let allowed = 'mcp__fixonce__machine', disallowed = null, env = process.env;

  // ---- Bras B : registre de campagne, conversation ouverte par le harnais, Meko réduit à knowledgebase_search ----
  let mk = null, key = null, reg = null, regFile = null, cid = null, agentId = null;
  const mekoInfo = isB ? { datapack: null, conversation: null, init_ms: null, errors: [] } : null;
  if (isB) {
    const M = require('./meko-client');
    regFile = path.resolve(opt('campagne', path.join(__dirname, 'campagne-B.json')));
    if (!fs.existsSync(regFile)) { console.error('bras B : registre absent ' + regFile + ' → node harness/meko-campagne.js creer <nom>'); process.exit(4); }
    reg = JSON.parse(fs.readFileSync(regFile, 'utf8'));
    if (reg.deleted) { console.error('bras B : datapack du registre supprimé'); process.exit(4); }
    key = M.lireCle(); mk = M.client(key);
    mekoInfo.init_ms = await mk.init('fixonce-harness');
    agentId = 'fixonce:' + ticket.reporter;
    const cv = await mk.call('conversation_create', { agent_id: agentId, title: `FixOnce ${tid} arm B seed ${seed}`, datapack_id: reg.datapack_id,
      metadata: JSON.stringify({ ticket: tid, arm, seed, model }) });
    cid = cv.p && (cv.p.conversation_id || cv.p.id);
    if (!cid) { console.error('bras B : conversation_create a échoué : ' + M.scrub(JSON.stringify(cv.p), key).slice(0, 200)); process.exit(5); }
    mekoInfo.datapack = reg.datapack_id; mekoInfo.conversation = cid;
    allowed = 'mcp__fixonce__machine,' + KB_TOOL;
    if (MEM === 'http') {
      servers.meko = { type: 'http', url: M.URL_MCP, headers: { Authorization: 'Bearer ${MEKO_API_KEY}', 'User-Agent': 'meko-mcp-installer/1.0' } };
      SYS = SYS.split('{{DATAPACK}}').join(reg.datapack_id).split('{{CONVERSATION}}').join(cid);
      const all = fs.readFileSync(path.join(__dirname, 'meko-outils.txt'), 'utf8').split(/\r?\n/).map(s => s.trim()).filter(Boolean);
      disallowed = all.filter(t => t !== KB_TOOL).join(',');
    } else {
      servers.fleetmem = { type: 'stdio', command: process.execPath, args: [path.join(__dirname, 'mcp-meko-proxy.js'), reg.datapack_id, cid, '--log', path.join(meta, 'fleetmem.jsonl')],
        env: { MEKO_API_KEY: '${MEKO_API_KEY}' } }; // développé par claude au lancement : la clé n'est pas écrite dans mcp.json
    }
    mekoInfo.mem = MEM;
    env = { ...process.env, MEKO_API_KEY: key };
  }

  const mcpFile = path.join(meta, 'mcp.json');
  fs.writeFileSync(mcpFile, JSON.stringify({ mcpServers: servers }, null, 1)); // B : ${MEKO_API_KEY} est développé par claude, pas écrit ici
  const user = `New support ticket from ${ticket.reporter}: "${ticket.symptom}". Diagnose with the machine tool, fix it if you can, then close the ticket with resolve.`;
  const args = ['-p', user, '--output-format', 'stream-json', '--verbose', '--model', model, '--system-prompt', SYS,
    '--tools', '', '--strict-mcp-config', '--mcp-config', mcpFile, '--allowedTools', allowed,
    '--permission-mode', 'dontAsk', '--permission-prompts', 'none', '--setting-sources', '', '--disable-slash-commands',
    '--no-session-persistence', '--max-budget-usd', budget];
  if (disallowed) args.push('--disallowedTools', disallowed);

  const t0 = Date.now();
  const r = spawnSync(claudeBin, args, { cwd: work, encoding: 'utf8', timeout: timeoutS * 1000, maxBuffer: 64 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true, env });
  const wallMs = Date.now() - t0;
  const clean = (s) => (key && s ? String(s).split(key).join('<KEY>') : s);
  const stdout = clean(r.stdout || ''), stderr = clean(r.stderr || '');
  fs.writeFileSync(path.join(meta, 'stream.jsonl'), stdout);
  if (stderr) fs.writeFileSync(path.join(meta, 'stderr.txt'), stderr);

  const ev = stdout.split(/\r?\n/).filter(Boolean).map(l => { try { return JSON.parse(l); } catch { return { type: 'non-json', raw: l.slice(0, 200) }; } });
  const init = ev.find(e => e.type === 'system' && e.subtype === 'init') || {};
  const res = ev.filter(e => e.type === 'result').pop() || {};
  // appels d'outils dans l'ordre, avec le texte de l'agent qui les précède (raisonnement visible) et le résultat rendu par l'outil
  const toolUses = [], resultsById = {};
  let lastText = '';
  for (const e of ev) {
    const content = e.message && Array.isArray(e.message.content) ? e.message.content : [];
    if (e.type === 'assistant') for (const c of content) {
      if (c.type === 'text' && c.text) lastText = c.text;
      if (c.type === 'tool_use') { toolUses.push({ id: c.id, name: c.name, input: c.input, reasoning: lastText }); lastText = ''; }
    }
    if (e.type === 'user') for (const c of content) if (c.type === 'tool_result') {
      resultsById[c.tool_use_id] = Array.isArray(c.content) ? c.content.map(x => x.text || '').join('\n') : String(c.content || '');
    }
  }
  const calls = readJsonl(path.join(meta, 'mcp-calls.jsonl'));
  const serverCalls = calls.length;
  const stateFile = path.join(meta, 'state.json');
  const st = fs.existsSync(stateFile) ? JSON.parse(fs.readFileSync(stateFile, 'utf8')) : {};
  const u = res.usage || {};
  const tokTotal = ['input_tokens', 'cache_creation_input_tokens', 'cache_read_input_tokens', 'output_tokens'].reduce((s, k) => s + (u[k] || 0), 0);
  const sum = {
    when: new Date().toISOString(), ticket: tid, family: ticket.family, arm, seed, model, run: root,
    prompt: { file: path.basename(sysFile), sha: require('crypto').createHash('sha256').update(fs.readFileSync(sysFile)).digest('hex').slice(0, 12) },
    exit: r.status, signal: r.signal, spawnError: r.error ? r.error.message : null, wall_ms: wallMs,
    witness: { cwd: init.cwd, tools: init.tools, mcp: init.mcp_servers, skills: Array.isArray(init.skills) ? init.skills.length : init.skills,
      slash_commands: Array.isArray(init.slash_commands) ? init.slash_commands.length : init.slash_commands, model: init.model,
      permissionMode: init.permissionMode, version: init.claude_code_version, apiKeySource: init.apiKeySource },
    result: { subtype: res.subtype, is_error: res.is_error, num_turns: res.num_turns, duration_ms: res.duration_ms, duration_api_ms: res.duration_api_ms, cost_usd: res.total_cost_usd,
      usage: { in: u.input_tokens, cache_write: u.cache_creation_input_tokens, cache_read: u.cache_read_input_tokens, out: u.output_tokens, total: tokTotal },
      denials: res.permission_denials, text: (res.result || '').slice(0, 300) },
    steps: { tool_uses: toolUses.length, by_tool: toolUses.reduce((m, t) => (m[t.name] = (m[t.name] || 0) + 1, m), {}), server_calls: serverCalls, machine_steps: st.steps },
    verdict: { resolved: st.resolved || null, escalated: !!st.escalated, done: !!st.done },
  };

  if (isB) {
    const srcOf = (doc) => (reg.approvals || []).find(a => norm(a.cid) === norm(doc)) || null;
    // 1. Ce que la recherche Meko a rendu (avant toute décision de l'agent) : top-1 de la bonne famille ?
    const kbCalls = toolUses.filter(t => t.name === KB_TOOL);
    const kbDocs = [];
    for (const k of kbCalls) { let j = null; try { j = JSON.parse(resultsById[k.id] || ''); } catch { /* texte brut */ }
      if (j && typeof j.result === 'string') { try { j = JSON.parse(j.result); } catch { /* texte brut */ } } // claude emballe : {"result":"<json>"} (vu c154)
      for (const x of ((j && j.results) || [])) if (x.document_id && !kbDocs.includes(norm(x.document_id))) kbDocs.push(norm(x.document_id));
      if (!j) for (const m of String(resultsById[k.id] || '').matchAll(/document_id ([0-9a-f-]{32,36})/gi)) if (!kbDocs.includes(norm(m[1]))) kbDocs.push(norm(m[1])); } // proxy : texte
    const top1 = kbDocs.length ? srcOf(kbDocs[0]) : null;
    mekoInfo.kb = { calls: kbCalls.length, first_before_machine: toolUses.length > 0 && toolUses[0].name === KB_TOOL, docs: kbDocs.length,
      top1_source: top1 ? top1.ticket + '/' + top1.family : null, top1_same_family: top1 ? top1.family === ticket.family : null };
    // 2. Décision déclarée par l'agent (REUSED <document_id> | NEW) et justesse de la réutilisation
    const finalText = res.result || '';
    const UUID = '([0-9a-f]{8}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{12})';
    const mR = finalText.match(new RegExp('DECISION:\\s*REUSED\\s+`?' + UUID, 'i')) || finalText.match(new RegExp('REUSED\\s+`?' + UUID, 'i'));
    const reused = mR ? norm(mR[1]) : null, src = reused ? srcOf(reused) : null;
    mekoInfo.decision = reused ? 'REUSED' : (/DECISION:\s*NEW\b/i.test(finalText) || /\bNEW\b/.test(finalText) ? 'NEW' : 'none');
    mekoInfo.reused_doc = reused; mekoInfo.reused_source = src ? src.ticket + '/' + src.family : null;
    mekoInfo.reuse_correct = src ? src.family === ticket.family : (reused ? false : null);
    // 3. L'approbateur : mémoire écrite et promue SEULEMENT si l'oracle a accepté la cause et le fix
    const okResolve = calls.filter(c => c.command === 'resolve' && /RESOLVED: accepted/.test(c.out || '')).pop();
    const accepted = !!(st.resolved && st.resolved.accepted && okResolve);
    //    --approve human : 2e porte, l'opérateur voit la fiche proposée ; tout sauf y/yes (ou pas de réponse) = rien d'écrit dans Meko
    const approval = { accepted, approved_by: humanGate && accepted ? 'human' : 'fixonce-oracle', reason: st.resolved ? st.resolved.reason || '' : 'no resolve' };
    if (humanGate && !accepted) { approval.human_decision = 'not asked (oracle rejected)'; console.error('oracle rejected the fix: not proposed to the human'); }
    if (accepted) {
      const iR = calls.lastIndexOf(okResolve);
      const verify = calls.slice(0, iR).filter(c => CHECKS.includes(c.command)).pop();
      const human = calls.filter(c => c.command === 'escalate_human').pop();
      // EVIDENCE (c154, après le faux REUSE de T11) : ce que les vérifications montraient AVANT la 1re réparation = l'indice qui distingue
      // cette panne d'une autre au symptôme voisin. 3 dernières vérifications distinctes, sorties tronquées.
      const iFix = calls.findIndex((c, i) => i < iR && REPAIRS.includes(c.command));
      const before = calls.slice(0, iFix >= 0 ? iFix : iR).filter(c => CHECKS.includes(c.command));
      const seen = new Set(), ev3 = [];
      for (const c of before.reverse()) { const k = c.command + ' ' + (c.args || []).join(' '); if (seen.has(k)) continue; seen.add(k); ev3.unshift(k.trim() + ' -> ' + String(c.out || '').replace(/\s+/g, ' ').slice(0, 110)); if (ev3.length >= 3) break; }
      let at = new Date().toISOString();
      const fiche = (when) => [`SYMPTOM: ${ticket.symptom}`, ev3.length ? `EVIDENCE (checks before the fix): ${ev3.join(' | ')}` : null,
        `ROOT CAUSE: ${okResolve.args[0] || ''}`, `FIX: ${okResolve.args[1] || ''}`,
        `VERIFY: ${verify ? (verify.command + ' ' + (verify.args || []).join(' ')).trim() : 'none recorded'}`,
        human ? `HUMAN ANSWER: ${String(human.out || '').slice(0, 400)}` : null,
        'SCOPE: any agent of the fleet that reports this symptom.',
        humanGate ? `SOURCE: conversation ${cid} (ticket ${tid}, agent ${agentId}); approved by a human operator at ${when} after the oracle verified the root cause and fix.`
          : `SOURCE: conversation ${cid} (ticket ${tid}, agent ${agentId}); approved by fixonce-oracle at ${when} (root cause and fix accepted).`].filter(Boolean).join('\n');
      if (humanGate) { // la fiche montrée est mot pour mot celle qui sera écrite ; seule l'heure est fixée au moment de la réponse
        console.error(`\n==== FixOnce ${tid}: the oracle verified the root cause and the fix. Proposed memory for the whole fleet:\n${fiche('<time of your answer>')}\n====`);
        const yes = (await require('./ask-human').askHuman('Approve this fix and share it with the whole fleet? [y/N] ', process.stdin, process.stderr)) === 'y';
        at = new Date().toISOString();
        approval.human_decision = yes ? 'approved' : 'rejected';
        if (!yes) { approval.at = at; console.error('REJECTED by the human operator: nothing written to Meko.'); }
      }
      if (!humanGate || approval.human_decision === 'approved') {
        const text = fiche(at);
        const ad = await mk.call('memory_add', { text, conversation_id: cid, agent_id: agentId, datapack_id: reg.datapack_id,
          metadata: JSON.stringify({ ticket: tid, family: ticket.family, arm, seed, approved_by: approval.approved_by, approved_at: at }) });
        const ids = ad.p && ad.p.results ? ad.p.results.map(x => x.id).filter(Boolean) : [];
        approval.memory_ids = ids; approval.add_ms = ad.ms;
        if (ad.isError || !ids.length) mekoInfo.errors.push('memory_add: ' + clean(JSON.stringify(ad.p)).slice(0, 160));
        if (ids.length) {
          const pr = await mk.call('memory_promote', { conversation_id: cid, memory_ids: ids, agent_id: agentId, datapack_id: reg.datapack_id });
          approval.promoted = (pr.p && pr.p.inserted_ids) || []; approval.promote_ms = pr.ms;
          if (pr.isError) mekoInfo.errors.push('memory_promote: ' + clean(JSON.stringify(pr.p)).slice(0, 160));
        }
        approval.at = at;
        if ((approval.promoted || []).length) {
          reg.approvals = reg.approvals || [];
          reg.approvals.push({ ticket: tid, family: ticket.family, seed, cid, memory_ids: ids, at, run: root });
          fs.writeFileSync(regFile, JSON.stringify(reg, null, 1));
        }
        if (humanGate) console.error(`APPROVED by the human operator: memory ${ids.join(',') || '(none)'} ${(approval.promoted || []).length ? 'promoted to the shared knowledge base' : 'NOT promoted (see meko.errors in the summary)'}.`);
      }
    }
    mekoInfo.approval = approval;
    // 4. La trace : une entrée par étape (commande, sortie, raisonnement visible), puis la décision d'approbation
    let nMsg = 0;
    for (const t of toolUses.slice(0, 40)) {
      const short = t.name.replace(/^mcp__\w+__/, '');
      const m = await mk.call('conversation_add_message', { conversation_id: cid, agent_id: agentId, datapack_id: reg.datapack_id,
        input: (short + ' ' + JSON.stringify(t.input || {})).slice(0, 1000), output: String(resultsById[t.id] || '(no result)').slice(0, 1500),
        reasoning: t.reasoning ? t.reasoning.slice(0, 400) : null });
      if (m.isError) mekoInfo.errors.push('add_message: ' + clean(JSON.stringify(m.p)).slice(0, 120)); else nMsg++;
    }
    const fin = await mk.call('conversation_add_message', { conversation_id: cid, agent_id: agentId, datapack_id: reg.datapack_id,
      input: `approval of the fix (${approval.approved_by === 'human' ? 'human operator' : 'fixonce-oracle'})`,
      output: approval.human_decision === 'rejected' ? 'REJECTED by the human operator, not memorised'
        : accepted ? `APPROVED: memory ${(approval.memory_ids || []).join(',')} promoted to the shared knowledge base`
        : `REJECTED, not memorised: ${approval.reason}`, reasoning: `agent decision: ${mekoInfo.decision}${reused ? ' ' + reused : ''}` });
    if (!fin.isError) nMsg++;
    mekoInfo.trace_messages = nMsg;
    if (MEM !== 'http') mekoInfo.gate = resumeGate(readJsonl(path.join(meta, 'fleetmem.jsonl'))); // proxy seulement ; fichier absent → queries 0
    sum.meko = mekoInfo;
  }

  fs.writeFileSync(path.join(meta, 'resume.json'), JSON.stringify(sum, null, 1));
  fs.appendFileSync(path.join(__dirname, 'runs.jsonl'), JSON.stringify(sum) + '\n');
  console.log(JSON.stringify(sum, null, 1));
})().catch((e) => { console.error('ERREUR run-un', e && e.message); process.exit(1); });
