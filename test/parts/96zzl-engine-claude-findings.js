// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The Claude Code engine's program, list times and trust root in three cases a VS Code window can meet: the program
 * inside Claude Code's extension where the window runs it, outside the home folder's extension folders
 * (src/engines/claude/launch.js givenExtension, index.js program(), chat/src/host/claude-settings.js extensionPath);
 * a transcript that the program, resuming it, ends with records that are not messages (tools-used,
 * api-request-route, cost-state), whose list time stays that of its last message (sessions.js summarize); and the
 * repository root of a folder under a .git git does not take for a repository, which is where Claude Code 2.1.346 puts
 * it and reads trust under (trust.js repositoryRoot, dialogOf). Folders and ids are made up.
 */
const fs = require('fs');
const path = require('path');

const has = (set) => (p) => set.includes(p);

/* The program of the extension folder a window reports comes first, then the home folder's extension folders, PATH,
   and the installers' places. */
async function lookupPart({ eq, root }) {
  const L = require(path.join(root, 'src', 'engines', 'claude', 'launch.js'));
  const home = path.join(path.sep, 'h');
  const homeDir = path.join(home, '.vscode-server', 'extensions');
  const dirs = { [homeDir]: ['anthropic.claude-code-2.1.346-linux-x64'] };
  const readdir = (d) => { if (!dirs[d]) throw new Error('none'); return dirs[d]; };
  const inHome = L.programIn(path.join(homeDir, 'anthropic.claude-code-2.1.346-linux-x64'), 'linux');
  const given = path.join(path.sep, 'portable', 'data', 'extensions', 'anthropic.claude-code-2.1.340-linux-x64');
  const givenProgram = L.programIn(given, 'linux');
  eq([L.extensionPrograms({ home, platform: 'linux', readdir, given: [given] }), L.extensionPrograms({ home, platform: 'linux', readdir, given: [path.join(homeDir, 'anthropic.claude-code-2.1.346-linux-x64')] })],
    [[givenProgram, inHome], [inHome]], 'the reported extension folder\'s program comes before the home folder\'s, an older version too, and is not listed twice');
  const env = { PATH: '/opt/a' };
  const both = L.extensionPrograms({ home, platform: 'linux', readdir, given: [given] });
  eq([L.programAndPlace({ env, platform: 'linux', extensions: both, exists: has([givenProgram, inHome, '/opt/a/claude']), fallbacks: [] }),
    L.programAndPlace({ env, platform: 'linux', extensions: both, exists: has([inHome, '/opt/a/claude']), fallbacks: [] }),
    L.programAndPlace({ env, platform: 'linux', home: path.join(path.sep, 'nohome'), given: [given], exists: has([givenProgram, '/opt/a/claude']), fallbacks: [] }),
    L.programAndPlace({ env, platform: 'linux', home: path.join(path.sep, 'nohome'), given: [], exists: has([givenProgram, '/opt/a/claude']), fallbacks: [] })],
  [{ file: givenProgram, place: 'extension' }, { file: inHome, place: 'extension' }, { file: givenProgram, place: 'extension' }, { file: '/opt/a/claude', place: 'path' }],
  'the program of the folder VS Code runs the extension from comes before the others; without it there, or without a folder, the order is as before');
  eq([L.givenExtension({ claudeSettings: () => ({ extensionPath: given }) }), L.givenExtension({ claudeSettings: () => ({ extensionPath: 'relative/dir' }) }),
    L.givenExtension({ claudeSettings: () => { throw new Error('gone'); } }), L.givenExtension({ claudeSettings: () => ({}) }), L.givenExtension({}), L.givenExtension(null)],
  [[given], [], [], [], [], []], 'a context gives the folder its window reports, and nothing for a relative path, a failing read or none');
  eq(path.basename(L.programIn('C:\\e', 'win32')), 'claude.exe', 'on Windows the extension\'s program is claude.exe');
  eq(L.EXTENSION_ID, 'anthropic.claude-code', 'the extension asked for is Claude Code\'s');
}

