// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { findOpenCode, acpLaunch, parseVersion, mergeConfigContent, OpenCodeError, candidates, shimTarget } = require('../../src/opencode/server');

const v1 = { major: 1, minor: 19, patch: 6, text: '1.19.6' };
const v2 = { major: 2, minor: 4, patch: 1, text: '2.4.1' };

test('the configured path wins, then PATH, then the installers\' locations', () => {
  const home = '/home/u';
  const env = { PATH: ['/usr/bin', '/opt/tools'].join(path.delimiter) };
  const version = () => v1;
  const has = (set) => (p) => set.includes(p);
  /* Built with path.join, since on Windows the paths findOpenCode returns have backslashes. */
  const [mine, tools, installer] = [path.join(home, 'bin', 'oc'), path.join('/opt/tools', 'opencode'), path.join(home, '.opencode', 'bin', 'opencode')];
  assert.equal(findOpenCode({ configured: '~/bin/oc', env, home, platform: 'linux', isExecutable: has([mine, tools]), readVersion: version }).path, mine);
  assert.equal(findOpenCode({ env, home, platform: 'linux', isExecutable: has([tools, installer]), readVersion: version }).path, tools);
  const r = findOpenCode({ env, home, platform: 'linux', isExecutable: has([installer]), readVersion: version });
  assert.equal(r.path, installer);
  assert.deepEqual(r.version, v1);
});

test('an OpenCode found that is too old gives way to the downloaded copy, but a configured one does not', () => {
  const home = '/home/u';
  const env = { PATH: '/opt/tools' };
  const old = { major: 1, minor: 10, patch: 0, text: '1.10.0' };
  const [tools, mine, downloaded] = [path.join('/opt/tools', 'opencode'), path.join(home, 'bin', 'oc'), path.join('/dl', 'opencode')];
  const versions = { [tools]: old, [mine]: old, [downloaded]: v2 };
  const base = { env, home, platform: 'linux', isExecutable: (p) => p in versions, readVersion: (p) => versions[p] };
  assert.equal(findOpenCode({ ...base, downloaded }).path, downloaded, 'the download, which is new enough');
  assert.equal(findOpenCode({ ...base, downloaded: '' }).path, tools, 'with no download, the old one, for the error to name');
  assert.equal(findOpenCode({ ...base, downloaded, configured: '~/bin/oc' }).path, mine, 'a configured path is used as it is');
  versions[downloaded] = old;
  assert.equal(findOpenCode({ ...base, downloaded }).path, tools, 'a download as old is no better');
  const installer = path.join(home, '.opencode', 'bin', 'opencode');
  versions[installer] = v1;
  assert.equal(findOpenCode({ ...base, downloaded }).path, installer, 'a later match new enough comes before the download');
  delete versions[installer];
  versions[tools] = v1;
  versions[downloaded] = v2;
  assert.equal(findOpenCode({ ...base, downloaded }).path, tools, 'one new enough keeps its place before the download');
});

/* What npm 10's cmd-shim 7.0.0 writes as <prefix>\\opencode.cmd for `npm install -g @opencode/cli` on Windows. */
const NPM_SHIM = '@ECHO off\r\nGOTO start\r\n:find_dp0\r\nSET dp0=%~dp0\r\nEXIT /b\r\n:start\r\nSETLOCAL\r\nCALL :find_dp0\r\n'
  + '"%dp0%\\node_modules\\@opencode\\cli\\bin\\opencode.exe"   %*\r\n';

/* A folder laid out as npm's global prefix on Windows: the launchers beside node_modules. */
function npmPrefix(t, shim = NPM_SHIM, exe = true) {
  const prefix = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-tower-chat-npm-'));
  t.after(() => fs.rmSync(prefix, { recursive: true, force: true }));
  const bin = path.join(prefix, 'node_modules', '@opencode', 'cli', 'bin');
  fs.mkdirSync(bin, { recursive: true });
  if (exe) fs.writeFileSync(path.join(bin, 'opencode.exe'), 'MZ');
  fs.writeFileSync(path.join(prefix, 'opencode.cmd'), shim);
  fs.writeFileSync(path.join(prefix, 'opencode'), '#!/bin/sh\n');
  return { prefix, cmd: path.join(prefix, 'opencode.cmd'), exe: path.join(bin, 'opencode.exe') };
}

