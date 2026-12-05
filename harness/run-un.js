#!/usr/bin/env node
// FixOnce — UN run mesuré : `claude -p` dans un témoin VIERGE (%TEMP%, aucun outil intégré), seul outil = la machine en MCP local.
// Usage : node run-un.js <ticketId> [--arm A] [--model haiku] [--seed 1] [--timeout 300] [--budget 0.50] [--prompt <fichier système>]
// Sorties : <run>/meta/stream.jsonl (flux brut), <run>/meta/resume.json, + 1 ligne dans harnais/runs.jsonl. Imprime le résumé.
// Recette du témoin (claude 2.1.316, --help lu au c150) : cwd vide hors de l'arbre atlas ; --tools "" (aucun outil intégré) ;
// --strict-mcp-config + --mcp-config (seul notre serveur) ; --setting-sources "" ; --disable-slash-commands (aucune skill) ;
// --system-prompt (prompt maîtrisé, identique entre runs) ; --allowedTools mcp__fixonce__machine + --permission-mode dontAsk
// + --permission-prompts none (rien ne peut rester bloqué sur une autorisation) ; --no-session-persistence ; --max-budget-usd.
'use strict';
const fs = require('fs'), path = require('path'), os = require('os'), { spawnSync, execFileSync } = require('child_process');
const argv = process.argv.slice(2);
const opt = (n, d) => { const i = argv.indexOf('--' + n); return i >= 0 ? argv[i + 1] : d; };
const tid = argv[0];
if (!tid || tid.startsWith('--')) { console.error('usage: node run-un.js <ticketId> [--arm A] [--model haiku] [--seed 1]'); process.exit(2); }
const arm = opt('arm', 'A'), model = opt('model', 'haiku'), seed = opt('seed', '1');
const timeoutS = Number(opt('timeout', '300')), budget = opt('budget', '0.50');
const sysFile = opt('prompt', path.join(__dirname, 'prompt-systeme-' + arm + '.txt'));
const LAB = path.join(__dirname, '..', 'lab');
const ticket = JSON.parse(fs.readFileSync(path.join(LAB, 'tickets', tid + '.json'), 'utf8'));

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
const mcpFile = path.join(meta, 'mcp.json');
fs.writeFileSync(mcpFile, JSON.stringify({ mcpServers: { fixonce: { type: 'stdio', command: process.execPath, args: [path.join(__dirname, 'mcp-machine.js'), tid, meta] } } }, null, 1));
const SYS = fs.readFileSync(sysFile, 'utf8').trim();
const user = `New support ticket from ${ticket.reporter}: "${ticket.symptom}". Diagnose with the machine tool, fix it if you can, then close the ticket with resolve.`;
const args = ['-p', user, '--output-format', 'stream-json', '--verbose', '--model', model, '--system-prompt', SYS,
  '--tools', '', '--strict-mcp-config', '--mcp-config', mcpFile, '--allowedTools', 'mcp__fixonce__machine',
  '--permission-mode', 'dontAsk', '--permission-prompts', 'none', '--setting-sources', '', '--disable-slash-commands',
  '--no-session-persistence', '--max-budget-usd', budget];

const t0 = Date.now();
const r = spawnSync(claudeBin, args, { cwd: work, encoding: 'utf8', timeout: timeoutS * 1000, maxBuffer: 64 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
const wallMs = Date.now() - t0;
fs.writeFileSync(path.join(meta, 'stream.jsonl'), r.stdout || '');
if (r.stderr) fs.writeFileSync(path.join(meta, 'stderr.txt'), r.stderr);

const ev = (r.stdout || '').split(/\r?\n/).filter(Boolean).map(l => { try { return JSON.parse(l); } catch { return { type: 'non-json', raw: l.slice(0, 200) }; } });
const init = ev.find(e => e.type === 'system' && e.subtype === 'init') || {};
const res = ev.filter(e => e.type === 'result').pop() || {};
const toolUses = [];
for (const e of ev) if (e.type === 'assistant' && e.message && Array.isArray(e.message.content))
  for (const c of e.message.content) if (c.type === 'tool_use') toolUses.push({ name: c.name, input: c.input });
const callsFile = path.join(meta, 'mcp-calls.jsonl');
const serverCalls = fs.existsSync(callsFile) ? fs.readFileSync(callsFile, 'utf8').split('\n').filter(Boolean).length : 0;
const stateFile = path.join(meta, 'state.json');
const st = fs.existsSync(stateFile) ? JSON.parse(fs.readFileSync(stateFile, 'utf8')) : {};
const u = res.usage || {};
const tokTotal = ['input_tokens', 'cache_creation_input_tokens', 'cache_read_input_tokens', 'output_tokens'].reduce((s, k) => s + (u[k] || 0), 0);
const sum = {
  when: new Date().toISOString(), ticket: tid, family: ticket.family, arm, seed, model, run: root,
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
fs.writeFileSync(path.join(meta, 'resume.json'), JSON.stringify(sum, null, 1));
fs.appendFileSync(path.join(__dirname, 'runs.jsonl'), JSON.stringify(sum) + '\n');
console.log(JSON.stringify(sum, null, 1));
