// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The Claude Code engine in the conversation host judges each open conversation's process by the settings of the
 * window the conversation is in, not by those of the window that configured last (src/engines/claude/index.js
 * relaunchOpen, conversation.js launchChanged and relaunchGo). The host gives ctx.inConversation(id, fn), which runs
 * fn with the channels, Claude Code settings and environment of that conversation's window, and the machine's when it
 * knows no window; the checks give a context of their own with two windows:
 *   window alpha  a channel that names no program, started through the process wrapper (node here) with the program
 *                 inside Claude Code's extension folder the window reports
 *   window beta   a channel that names node and another copy of the program itself, not through the wrapper, and a
 *                 second channel
 * Two windows that configure in turn stop no idle process, each conversation's page is given the channels of its
 * own window, and no window's settings take a conversation out of Bypass permissions. A process marked to go once idle is judged again, when it is idle, by its own window's settings at that
 * moment: one whose own window changed back, or that was marked by another window's settings and that window sent
 * nothing since, is kept. A process is never stopped for a start whose program or claude program is not on disk, and
 * the log names the path. Each window's way of starting the program is logged once per change, by the window's name.
 * Where the host says it knows no window for a conversation (ctx.windowOfConversation gives ''), the machine's values
 * it reads then say nothing of how that conversation was started, so its process is neither stopped nor marked to go;
 * with a window known it is judged as before.
 */
const fs = require('fs');
const path = require('path');
const { AsyncLocalStorage } = require('async_hooks');

const CHANGED = /the program its channel starts changed/;
const STOPPED = /the engine stops it: the program its channel starts changed/;
const DEFERRED = /the program its channel starts changed \(.*\); it goes once it has nothing to do/;
const KEPT = /kept: its channel starts the program as it did again/;

/*
 * A conversation host's context for the engine with windows alpha (A) and beta (B), as src/agent-host/context.js
 * gives it: what is read inside a window's scope (inWindow(), and inConversation() for a conversation that window
 * opened) is that window's; outside any, the machine's, which the window that configured last set. configure(w, change)
 * takes window w's new values and calls the listeners inside w's scope, as the host does for a configure.
 */
function twoWindows({ tmp, root }, name) {
  const L = require(path.join(root, 'src', 'engines', 'claude', 'launch.js'));
  const { fakeProgram } = require('./96b-engine-claude.js');
  const dir = tmp(`launch-scope-${name}`);
  const script = `'use strict';\n(${fakeProgram.toString()})();\n`;
  const extA = path.join(dir, 'ext-alpha');
  const progA = L.programIn(extA);
  const progB = L.programIn(path.join(dir, 'ext-beta'));
  for (const p of [progA, progB]) { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, script); }
  const starts = path.join(dir, 'starts.jsonl');
  const env = { FAKE_CLAUDE_LOG: starts };
  const s = { dir, progA, progB, env, lines: [], conv: new Map() };
  s.first = {
    A: { chans: [{ name: 'Claude Code', program: '', args: [], env }], settings: { windowName: 'alpha', extensionPath: extA, processWrapper: process.execPath } },
    B: { chans: [{ name: 'Claude Code', program: process.execPath, args: [progB], env }, { name: 'Other', program: process.execPath, args: [progB], env: { ...env, OTHER: '1' } }],
      settings: { windowName: 'beta' } },
  };
  s.w = { A: { ...s.first.A }, B: { ...s.first.B } };
  const scope = new AsyncLocalStorage();
  let machine = 'A';
  const now = () => s.w[scope.getStore() || machine];
  const chanSubs = new Set();
  const setSubs = new Set();
  const sub = (set) => (fn) => { set.add(fn); return { dispose: () => set.delete(fn) }; };
  s.ctx = {
    env: { ...process.env, PATH: '/nowhere', CLAUDE_CONFIG_DIR: path.join(dir, 'config') }, storageDir: path.join(dir, 'store'),
    log: (l) => s.lines.push(l), relaunchSettleMs: 200,
    channels: () => now().chans, claudeSettings: () => now().settings,
    onDidChangeChannels: sub(chanSubs), onDidChangeSettings: sub(setSubs),
    inConversation: (id, fn) => scope.run(s.conv.get(id) || '', fn),
    windowOfConversation: (id) => (s.conv.get(id) ? s.w[s.conv.get(id)].settings.windowName : ''),
  };
  s.inWindow = (w, fn) => scope.run(w, fn);
  s.configure = (w, change = {}) => {
    Object.assign(s.w[w], change);
    machine = w;
    scope.run(w, () => { for (const fn of [...chanSubs]) fn(); for (const fn of [...setSubs]) fn(); });
  };
  s.said = (re, from = 0) => s.lines.slice(from).some((l) => re.test(l));
  s.engine = null;
  s.start = () => { s.engine = require(path.join(root, 'src', 'engines', 'claude', 'index.js')).createEngine(s.ctx); return s.engine; };
  /* A conversation that window w opens, its program started there with a first message. */
  s.open = async (w, first = 'hello') => {
    const c = await s.inWindow(w, () => s.engine.createSession(tmp(`launch-scope-${name}-${w}-cwd`), {}));
    s.conv.set(c.id, w);
    if (first) await s.inWindow(w, () => c.send(first));
    return c;
  };
  return s;
}

