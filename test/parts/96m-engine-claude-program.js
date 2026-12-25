// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Which claude program the Claude Code engine runs and what it says of the program's version
 * (src/engines/claude/launch.js programAndPlace, src/engines/claude/program.js); the Sign-in hover's word on where the
 * variable that chose the method is set (account.js); the effort a CLAUDE_CODE_EFFORT_LEVEL fixes (effort-env.js); and
 * the editor's tools the program gets over its stream-json channel (protocol.js serveMcp, ide-tools.js). The shapes of
 * initialize, mcp_message and the MCP messages are those of Claude Code 2.1.346, with made-up ids.
 */
const fs = require('fs');
const path = require('path');
const { PassThrough } = require('stream');

const ID = '5b2e9c1d-3f4a-4b6c-8d7e-9f0a1b2c3d4e';
const has = (set) => (p) => set.includes(p);

async function programPart({ eq, root }) {
  const L = require(path.join(root, 'src', 'engines', 'claude', 'launch.js'));
  const unix = { PATH: ['/opt/a', '/opt/b'].join(':') };
  const ext = '/h/.vscode-server/extensions/anthropic.claude-code-2.1.346-linux-x64/resources/native-binary/claude';
  eq([L.programAndPlace({ env: unix, platform: 'linux', extensions: [ext], exists: has([ext, '/opt/b/claude']), fallbacks: [] }),
    L.programAndPlace({ env: unix, platform: 'linux', extensions: [ext], exists: has(['/opt/b/claude', '/i/claude']), fallbacks: ['/i/claude'] }),
    L.programAndPlace({ env: unix, platform: 'linux', extensions: [], exists: has(['/i/claude']), fallbacks: ['/i/claude'] }),
    L.programAndPlace({ env: unix, platform: 'linux', extensions: [], exists: has([]), fallbacks: [] })],
  [{ file: ext, place: 'extension' }, { file: '/opt/b/claude', place: 'path' }, { file: '/i/claude', place: 'installer' }, { file: '', place: '' }],
  'the program inside Claude Code\'s VS Code extension, which its panel runs, comes before the first claude on PATH, and the installers\' places after it');
  eq(L.findProgram({ env: unix, platform: 'linux', extensions: [ext], exists: has([ext]) }), ext, 'findProgram gives the same program as a path');
  {
    const home = path.join(path.sep, 'h');
    const dirs = { [path.join(home, '.vscode-server', 'extensions')]: ['anthropic.claude-code-2.1.345-linux-x64', 'anthropic.claude-code-2.1.346-linux-x64'] };
    const newest = path.join(home, '.vscode-server', 'extensions', 'anthropic.claude-code-2.1.346-linux-x64', 'resources', 'native-binary', 'claude');
    const got = L.programAndPlace({ env: { PATH: '/opt/a' }, platform: 'linux', home, exists: has([newest, '/opt/a/claude']),
      extensions: L.extensionPrograms({ home, platform: 'linux', readdir: (d) => { if (!dirs[d]) throw new Error('none'); return dirs[d]; } }) });
    eq(got, { file: newest, place: 'extension' }, 'of the extension\'s versions VS Code keeps, the newest one\'s program is taken');
  }
  const clean = L.cleanEnv({ PATH: '/bin', CLAUDE_CODE_SSE_PORT: '23456', CLAUDE_CODE_USE_BEDROCK: '1' });
  eq([clean.CLAUDE_CODE_SSE_PORT, clean.CLAUDE_CODE_USE_BEDROCK], [undefined, '1'],
    'the port of another window\'s editor tools, which Claude Code\'s extension sets in its terminals, is not passed on');
  eq(/Claude Code's VS Code extension/.test(L.NOT_FOUND) && /agentTower\.chat\.claude\.channels/.test(L.NOT_FOUND), true,
    'when no program is found, the error names the extension, the terminal install and the setting');
}