test('on Windows npm\'s opencode.cmd is replaced by the opencode.exe it runs', (t) => {
  const { prefix, cmd, exe } = npmPrefix(t);
  const read = [];
  const version = (p) => { read.push(p); return v2; };
  const win = { env: { Path: prefix }, home: prefix, platform: 'win32', arch: 'x64', downloaded: '', readVersion: version };
  assert.equal(shimTarget(cmd), exe);
  const r = findOpenCode(win);
  assert.equal(r.path, exe, 'found in PATH');
  assert.deepEqual(read, [exe], 'its version is read from the program, not the script');
  assert.equal(findOpenCode({ ...win, env: { Path: '' }, configured: cmd }).path, exe, 'a configured .cmd too');
  const upper = path.join(prefix, 'OpenCode.CMD');
  fs.copyFileSync(cmd, upper);
  assert.equal(findOpenCode({ ...win, env: { Path: '' }, configured: upper }).path, exe, 'whatever the case of its extension');
  /* The other form npm's read-cmd-shim reads, %~dp0, with a path that climbs out of the launcher's folder. */
  fs.writeFileSync(cmd, '@"%~dp0\\..\\' + path.basename(prefix) + '\\node_modules\\@opencode\\cli\\bin\\opencode.exe"   %*\r\n');
  assert.equal(shimTarget(cmd), exe);
  assert.ok(!candidates({ env: { PATH: prefix }, platform: 'linux', home: prefix }).some((p) => p.endsWith('.cmd')));
});

test('on Windows a script that starts no opencode.exe is skipped', (t) => {
  const odd = npmPrefix(t, '@echo %~f0 %*>> "C:\\marker.txt"\r\n');
  const missing = npmPrefix(t, NPM_SHIM, false);
  const node = npmPrefix(t, '@ECHO off\r\n"%_prog%"  "%dp0%\\node_modules\\x\\cli.js" %*\r\n');
  const real = npmPrefix(t);
  const win = { home: real.prefix, platform: 'win32', arch: 'x64', readVersion: () => v2 };
  for (const p of [odd, missing, node]) assert.equal(shimTarget(p.cmd), p === missing ? missing.exe : '');
  const r = findOpenCode({ ...win, env: { Path: [odd.prefix, missing.prefix, node.prefix, real.prefix].join(path.delimiter) }, downloaded: '' });
  assert.equal(r.path, real.exe, 'the first launcher with an opencode.exe behind it');
  const downloaded = path.join(real.prefix, 'node_modules', '@opencode', 'cli', 'bin', 'opencode.exe');
  assert.equal(findOpenCode({ ...win, env: { Path: odd.prefix }, downloaded }).path, downloaded, 'the download is still found after a script is skipped');
  assert.throws(() => findOpenCode({ ...win, env: { Path: odd.prefix }, downloaded: '' }),
    (e) => e instanceof OpenCodeError && e.code === 'notFound' && e.message.includes(`${odd.cmd} was skipped`));
  assert.throws(() => findOpenCode({ ...win, env: { Path: real.prefix }, configured: odd.cmd }),
    (e) => e.code === 'configuredNotFound' && e.message.includes(odd.cmd) && /set the path of opencode\.exe itself/.test(e.message));
  assert.throws(() => findOpenCode({ ...win, env: { Path: '' }, configured: missing.cmd }), (e) => e.code === 'configuredNotFound', 'its opencode.exe is not there');
  assert.equal(shimTarget(path.join(real.prefix, 'none.cmd')), '', 'an unreadable file is no launcher');
});

test('not found, or a configured path that is not there, says how to install', () => {
  const opts = { env: { PATH: '' }, home: '/h', platform: 'linux', isExecutable: () => false, readVersion: () => null };
  assert.throws(() => findOpenCode(opts), (e) => e instanceof OpenCodeError && e.code === 'notFound' && /opencode\.ai\/v2\/install/.test(e.message)
    && e.notInstalled === true && e.engine === 'opencode', 'not found where it is looked for: not installed, which Agent Tower offers to install');
  assert.throws(() => findOpenCode({ ...opts, configured: '/nope/opencode' }), (e) => e.code === 'configuredNotFound' && e.message.includes('/nope/opencode') && e.notInstalled !== true,
    'a path the settings name that is not there is not marked not installed');
});

