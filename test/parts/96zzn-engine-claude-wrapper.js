// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Claude Code's process wrapper (claudeCode.claudeProcessWrapper) as the Claude Code engine honours it
 * (src/engines/claude/launch.js withProcessWrapper, index.js channels): a channel that names no program starts the
 * wrapper with the program inside Claude Code's extension as its first argument, as Claude Code's panel starts it; a
 * channel with a program of its own starts that program; Sign-in says the wrapper decides how the program signs in, and
 * is read again when the setting changes; a wrapper that cannot be run is said before a start; Show Status names it.
 * The wrapper here is node itself, which runs its first argument as a script, so the check runs on every system.
 */
const fs = require('fs');
const path = require('path');

async function launchPart({ eq, root }) {
  const L = require(path.join(root, 'src', 'engines', 'claude', 'launch.js'));
  const chans = [{ name: 'Claude Code', program: '', args: [], env: {} }, { name: 'Own', program: '/opt/own/claude', args: ['--x'], env: {} },
    { name: 'Debug', program: ' ', args: ['--debug'], env: { A: '1' } }];
  eq(L.withProcessWrapper(chans, ' /w/wrap ', '/e/claude'), [
    { name: 'Claude Code', program: '/w/wrap', args: ['/e/claude'], env: {}, wrapper: true },
    chans[1],
    { name: 'Debug', program: '/w/wrap', args: ['/e/claude', '--debug'], env: { A: '1' }, wrapper: true }],
  'a channel that names no program starts the wrapper with the program as its first argument, before the channel\'s own; one with a program keeps it');
  eq(L.withProcessWrapper(chans, '/w/wrap', '')[0].args, [], 'with no program found the wrapper is started with no first argument, as the panel starts it');
  eq([L.withProcessWrapper(chans, '', '/e/claude'), L.withProcessWrapper(chans, '  ', '/e/claude')], [chans, chans], 'without a wrapper the channels are as they were');
  eq([L.processWrapperOf({ claudeSettings: () => ({ processWrapper: ' /w/wrap ' }) }), L.processWrapperOf({ claudeSettings: () => { throw new Error('gone'); } }),
    L.processWrapperOf({ claudeSettings: () => ({ processWrapper: 3 }) }), L.processWrapperOf({}), L.processWrapperOf(null)],
  ['/w/wrap', '', '', '', ''], 'the wrapper is the one the window reports, and none when it reports none or cannot say');
  const said = L.wrapperMissing('/w/wrap');
  eq([/claudeCode\.claudeProcessWrapper/.test(said), said.endsWith('It is now set to /w/wrap.')], [true, true], 'a wrapper that cannot be run is said with the setting that names it');
}

async function signInPart({ eq, tmp, root }) {
  const a = require(path.join(root, 'src', 'engines', 'claude', 'account.js'));
  const home = tmp('wrap-signin-home');
  const read = (channel) => a.signInFromFiles({ env: { PATH: '/bin' }, channel, home, platform: 'linux', managed: '', documents: [] });
  const r = read({ name: 'Claude Code', program: '/w/claude', args: ['/e/claude'], env: {}, wrapper: true });
  eq([r.value, r.tooltip, r.method], ['Set by the process wrapper', 'Claude Code starts through its process wrapper /w/claude (claudeCode.claudeProcessWrapper), which decides how it signs in.', undefined],
    'with no sign-in found, Claude Code\'s process wrapper decides how the program signs in, whatever the wrapper is named, and no Sign in is offered');
  eq(read({ name: 'Plain', program: '/w/claude', env: {} }).value, 'Not signed in', 'a channel naming a program called claude is still no wrapper');
  const b = read({ name: 'Claude Code', program: '/w/wrap', args: [], env: { CLAUDE_CODE_USE_BEDROCK: '1' }, wrapper: true });
  eq([b.method, /process wrapper \/w\/wrap \(claudeCode\.claudeProcessWrapper\), which can change this\.$/.test(b.tooltip)], ['bedrock', true],
    'a sign-in found is said, with the wrapper that can change it');
}