async function versionPart({ eq, root }) {
  const P = require(path.join(root, 'src', 'engines', 'claude', 'program.js'));
  eq([P.verdict(P.CHECKED).state, P.verdict('2.1.400').state, P.verdict('1.0.0').state, P.verdict('').state, P.verdict('2.2.0 (Claude Code)').state],
    ['checked', 'newer', 'older', 'unknown', 'newer'], 'a version is the one the engine was checked with, newer, older, or not known');
  eq([/checked with/.test(P.verdict(P.CHECKED).text), /not checked yet/.test(P.verdict('2.1.400').text), /update Claude Code/.test(P.verdict('2.0.1').text)], [true, true, true],
    'each verdict says it in words: checked, not checked yet, or update');
  eq([P.versionIn('2.1.346 (Claude Code)\n'), P.versionIn('claude 1.0.0'), P.versionIn('no version')], ['2.1.346', '1.0.0', ''], 'the version is read from what --version prints');
  {
    let runs = 0;
    const stat = () => ({ size: 10, mtimeMs: 1 });
    const run = (f, cb) => { runs++; setImmediate(() => cb(null, '1.0.0 (Claude Code)\n')); };
    const a = await P.versionOf('/x/claude', { run, stat });
    const b = await P.versionOf('/x/claude', { run, stat });
    const c = await P.versionOf('/x/claude', { run, stat: () => ({ size: 11, mtimeMs: 2 }) });
    const gone = await P.versionOf('/x/none', { run, stat: () => { throw new Error('ENOENT'); } });
    eq([a, b, c, gone, runs], ['1.0.0', '1.0.0', '1.0.0', '', 2], 'a program\'s --version is asked once for each size and modification time, and a missing program has none');
  }
  const rows = [{ label: 'Program', value: '/x/claude (Claude Code 2.1.346)' }, { label: 'Process', value: 'pid 7' }];
  eq(P.withVersion(rows, { claude_code_version: '2.1.346' }).map((r) => r.label), ['Program', 'Version', 'Process'], 'the information box has a Version row after the Program row');
  eq(P.withVersion(rows, { claude_code_version: '2.1.400' })[1].value, P.verdict('2.1.400').text, 'the Version row says whether the engine was checked with it');
  eq(P.withVersion(rows, null), rows, 'before the program answers, the rows are as they were');
  const failed = P.startFailure('/x/claude', 'Claude Code exited before it answered.', '1.0.0');
  eq([/1\.0\.0/.test(failed), /older than/.test(failed), /claude update/.test(failed), /agentTower\.chat\.claude\.channels/.test(failed)], [true, true, true, true],
    'a start that ended before the program answered says the program is older than the checked version, and how to get another');
  eq([P.startFailure('/x/claude', 'Claude Code exited before it answered.', P.CHECKED), P.startFailure('/x/claude', 'Bad credentials.', '1.0.0')],
    ['Claude Code exited before it answered.', 'Bad credentials.'], 'a program of the checked version, or another error, keeps its message');
  eq([P.statusLines({ file: '/e/claude', place: 'extension' }, '2.1.346')[0], P.statusLines({ file: '', place: '' }, '')[0]],
    [`Claude Code: program /e/claude, ${P.PLACES.extension}; version ${P.verdict('2.1.346').text}`, 'Claude Code: no claude program found, in Claude Code\'s VS Code extension, on PATH or where its installers put it'],
    'Show Status names the program, where it was found, and its version');
}

