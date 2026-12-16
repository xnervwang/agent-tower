// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The name of the editor's MCP server the Claude Code engine gives the program (src/engines/claude/ide-tools.js):
 * claude-vscode, as Claude Code's panel names its own, so the model calls mcp__claude-vscode__getDiagnostics over the
 * stream-json channel (protocol.js serveMcp); and the permission request the program sends before such a call in a
 * mode that asks, which the conversation (conversation.js) turns into a permission event for the page and answers
 * with the page's decision. The program is a stand-in in this process; its request has the fields Claude Code 2.1.347
 * sends for an in-process server's tool, with made-up ids.
 */
const path = require('path');
const { EventEmitter } = require('events');
const { PassThrough } = require('stream');

const SID = '7a8b9c0d-1e2f-4a3b-8c4d-5e6f7a8b9c0d';
const tick = () => new Promise((r) => setImmediate(r));
const withTimeout = (p, ms, what) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error(`${what} timed out`)), ms))]);

async function serverPart({ eq, wait, root }) {
  const T = require(path.join(root, 'src', 'engines', 'claude', 'ide-tools.js'));
  const { createProtocol } = require(path.join(root, 'src', 'engines', 'claude', 'protocol.js'));
  eq(T.SERVER, 'claude-vscode', 'server: the editor\'s server has the name Claude Code\'s panel gives its own');
  const tools = T.createEditorTools({ askMs: 500 });
  const servers = tools.serversFor({ id: SID, cwd: '/w/project' });
  eq(Object.keys(servers), ['claude-vscode'], 'server: the program gets one server of the engine\'s own, claude-vscode');
  eq(servers['claude-vscode'].hooks.payload.PreToolUse[0].hookCallbackIds, ['ide_diagnostics_before'], 'server: the edit hooks keep their ids');

  const output = new PassThrough(), input = new PassThrough();
  const sent = [];
  input.setEncoding('utf8');
  input.on('data', (d) => { for (const l of String(d).split('\n')) if (l) sent.push(JSON.parse(l)); });
  const p = createProtocol({ output, input });
  eq(p.serveMcp(servers), ['claude-vscode'], 'server: serveMcp takes the server by its name');
  p.request('initialize', { hooks: null }).catch(() => {});
  await wait(5);
  eq(sent[0].request.sdkMcpServers, ['claude-vscode'], 'server: the initialize request names it to the program');

  const asked = [];
  const sub = tools.onEditorRequest((r) => { asked.push(r); tools.answerEditor(r.id, { diagnostics: [{ uri: 'file:///w/project/bad.ts', diagnostics: [
    { message: 'Type \'string\' is not assignable to type \'number\'.', severity: 'Error', range: { start: { line: 0, character: 6 }, end: { line: 0, character: 7 } }, source: 'ts', code: 2322 }] }] }); });
  const ask = (rid, server, message) => output.write(JSON.stringify({ type: 'control_request', request_id: rid, request: { subtype: 'mcp_message', server_name: server, message } }) + '\n');
  ask('c1', 'claude-vscode', { jsonrpc: '2.0', id: 1, method: 'tools/list' });
  ask('c2', 'claude-vscode', { jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'getDiagnostics', arguments: {} } });
  ask('c3', 'ide', { jsonrpc: '2.0', id: 3, method: 'tools/list' });
  const answer = (rid) => (sent.find((m) => m.type === 'control_response' && m.response.request_id === rid) || {}).response;
  for (let i = 0; i < 200 && !(answer('c1') && answer('c2') && answer('c3')); i++) await wait(5);
  eq(answer('c1') && answer('c1').response.mcp_response.result.tools.map((t) => t.name), ['getDiagnostics', 'executeCode'],
    'server: the program lists the tools of claude-vscode, so the model has mcp__claude-vscode__getDiagnostics');
  const files = JSON.parse(answer('c2').response.mcp_response.result.content[0].text);
  eq([asked.length, asked[0].tool, files.map((f) => [f.uri, f.diagnostics[0].code])], [1, 'getDiagnostics', [['file:///w/project/bad.ts', 2322]]],
    'server: a call of getDiagnostics on claude-vscode goes to a window and comes back as the tool\'s JSON');
  eq(answer('c3').subtype, 'error', 'server: there is no server named ide');
  sub.dispose();
  p.close();
  tools.dispose();
}

/* A spawn that starts a stand-in program in this process: `script(api)` runs once per start; api.next(pred) resolves
   with the next message it gets that `pred` accepts, api.out(msg) writes one; api.init is its initialize request. */