const until = async (wait, fn, ms = 10000) => { const end = Date.now() + ms; while (Date.now() < end && !fn()) await wait(20); return fn(); };
const withVar = (chans, k, v) => chans.map((c) => ({ ...c, env: { ...c.env, [k]: v } }));

/* The two windows configure in turn, each with its own way of starting the program: no idle process is stopped, and
   each page is given its own window's channels. */
async function alternatePart(h) {
  const { eq } = h;
  const s = twoWindows(h, 'alternate');
  s.start();
  try {
    const a = await s.open('A');
    const b = await s.open('B');
    const pids = [a.pid(), b.pid()];
    const options = { A: [], B: [] };
    a.on((ev) => { if (ev.type === 'options') options.A.push(ev.options); });
    b.on((ev) => { if (ev.type === 'options') options.B.push(ev.options); });
    const mark = s.lines.length;
    for (let i = 0; i < 20; i++) s.configure(i % 2 ? 'A' : 'B');
    eq([s.said(CHANGED, mark), a.running(), b.running(), [a.pid(), b.pid()]], [false, true, true, pids],
      'two windows that start the program in two ways configure in turn twenty times: no conversation\'s process is judged changed, and both keep the process they had');
    const channelsOf = (list) => list.map((o) => { const ch = (o || []).find((x) => x.id === 'channel'); return ch ? ch.values.map((v) => v.value) : []; });
    eq([options.A.length > 0 && channelsOf(options.A).every((v) => v.length === 0), options.B.length > 0 && channelsOf(options.B).every((v) => v.join() === 'Claude Code,Other')], [true, true],
      'each conversation\'s page is given the channels of its own window: none to pick in alpha\'s, the two of beta\'s in beta\'s');
  } finally {
    await s.engine.dispose();
  }
}

/* A conversation in Bypass permissions, confirmed in its window, stays in it while the windows configure in turn, the
   setting that once allowed it on in one and off in the other, or turned off in its own (conversation.js
   settingsChanged). */
async function bypassPart(h) {
  const { eq, tmp } = h;
  const s = twoWindows(h, 'bypass');
  s.first.A = { ...s.first.A, settings: { ...s.first.A.settings, allowDangerouslySkipPermissions: true } };
  s.w.A = { ...s.first.A };
  s.start();
  try {
    const a = await s.inWindow('A', () => s.engine.createSession(tmp('launch-scope-bypass-cwd'), {}));
    s.conv.set(a.id, 'A');
    await s.inWindow('A', () => a.setOption('mode', 'bypassPermissions', { confirmed: true }));
    await s.inWindow('A', () => a.send('hello'));
    const before = a.permissionMode();
    for (let i = 0; i < 4; i++) s.configure(i % 2 ? 'A' : 'B');
    const after = a.permissionMode();
    s.configure('A', { settings: { ...s.first.A.settings, allowDangerouslySkipPermissions: false } });
    eq([before, after, a.permissionMode()], ['bypassPermissions', 'bypassPermissions', 'bypassPermissions'],
      'a conversation in Bypass permissions stays in it while the windows configure in turn, whatever the setting that once allowed it says in either');
  } finally {
    await s.engine.dispose();
  }
}

/* A process marked to go once idle is judged again, when idle, by its own window's settings then. Its program is
   started outside any window's scope, as one taken over from an earlier conversation host or started for a wake-up is,
   so that what it says, and the look again it leads to, runs outside its window's scope too. */
async function changedBackPart(h) {
  const { eq, wait } = h;
  const s = twoWindows(h, 'back');
  s.start();
  try {
    const a = await s.open('A', '');
    let asked = null;
    a.on((ev) => { if (ev.type === 'question') asked = ev; });
    const turn = a.send('ask');
    await until(wait, () => !!asked);
    const mark = s.lines.length;
    s.configure('A', { chans: withVar(s.first.A.chans, 'MARK', '1') });
    const marked = s.said(DEFERRED, mark);
    s.configure('A', { chans: s.first.A.chans });
    s.configure('B');
    s.inWindow('A', () => a.respondQuestion(asked.requestId, { action: 'accept', content: { q0: 'Blue' } }));
    await Promise.race([turn, wait(10000)]);
    await until(wait, () => s.said(KEPT, mark) || s.said(STOPPED, mark));
    eq([marked, s.said(KEPT, mark), s.said(STOPPED, mark), a.running()], [true, true, false, true],
      'a process marked to go while its window\'s channel was changed, then changed back, is kept once idle though another window configured last and sent nothing since');
  } finally {
    await s.engine.dispose();
  }
}