async function signInPart({ eq, tmp, root }) {
  const a = require(path.join(root, 'src', 'engines', 'claude', 'account.js'));
  const info = (account, pid = 4321) => ({ account, pid, claude_code_version: '2.1.346' });
  const bedrock = info({ apiProvider: 'bedrock' });
  eq(a.signInFromProgram(bedrock, { environ: () => true, where: () => ({ from: '/s.json' }) }).tooltip,
    'Reported by this conversation\'s Claude Code process (pid 4321, version 2.1.346). CLAUDE_CODE_USE_BEDROCK is set in the environment of process 4321.',
    'the hover says the variable that chose Bedrock is in the environment of the program\'s process');
  eq(a.signInFromProgram(bedrock, { environ: () => false, where: () => ({ from: '/home/me/.claude/settings.json' }) }).tooltip,
    'Reported by this conversation\'s Claude Code process (pid 4321, version 2.1.346). CLAUDE_CODE_USE_BEDROCK is set in /home/me/.claude/settings.json.',
    'when the process\'s environment does not have it, the hover names the settings file the program reads it from');
  eq(a.signInFromProgram(bedrock, { running: false, environ: () => true, where: () => ({ from: 'the environment VS Code runs in' }) }).tooltip,
    'Reported by the Claude Code process that last ran this conversation (pid 4321, version 2.1.346). CLAUDE_CODE_USE_BEDROCK is set in the environment VS Code runs in.',
    'a process that has ended is not read; the place the program reads the variable from is named');
  eq(a.signInFromProgram(info({ apiProvider: 'firstParty', apiKeySource: 'apiKeyHelper' }), { environ: () => true, where: () => ({ from: 'x' }) }).tooltip,
    'Reported by this conversation\'s Claude Code process (pid 4321, version 2.1.346): apiKeyHelper.', 'a method no variable chose says only what the program reported');
  {
    const d = tmp('acct-environ');
    fs.mkdirSync(path.join(d, '77'));
    fs.writeFileSync(path.join(d, '77', 'environ'), 'PATH=/bin\0CLAUDE_CODE_USE_BEDROCK=1\0EMPTY=\0');
    eq([a.environHas(77, 'CLAUDE_CODE_USE_BEDROCK', { proc: d }), a.environHas(77, 'EMPTY', { proc: d }), a.environHas(77, 'NONE', { proc: d }), a.environHas(78, 'PATH', { proc: d })],
      [true, false, false, null], 'a process\'s environment is read for the name only; an empty value does not count, and an unreadable one is not known');
  }
  {
    const home = tmp('acct-var-home');
    fs.mkdirSync(path.join(home, '.claude'), { recursive: true });
    fs.writeFileSync(path.join(home, '.claude', 'settings.json'), JSON.stringify({ env: { CLAUDE_CODE_EFFORT_LEVEL: 'low' } }));
    const chans = [{ name: 'Claude Code', program: '', args: [], env: {} }, { name: 'Fast', program: '', args: [], env: { CLAUDE_CODE_EFFORT_LEVEL: 'max' } }];
    const acc = a.createAccount({ channels: () => chans, env: { PATH: '/bin' }, home, managed: '', managedSources: { peek: () => [], onChange: () => ({ dispose() {} }) } });
    eq([acc.variable('CLAUDE_CODE_EFFORT_LEVEL', { channel: 'Claude Code' }), acc.variable('CLAUDE_CODE_EFFORT_LEVEL', { channel: 'Fast' }).value, acc.variable('NOPE', {})],
      [{ value: 'low', from: path.join(home, '.claude', 'settings.json') }, 'low', null],
      'a variable is looked up as the program gets it: the settings\' env over the channel\'s over the environment');
    acc.dispose();
  }
}

async function effortPart({ eq, tmp, root }) {
  const E = require(path.join(root, 'src', 'engines', 'claude', 'effort-env.js'));
  eq([E.fixedLevel({ value: 'LOW ' }), E.fixedLevel({ value: 'auto' }), E.fixedLevel(null)], ['low', '', ''], 'a level the variable names is fixed; anything else is not');
  const opts = [{ id: 'effort', name: 'Effort', value: 'high', values: [{ value: '', name: 'Default' }, { value: 'high', name: 'High' }] }, { id: 'mode', name: 'Permission mode', value: 'default', values: [] }];
  eq(E.shown(opts, 'low'), [{ id: 'effort', name: 'Effort', value: '', values: [{ value: '', name: 'Low (CLAUDE_CODE_EFFORT_LEVEL)' }], fixedBy: 'CLAUDE_CODE_EFFORT_LEVEL' }, opts[1]],
    'with a fixed level the Effort option shows only that level, named after the variable');
  eq(E.shown(opts, ''), opts, 'without one the options are as they were');
  eq(E.shown([{ ...opts[0], value: '', pending: true }], 'low')[0].pending, undefined, 'a fixed level is known before the program says it: the option is not pending');

  const { createEngine } = require(path.join(root, 'src', 'engines', 'claude', 'index.js'));
  const config = tmp('claude-effort-config');
  const chans = [{ name: 'Claude Code', program: '/nowhere/claude', args: [], env: { CLAUDE_CODE_EFFORT_LEVEL: 'low', CLAUDE_CONFIG_DIR: config } }];
  const store = tmp('claude-effort-store');
  const engine = createEngine({ env: { PATH: '/nowhere', CLAUDE_CONFIG_DIR: config }, storageDir: store, channels: () => chans, log: () => {} });
  const c = await engine.createSession(tmp('claude-effort-cwd'), { effort: 'high' });
  const effortOf = () => c.options().find((o) => o.id === 'effort');
  eq(effortOf().values.map((v) => v.name), ['Low (CLAUDE_CODE_EFFORT_LEVEL)'], 'a conversation whose channel sets the variable shows the fixed level');
  const keptEffort = () => { try { const d = JSON.parse(fs.readFileSync(path.join(store, 'claude-choices.json'), 'utf8')); const k = (d.sessions || d)[c.id] || {}; return k.effort || ''; } catch (_) { return ''; } };
  const before = keptEffort();
  await c.setOption('effort', 'max');
  eq([effortOf().value, keptEffort()], ['', before], 'a level picked while the variable fixes one is neither shown nor kept for the conversation');
  chans[0].env = { CLAUDE_CONFIG_DIR: config };
  eq(effortOf().values.length > 1, true, 'once the variable is gone, every level is offered again');
  await engine.dispose();
}