/* The engine starts the program of the folder its window reports, and follows the folder when it changes. */
async function enginePart({ eq, tmp, root }) {
  const { createEngine } = require(path.join(root, 'src', 'engines', 'claude', 'index.js'));
  const L = require(path.join(root, 'src', 'engines', 'claude', 'launch.js'));
  const extension = (name) => {
    const dir = path.join(tmp(`findings-ext-${name}`), 'anthropic.claude-code-2.1.346-linux-x64');
    const file = L.programIn(dir);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, '#!/bin/sh\necho "2.1.346 (Claude Code)"\n', { mode: 0o755 });
    return { dir, file };
  };
  const a = extension('a'), b = extension('b');
  let settings = { extensionPath: a.dir };
  const env = { ...process.env, CLAUDE_CONFIG_DIR: tmp('findings-config'), PATH: tmp('findings-empty-path') };
  const engine = createEngine({ env, storageDir: tmp('findings-storage'), channels: () => [{ name: 'Claude Code', program: '', args: [], env: {} }],
    log: () => {}, claudeSettings: () => settings });
  try {
    const first = await engine.program();
    settings = { extensionPath: b.dir };
    const second = await engine.program();
    eq([first, second], [a.file, b.file], 'a channel that names no program starts the one in the extension folder the window reports, looked for again when the folder changes');
  } finally { await engine.dispose(); }
}

/* A program installed after a look found none is found by the next look, as the window looks again before a new
   conversation of an agent it found missing (chat/src/host/agent-install.js). The home folder, where the extension
   folders and the installers' places are, is an empty one for the look. */
async function installedLaterPart({ eq, note, tmp, root }) {
  const { createEngine } = require(path.join(root, 'src', 'engines', 'claude', 'index.js'));
  const L = require(path.join(root, 'src', 'engines', 'claude', 'launch.js'));
  const home = tmp('findings-later-home');
  const dir = path.join(tmp('findings-later-ext'), 'anthropic.claude-code-2.1.346-linux-x64');
  const file = L.programIn(dir);
  const env = { ...process.env, CLAUDE_CONFIG_DIR: tmp('findings-later-config'), PATH: tmp('findings-later-path'), HOME: home,
    npm_config_prefix: '', NPM_CONFIG_PREFIX: '', NVM_DIR: path.join(home, '.nvm'), VOLTA_HOME: '', PNPM_HOME: '' };
  const was = process.env.HOME;
  process.env.HOME = home;
  const engine = createEngine({ env, storageDir: tmp('findings-later-storage'), channels: () => [{ name: 'Claude Code', program: '', args: [], env: {} }],
    log: () => {}, claudeSettings: () => ({ extensionPath: dir }) });
  try {
    const first = await engine.program();
    if (first) { note(`a claude program is at ${first}, where the engine looks on every machine, so no look here finds none`); return; }
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, '#!/bin/sh\necho "2.1.346 (Claude Code)"\n', { mode: 0o755 });
    eq(await engine.program(), file, 'none found, the next look finds the program installed since');
  } finally {
    process.env.HOME = was;
    await engine.dispose();
  }
}

/* The window reports the folder VS Code runs Claude Code's extension from, and a change of the installed extensions. */
async function hostPart({ eq, root }) {
  const S = require(path.join(root, 'chat', 'src', 'host', 'claude-settings.js'));
  const heard = [];
  const changed = [];
  const vscodeWith = (extensions) => ({
    workspace: {
      isTrusted: true, name: 'demo',
      getConfiguration: () => ({ get: (_, fallback) => fallback }),
      onDidChangeConfiguration: () => ({ dispose() {} }),
    },
    ...(extensions ? { extensions } : {}),
  });
  const extensions = {
    getExtension: (id) => { heard.push(id); return id === 'anthropic.claude-code' ? { extensionPath: '/vsc/ext/anthropic.claude-code-2.1.346-linux-x64' } : undefined; },
    onDidChange: (fn) => { changed.push(fn); return { dispose() {} }; },
  };
  const none = { getExtension: () => undefined, onDidChange: () => ({ dispose() {} }) };
  eq([S.claudeSettings(vscodeWith(extensions)).extensionPath, S.claudeSettings(vscodeWith(none)).extensionPath, S.claudeSettings(vscodeWith(null)).extensionPath,
    S.extensionPath({ extensions: { getExtension: () => { throw new Error('gone'); } } }), heard[0]],
  ['/vsc/ext/anthropic.claude-code-2.1.346-linux-x64', '', '', '', 'anthropic.claude-code'],
  'claudeSettings() gives the folder of Claude Code\'s extension as the window runs it, and \'\' without one');
  let told = 0;
  const sub = S.onDidChangeSettings(vscodeWith(extensions), () => { told++; });
  for (const fn of changed) fn();
  sub.dispose();
  eq(told, 1, 'an extension installed or removed is a change of the settings, so the conversation host gets the folder again');
}