/* The case the conversation host's log showed: a process marked to go by another window's settings (as an engine
   that read every conversation with the configuring window's settings did); that window sends nothing more, and the
   conversation goes idle. The check runs on the conversation alone, its program started outside any window's scope
   (changedBackPart). */
async function markedByOtherPart(h) {
  const { eq, wait, tmp, root } = h;
  const { createConversation } = require(path.join(root, 'src', 'engines', 'claude', 'conversation.js'));
  const s = twoWindows(h, 'other');
  s.w.A = { ...s.w.A, chans: [{ name: 'Claude Code', program: process.execPath, args: [s.progA], env: s.env }] };
  s.w.B = { ...s.w.B, chans: [{ name: 'Claude Code', program: process.execPath, args: [s.progB], env: s.env }] };
  const c = createConversation({ ctx: { ...s.ctx, env: { ...s.ctx.env } }, cwd: tmp('launch-scope-other-cwd'), elsewhere: () => null, relaunchSettleMs: 200 });
  s.conv.set(c.id, 'A');
  try {
    let asked = null;
    c.on((ev) => { if (ev.type === 'question') asked = ev; });
    const turn = c.send('ask');
    await until(wait, () => !!asked);
    const mark = s.lines.length;
    s.configure('B');
    const marked = s.inWindow('B', () => c.launchChanged());
    s.inWindow('A', () => c.respondQuestion(asked.requestId, { action: 'accept', content: { q0: 'Blue' } }));
    await Promise.race([turn, wait(10000)]);
    await until(wait, () => s.said(KEPT, mark) || s.said(STOPPED, mark));
    eq([marked, s.said(KEPT, mark), s.said(STOPPED, mark), c.running()], [true, true, false, true],
      'a process marked to go by another window\'s settings, that window silent since, is judged by its own window\'s settings once idle, and kept');
  } finally {
    c.dispose();
  }
}

/* A start whose program or claude program is not on disk stops no process, idle or marked to go, and the log says
   which path is not there. */
async function missingPart(h) {
  const { eq, wait } = h;
  const s = twoWindows(h, 'missing');
  s.start();
  const gone = path.join(s.dir, 'removed', 'anthropic.claude-code-0.0.1', 'resources', 'native-binary', 'claude');
  const goneWrapper = path.join(s.dir, 'removed', 'claude-wrapper');
  try {
    const a = await s.open('A');
    const pid = a.pid();
    let mark = s.lines.length;
    s.configure('A', { chans: [{ name: 'Claude Code', program: process.execPath, args: [gone], env: s.env }] });
    const said = s.lines.slice(mark).filter((l) => CHANGED.test(l));
    eq([s.said(STOPPED, mark), said.length === 1 && said[0].includes(`${gone} is not there`), a.running(), a.pid()], [false, true, true, pid],
      'an idle process is not stopped when its window\'s channel now names a claude program that is not on disk, and the log names that path');
    mark = s.lines.length;
    s.configure('A', { chans: s.first.A.chans, settings: { ...s.first.A.settings, processWrapper: goneWrapper } });
    eq([s.said(STOPPED, mark), s.lines.slice(mark).some((l) => CHANGED.test(l) && l.includes(`${goneWrapper} is not there`)), a.pid()], [false, true, pid],
      'nor when the program its channel now starts, here the process wrapper, is not on disk');
    s.configure('A', { settings: s.first.A.settings });

    let asked = null;
    a.on((ev) => { if (ev.type === 'question') asked = ev; });
    const turn = s.inWindow('A', () => a.send('ask'));
    await until(wait, () => !!asked);
    mark = s.lines.length;
    s.configure('A', { chans: withVar(s.first.A.chans, 'MARK', '1') });
    const marked = s.said(DEFERRED, mark);
    s.configure('A', { chans: [{ name: 'Claude Code', program: process.execPath, args: [gone], env: s.env }] });
    s.inWindow('A', () => a.respondQuestion(asked.requestId, { action: 'accept', content: { q0: 'Blue' } }));
    await Promise.race([turn, wait(10000)]);
    const kept = new RegExp(`kept: .*${gone.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')} is not there`);
    await until(wait, () => s.said(kept, mark) || s.said(STOPPED, mark));
    eq([marked, s.said(kept, mark), s.said(STOPPED, mark), a.running(), a.pid()], [true, true, false, true, pid],
      'a process marked to go whose window then names a claude program that is not on disk is kept once idle, and the log names that path');
  } finally {
    await s.engine.dispose();
  }
}