async function protocolPart({ eq, wait, root }) {
  const { createProtocol } = require(path.join(root, 'src', 'engines', 'claude', 'protocol.js'));
  const output = new PassThrough(), input = new PassThrough();
  const sent = [];
  input.setEncoding('utf8');
  input.on('data', (d) => { for (const l of String(d).split('\n')) if (l) sent.push(JSON.parse(l)); });
  const p = createProtocol({ output, input });
  const heard = [];
  const names = p.serveMcp({ ide: { handle: async (m) => { heard.push(m.method); return m.id === undefined ? null : { jsonrpc: '2.0', id: m.id, result: { tools: [] } }; } }, 'bad name': { handle: () => null } });
  eq(names, ['ide'], 'serveMcp keeps the servers with a usable name');
  p.request('initialize', { hooks: null }).catch(() => {});
  await wait(5);
  eq(sent[0].request, { subtype: 'initialize', hooks: null, sdkMcpServers: ['ide'] }, 'the initialize request names the host\'s MCP servers');
  const ask = (rid, request) => output.write(JSON.stringify({ type: 'control_request', request_id: rid, request }) + '\n');
  ask('m1', { subtype: 'mcp_message', server_name: 'ide', message: { jsonrpc: '2.0', id: 1, method: 'tools/list' } });
  ask('m2', { subtype: 'mcp_message', server_name: 'ide', message: { jsonrpc: '2.0', method: 'notifications/initialized' } });
  ask('m3', { subtype: 'mcp_message', server_name: 'other', message: { jsonrpc: '2.0', id: 2, method: 'tools/list' } });
  await wait(20);
  const answer = (rid) => (sent.find((m) => m.type === 'control_response' && m.response.request_id === rid) || {}).response;
  eq([answer('m1').subtype, answer('m1').response.mcp_response, answer('m2').response.mcp_response, answer('m3').subtype, heard],
    ['success', { jsonrpc: '2.0', id: 1, result: { tools: [] } }, { jsonrpc: '2.0', result: {}, id: 0 }, 'error', ['tools/list', 'notifications/initialized']],
    'an mcp_message goes to its server: a request gets the server\'s response, a notification the empty result, an unknown server an error');
  p.close();
}

