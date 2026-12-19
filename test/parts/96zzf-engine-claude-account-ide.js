// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The Claude Code engine's Account & usage links and the details of its Account and usage dialog
 * (src/engines/claude/account.js); the window's report of the Python environment once the Python extension comes or
 * is started (chat/src/host/claude-python.js); and the editor tools for a notebook's code and for the problems an edit
 * brings: the engine's side (src/engines/claude/ide-tools.js), the hooks of the program's initialize request
 * (src/engines/claude/conversation.js), and the window's answers (chat/src/host/claude-ide.js). The vscode API and the
 * program are stand-ins in this process, with made-up ids.
 */
const fs = require('fs');
const path = require('path');
const { EventEmitter } = require('events');
const { PassThrough } = require('stream');

const SID = '5e6f7a8b-9c0d-4e1f-8a2b-3c4d5e6f7a8b';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const tick = () => new Promise((r) => setImmediate(r));
const until = async (f, ms = 5000) => { for (const end = Date.now() + ms; !f() && Date.now() < end;) await sleep(5); return f(); };
const emitter = () => {
  const fns = new Set();
  const event = (fn) => { fns.add(fn); return { dispose: () => fns.delete(fn) }; };
  event.fire = (v) => { for (const fn of [...fns]) fn(v); };
  event.size = () => fns.size;
  return event;
};

async function pythonPart({ eq, root }) {
  const { reportPythonEnvironments, showsPython } = require(path.join(root, 'chat', 'src', 'host', 'claude-python.js'));
  const entry = (name, file = true) => ({ name, isFile: () => file });
  const dirs = {
    '/w/venv-here': [entry('.venv', false), entry('README.md')], '/w/plain': [entry('README.md'), entry('env')], '/w/envdir': [entry('myenv', false)],
    '/w/big': Array.from({ length: 1001 }, (_, i) => entry(`f${i}.txt`)), '/w/script': [entry('main.py')],
  };
  const readdir = async (d) => { if (!dirs[d]) throw Object.assign(new Error('ENOENT'), { code: 'ENOENT' }); return dirs[d]; };
  eq(await Promise.all(['/w/venv-here', '/w/plain', '/w/envdir', '/w/big', '/w/script', '/w/missing'].map((d) => showsPython(d, readdir))), [true, false, true, true, true, false],
    'python: a .venv folder, a folder named like an environment, a .py file or a very large folder is a sign of Python; a file named env or a folder that cannot be read is not');

  const setup = ({ folder = '/w/plain', installed = true, env = {} } = {}) => {
    let present = installed;
    const changed = emitter();
    let activated = 0;
    const ext = { isActive: false, activate: async () => { activated++; ext.isActive = true; }, exports: { environments: {
      getActiveEnvironmentPath: (uri) => ({ path: `${uri.fsPath}/.venv/bin/python` }),
      resolveEnvironment: async (at) => ({ environment: { type: 'VirtualEnvironment' }, executable: { sysPrefix: at.path.replace(/\/bin\/python$/, '') } }),
      onDidChangeActiveEnvironmentPath: emitter(),
    } } };
    const vscode = {
      extensions: { getExtension: (id) => (present && id === 'ms-python.python' ? ext : undefined), onDidChange: changed },
      workspace: {
        workspaceFolders: [{ uri: { scheme: 'file', fsPath: folder } }], getConfiguration: () => ({ get: () => undefined }), textDocuments: [], notebookDocuments: [],
        onDidChangeWorkspaceFolders: emitter(), onDidChangeConfiguration: emitter(), onDidOpenTextDocument: emitter(), onDidOpenNotebookDocument: emitter(),
      },
    };
    const sent = [];
    const r = reportPythonEnvironments({ vscode, engine: () => ({ setPythonEnvironments: async (l) => { sent.push(l); } }), retryMs: 10, tries: 3, env, readdir });
    return { r, sent, changed, install: () => { present = true; changed.fire(); }, activated: () => activated };
  };

  const late = setup({ installed: false });
  await sleep(60);
  late.changed.fire();
  await sleep(20);
  eq([late.sent, late.activated()], [[], 0], 'python: without the Python extension nothing is sent, and another extension coming changes nothing');
  late.install();
  await until(() => late.sent.length === 1);
  eq([late.sent, late.activated()], [[[{ folder: '/w/plain', sysPrefix: '/w/plain/.venv' }]], 1],
    'python: the Python extension installed while the window is open is started and its environment sent, with no reload and no Python file open');
  late.r.dispose();
  eq(late.changed.size(), 0, 'python: disposed, it stops listening for extensions');

  const signed = setup({ folder: '/w/venv-here' });
  await until(() => signed.sent.length === 1);
  eq([signed.sent, signed.activated()], [[[{ folder: '/w/venv-here', sysPrefix: '/w/venv-here/.venv' }]], 1],
    'python: a folder with a .venv has the Python extension started at once, as Claude Code\'s panel starts it');
  signed.r.dispose();

  const plain = setup();
  await sleep(100);
  eq([plain.sent, plain.activated()], [[], 0], 'python: with no sign of Python the extension is still not started for this');
  plain.r.dispose();

  const shell = setup({ env: { VIRTUAL_ENV: '/home/me/venvs/tools' } });
  await until(() => shell.sent.length === 1);
  eq(shell.activated(), 1, 'python: a window started with VIRTUAL_ENV set counts as a sign');
  shell.r.dispose();
}

