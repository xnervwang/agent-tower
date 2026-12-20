// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests, outside a window, of where the chat window test takes the official extensions from (lib/official-package.js):
 * the variable that names one, else a package beside the repository of the version the steps pin (or the one package
 * there for a spec without a version), else the marketplace; and of how test/vscode/chat/run.js ends when its first
 * window's extensions cannot be installed: a failed check and the summary line that name the extension and the
 * package a machine without network takes it from, exit status 1, and no step run. VS Code's command line tool is a
 * stand-in that fails each install the way it does without network.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const cp = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const op = require('./lib/official-package');

const CODEX = 'openai.chatgpt@26.1215.22330';
const MAC = { platform: 'darwin', arch: 'arm64' };

const folder = (files) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'official-package-'));
  for (const f of files) fs.writeFileSync(path.join(dir, f), 'PK');
  return dir;
};

test('a variable that is set is taken as it is, whatever lies beside the repository', () => {
  const dir = folder(['openai.chatgpt-26.1215.22330-darwin-arm64.vsix']);
  try {
    const env = { AGENT_TOWER_CHAT_CODEX_OFFICIAL: ' /x/other.vsix ' };
    assert.equal(op.pick(CODEX, 'AGENT_TOWER_CHAT_CODEX_OFFICIAL', { env, dir, ...MAC }), '/x/other.vsix');
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('a spec with a version takes the package of that version for this platform, and no other', () => {
  const dir = folder(['openai.chatgpt-26.1215.22330-darwin-arm64.vsix', 'openai.chatgpt-26.1215.40051-darwin-arm64.vsix',
    'openai.chatgpt-26.1215.22330-linux-x64.vsix']);
  try {
    assert.equal(op.pick(CODEX, 'V', { env: {}, dir, ...MAC }), path.join(dir, 'openai.chatgpt-26.1215.22330-darwin-arm64.vsix'));
    assert.equal(op.pick(CODEX, 'V', { env: {}, dir, platform: 'linux', arch: 'x64' }), path.join(dir, 'openai.chatgpt-26.1215.22330-linux-x64.vsix'));
    assert.equal(op.pick(CODEX, 'V', { env: {}, dir, platform: 'win32', arch: 'x64' }), CODEX, 'none for this platform: the marketplace');
    fs.rmSync(path.join(dir, 'openai.chatgpt-26.1215.22330-darwin-arm64.vsix'));
    assert.equal(op.pick(CODEX, 'V', { env: {}, dir, ...MAC }), CODEX, 'another version only: the marketplace, not that one');
    assert.equal(op.missing(CODEX, { dir, ...MAC }),
      `; without network it is taken from ${path.join(dir, 'openai.chatgpt-26.1215.22330-darwin-arm64.vsix')}, which is not there`
      + ' (there: openai.chatgpt-26.1215.40051-darwin-arm64.vsix, another version, not taken)');
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('a spec without a version takes the one package there, and two of them are an error that names both', () => {
  const dir = folder(['claude-code-2.1.352-darwin-arm64.vsix', 'core.vsix', 'claude-code-notes.txt']);
  try {
    assert.equal(op.pick('anthropic.claude-code', 'AGENT_TOWER_CHAT_CLAUDE_OFFICIAL', { env: {}, dir, ...MAC }),
      path.join(dir, 'claude-code-2.1.352-darwin-arm64.vsix'));
    assert.equal(op.pick('anthropic.claude-code@2.1.352', 'V', { env: {}, dir, ...MAC }), path.join(dir, 'claude-code-2.1.352-darwin-arm64.vsix'));
    assert.equal(op.pick('anthropic.claude-code@2.1.400', 'V', { env: {}, dir, ...MAC }), 'anthropic.claude-code@2.1.400');
    fs.writeFileSync(path.join(dir, 'claude-code-2.1.332-darwin-arm64.vsix'), 'PK');
    assert.throws(() => op.pick('anthropic.claude-code', 'AGENT_TOWER_CHAT_CLAUDE_OFFICIAL', { env: {}, dir, ...MAC }),
      /2 packages of anthropic\.claude-code beside the repository \(claude-code-2\.1\.332-darwin-arm64\.vsix, claude-code-2\.1\.352-darwin-arm64\.vsix\).*AGENT_TOWER_CHAT_CLAUDE_OFFICIAL/);
    assert.equal(op.pick('anthropic.claude-code', 'V', { env: {}, dir: path.join(dir, 'none'), ...MAC }), 'anthropic.claude-code', 'no folder: the marketplace');
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('a failed install is reported in one line: the error the tool printed, and for an official extension the package it lacks', () => {
  const dir = folder([]);
  try {
    const out = 'Installing extensions...\n(node:1293) [DEP0169] DeprecationWarning: `url.parse()` behavior is not standardized\n'
      + "(Use `Code --trace-deprecation ...` to show where the warning was created)\nError while installing extensions: AggregateError [ETIMEDOUT]: \nAggregateError [ETIMEDOUT]:";
    assert.equal(op.installFailure(CODEX, out, { dir, ...MAC }),
      `installing ${CODEX} failed; without network it is taken from ${path.join(dir, 'openai.chatgpt-26.1215.22330-darwin-arm64.vsix')}, which is not there: `
      + 'Error while installing extensions: AggregateError [ETIMEDOUT]:');
    assert.equal(op.installFailure('/w/core.vsix', 'Installing extensions...\nsomething odd'), 'installing /w/core.vsix failed: something odd');
    assert.equal(op.installFailure('anthropic.claude-code', '', { dir, ...MAC }),
      `installing anthropic.claude-code failed; without network it is taken from ${path.join(dir, 'claude-code-<version>-darwin-arm64.vsix')}, which is not there: no output`);
    assert.equal(op.missing('/w/claude-code-2.1.352-darwin-arm64.vsix'), '', 'a .vsix that was named is not looked for again');
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('the comparisons take their official extensions through it, from the folder that holds the repository', () => {
  const cx = require('./lib/cx-compare');
  const cc = require('./lib/cc-compare');
  assert.equal(op.BESIDE, path.dirname(path.resolve(__dirname, '..', '..', '..')));
  const before = { cx: process.env.AGENT_TOWER_CHAT_CODEX_OFFICIAL, cc: process.env.AGENT_TOWER_CHAT_CLAUDE_OFFICIAL };
  try {
    process.env.AGENT_TOWER_CHAT_CODEX_OFFICIAL = '/p/codex.vsix';
    process.env.AGENT_TOWER_CHAT_CLAUDE_OFFICIAL = '/p/claude.vsix';
    assert.equal(cx.official(), '/p/codex.vsix');
    assert.equal(cc.official(), '/p/claude.vsix');
    delete process.env.AGENT_TOWER_CHAT_CODEX_OFFICIAL;
    delete process.env.AGENT_TOWER_CHAT_CLAUDE_OFFICIAL;
    assert.equal(cx.official(), op.pick(cx.OFFICIAL, 'AGENT_TOWER_CHAT_CODEX_OFFICIAL'));
    assert.equal(cc.official(), op.pick(cc.OFFICIAL, 'AGENT_TOWER_CHAT_CLAUDE_OFFICIAL'));
  } finally {
    for (const [k, v] of [['AGENT_TOWER_CHAT_CODEX_OFFICIAL', before.cx], ['AGENT_TOWER_CHAT_CLAUDE_OFFICIAL', before.cc]]) {
      if (v === undefined) delete process.env[k]; else process.env[k] = v;
    }
  }
});

test('run.js ends before its first step when an extension of its first window cannot be installed, and names it', { skip: process.platform === 'win32' && 'the stand-in tool is a shell script' }, () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'official-install-'));
  try {
    /* VS Code's executable and, where run.js looks for it, a command line tool that installs a .vsix and fails anything
       else as VS Code does without network, writing each call down. */
    const exe = process.platform === 'darwin' ? path.join(dir, 'VS Code.app', 'Contents', 'MacOS', 'Code') : path.join(dir, 'vscode', 'code');
    const cli = process.platform === 'darwin' ? path.resolve(exe, '..', '..', 'Resources', 'app', 'bin', 'code') : path.join(path.dirname(exe), 'bin', 'code');
    const calls = path.join(dir, 'calls.txt');
    fs.mkdirSync(path.dirname(cli), { recursive: true });
    fs.mkdirSync(path.dirname(exe), { recursive: true });
    fs.writeFileSync(exe, '#!/bin/sh\nexit 1\n', { mode: 0o755 });
    fs.writeFileSync(cli, `#!/bin/sh\necho "$2" >> '${calls}'\ncase "$2" in *.vsix) echo "Installing extensions..."; exit 0 ;; esac\n`
      + 'echo "Installing extensions..."; echo "Error while installing extensions: AggregateError [ETIMEDOUT]:" >&2; exit 1\n', { mode: 0o755 });
    const vsix = path.join(dir, 'core.vsix');
    fs.writeFileSync(vsix, 'PK');
    /* run.js loads playwright-core before it installs anything; a stand-in is enough to get that far. */
    const deps = path.join(dir, 'deps');
    fs.mkdirSync(path.join(deps, 'node_modules', 'playwright-core'), { recursive: true });
    fs.writeFileSync(path.join(deps, 'node_modules', 'playwright-core', 'index.js'), 'module.exports = {};\n');
    const env = { ...process.env, AGENT_TOWER_CHAT_UI_STEPS: '^cx-jumps-compare$', RUNNER_TEMP: dir };
    for (const k of ['AGENT_TOWER_CHAT_CODEX_OFFICIAL', 'AGENT_TOWER_CHAT_CLAUDE_OFFICIAL', 'AGENT_TOWER_TEST_CORPUS', 'CI']) delete env[k];
    const r = cp.spawnSync(process.execPath, [path.join(__dirname, 'run.js'), '--local', '--vsix', vsix, '--out', path.join(dir, 'out'), '--vscode', exe, '--deps', deps],
      { env, encoding: 'utf8', timeout: 120000 });
    const text = `${r.stdout}${r.stderr}`;
    const want = op.installFailure(op.pick('openai.chatgpt@26.1215.22330', 'AGENT_TOWER_CHAT_CODEX_OFFICIAL'), 'Error while installing extensions: AggregateError [ETIMEDOUT]:');
    assert.equal(r.status, 1, text);
    assert.ok(text.includes(`\n  FAIL  ${want}\n`), text);
    assert.ok(text.includes(`\nVS Code window: 0 passed, 1 failed, 0 skipped; not run: ${want}\n`), text);
    assert.ok(!/^Error: installing/m.test(text), 'no stack in place of the summary');
    assert.deepEqual(fs.readFileSync(calls, 'utf8').trim().split('\n'), [vsix, op.pick('openai.chatgpt@26.1215.22330', 'AGENT_TOWER_CHAT_CODEX_OFFICIAL')],
      'Agent Tower, then the official extension, and nothing after it');
    const { annotations } = require('../annotate.js');
    assert.deepEqual(annotations(text, 'chat'), [`::error title=chat failed::${want.replace(/%/g, '%25')}`]);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