function scripted(script) {
  const starts = [];
  const spawn = () => {
    const c = new EventEmitter();
    c.stdin = new PassThrough(); c.stdout = new PassThrough(); c.stderr = new PassThrough(); c.pid = 52000 + starts.length;
    const seen = [], waiting = [];
    const api = {
      init: null,
      out: (m) => { if (!c.stdout.writableEnded) c.stdout.write(`${JSON.stringify(m)}\n`); },
      next: (pred = () => true) => new Promise((resolve) => {
        const i = seen.findIndex(pred);
        if (i >= 0) { resolve(seen.splice(i, 1)[0]); return; }
        waiting.push({ pred, resolve });
      }),
    };
    const answer = (id, response) => api.out({ type: 'control_response', response: { subtype: 'success', request_id: id, response } });
    let buf = '';
    c.stdin.on('data', (chunk) => {
      buf += chunk;
      let i;
      while ((i = buf.indexOf('\n')) >= 0) {
        const m = JSON.parse(buf.slice(0, i));
        buf = buf.slice(i + 1);
        const sub = m.type === 'control_request' ? m.request.subtype : '';
        if (sub === 'initialize') { api.init = m.request; answer(m.request_id, { commands: [], models: [{ value: 'default', resolvedModel: 'claude-fake-1' }], current_permission_mode: 'default' }); continue; }
        if (sub === 'get_settings') { answer(m.request_id, { applied: { model: 'claude-fake-1', effort: 'medium' }, effective: {} }); continue; }
        if (sub) { answer(m.request_id, {}); continue; }
        const w = waiting.find((x) => x.pred(m));
        if (w) { waiting.splice(waiting.indexOf(w), 1); w.resolve(m); } else seen.push(m);
      }
    });
    c.stdin.on('finish', () => { c.stdout.end(); c.stderr.end(); setImmediate(() => c.emit('exit', 0, null)); });
    c.kill = () => { c.stdout.end(); c.stderr.end(); setImmediate(() => c.emit('exit', null, 'SIGTERM')); };
    starts.push(api);
    Promise.resolve().then(() => script(api)).catch(() => {});
    return c;
  };
  return { spawn, starts };
}

async function askPart({ eq, tmp, root }) {
  const C = require(path.join(root, 'src', 'engines', 'claude', 'conversation.js'));
  const T = require(path.join(root, 'src', 'engines', 'claude', 'ide-tools.js'));
  const cwd = tmp('claude-editor-ask-cwd');
  const env = { ...process.env, CLAUDE_CONFIG_DIR: tmp('claude-editor-ask-config') };
  const channels = () => [{ name: 'Claude Code', program: '/fake/claude', args: [], env: {} }];
  const tools = T.createEditorTools();
  const TOOL = 'mcp__claude-vscode__getDiagnostics';
  let answered = null;
  const result = { type: 'result', subtype: 'success', is_error: false, stop_reason: 'end_turn', num_turns: 1, total_cost_usd: 0, usage: {}, session_id: SID };
  const fake = scripted(async (api) => {
    const user = await api.next((x) => x.type === 'user');
    api.out({ type: 'system', subtype: 'init', session_id: SID, model: 'claude-fake-1', permissionMode: 'default', tools: [TOOL], cwd });
    api.out({ type: 'user', message: user.message, session_id: SID, uuid: user.uuid, isReplay: true });
    api.out({ type: 'control_request', request_id: 'p1', request: { subtype: 'can_use_tool', tool_name: TOOL, mcp_server: { name: 'claude-vscode', source: 'sdk' },
      display_name: 'GetDiagnostics', input: {}, permission_suggestions: [{ type: 'addRules', rules: [{ toolName: TOOL }], behavior: 'allow', destination: 'localSettings' }],
      server_policy_ask_only: true, tool_use_id: 'toolu_1' } });
    answered = (await api.next((x) => x.type === 'control_response' && x.response.request_id === 'p1')).response;
    api.out(result);
  });
  const c = C.createConversation({ ctx: { env, channels }, cwd, spawn: fake.spawn, program: async () => '/fake/claude', elsewhere: () => null,
    mcpServers: () => tools.serversFor({ id: SID, cwd }) });
  const evs = [];
  c.on((ev) => {
    evs.push(ev);
    if (ev.type === 'permission') Promise.resolve().then(() => c.respondPermission(ev.requestId, 'allowOnce'));
  });
  await withTimeout(c.send('Read the editor\'s problems.'), 5000, 'a turn with a call of getDiagnostics');
  await tick();
  const init = fake.starts[0] && fake.starts[0].init;
  eq(init && init.sdkMcpServers, ['claude-vscode'], 'ask: the program is given the editor\'s server as claude-vscode');
  const asking = evs.find((ev) => ev.type === 'permission');
  eq(asking && [asking.toolId, asking.request.kind, asking.request.tool, asking.request.summary, 'detail' in asking.request],
    ['toolu_1', 'other', TOOL, 'GetDiagnostics', false],
    'ask: the program\'s request before the call is a permission event for the call, naming the tool, with no detail for its empty input');
  eq(asking && asking.request.allowSession && [asking.request.allowSession.rules, asking.request.allowSession.destination], [[TOOL], 'localSettings'],
    'ask: its second answer allows the tool as the program suggests');
  eq(answered && [answered.subtype, answered.response.behavior, answered.response.updatedInput], ['success', 'allow', {}], 'ask: the page\'s answer goes back to the program');
  eq(evs.filter((ev) => ev.type === 'permissionSettled').map((ev) => ev.decision), ['allowOnce'], 'ask: the request is settled once');
  c.dispose();
  tools.dispose();
}

module.exports = async (h) => {
  await serverPart(h);
  await askPart(h);
};