/* A transcript the program ended with records that are not messages keeps its last message's time. */
async function listPart({ eq, tmp, root }) {
  const S = require(path.join(root, 'src', 'engines', 'claude', 'sessions.js'));
  const { createEngine } = require(path.join(root, 'src', 'engines', 'claude', 'index.js'));
  const id = 'fa4efa4e-0000-4000-8000-000000000007';
  const config = tmp('findings-list-config');
  const cwd = fs.realpathSync(tmp('findings-list-cwd'));
  const pdir = path.join(config, 'projects', S.projectName(cwd));
  fs.mkdirSync(pdir, { recursive: true });
  const at = '2026-12-01T10:00:00.000Z';
  const line = (o) => `${JSON.stringify(o)}\n`;
  const file = path.join(pdir, `${id}.jsonl`);
  fs.writeFileSync(file, line({ parentUuid: null, isSidechain: false, cwd, sessionId: id, version: '2.1.346', entrypoint: 'cli', type: 'user',
    message: { role: 'user', content: 'Hello' }, uuid: '3c1f7a2e-0000-4000-8000-000000000001', timestamp: at, origin: { kind: 'human' } })
    + line({ parentUuid: '3c1f7a2e-0000-4000-8000-000000000001', isSidechain: false, cwd, sessionId: id, version: '2.1.346', entrypoint: 'cli', type: 'assistant',
      message: { id: 'msg_findings_1', role: 'assistant', model: 'claude-fake-1', content: [{ type: 'text', text: 'Done.' }], stop_reason: 'end_turn',
        usage: { input_tokens: 10, output_tokens: 5, cache_read_input_tokens: 100, cache_creation_input_tokens: 50 } },
      uuid: '3c1f7a2e-0000-4000-8000-000000000002', timestamp: at })
    + line({ type: 'last-prompt', lastPrompt: 'Hello', sessionId: id })
    + line({ type: 'cost-state', sessionId: id, totalCostUSD: 0.01 })
    + line({ type: 'tools-used', tools: ['Read'], sessionId: id })
    + line({ type: 'api-request-route', provider: 'unrecorded', credential: 'unrecorded', sessionId: id }));
  const s = S.summarize(file);
  const engine = createEngine({ env: { ...process.env, CLAUDE_CONFIG_DIR: config }, storageDir: tmp('findings-list-storage'), channels: () => [{ name: 'Claude Code', program: '', args: [], env: {} }], log: () => {} });
  try {
    const row = (await engine.listSessions({ folders: [cwd] })).find((r) => r.id === id);
    eq([s && s.lastActiveAt, s && s.lastReplyAt, row && row.lastActiveAt, row && row.lastReplyAt], [Date.parse(at), Date.parse(at), Date.parse(at), Date.parse(at)],
      'records a resumed program adds after the last message (tools-used, api-request-route, cost-state) do not move the conversation\'s last activity');
  } finally { await engine.dispose(); }
}

/* A .git git takes for no repository still puts the root where Claude Code 2.1.346 puts it, and the box says so. */
async function trustPart({ eq, tmp, root }) {
  const T = require(path.join(root, 'src', 'engines', 'claude', 'trust.js'));
  const base = fs.realpathSync(tmp('findings-trust'));
  const mk = (...p) => { const d = path.join(base, ...p); fs.mkdirSync(d, { recursive: true }); return d; };
  const emptyFile = mk('file', 'proj'); fs.writeFileSync(path.join(base, 'file', '.git'), '');
  const partial = mk('partial', 'proj'); mk('partial', '.git', 'objects');
  const homeDir = tmp('findings-trust-home');
  const t = (d) => T.folderTrust(d, { env: { HOME: homeDir } });
  eq([t(emptyFile).root, t(emptyFile).key, t(partial).root, t(partial).key],
    [path.join(base, 'file'), path.join(base, 'file'), path.join(base, 'partial'), path.join(base, 'partial')],
    'an empty .git file, or a .git folder with no HEAD, is the root Claude Code reads the folder\'s trust under, as its workspace-trust reports');
  eq(t(partial).dialog.detail.includes(`This folder is part of the repository at ${path.join(base, 'partial')}.`), true,
    'the box names that root, as Claude Code\'s panel names the root workspace-trust reports');
}

module.exports = async (h) => {
  await lookupPart(h);
  await enginePart(h);
  await installedLaterPart(h);
  await hostPart(h);
  await listPart(h);
  await trustPart(h);
};