/* A conversation whose window the host does not know, as one taken over from an earlier host that no window has opened
   yet, keeps its process when the machine's values differ from how it was started, idle or marked to go; one whose
   window is known is judged as before. */
async function unknownWindowPart(h) {
  const { eq, wait } = h;
  const s = twoWindows(h, 'unknown');
  s.start();
  const UNKNOWN = /its window is not known here/;
  try {
    /* Started in alpha's scope, then the host no longer knows its window. */
    const a = await s.open('A');
    s.conv.delete(a.id);
    const pid = a.pid();
    let mark = s.lines.length;
    s.configure('B');
    eq([s.said(STOPPED, mark), s.lines.slice(mark).filter((l) => UNKNOWN.test(l)).length, a.running(), a.pid()], [false, 1, true, pid],
      'an idle process whose window the host does not know is not stopped when the machine\'s values, now beta\'s, differ from how it was started, and the log says its window is not known');
    s.configure('B');
    eq(s.lines.slice(mark).filter((l) => UNKNOWN.test(l)).length, 1, 'that is said once for the same start');

    /* Marked to go while its window was known; then the host no longer knows it, and the machine's values are beta's. */
    s.conv.set(a.id, 'A');
    s.configure('A');
    let asked = null;
    a.on((ev) => { if (ev.type === 'question') asked = ev; });
    const turn = a.send('ask');
    await until(wait, () => !!asked);
    mark = s.lines.length;
    s.configure('A', { chans: withVar(s.first.A.chans, 'MARK', '1') });
    const marked = s.said(DEFERRED, mark);
    s.conv.delete(a.id);
    s.configure('B');
    a.respondQuestion(asked.requestId, { action: 'accept', content: { q0: 'Blue' } });
    await Promise.race([turn, wait(10000)]);
    const kept = /kept: its window is not known here/;
    await until(wait, () => s.said(kept, mark) || s.said(STOPPED, mark));
    eq([marked, s.said(kept, mark), s.said(STOPPED, mark), a.running(), a.pid()], [true, true, false, true, pid],
      'a process marked to go while its window was known is kept once idle when the host no longer knows its window, and the log says so');

    /* Its window known again: a change of that window's own start stops the idle process, as before. */
    s.conv.set(a.id, 'A');
    mark = s.lines.length;
    s.configure('A', { chans: withVar(s.first.A.chans, 'MARK', '2') });
    eq([s.said(STOPPED, mark), s.said(UNKNOWN, mark)], [true, false], 'with its window known, a change of that window\'s start stops the idle process as before');
  } finally {
    await s.engine.dispose();
  }
}

/* Each window's way of starting the program is logged by its name, once for each change. */
async function windowLogPart(h) {
  const { eq } = h;
  const s = twoWindows(h, 'log');
  s.start();
  try {
    const of = (name) => s.lines.filter((l) => l.startsWith(`how window ${name} starts the program: `));
    for (let i = 0; i < 6; i++) s.configure(i % 2 ? 'A' : 'B');
    const [alpha, beta] = [of('alpha'), of('beta')];
    eq([alpha.length, beta.length], [1, 1], 'two windows that configure in turn with what they had are each logged once');
    alpha[0] = alpha[0] || '';
    beta[0] = beta[0] || '';
    eq([alpha[0].includes(process.execPath) && alpha[0].includes(s.progA) && /through the process wrapper/.test(alpha[0]),
      beta[0].includes(s.progB) && !/through the process wrapper/.test(beta[0]) && /channel "Other"/.test(beta[0])], [true, true],
    'each line names the program, its claude program, whether it starts through the process wrapper, and every channel of that window');
    eq([/FAKE_CLAUDE_LOG/.test(beta[0]), beta[0].includes(s.env.FAKE_CLAUDE_LOG)], [true, false], 'variables are named, their values are not given');
    s.configure('A', { chans: withVar(s.first.A.chans, 'MARK', '1') });
    s.configure('B');
    eq([of('alpha').length, of('beta').length, /MARK/.test(of('alpha')[1] || '')], [2, 1, true], 'a window whose way of starting it changed is logged again, the other is not');
  } finally {
    await s.engine.dispose();
  }
}

module.exports = async (h) => {
  await alternatePart(h);
  await bypassPart(h);
  await changedBackPart(h);
  await markedByOtherPart(h);
  await missingPart(h);
  await unknownWindowPart(h);
  await windowLogPart(h);
};
