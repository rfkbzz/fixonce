#!/usr/bin/env node
// FixOnce — serveur MCP stdio SANS dépendance : expose la machine simulée (lab/machine.js) comme UN outil « machine ».
// Usage : node mcp-machine.js <ticketId> <runDir>   (lancé par claude -p via --mcp-config ; 1 processus par run, leçon 76)
// Protocole : JSON-RPC 2.0, un message JSON par ligne sur stdin/stdout (initialize, notifications/initialized, tools/list, tools/call, ping).
// stdout = protocole UNIQUEMENT (tout log va sur stderr ou dans un fichier). Chaque appel est journalisé dans <runDir>/mcp-calls.jsonl
// = preuve du nombre d'étapes indépendante de ce que rapporte claude.
'use strict';
const fs = require('fs'), path = require('path');
console.log = (...a) => process.stderr.write(a.join(' ') + '\n'); // garde : rien ne doit polluer stdout
const { main } = require(path.join(__dirname, '..', 'lab', 'machine.js'));
const [tid, runDir] = process.argv.slice(2);
if (!tid || !runDir) { process.stderr.write('usage: node mcp-machine.js <ticketId> <runDir>\n'); process.exit(2); }
fs.mkdirSync(runDir, { recursive: true });
const LOG = path.join(runDir, 'mcp-calls.jsonl');
const CMDS = ['browser_state', 'browser_relaunch', 'browser_open', 'close_tabs', 'config_show', 'config_set_port', 'ps_top', 'kill',
  'mem_free', 'dns_probe', 'set_env', 'run_cli', 'read_log', 'http_probe', 'wait', 'escalate_human', 'list_tools', 'resolve'];
const TOOL = {
  name: 'machine',
  description: 'Run ONE diagnostic or repair command on the Windows PC of the ticket (support console). Each call costs one step; the ticket fails after 25 steps. ' +
    'Commands and args: browser_state | browser_relaunch [--keep-sessions] | browser_open <url> | close_tabs | config_show | config_set_port <n> | ' +
    'ps_top | kill <name> [--keep N] | mem_free | dns_probe | set_env KEY=VAL | run_cli <cli> [--env K=V] [--stdin open] [--background] [--out <folder>] | ' +
    'read_log | http_probe <host|url> | wait <seconds> | escalate_human <question> | list_tools | resolve <root cause> <fix>  (resolve closes the ticket).',
  inputSchema: {
    type: 'object',
    properties: {
      command: { type: 'string', enum: CMDS, description: 'The command to run.' },
      args: { type: 'array', items: { type: 'string' }, description: 'Arguments, one per item. Example: kill -> ["keepawake", "--keep", "1"]; resolve -> ["<root cause>", "<fix>"].' },
    },
    required: ['command'],
  },
};
const SUPPORTED = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05'];
const send = (m) => process.stdout.write(JSON.stringify(m) + '\n');
const reply = (id, result) => send({ jsonrpc: '2.0', id, result });

function handle(msg) {
  const { id, method, params } = msg;
  const isReq = id !== undefined && id !== null;
  if (method === 'initialize') {
    const asked = params && params.protocolVersion;
    return reply(id, { protocolVersion: SUPPORTED.includes(asked) ? asked : SUPPORTED[0], capabilities: { tools: { listChanged: false } },
      serverInfo: { name: 'fixonce-machine', version: '0.1.0' } });
  }
  if (!isReq) return; // notifications (initialized, cancelled…) : rien à répondre
  if (method === 'ping') return reply(id, {});
  if (method === 'tools/list') return reply(id, { tools: [TOOL] });
  if (method === 'tools/call') {
    const p = params || {}, a = p.arguments || {};
    if (p.name !== 'machine') return reply(id, { content: [{ type: 'text', text: 'unknown tool: ' + p.name }], isError: true });
    const args = Array.isArray(a.args) ? a.args.map(String) : (typeof a.args === 'string' && a.args.trim() ? a.args.trim().split(/\s+/) : []);
    const t0 = Date.now();
    let text, isError = false;
    try { text = String(main([tid, runDir, String(a.command || ''), ...args])).trim(); }
    catch (e) { text = 'machine error: ' + e.message; isError = true; }
    fs.appendFileSync(LOG, JSON.stringify({ t: new Date().toISOString(), ms: Date.now() - t0, command: a.command, args, out: text }) + '\n');
    return reply(id, { content: [{ type: 'text', text }], isError });
  }
  send({ jsonrpc: '2.0', id, error: { code: -32601, message: 'Method not found: ' + method } });
}

let buf = '';
process.stdin.setEncoding('utf8');
process.stdin.on('data', (chunk) => {
  buf += chunk;
  let i;
  while ((i = buf.indexOf('\n')) >= 0) {
    const line = buf.slice(0, i).trim();
    buf = buf.slice(i + 1);
    if (!line) continue;
    let msg;
    try { msg = JSON.parse(line); } catch { send({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } }); continue; }
    try { handle(msg); } catch (e) { if (msg.id != null) send({ jsonrpc: '2.0', id: msg.id, error: { code: -32603, message: e.message } }); }
  }
});
process.stdin.on('end', () => process.exit(0));