/* A script that writes down how it was started, into the file FAKE_OUT names, and exits before it answers. */
const RECORDER = "'use strict';\nrequire('fs').writeFileSync(process.env.FAKE_OUT, JSON.stringify({ argv: process.argv.slice(1) }));\nprocess.exit(1);\n";

async function startPart({ eq, tmp, wait, root }) {
  const L = require(path.join(root, 'src', 'engines', 'claude', 'launch.js'));
  const { createEngine } = require(path.join(root, 'src', 'engines', 'claude', 'index.js'));
  /* The folder of Claude Code's extension the window reports, with its program. */
  const ext = tmp('wrap-extension');
  const bundled = L.programIn(ext);
  fs.mkdirSync(path.dirname(bundled), { recursive: true });
  fs.writeFileSync(bundled, RECORDER);
  const own = path.join(tmp('wrap-own'), 'own-claude.js');
  fs.writeFileSync(own, RECORDER);
  const outs = tmp('wrap-outs');
  const out = (n) => path.join(outs, `${n}.json`);
  let wrapper = process.execPath;
  const told = new Set();
  const engine = createEngine({ env: { PATH: tmp('wrap-path'), CLAUDE_CONFIG_DIR: tmp('wrap-config') }, storageDir: tmp('wrap-store'), log: () => {},
    channels: () => [{ name: 'Claude Code', program: '', args: [], env: { FAKE_OUT: out('wrapped') } }, { name: 'Own', program: process.execPath, args: [own], env: { FAKE_OUT: out('own') } }],
    claudeSettings: () => ({ extensionPath: ext, processWrapper: wrapper }),
    onDidChangeSettings: (fn) => { told.add(fn); return { dispose: () => told.delete(fn) }; } });
  const ran = async (name, channel) => {
    const c = await engine.createSession(tmp(`wrap-cwd-${name}`), channel ? { channel } : {});
    const sent = c.send('hello');
    for (let i = 0; i < 100 && !fs.existsSync(out(name)); i++) await wait(50);
    await Promise.race([sent, wait(3000)]);
    return { c, argv: fs.existsSync(out(name)) ? JSON.parse(fs.readFileSync(out(name), 'utf8')).argv : [] };
  };
  const w = await ran('wrapped');
  /* --setting-sources= takes the value the settings give, so only its presence is checked. */
  const streamed = (argv) => L.STREAM_ARGS.every((x) => (x.startsWith('--setting-sources=') ? argv.some((a) => a.startsWith('--setting-sources=')) : argv.includes(x)));
  eq([w.argv[0], streamed(w.argv)], [bundled, true],
    'a channel that names no program starts the process wrapper, with the program inside Claude Code\'s extension first and then the program\'s own arguments');
  const o = await ran('own', 'Own');
  eq([o.argv[0], o.argv.includes(bundled)], [own, false], 'a channel with a program of its own starts that program, not the wrapper');

  const signIn = (id) => {
    const info = engine.accountInfo(id) || {};
    return { row: ((info.rows || []).find((r) => /^Sign-in/.test(r.label)) || {}).value, link: (info.links || []).some((l) => l.label === 'Sign in') };
  };
  eq(signIn(w.c.id), { row: 'Set by the process wrapper', link: false }, 'with nothing signed in, Account & usage says the wrapper decides and offers no Sign in');
  let heard = 0;
  const sub = engine.onDidChangeAccountInfo(() => { heard++; });
  wrapper = '';
  for (const fn of told) fn();
  eq([heard > 0, signIn(w.c.id)], [true, { row: 'Not signed in', link: true }], 'when the wrapper is cleared Account & usage is read again, and offers Sign in');
  if (sub && typeof sub.dispose === 'function') sub.dispose();

  wrapper = path.join(tmp('wrap-none'), 'no-such-wrapper');
  const gone = await engine.createSession(tmp('wrap-cwd-gone'), {});
  let failed = null;
  try { await gone.start(); } catch (e) { failed = e; }
  eq([failed && failed.code, !!failed && failed.message === L.wrapperMissing(wrapper)], ['notFound', true], 'a wrapper that is not there is said before a start, naming the setting');

  wrapper = process.execPath;
  const rows = await engine.statusRows();
  eq(rows.filter((r) => r.includes('the process wrapper of claudeCode.claudeProcessWrapper')).length, 1, 'Show Status names the wrapper');
  await engine.dispose();
}

