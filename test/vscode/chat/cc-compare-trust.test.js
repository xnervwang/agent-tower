// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * How the cc-compare and cc-probe steps (lib/cc-compare.js, lib/cc-probe.js) know that Claude Code's panel will not ask
 * about the folder Agent Tower marked trusted: they ask Claude Code's own program, started in the folder as VS Code
 * gives it, where its panel starts it (panelTrust()), and write no trust record of their own, so that a record Agent
 * Tower writes in a form the program does not read fails the steps. panelTrust() is run here outside a window, on a
 * stand-in vscode and a stand-in program that prints a trust report.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const cc = require('./lib/cc-compare');

const LIB = path.join(__dirname, 'lib');
const AsyncFunction = Object.getPrototypeOf(async () => {}).constructor;

/* t.call() as the window runs it: the code in an async function of `vscode` and `arg`. */
const callerWith = (vscode) => ({ call: (code, arg) => new AsyncFunction('vscode', 'arg', 'require', code)(vscode, arg, require) });

test('the steps ask Claude Code\'s program, and write no trust record of their own', () => {
  for (const name of ['cc-compare.js', 'cc-probe.js']) {
    const text = fs.readFileSync(path.join(LIB, name), 'utf8');
    assert.match(text, /panelTrust\(t, prep\.folder\)/, `${name} asks the program`);
    assert.doesNotMatch(text, /configFile\(/, `${name} does not open Claude Code's config`);
    assert.doesNotMatch(text, /hasTrustDialogAccepted|\[T\.KEY\]/, `${name} writes no trust record`);
  }
});

test('panelTrust() reads the program\'s report, started in the window\'s folder as VS Code gives it', { skip: process.platform === 'win32' }, async () => {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'cc-trust-')));
  const ext = path.join(dir, 'ext');
  const bin = path.join(ext, 'resources', 'native-binary', 'claude');
  fs.mkdirSync(path.dirname(bin), { recursive: true });
  const folder = path.join(dir, 'proj');
  fs.mkdirSync(folder);
  const vscode = (trusted, printed = true) => ({
    extensions: { getExtension: (id) => (id === 'anthropic.claude-code' ? { extensionPath: ext } : undefined) },
    Uri: { file: (p) => ({ fsPath: p }) },
    workspace: { workspaceFolders: [{ uri: { fsPath: folder } }] },
    _write: () => fs.writeFileSync(bin, printed
      ? `#!/bin/sh\n[ "$1 $2" = "workspace-trust --json" ] || exit 3\necho noise\necho "{\\"trusted\\":${trusted},\\"directory\\":\\"$(pwd)\\"}"\n`
      : '#!/bin/sh\necho "not a report" >&2\nexit 1\n', { mode: 0o755 }),
  });
  const yes = vscode(true); yes._write();
  assert.deepEqual(await cc.panelTrust(callerWith(yes), folder), { cwd: folder, directory: folder, trusted: true });
  const no = vscode(false); no._write();
  assert.equal((await cc.panelTrust(callerWith(no), folder)).trusted, false);
  const none = vscode(true, false); none._write();
  const r = await cc.panelTrust(callerWith(none), folder);
  assert.equal(r.trusted, undefined);
  assert.match(r.error, /not a report|Command failed/);
});