async function editorPart({ eq, wait, root }) {
  const T = require(path.join(root, 'src', 'engines', 'claude', 'ide-tools.js'));
  const tools = T.createEditorTools({ askMs: 200 });
  const conv = { id: ID, cwd: '/w/project' };
  const server = tools.serversFor(conv)[T.SERVER];
  eq(T.SERVER, 'claude-vscode', 'the server is named claude-vscode, so the model calls mcp__claude-vscode__getDiagnostics');
  const init = await server.handle({ jsonrpc: '2.0', id: 0, method: 'initialize', params: { protocolVersion: '2025-11-25', capabilities: {}, clientInfo: { name: 'claude-code' } } });
  eq([init.result.protocolVersion, init.result.capabilities, init.result.serverInfo.name], ['2025-11-25', { tools: {} }, 'Agent Tower'], 'initialize answers with the version asked for and the tools capability');
  const list = await server.handle({ jsonrpc: '2.0', id: 1, method: 'tools/list' });
  eq([list.result.tools.map((t) => t.name), list.result.tools[0].annotations.readOnlyHint, Object.keys(list.result.tools[0].inputSchema.properties)],
    [['getDiagnostics', 'executeCode'], true, ['uri', 'minSeverity']], 'the tool list has getDiagnostics, read-only, with uri and minSeverity, then executeCode');
  const asked = [];
  const sub = tools.onEditorRequest((r) => asked.push(r));
  const file = (uri, ...sev) => ({ uri, linesInFile: 9, diagnostics: sev.map((s, i) => ({ message: `m${i}`, severity: s, range: { start: { line: i, character: 1 }, end: { line: i, character: 4 } }, source: 'pylint', code: 'E1' })) });
  const call = (id, args) => server.handle({ jsonrpc: '2.0', id, method: 'tools/call', params: { name: 'getDiagnostics', arguments: args } });
  const all = call(2, { minSeverity: 'Warning' });
  await wait(5);
  eq([asked.length, asked[0].sessionId, asked[0].cwd, asked[0].tool, asked[0].input], [1, ID, '/w/project', 'getDiagnostics', {}], 'a call goes out as an editor request naming the conversation and its folder');
  eq([tools.answerEditor(asked[0].id, { diagnostics: [file('file:///w/a.py', 'Error', 'Hint'), file('file:///w/b.py', 'Information')] }), tools.answerEditor(asked[0].id, {})], [true, false],
    'the first answer counts and a later one is not used');
  const got = await all;
  eq(JSON.parse(got.result.content[0].text).map((f) => [f.uri, f.diagnostics.map((d) => d.severity)]), [['file:///w/a.py', ['Error']]],
    'minSeverity is applied here, and without a uri the files left with none are not listed');
  const one = call(3, { uri: 'file:///w/b.py', minSeverity: 'Error' });
  await wait(5);
  eq(asked[1].input, { uri: 'file:///w/b.py' }, 'a uri is passed to the window');
  tools.answerEditor(asked[1].id, { diagnostics: [file('file:///w/b.py', 'Information')] });
  eq(JSON.parse((await one).result.content[0].text), [{ uri: 'file:///w/b.py', linesInFile: 9, diagnostics: [] }], 'the file asked for comes back even with no diagnostic left');
  const failed = call(4, {});
  await wait(5);
  tools.answerEditor(asked[2].id, { error: 'The folder is not open here.' });
  eq([(await failed).result.isError, (await failed).result.content[0].text], [true, 'The folder is not open here.'], 'a window\'s error is what the model is told');
  const late = await call(5, {});
  eq([late.result.isError, late.result.content[0].text], [true, T.NO_ANSWER], 'a call no window answers in time tells the model to open the conversation in a window');
  eq((await server.handle({ jsonrpc: '2.0', id: 6, method: 'resources/list' })).error.code, -32601, 'another method is not found');
  eq(await server.handle({ jsonrpc: '2.0', method: 'notifications/cancelled' }), null, 'a notification needs no answer');
  sub.dispose();
  eq(tools.waiting(), 0, 'nothing is left waiting');
  tools.dispose();

  /* The engine's side: the window's calls and events, and the program's MCP messages through the protocol. */
  const { createEngine } = require(path.join(root, 'src', 'engines', 'claude', 'index.js'));
  const engine = createEngine({ env: { PATH: '/nowhere' }, storageDir: undefined, channels: () => [{ name: 'Claude Code', program: '', args: [], env: {} }], log: () => {} });
  eq([engine.remoteCalls.includes('answerEditor'), engine.remoteCalls.includes('statusRows'), engine.remoteEvents], [true, true, ['onEditorRequest']],
    'the windows hear the editor requests and answer them through the engine\'s remote calls');
  const rows = await engine.statusRows();
  eq([rows.length, /^Claude Code: /.test(rows[0]), /^Claude Code work plan plugin in /.test(rows[1]), /^Token mode in Claude Code conversations: /.test(rows[2])], [3, true, true, true],
    'Show Status gets one line about the program, then the work plan plugin\'s two');
  await engine.dispose();
}