/* A process its channel would now start otherwise is let go once no turn runs, and the next message starts the program
   as the settings now say; settings that leave its start as it was keep it. */
async function relaunchPart({ eq, tmp, wait, root }) {
  const { createEngine } = require(path.join(root, 'src', 'engines', 'claude', 'index.js'));
  const { fakeProgram } = require('./96b-engine-claude.js');
  const fake = path.join(tmp('relaunch-fake'), 'fake-claude.js');
  fs.writeFileSync(fake, `'use strict';\n(${fakeProgram.toString()})();\n`);
  const log = path.join(tmp('relaunch-log'), 'starts.jsonl');
  let chans = [{ name: 'Claude Code', program: process.execPath, args: [fake], env: { FAKE_CLAUDE_LOG: log } }];
  const subs = new Set();
  const lines = [];
  const engine = createEngine({ env: { ...process.env, PATH: '/nowhere', CLAUDE_CONFIG_DIR: tmp('relaunch-config') }, storageDir: tmp('relaunch-store'),
    channels: () => chans, log: (l) => lines.push(l), onDidChangeChannels: (fn) => { subs.add(fn); return { dispose: () => subs.delete(fn) }; } });
  /* The fake program logs each start with its arguments, and each message it receives. */
  const starts = () => (fs.existsSync(log) ? fs.readFileSync(log, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l).args).filter(Array.isArray) : []);
  const until = async (fn, ms = 5000) => { const end = Date.now() + ms; while (Date.now() < end && !fn()) await wait(20); return fn(); };
  try {
    const c = await engine.createSession(tmp('relaunch-cwd'), {});
    await c.send('hello');
    eq([c.running(), starts().length], [true, 1], 'the program runs once the first message is sent');
    chans = chans.map((x) => ({ ...x }));
    for (const fn of subs) fn();
    await wait(200);
    eq([c.running(), starts().length], [true, 1], 'channels that start the program as before keep its process');
    chans = [{ name: 'Claude Code', program: process.execPath, args: [fake, '--through-wrapper'], env: { FAKE_CLAUDE_LOG: log } }];
    for (const fn of subs) fn();
    eq(await until(() => !c.running()), true, 'a process its channel would now start otherwise is let go while no turn runs');
    eq(lines.some((l) => /the engine stops it: the program its channel starts changed/.test(l)), true, 'and the log says why');
    await c.send('again');
    eq([c.running(), starts().length, starts().pop().includes('--through-wrapper')], [true, 2, true], 'the next message starts the program as the channel now says');
  } finally {
    await engine.dispose();
  }
}

/* A process its channel would now start otherwise keeps running while the work it left running in the background goes
   on, since stopping it would end that work with it; once that work has ended and no turn follows, it is let go. */