test("the install hint gives OpenCode's install script and, for Windows, its npm package, as src/engines/registry.js does", () => {
  const { INSTALL_HINT: hint } = require('../../src/opencode/server');
  const steps = require('../../../src/engines/registry').byId('opencode').install;
  assert.ok(hint.includes(`\`${steps.posix}\` on macOS and Linux`) && hint.includes(`\`${steps.win32}\` on Windows`), hint);
  assert.match(hint, /in your user settings, or in the remote machine's settings over Remote-SSH/);
});

test('the install and update hints say what to do once OpenCode is installed, which needs no reload of the window', () => {
  const { INSTALL_HINT: hint, tooOldError } = require('../../src/opencode/server');
  assert.match(hint, /^Install OpenCode with `curl -fsSL https:\/\/opencode\.ai\/v2\/install \| bash` on macOS and Linux, or `npm install -g @opencode\/cli` on Windows, then try again\./);
  assert.equal(tooOldError({ major: 1, minor: 2, patch: 27, text: '1.2.27' }).message,
    'OpenCode 1.2.27 is too old: Agent Tower needs 1.19.6 or later. Update it with npm install -g opencode-ai@latest.');
  const opts = { env: { PATH: '' }, home: '/h', platform: 'linux', isExecutable: () => false, readVersion: () => null };
  for (const more of [{}, { configured: '/nope/opencode' }]) {
    assert.throws(() => findOpenCode({ ...opts, ...more }), (e) => !/reload/i.test(e.message), JSON.stringify(more));
  }
  assert.doesNotMatch(hint, /reload/i);
});

test('1.x runs `acp` on 127.0.0.1 with a password and the 1.x permission keys', () => {
  const l = acpLaunch({ bin: '/b/opencode', version: v1, env: { AWS_PROFILE: 'p' }, baseEnv: { PATH: '/usr/bin' } });
  assert.deepEqual(l.args, ['acp', '--hostname', '127.0.0.1']);
  assert.equal(l.env.AWS_PROFILE, 'p');
  assert.equal(l.env.PATH, '/usr/bin');
  assert.ok(l.env.OPENCODE_SERVER_PASSWORD.length >= 32);
  const cfg = JSON.parse(l.env.OPENCODE_CONFIG_CONTENT);
  assert.deepEqual(cfg.permission, { edit: 'ask', bash: 'ask', webfetch: 'ask', external_directory: 'ask', question: 'deny' });
  assert.notEqual(acpLaunch({ bin: 'b', version: v1, baseEnv: {} }).env.OPENCODE_SERVER_PASSWORD, l.env.OPENCODE_SERVER_PASSWORD);
});

test('2.x runs `acp` with the 2.x permission rules; permissions: false adds none', () => {
  const l = acpLaunch({ bin: 'b', version: v2, baseEnv: {} });
  assert.deepEqual(l.args, ['acp']);
  const cfg = JSON.parse(l.env.OPENCODE_CONFIG_CONTENT);
  assert.ok(cfg.permissions.some((r) => r.action === 'shell' && r.effect === 'ask'));
  assert.equal(acpLaunch({ bin: 'b', version: v2, baseEnv: {}, permissions: false }).env.OPENCODE_CONFIG_CONTENT, undefined);
});

test('config content the user already passes keeps its own keys', () => {
  const merged = JSON.parse(mergeConfigContent('{"permission":{"bash":"allow"},"model":"x/y"}', { permission: { bash: 'ask' }, extra: 1 }));
  assert.deepEqual(merged, { permission: { bash: 'allow' }, model: 'x/y', extra: 1 });
  assert.deepEqual(JSON.parse(mergeConfigContent('not json', { a: 1 })), { a: 1 });
});

test('versions are read from either line\'s --version output', () => {
  assert.deepEqual(parseVersion('1.19.6\n'), v1);
  assert.deepEqual(parseVersion('opencode v2.4.1'), v2);
  assert.equal(parseVersion(''), null);
});

test('autoupdate is always off', () => {
  assert.equal(acpLaunch({ bin: 'b', version: v1, baseEnv: {} }).env.OPENCODE_DISABLE_AUTOUPDATE, '1');
  assert.equal(acpLaunch({ bin: 'b', version: v2, baseEnv: {}, permissions: false }).env.OPENCODE_DISABLE_AUTOUPDATE, '1');
});

test('extra config merges over ours: objects key by key, arrays appended', () => {
  const l1 = acpLaunch({ bin: 'b', version: v1, baseEnv: {}, config: { plugin: ['file:///p/index.js'], permission: { external_directory: { '*': 'ask', '/plans/**': 'allow' } } } });
  const c1 = JSON.parse(l1.env.OPENCODE_CONFIG_CONTENT);
  assert.deepEqual(c1.plugin, ['file:///p/index.js']);
  assert.deepEqual(c1.permission.external_directory, { '*': 'ask', '/plans/**': 'allow' });
  assert.equal(c1.permission.bash, 'ask');
  const l2 = acpLaunch({ bin: 'b', version: v2, baseEnv: {}, config: { plugins: ['/p'], permissions: [{ action: 'external_directory', resource: '/plans/**', effect: 'allow' }] } });
  const c2 = JSON.parse(l2.env.OPENCODE_CONFIG_CONTENT);
  assert.deepEqual(c2.plugins, ['/p']);
  assert.deepEqual(c2.permissions[c2.permissions.length - 1], { action: 'external_directory', resource: '/plans/**', effect: 'allow' });
  const l3 = acpLaunch({ bin: 'b', version: v1, baseEnv: {}, permissions: false, config: { plugin: ['file:///p/index.js'] } });
  assert.deepEqual(JSON.parse(l3.env.OPENCODE_CONFIG_CONTENT), { plugin: ['file:///p/index.js'] });
});

test('the question tool is turned off unless the OpenCode found is 2.4.1 or later', () => {
  const { permissionConfig, asksQuestions } = require('../../src/opencode/server');
  const off = (cfg) => (cfg.permissions ? cfg.permissions.some((r) => r.action === 'question' && r.effect === 'deny') : cfg.permission.question === 'deny');
  const at = (text) => parseVersion(text);
  for (const t of ['2.4.1', '2.4.2', '2.5.0', '2.10.0', '3.0.0']) {
    assert.equal(asksQuestions(at(t)), true, t);
    assert.equal(off(permissionConfig(at(t))), false, `${t} asks through forms`);
  }
  for (const t of ['2.0.0', '2.3.9', '2.4.0', '1.19.6']) {
    assert.equal(asksQuestions(at(t)), false, t);
    assert.equal(off(permissionConfig(at(t))), true, `${t} keeps the tool off`);
  }
  assert.equal(off(permissionConfig(2)), true, 'a bare major says too little');
  assert.equal(off(permissionConfig(null)), true);
  const launched = (v) => JSON.parse(acpLaunch({ bin: 'b', version: v, baseEnv: {} }).env.OPENCODE_CONFIG_CONTENT);
  assert.equal(launched(v2).permissions.some((r) => r.action === 'question'), false);
  assert.deepEqual(launched(at('2.3.0')).permissions.at(-1), { action: 'question', resource: '*', effect: 'deny' });
  assert.ok(launched(at('2.3.0')).permissions.some((r) => r.action === 'shell' && r.effect === 'ask'), 'the 2.x dialect still');
  assert.equal(launched(v1).permission.question, 'deny');
});

test('calls to OpenCode\'s own API ask first on every OpenCode 2', () => {
  const { permissionConfig } = require('../../src/opencode/server');
  const asks = (cfg) => cfg.permissions.some((r) => r.action === 'opencode_api' && r.resource === '*' && r.effect === 'ask');
  for (const t of ['2.7.0', '2.7.1', '2.10.0', '3.0.0']) assert.equal(asks(permissionConfig(parseVersion(t))), true, `${t} checks opencode:// fetches against this rule`);
  for (const t of ['2.0.0', '2.6.7']) assert.equal(asks(permissionConfig(parseVersion(t))), true, `${t} takes the rule and never asks for it`);
  assert.equal(asks(permissionConfig(2)), true);
  const launched = JSON.parse(acpLaunch({ bin: 'b', version: parseVersion('2.7.0'), baseEnv: {} }).env.OPENCODE_CONFIG_CONTENT);
  assert.equal(asks(launched), true, 'it reaches OpenCode');
  assert.equal('opencode_api' in permissionConfig(parseVersion('1.19.6')).permission, false, '1.x keeps its own dialect');
});