async function startEnvPart({ eq, tmp, wait, root }) {
  const L = require(path.join(root, 'src', 'engines', 'claude', 'launch.js'));
  const given = L.atStart({ PATH: '/bin', CLAUDECODE: '1' }, (e) => L.sessionNamed(e, '  Fix the\n retry   delay '));
  eq([Object.keys(given), Object.keys({ ...given })], [['PATH', 'CLAUDECODE'], ['PATH', 'CLAUDECODE']], 'the start function is not one of the variables, and a copy does not carry it');
  eq(L.cleanEnv(given), { PATH: '/bin', CLAUDE_CODE_SESSION_NAME: 'Fix the retry delay' }, 'each start gets the variables the function adds, after the parent\'s are dropped');
  eq([L.sessionNamed({ A: '1' }, '  '), L.sessionNamed({}, 'x'.repeat(100)).CLAUDE_CODE_SESSION_NAME.length], [{ A: '1' }, 80], 'no title leaves the session named after its folder; a long one is cut');
  eq([L.pythonActivated({ PATH: '/usr/bin' }, '/w/.venv', { platform: 'linux' }), L.pythonActivated({ Path: 'C:\\Windows' }, 'C:\\w\\.venv', { platform: 'win32' }), L.pythonActivated({ PATH: '/usr/bin' }, '', { platform: 'linux' })],
    [{ PATH: '/w/.venv/bin:/usr/bin', VIRTUAL_ENV: '/w/.venv' }, { Path: 'C:\\w\\.venv\\Scripts;C:\\Windows', VIRTUAL_ENV: 'C:\\w\\.venv' }, { PATH: '/usr/bin' }],
    'a Python environment is activated as Claude Code\'s panel does it: VIRTUAL_ENV, and its bin or Scripts folder first on PATH');

  const { createPythonEnvironments } = require(path.join(root, 'src', 'engines', 'claude', 'python-env.js'));
  const py = createPythonEnvironments();
  eq(py.set([{ folder: '/w', sysPrefix: '/w/.venv' }, { folder: '/w/sub', sysPrefix: '/w/sub/env' }, { folder: 'relative', sysPrefix: '/x' }, null]), 2, 'a window\'s report is taken for absolute folders');
  eq([py.forFolder('/w'), py.forFolder('/w/a/b'), py.forFolder('/w/sub/c'), py.forFolder('/other'), py.forFolder('/wx')], ['/w/.venv', '/w/.venv', '/w/sub/env', '', ''],
    'a conversation gets the environment of the deepest folder it is in');
  py.set([{ folder: '/w/sub', sysPrefix: '' }]);
  eq(py.forFolder('/w/sub/c'), '/w/.venv', 'a folder reported with no environment has none of its own');

  /* What the engine starts a program with: a stand-in that writes down its environment and exits. */
  const { createEngine } = require(path.join(root, 'src', 'engines', 'claude', 'index.js'));
  const dir = tmp('claude-startenv');
  const fake = path.join(dir, 'record-env.js');
  const out = path.join(dir, 'env.json');
  fs.writeFileSync(fake, "'use strict';\nconst e = process.env;\nrequire('fs').writeFileSync(e.FAKE_OUT, JSON.stringify({ name: e.CLAUDE_CODE_SESSION_NAME || '', venv: e.VIRTUAL_ENV || '', path: e.PATH || '', port: e.CLAUDE_CODE_SSE_PORT || '' }));\nprocess.exit(1);\n");
  const cwd = tmp('claude-startenv-cwd');
  const engine = createEngine({ env: { PATH: '/usr/bin', CLAUDE_CODE_SSE_PORT: '23456', CLAUDE_CONFIG_DIR: tmp('claude-startenv-config') }, storageDir: tmp('claude-startenv-store'),
    channels: () => [{ name: 'Claude Code', program: process.execPath, args: [fake], env: { FAKE_OUT: out } }], log: () => {} });
  eq(await engine.setPythonEnvironments([{ folder: cwd, sysPrefix: path.join(cwd, '.venv') }]), 1, 'a window reports its folder\'s Python environment through the engine');
  const c = await engine.createSession(cwd, {});
  const sent = c.send('Fix the retry delay\nand say why');
  eq(c.title, 'Fix the retry delay', 'a new conversation has its title from its first message before its program starts');
  for (let i = 0; i < 100 && !fs.existsSync(out); i++) await wait(50);
  const got = fs.existsSync(out) ? JSON.parse(fs.readFileSync(out, 'utf8')) : {};
  eq([got.name, got.venv, (got.path || '').split(path.delimiter)[0], got.port], ['Fix the retry delay', path.join(cwd, '.venv'), path.join(cwd, '.venv', process.platform === 'win32' ? 'Scripts' : 'bin'), ''],
    'the program starts with the session named after the conversation, the folder\'s Python environment, and no other window\'s editor port');
  await Promise.race([sent, wait(3000)]);
  await engine.dispose();
}

module.exports = async (h) => {
  await programPart(h);
  await startEnvPart(h);
  await versionPart(h);
  await signInPart(h);
  await effortPart(h);
  await protocolPart(h);
  await editorPart(h);
};