/* A Conversation as account.js reads it. */
function fakeConv({ id = SID, usage = null } = {}) {
  const listeners = new Set();
  const c = {
    id, cwd: '', title: 'Plot the totals', info: null, alive: false, ch: 'Claude Code', listeners,
    on(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    emit(ev) { for (const l of [...listeners]) l(ev); },
    programInfo() { return c.info; }, running() { return c.alive; }, channel() { return c.ch; },
  };
  if (usage) c.usage = () => Promise.resolve(usage());
  return c;
}

async function accountPart({ eq, tmp, root }) {
  const A = require(path.join(root, 'src', 'engines', 'claude', 'account.js'));
  const ONE = [{ name: 'Claude Code', program: '', args: [], env: {} }];
  const make = ({ env = {}, channels = ONE, config = null } = {}) => {
    const home = tmp('acct-links-home');
    if (config) {
      const f = path.join(home, '.claude.json');
      fs.writeFileSync(f, JSON.stringify(config));
      const old = new Date(Date.now() - 60000);
      fs.utimesSync(f, old, old);
    }
    return A.createAccount({ channels: () => channels, env, home, managed: '', transcriptOf: () => '', platform: 'linux',
      managedSources: { peek: () => [], onChange: () => ({ dispose() {} }) } });
  };
  const labels = (rows) => rows.map((r) => `${r.label}: ${r.value}`);

  let a = make();
  let info = a.accountInfo('');
  eq([labels(info.rows), info.links], [['Sign-in: Not signed in', 'This window: No conversation running'],
    [{ label: 'Sign in', command: 'agentTower.chat.signIn', arguments: ['claude'] }]], 'account: not signed in, a Sign in link for Claude Code');
  a = make({ channels: [{ name: 'Work', program: '', args: [], env: {} }, { name: 'Personal', program: '', args: [], env: {} }] });
  eq(a.accountInfo('').links[0].arguments, ['claude', 'Work'], 'account: with several channels the link names the channel it is about');

  a = make({ config: { oauthAccount: { emailAddress: 'someone@example.com' } } });
  info = a.accountInfo('');
  eq([labels(info.rows), info.links], [['This window: No conversation running'], [{ label: 'Log out', command: 'agentTower.chat.logOutOfClaude', arguments: [{}] }]],
    'account: a claude.ai account has no Sign-in row, and a Log out link');
  a = make({ env: { CLAUDE_CODE_OAUTH_TOKEN: 'made-up' }, config: { oauthAccount: { emailAddress: 'someone@example.com' } } });
  eq(a.accountInfo('').links[0].arguments[0].stillSet, { name: 'CLAUDE_CODE_OAUTH_TOKEN', from: 'the environment VS Code runs in',
    note: 'Signed out, but CLAUDE_CODE_OAUTH_TOKEN is still set in the environment VS Code runs in. Claude Code may use it until it is unset.' },
  'account: Log out says which token variable Claude Code would still read, and where it is set');

  a = make({ config: { primaryApiKey: 'made-up' } });
  info = a.accountInfo('');
  eq([labels(info.rows)[0], info.links.map((l) => l.label)], ['Sign-in: API key', ['Log out']], 'account: the key a Console account sign-in keeps keeps its row and has Log out');
  a = make({ env: { ANTHROPIC_API_KEY: 'made-up' } });
  eq(a.accountInfo('').links, [], 'account: a key in a variable has no Log out: logging out would not change it');

  /* A conversation in front: View details, and the dialog's figures. */
  const usage = () => ({
    session: { total_cost_usd: 1.5, total_api_duration_ms: 61000, total_duration_ms: 125000, total_lines_added: 4, total_lines_removed: 1, model_usage: {
      'claude-opus-5-5': { inputTokens: 1200, outputTokens: 300, cacheReadInputTokens: 50, cacheCreationInputTokens: 10, webSearchRequests: 1, costUSD: 1.2 },
      'claude-opus-5-5[1m]': { canonicalModel: 'claude-opus-5-5', inputTokens: 100, outputTokens: 20, cacheReadInputTokens: 0, cacheCreationInputTokens: 0, webSearchRequests: 0, costUSD: 0.2 },
      'claude-haiku-4-5': { inputTokens: 40, outputTokens: 4, costUSD: 0.1 } } },
    subscription_type: 'max', rate_limits_available: true,
    rate_limits: { five_hour: { utilization: 42, resets_at: '2026-12-15T05:00:00Z' }, seven_day: { utilization: 130, resets_at: null }, seven_day_sonnet: { utilization: 3 },
      model_scoped: [{ display_name: 'Opus', utilization: 12, resets_at: '2026-12-20T00:00:00Z' }] },
    behaviors: null,
  });
  a = make();
  const c = fakeConv({ usage });
  a.track(c);
  c.info = { account: { tokenSource: 'claude.ai', apiProvider: 'firstParty', subscriptionType: 'max', email: 'someone@example.com', organization: 'Example Org' }, pid: 4321, claude_code_version: '2.1.346' };
  c.alive = true;
  c.emit({ type: 'options', options: [] });
  await tick(); await tick();
  info = a.accountInfo(SID);
  eq(info.links.map((l) => [l.label, l.command, l.arguments]), [['View details', 'agentTower.chat.openClaudeAccountUsage', [{ sessionId: SID }]],
    ['Log out', 'agentTower.chat.logOutOfClaude', [{}]]], 'account: a conversation in front has View details for its dialog');
  const dt = info.details;
  eq([dt.sessionId, dt.title, dt.signIn, dt.account, dt.subscription], [SID, 'Plot the totals', { method: 'claudeAi', label: 'claude.ai', plan: 'max' },
    { email: 'someone@example.com', organization: 'Example Org', subscriptionType: 'max' }, 'max'], 'account: the dialog\'s account part, from the program\'s answer to initialize');
  eq([dt.figures, dt.models.map((m) => [m.model, m.inputTokens, m.outputTokens, m.costUsd])], [{ costUsd: null, apiMs: 61000, wallMs: 125000, added: 4, removed: 1 },
    [['claude-opus-5-5', 1300, 320, null], ['claude-haiku-4-5', 40, 4, null]]], 'account: the session figures and each model\'s tokens, one model under two names counted once, no cost with claude.ai');
  eq(dt.limits, [{ label: '5-hour limit', window: 'five_hour', percent: 42, resetsAt: Date.parse('2026-12-15T05:00:00Z'), level: 'normal' },
    { label: 'Weekly limit', window: 'seven_day', percent: 100, resetsAt: 0, level: 'full' }, { label: 'Weekly Sonnet limit', window: 'seven_day_sonnet', percent: 3, resetsAt: 0, level: 'normal' },
    { label: 'Opus limit', window: 'model_scoped', percent: 12, resetsAt: Date.parse('2026-12-20T00:00:00Z'), level: 'normal' }],
  'account: the plan\'s usage windows, as the dialog lists them in the panel\'s new look');
  eq(dt.at > 0, true, 'account: when that answer came');

  a = make({ env: { ANTHROPIC_API_KEY: 'made-up' } });
  const k = fakeConv({ usage });
  a.track(k);
  k.info = { account: { apiKeySource: '/login managed key', apiProvider: 'firstParty' }, pid: 4321 };
  k.alive = true;
  k.emit({ type: 'options', options: [] });
  await tick(); await tick();
  info = a.accountInfo(SID);
  eq([info.links.map((l) => l.label), info.details.figures.costUsd, info.details.models[0].costUsd > 1.39], [['View details', 'Log out'], 1.5, true],
    'account: a program that reports the key a Console account sign-in keeps has Log out, and the dialog has the cost');
}

async function editorPart({ eq, root, wait }) {
  const T = require(path.join(root, 'src', 'engines', 'claude', 'ide-tools.js'));
  const tools = T.createEditorTools({ askMs: 50, baselineMs: 50, problemsMs: 200 });
  const server = tools.serversFor({ id: SID, cwd: '/w' })[T.SERVER];
  const asked = [];
  const sub = tools.onEditorRequest((r) => asked.push(r));
  const last = () => asked[asked.length - 1];
  const call = (id, name, args, signal) => server.handle({ jsonrpc: '2.0', id, method: 'tools/call', params: { name, arguments: args } }, { signal });

  const ex = (await server.handle({ jsonrpc: '2.0', id: 1, method: 'tools/list' })).result.tools.find((t) => t.name === 'executeCode');
  eq([!!ex, ex && ex.inputSchema.required, ex && Object.keys(ex.inputSchema.properties)], [true, ['code'], ['code']], 'notebook: the tool list has executeCode, with its code');

  const run = call(2, 'executeCode', { code: 'print(1 + 2)' });
  await wait(5);
  const req = last();
  eq([req.tool, req.input, req.sessionId], ['executeCode', { code: 'print(1 + 2)' }, SID], 'notebook: a call goes out as an editor request with its code');
  eq(tools.answerEditor(req.id, { taken: true }), true, 'notebook: a window says it has taken it');
  await wait(120);
  eq(tools.waiting(), 1, 'notebook: a request a window took is waited for past the usual time, while the user decides');
  tools.answerEditor(req.id, { content: [{ type: 'text', text: '3\n' }, { type: 'image', data: 'iVBORw0K', mimeType: 'image/png' }] });
  eq((await run).result, { content: [{ type: 'text', text: '3\n' }, { type: 'image', data: 'iVBORw0K', mimeType: 'image/png' }] }, 'notebook: the cell\'s output is the result');
  const lost = await call(3, 'executeCode', { code: 'x = 1' });
  eq([lost.result.isError, lost.result.content[0].text], [true, T.NO_EXECUTE], 'notebook: a call no window takes tells the model to open the notebook in a window');
  const ctl = new AbortController();
  const gone = call(4, 'executeCode', { code: 'y = 2' }, ctl.signal);
  await wait(5);
  const w = last();
  tools.answerEditor(w.id, { taken: true });
  ctl.abort();
  const g = await gone;
  eq([last().tool, last().id, g.result.isError, tools.waiting()], ['withdraw', w.id, true, 0], 'notebook: a call the program withdraws is withdrawn from the window too, so that it closes its question');
  eq((await call(5, 'executeCode', { code: '  ' })).result.isError, true, 'notebook: a call with no code is refused at once');
  const big = T.capContent([{ type: 'text', text: 'a'.repeat(250000) }, ...Array.from({ length: 10 }, () => ({ type: 'image', data: 'x', mimeType: 'image/png' })),
    { type: 'image', data: 'x', mimeType: 'text/html' }]);
  eq([big[0].text.length, big.filter((x) => x.type === 'image').length, big[big.length - 1].type], [200000, 8, 'text'], 'notebook: an output too large for a result is cut, and says so');

  /* The hooks for the problems an edit brings. */
  const hooks = server.hooks;
  eq(hooks.payload, { PreToolUse: [{ matcher: 'Edit|MultiEdit|Write', hookCallbackIds: ['ide_diagnostics_before'] }],
    PostToolUse: [{ matcher: 'Edit|MultiEdit|Write', hookCallbackIds: ['ide_diagnostics_after'], contextOnly: true }] }, 'problems: the hooks the program is given, for Edit, MultiEdit and Write');
  const d = (line, character, message, severity = 'Error') => ({ message, severity, range: { start: { line, character }, end: { line, character: character + 3 } }, source: 'Pylance' });
  const FILE = '/w/app.py', URI = 'file:///w/app.py';
  const pre = { hook_event_name: 'PreToolUse', tool_name: 'Edit', tool_input: { file_path: FILE } };
  const post = { ...pre, hook_event_name: 'PostToolUse', tool_response: {} };
  const p1 = hooks.call('ide_diagnostics_before', pre, {});
  await wait(5);
  const b = last();
  eq([b.tool, b.input], ['getDiagnostics', { uri: FILE }], 'problems: before the edit the file\'s problems are read');
  tools.answerEditor(b.id, { diagnostics: [{ uri: URI, linesInFile: 10, diagnostics: [d(4, 2, '"os" is not accessed', 'Hint')] }] });
  eq(await p1, { continue: true }, 'problems: the edit goes on at once');
  const heard = [];
  const p2 = hooks.call('ide_diagnostics_after', post, { found: (ev) => heard.push(ev) });
  await wait(5);
  const af = last();
  eq([af.tool, af.input.uri, af.input.baseline.length], ['awaitDiagnostics', FILE, 1], 'problems: after it the window is asked for the problems the editor shows, with those from before');
  tools.answerEditor(af.id, { diagnostics: [{ uri: URI, linesInFile: 12, diagnostics: [d(6, 2, '"os" is not accessed', 'Hint'), d(8, 0, '"y" is not defined')] }] });
  const out = await p2;
  const ctx = out.hookSpecificOutput && out.hookSpecificOutput.additionalContext;
  eq([out.continue, out.hookSpecificOutput.hookEventName, /^<ide_diagnostics>[\s\S]*<\/ide_diagnostics>$/.test(ctx)], [true, 'PostToolUse', true], 'problems: the new ones go back as the tool\'s additional context');
  eq(JSON.parse(ctx.slice('<ide_diagnostics>'.length, -'</ide_diagnostics>'.length)), [{ filePath: FILE, line: 9, column: 1, message: '"y" is not defined', code: '', severity: 'Error' }],
    'problems: a problem from before, moved by the lines the edit added, is not new');
  eq(heard, [{ kind: 'ideDiagnostics', title: 'Found 1 new problem', text: `${FILE}:\n  ✖ [Line 9:1] "y" is not defined (Error)\n`,
    detail: { problems: [{ filePath: FILE, line: 9, column: 1, message: '"y" is not defined', code: '', severity: 'Error' }] } }],
  'problems: the page hears them too, with the text Claude Code\'s panel opens from its Editor problems line');
  let n = asked.length;
  eq([await hooks.call('ide_diagnostics_after', post, {}), asked.length - n], [{ continue: true }, 0], 'problems: after an edit with no read before it, nothing is asked');
  const unchanged = hooks.call('ide_diagnostics_before', pre, {});
  await wait(5);
  tools.answerEditor(last().id, { diagnostics: [] });
  await unchanged;
  const p3 = hooks.call('ide_diagnostics_after', post, {});
  await wait(5);
  tools.answerEditor(last().id, { diagnostics: [{ uri: URI, diagnostics: [] }] });
  eq(await p3, { continue: true }, 'problems: no new problem, nothing is added');
  eq(await hooks.call('ide_diagnostics_before', { ...pre, tool_name: 'Read' }, {}), { continue: true }, 'problems: another tool is not watched');
  n = asked.length;
  eq(await hooks.call('ide_diagnostics_before', pre, {}), { continue: true }, 'problems: a read no window answers lets the edit go on');
  eq(await hooks.call('ide_diagnostics_before', pre, {}), { continue: true });
  eq(asked.length - n, 1, 'problems: after a read no window answered, the edits of the next minute are not held up');
  eq(await hooks.call('unknown', pre, {}), { continue: true }, 'problems: an unknown callback goes on');
  sub.dispose();
  const alone = T.createEditorTools({ baselineMs: 5000 }).serversFor({ id: SID, cwd: '/w' })[T.SERVER];
  const t0 = Date.now();
  eq([await alone.hooks.call('ide_diagnostics_before', pre, {}), Date.now() - t0 < 1000], [{ continue: true }, true], 'problems: with no window listening the edit is not held up at all');
  tools.dispose();

  eq(T.newDiagnostics([{ uri: URI, linesInFile: 3, diagnostics: [d(1, 0, 'a')] }], [{ uri: URI, linesInFile: 3, diagnostics: [d(2, 0, 'a'), d(1, 1, 'a')] },
    { uri: 'file:///w/b.py', diagnostics: [d(0, 0, 'b')] }, { uri: 'file:///w/c.py', diagnostics: [] }]).map((f) => [f.uri, f.diagnostics.map((x) => `${x.range.start.line}:${x.range.start.character}`)]),
  [[URI, ['2:0', '1:1']], ['file:///w/b.py', ['0:0']]], 'problems: with no lines gained or lost a moved problem is new, and so is one in another column; a file not read before has all its problems new');
}

/* A spawn that starts a stand-in program in this process: `script(api)` runs once per start; api.next(pred) resolves with
   the next message it gets that `pred` accepts, api.out(msg) writes one; api.init is its initialize request. */
function scripted(script) {
  const starts = [];
  const spawn = () => {
    const c = new EventEmitter();
    c.stdin = new PassThrough(); c.stdout = new PassThrough(); c.stderr = new PassThrough(); c.pid = 51000 + starts.length;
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

async function initializePart({ eq, tmp, root }) {
  const C = require(path.join(root, 'src', 'engines', 'claude', 'conversation.js'));
  const T = require(path.join(root, 'src', 'engines', 'claude', 'ide-tools.js'));
  const withTimeout = (p, ms, what) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error(`${what} timed out`)), ms))]);
  const cwd = tmp('claude-hooks-cwd');
  const env = { ...process.env, CLAUDE_CONFIG_DIR: tmp('claude-hooks-config') };
  const channels = () => [{ name: 'Claude Code', program: '/fake/claude', args: [], env: {} }];
  const tools = T.createEditorTools();
  const sub = tools.onEditorRequest((r) => {
    if (r.tool === 'getDiagnostics') tools.answerEditor(r.id, { diagnostics: [] });
    if (r.tool === 'awaitDiagnostics') tools.answerEditor(r.id, { diagnostics: [{ uri: 'file:///w/a.py', diagnostics: [{ message: 'Import "numpy" could not be resolved', severity: 'Warning', range: { start: { line: 0, character: 7 }, end: { line: 0, character: 12 } } }] }] });
  });
  const answers = [];
  const result = { type: 'result', subtype: 'success', is_error: false, stop_reason: 'end_turn', num_turns: 1, total_cost_usd: 0, usage: {}, session_id: SID };
  const fake = scripted(async (api) => {
    const user = await api.next((x) => x.type === 'user');
    api.out({ type: 'system', subtype: 'init', session_id: SID, model: 'claude-fake-1', permissionMode: 'default', tools: [], cwd });
    api.out({ type: 'user', message: user.message, session_id: SID, uuid: user.uuid, isReplay: true });
    const input = { hook_event_name: 'PreToolUse', tool_name: 'Write', tool_input: { file_path: '/w/a.py' }, session_id: SID };
    api.out({ type: 'control_request', request_id: 'h1', request: { subtype: 'hook_callback', callback_id: api.init.hooks.PreToolUse[0].hookCallbackIds[0], input, tool_use_id: 'toolu_1' } });
    answers.push((await api.next((x) => x.type === 'control_response' && x.response.request_id === 'h1')).response);
    api.out({ type: 'control_request', request_id: 'h2', request: { subtype: 'hook_callback', callback_id: api.init.hooks.PostToolUse[0].hookCallbackIds[0],
      input: { ...input, hook_event_name: 'PostToolUse', tool_response: {} }, tool_use_id: 'toolu_1' } });
    answers.push((await api.next((x) => x.type === 'control_response' && x.response.request_id === 'h2')).response);
    api.out(result);
  });
  const c = C.createConversation({ ctx: { env, channels }, cwd, spawn: fake.spawn, program: async () => '/fake/claude', elsewhere: () => null,
    mcpServers: () => tools.serversFor({ id: SID, cwd }) });
  const evs = [];
  c.on((ev) => evs.push(ev));
  await withTimeout(c.send('Write a.py.'), 5000, 'a turn with an edit');
  const init = fake.starts[0] && fake.starts[0].init;
  eq([init && init.sdkMcpServers, init && Object.keys(init.hooks), init && init.hooks.PostToolUse[0].matcher], [['claude-vscode'], ['PreToolUse', 'PostToolUse'], 'Edit|MultiEdit|Write'],
    'initialize: the program is given the editor\'s server and its hooks');
  eq(answers.map((r) => [r.subtype, r.response.continue]), [['success', true], ['success', true]], 'initialize: the program\'s hook_callback requests are answered');
  eq(/numpy/.test(answers[1].response.hookSpecificOutput.additionalContext), true, 'initialize: the answer after the edit carries the new problem');
  const shown = evs.find((ev) => ev.type === 'other' && ev.kind === 'ideDiagnostics');
  eq(shown && [shown.id, shown.detail.toolId, shown.title, shown.detail.problems[0].line, /numpy/.test(shown.text), typeof shown.at],
    ['ideDiagnostics:toolu_1', 'toolu_1', 'Found 1 new problem', 1, true, 'number'], 'initialize: the conversation tells the page about the new problem, by the tool call it came after');
  c.dispose();
  sub.dispose();
  tools.dispose();

  const plain = scripted(async (api) => {
    await api.next((x) => x.type === 'user');
    api.out({ type: 'system', subtype: 'init', session_id: SID, model: 'claude-fake-1', permissionMode: 'default', tools: [], cwd });
    api.out(result);
  });
  const d = C.createConversation({ ctx: { env, channels }, cwd, spawn: plain.spawn, program: async () => '/fake/claude', elsewhere: () => null });
  await withTimeout(d.send('Hello.'), 5000, 'a turn');
  eq(plain.starts[0] && plain.starts[0].init.hooks, null, 'initialize: without the editor\'s server there are no hooks');
  d.dispose();
}

