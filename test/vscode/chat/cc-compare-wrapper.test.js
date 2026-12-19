// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Claude Code's process wrapper of the cc-compare steps (lib/cc-compare.js writeWrapper), outside a window. Claude
 * Code's extension starts it with no shell, so on Windows it is an .exe (helper/claude-wrapper.cs, compiled there) that
 * reads claude-wrapper.conf, never a .cmd, which Node cannot start that way (EINVAL); elsewhere a shell script. For a
 * session (arguments holding --input-format) both start the session program with its environment; for anything else
 * they start the bundled program, which is the first argument. Each call adds a line to the calls file.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const cp = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const cc = require('./lib/cc-compare');

const SOURCE = path.join(__dirname, 'helper', 'claude-wrapper.cs');

/* A program that prints, as JSON, its arguments after the script and the variables named in `names`. */
function echoProgram(dir, name, names) {
  const f = path.join(dir, name);
  fs.writeFileSync(f, `process.stdout.write(JSON.stringify({ who: ${JSON.stringify(name)}, args: process.argv.slice(2), env: Object.fromEntries(${JSON.stringify(names)}.map((k) => [k, process.env[k] || null])) }));\n`);
  return f;
}

test('on Windows the wrapper is an .exe built from helper/claude-wrapper.cs and the .conf beside it, never a .cmd', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cc-wrapper-'));
  try {
    const calls = path.join(dir, 'wrapper-calls.txt');
    let built = '';
    const made = cc.writeWrapper({ dir, calls, platform: 'win32', session: ['C:\\node\\node.exe', 'C:\\t\\claude-stand-in.js'],
      env: { T7_BG_GATES: 'C:\\t\\gates official', CLAUDE_STAND_IN_PROFILE: 'claude-midturn' },
      compile: (out) => { built = out; fs.writeFileSync(out, 'MZ'); return ''; } });
    assert.equal(made.error, '');
    assert.equal(made.wrapper, path.join(dir, 'claude-wrapper.exe'));
    assert.equal(built, made.wrapper, 'it is built where the setting points');
    assert.doesNotMatch(made.wrapper, /\.(cmd|bat)$/i);
    const conf = fs.readFileSync(path.join(dir, 'claude-wrapper.conf'), 'utf8').split('\r\n');
    assert.deepEqual(conf, [`calls=${calls}`, 'session=C:\\node\\node.exe', 'arg=C:\\t\\claude-stand-in.js',
      'env=T7_BG_GATES=C:\\t\\gates official', 'env=CLAUDE_STAND_IN_PROFILE=claude-midturn', '']);
    /* The .exe reads exactly the keys written to the .conf. */
    const read = [...fs.readFileSync(SOURCE, 'utf8').matchAll(/key == "(\w+)"/g)].map((m) => m[1]).sort();
    assert.deepEqual(read, [...new Set(conf.filter(Boolean).map((l) => l.slice(0, l.indexOf('='))))].sort());
    /* Changing the profile writes the .conf again and builds nothing. */
    const again = cc.writeWrapper({ dir, calls, platform: 'win32', session: ['C:\\node\\node.exe', 'C:\\t\\claude-stand-in.js'],
      env: { T7_BG_GATES: 'C:\\t\\gates official', CLAUDE_STAND_IN_PROFILE: 'other' }, compile: () => '' });
    assert.equal(again.error, '', 'the .exe built before is still there');
    assert.ok(fs.readFileSync(path.join(dir, 'claude-wrapper.conf'), 'utf8').includes('env=CLAUDE_STAND_IN_PROFILE=other\r\n'));
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('on Windows a wrapper that could not be built says why', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cc-wrapper-'));
  try {
    const calls = path.join(dir, 'wrapper-calls.txt');
    const failed = cc.writeWrapper({ dir, calls, platform: 'win32', env: {}, compile: () => 'no C# compiler (csc.exe of the .NET Framework 4) to build it with' });
    assert.match(failed.error, /claude-wrapper\.exe: no C# compiler/);
    const silent = cc.writeWrapper({ dir, calls, platform: 'win32', env: {}, compile: () => '' });
    assert.match(silent.error, /claude-wrapper\.exe: it was not built/);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('elsewhere a shell script starts the session program with its environment for a session, and the bundled program for anything else', { skip: process.platform === 'win32' }, () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cc-wrapper-'));
  try {
    const calls = path.join(dir, 'wrapper-calls.txt');
    const names = ['T7_BG_GATES', 'CLAUDE_STAND_IN_PROFILE'];
    const standIn = echoProgram(dir, 'stand-in.js', names);
    const bundled = path.join(dir, 'bundled');
    fs.writeFileSync(bundled, `#!/bin/sh\nexec ${JSON.stringify(process.execPath)} ${JSON.stringify(echoProgram(dir, 'bundled.js', names))} "$@"\n`);
    fs.chmodSync(bundled, 0o755);
    const env = { T7_BG_GATES: path.join(dir, "gates o'fficial"), CLAUDE_STAND_IN_PROFILE: 'claude-midturn' };
    const made = cc.writeWrapper({ dir, calls, platform: 'linux', session: [process.execPath, standIn], env });
    assert.equal(made.error, '');
    const run = (args) => JSON.parse(cp.execFileSync(made.wrapper, args, { encoding: 'utf8', env: { PATH: process.env.PATH } }));
    const json = '{"mcpServers":{"a b":{"command":"x"}}}';
    assert.deepEqual(run([bundled, '--input-format', 'stream-json', '--mcp-config', json]),
      { who: 'stand-in.js', args: ['--input-format', 'stream-json', '--mcp-config', json], env });
    assert.deepEqual(run([bundled, '--version']), { who: 'bundled.js', args: ['--version'], env: { T7_BG_GATES: null, CLAUDE_STAND_IN_PROFILE: null } });
    assert.equal(fs.readFileSync(calls, 'utf8').split('\n').filter(Boolean).length, 2, 'each call adds a line to the calls file');
    const prep = { dir, calls, wrapperEnv: env, wrapperSession: [process.execPath, standIn] };
    cc.rewriteWrapper(prep, { CLAUDE_STAND_IN_PROFILE: 'other' });
    assert.equal(run([bundled, '--input-format', 'stream-json']).env.CLAUDE_STAND_IN_PROFILE, 'other', 'sessions started after the profile changes get the new profile');
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