async function relaunchBackgroundPart({ eq, tmp, wait, root }) {
  const { createEngine } = require(path.join(root, 'src', 'engines', 'claude', 'index.js'));
  const { fakeProgram } = require('./96b-engine-claude.js');
  const fake = path.join(tmp('relaunch-bg-fake'), 'fake-claude.js');
  fs.writeFileSync(fake, `'use strict';\n(${fakeProgram.toString()})();\n`);
  let chans = [{ name: 'Claude Code', program: process.execPath, args: [fake], env: {} }];
  const subs = new Set();
  const lines = [];
  const engine = createEngine({ env: { ...process.env, PATH: '/nowhere', CLAUDE_CONFIG_DIR: tmp('relaunch-bg-config') }, storageDir: tmp('relaunch-bg-store'),
    channels: () => chans, log: (l) => lines.push(l), relaunchSettleMs: 300, onDidChangeChannels: (fn) => { subs.add(fn); return { dispose: () => subs.delete(fn) }; } });
  const until = async (fn, ms = 5000) => { const end = Date.now() + ms; while (Date.now() < end && !fn()) await wait(20); return fn(); };
  try {
    const c = await engine.createSession(tmp('relaunch-bg-cwd'), {});
    const events = [];
    c.on((ev) => { events.push(ev); if (ev.type === 'foreground') c.runInBackground(ev.toolId); });
    await c.send('fgkeep');
    const bg = events.find((e) => e.type === 'background' && e.status === 'running') || {};
    eq([c.running(), !!bg.id], [true, true], 'the turn left a command running in the background');
    chans = [{ name: 'Claude Code', program: process.execPath, args: [fake], env: { CLAUDE_CODE_ENABLE_PROMPT_SUGGESTION: 'true' } }];
    for (const fn of subs) fn();
    await wait(800);
    eq([c.running(), lines.some((l) => /the engine stops it: the program its channel starts changed/.test(l))], [true, false],
      'a channel that now starts the program otherwise does not stop the process while its background command runs');
    await c.stopBackground(bg.id);
    eq(await until(() => !c.running()), true, 'once the background command has ended and no turn follows, the process is let go');
    eq(lines.some((l) => /the engine stops it: the program its channel starts changed/.test(l)), true, 'and the log says why');
  } finally {
    await engine.dispose();
  }
}

/* A conversation whose last process said it was not signed in, and which runs none now, reads how it signs in from the
   settings again once the channels or the process wrapper change: its page then offers no Sign in it no longer needs. */
async function accountPart({ eq, tmp, root }) {
  const { createAccount } = require(path.join(root, 'src', 'engines', 'claude', 'account.js'));
  let chans = [{ name: 'Claude Code', program: '', args: [], env: {} }];
  const acc = createAccount({ channels: () => chans, env: { PATH: '/bin' }, home: tmp('wrap-account-home'), platform: 'linux', managed: '',
    managedSources: { peek: () => [], onChange: () => null }, transcriptOf: () => '' });
  let running = true;
  const conv = { id: '7c000000-0000-4000-8000-0000000000c3', cwd: tmp('wrap-account-cwd'), title: 't', channel: () => 'Claude Code', running: () => running,
    on: () => () => {}, programInfo: () => ({ account: { apiProvider: 'firstParty' }, pid: 0 }) };
  acc.track(conv);
  const now = () => { const i = acc.accountInfo(conv.id) || {}; return [((i.rows || []).find((r) => /^Sign-in/.test(r.label)) || {}).value, (i.links || []).some((l) => l.label === 'Sign in')]; };
  eq(now(), ['Not signed in', true], 'the program said it was not signed in, and Sign in is offered');
  chans = [{ name: 'Claude Code', program: '/w/wrap.sh', args: ['/e/claude'], env: {}, wrapper: true }];
  acc.launchesChanged();
  eq(now(), ['Not signed in', true], 'while its process runs it still says how that process signs in');
  running = false;
  acc.launchesChanged();
  eq(now(), ['Set by the process wrapper', false], 'once it runs none, the wrapper now set decides, and no Sign in is offered');
  eq(Number((acc.accountInfo(conv.id) || {}).launchChangedAt) > 0, true, 'and its Account & usage says when the program\'s start last changed, for the page\'s sign-in card');
  acc.dispose();
}

module.exports = async (h) => {
  await launchPart(h);
  await signInPart(h);
  await startPart(h);
  await relaunchPart(h);
  await relaunchBackgroundPart(h);
  await accountPart(h);
};