/* A clock whose timers fire as advance() moves it. */
function fakeClock() {
  let t = 0;
  const timers = new Set();
  return {
    now: () => t,
    setTimer: (fn, ms) => { const x = { at: t + ms, fn }; timers.add(x); return x; },
    clearTimer: (x) => { timers.delete(x); },
    advance(ms) {
      const end = t + ms;
      for (;;) {
        const due = [...timers].filter((x) => x.at <= end).sort((a, b) => a.at - b.at)[0];
        if (!due) break;
        timers.delete(due);
        t = due.at;
        due.fn();
      }
      t = end;
    },
  };
}

async function windowProblemsPart({ eq, root }) {
  const W = require(path.join(root, 'chat', 'src', 'host', 'claude-ide.js'));
  const uri = (s) => ({ s, path: s.replace(/^file:\/\//, ''), toString: () => s, fsPath: s.replace(/^file:\/\//, '') });
  const A = 'file:///w/app.py', N = 'file:///w/notes.md';
  const now = new Map([[A, []], [N, []]]);
  const changed = emitter();
  const visible = [{ document: { uri: uri(A) } }];
  const vscode = {
    Uri: { parse: (s) => uri(s), file: (p) => uri(`file://${p}`) },
    languages: { getDiagnostics: (u) => now.get(u.s) || [], onDidChangeDiagnostics: changed },
    window: { visibleTextEditors: visible, tabGroups: { all: [] } },
    workspace: { textDocuments: [], getWorkspaceFolder: () => ({ uri: uri('file:///w') }) },
  };
  const problem = (message) => ({ message, severity: 0, range: { start: { line: 3, character: 0 }, end: { line: 3, character: 4 } } });
  const kinds = new Set();
  const go = (u, clock) => {
    let stop = null;
    W.awaitDiagnostics(vscode, { uri: u, baseline: [] }, { kinds, setTimer: clock.setTimer, clearTimer: clock.clearTimer, now: clock.now }).then((r) => { stop = r.stop; });
    return () => stop;
  };
  let clock = fakeClock();
  let stop = go(A, clock);
  clock.advance(100);
  now.set(A, [problem('"y" is not defined')]);
  changed.fire({ uris: [uri(A)] });
  clock.advance(500);
  await tick();
  eq(stop(), null, 'window problems: a new problem before 750 ms still waits for the rest of it');
  clock.advance(150);
  await tick();
  eq(stop(), 'quiet', 'window problems: then it answers');
  now.set(A, []);
  clock = fakeClock();
  stop = go(A, clock);
  clock.advance(749);
  await tick();
  eq(stop(), null);
  clock.advance(1);
  await tick();
  eq(stop(), 'no-update', 'window problems: with no update it answers after 750 ms');
  clock = fakeClock();
  stop = go(A, clock);
  for (let i = 0; i < 20 && !stop(); i++) { clock.advance(100); changed.fire({ uris: [uri(A)] }); await tick(); }
  eq([stop(), clock.now()], ['cap', 1500], 'window problems: updates that bring nothing new are waited through until 1.5 s for a file in a visible editor');
  clock = fakeClock();
  stop = go(N, clock);
  clock.advance(1000);
  await tick();
  eq(stop(), 'no-update', 'window problems: a file no editor shows is waited for too, the first time');
  clock = fakeClock();
  stop = go(N, clock);
  await tick();
  eq(stop(), 'skipped', 'window problems: the next time, a file of a kind the editor gave no update for, with no problems, is not waited for');
}

/* A notebook and the parts of the vscode API executeCode uses. */
function notebookVscode({ language = 'python', pick = 'Execute', editor = true } = {}) {
  const ERROR_MIME = 'application/vnd.code.notebook.error';
  const nbUri = { toString: () => 'file:///w/plot.ipynb' };
  const cells = [];
  const notebook = { uri: nbUri, isClosed: false, get cellCount() { return cells.length; }, getCells: () => cells.slice() };
  const makeCell = (data) => {
    let value = data.value;
    const cell = { notebook, metadata: data.metadata, outputs: [], document: { languageId: data.languageId, getText: () => value, edit: (v) => { value = v; } } };
    Object.defineProperty(cell, 'index', { get: () => cells.indexOf(cell) });
    return cell;
  };
  const picks = [];
  class CancellationTokenSource {
    constructor() { const fns = []; this.token = { isCancellationRequested: false, onCancellationRequested: (fn) => { fns.push(fn); return { dispose() {} }; } }; this.fire = () => fns.forEach((f) => f()); }
    cancel() { this.token.isCancellationRequested = true; this.fire(); }
    dispose() {}
  }
  const vscode = {
    NotebookCellKind: { Code: 2 }, NotebookEditorRevealType: { InCenter: 1 },
    NotebookCellData: class { constructor(kind, value, languageId) { Object.assign(this, { kind, value, languageId }); } },
    NotebookRange: class { constructor(start, end) { Object.assign(this, { start, end }); } },
    NotebookEdit: { insertCells: (index, list) => ({ insert: index, list }), deleteCells: (range) => ({ range }) },
    WorkspaceEdit: class { constructor() { this.edits = []; } set(_u, edits) { this.edits.push(...edits); } },
    CancellationTokenSource,
    window: {
      activeNotebookEditor: editor ? { notebook, revealRange: (r) => { vscode.revealed = r; } } : undefined,
      showQuickPick: (items, opts, token) => new Promise((resolve) => {
        picks.push({ items: items.map((i) => i.label), opts });
        if (token) token.onCancellationRequested(() => resolve(undefined));
        if (pick === 'Execute' || pick === 'Cancel') resolve(items.find((i) => i.label === pick));
        else if (typeof pick === 'function') pick(cells, () => resolve(items.find((i) => i.label === 'Cancel')));
      }),
    },
    workspace: {
      applyEdit: async (we) => {
        for (const e of we.edits) {
          if (e.list) cells.splice(e.insert, 0, ...e.list.map(makeCell));
          else cells.splice(e.range.start, e.range.end - e.range.start);
        }
        return true;
      },
    },
    languages: { setTextDocumentLanguage: async (doc, lang) => { doc.languageId = lang; return doc; } },
    commands: {
      executeCommand: async (cmd, arg) => {
        if (cmd !== 'notebook.cell.execute') return;
        const cell = cells[arg.ranges[0].start];
        cell.outputs = [{ items: [{ mime: 'application/vnd.code.notebook.stdout', data: Buffer.from('3\n') }, { mime: 'image/png', data: Buffer.from([137, 80, 78, 71]) }] },
          { items: [{ mime: ERROR_MIME, data: Buffer.from(JSON.stringify({ name: 'ValueError', message: 'bad value', stack: 'Traceback (most recent call last)' })) }] }];
      },
    },
    extensions: { getExtension: (id) => (id === 'ms-toolsai.jupyter' ? { isActive: true, exports: { kernels: { getKernel: async () => ({ language }) } } } : undefined) },
  };
  return { vscode, cells, picks };
}

async function windowNotebookPart({ eq, root }) {
  const W = require(path.join(root, 'chat', 'src', 'host', 'claude-ide.js'));
  const removals = () => ({ current: Promise.resolve() });
  const jupyterOf = (vscode) => async () => vscode.extensions.getExtension('ms-toolsai.jupyter').exports;
  let nb = notebookVscode();
  let r = await W.executeCode(nb.vscode, 'print(1 + 2)', { removals: removals(), jupyter: jupyterOf(nb.vscode) });
  eq(r.content, [{ type: 'text', text: '3\n' }, { type: 'image', data: Buffer.from([137, 80, 78, 71]).toString('base64'), mimeType: 'image/png' },
    { type: 'text', text: 'Error: ValueError: bad value\nTraceback (most recent call last)' }], 'notebook window: Execute runs the cell and gives its text, image and error output');
  eq([nb.cells.length, nb.cells[0].document.languageId, nb.picks[0].items, nb.picks[0].opts.title, nb.picks[0].opts.ignoreFocusOut, !!nb.vscode.revealed],
    [1, 'python', ['Execute', 'Cancel'], 'Claude Code Execution', true, true], 'notebook window: the cell is added at the end, shown, asked about, then made Python and kept');
  nb = notebookVscode({ pick: 'Cancel' });
  r = await W.executeCode(nb.vscode, 'x = 1', { removals: removals(), jupyter: jupyterOf(nb.vscode) });
  eq([r.content[0].text, nb.cells.length], ['Code execution cancelled by user. Ask the user how they would like to proceed.', 0], 'notebook window: Cancel removes the cell');
  nb = notebookVscode({ pick: (cells, cancel) => { cells[0].document.edit('x = 2'); cancel(); } });
  r = await W.executeCode(nb.vscode, 'x = 1', { removals: removals(), jupyter: jupyterOf(nb.vscode) });
  eq([/The cell was edited, so it was left in the notebook as a raw cell\./.test(r.content[0].text), nb.cells.length], [true, 1], 'notebook window: a cell the user edited is kept');
  nb = notebookVscode({ editor: false });
  eq((await W.executeCode(nb.vscode, 'x', { removals: removals(), jupyter: jupyterOf(nb.vscode) })).content[0].text, 'No active notebook editor found.', 'notebook window: no notebook in front');
  nb = notebookVscode({ language: 'r' });
  eq((await W.executeCode(nb.vscode, 'x', { removals: removals(), jupyter: jupyterOf(nb.vscode) })).content[0].text, 'Kernel language is r, not python.', 'notebook window: a kernel of another language');

  /* Through the window's answers: taken at once, and a withdrawal closes the question. */
  nb = notebookVscode({ pick: 'wait' });
  const listeners = new Set();
  const answers = [];
  const e = { onEditorRequest: (fn) => { listeners.add(fn); return { dispose: () => listeners.delete(fn) }; }, answerEditor: async (id, a) => { answers.push([id, a]); } };
  const handle = W.answerEditorRequests({ vscode: nb.vscode, engine: () => e, shows: () => true });
  for (const fn of listeners) fn({ id: 'x1', sessionId: SID, tool: 'executeCode', input: { code: 'plot()' } });
  await until(() => nb.picks.length === 1);
  eq(answers, [['x1', { taken: true }]], 'notebook window: the request is taken at once');
  for (const fn of listeners) fn({ id: 'x1', sessionId: SID, tool: 'withdraw', input: {} });
  await until(() => answers.length === 2);
  eq([answers[1] && answers[1][1].content[0].text, nb.cells.length], ['Code execution cancelled by user. Ask the user how they would like to proceed.', 0],
    'notebook window: a withdrawn request closes its question and removes the cell');
  handle.dispose();
}

module.exports = async (h) => {
  await pythonPart(h);
  await accountPart(h);
  await editorPart(h);
  await initializePart(h);
  await windowProblemsPart(h);
  await windowNotebookPart(h);
};
