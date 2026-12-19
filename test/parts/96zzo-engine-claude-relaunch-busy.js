// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * When a conversation's channel would now start the program differently (another program, arguments or environment;
 * src/engines/claude/conversation.js launchChanged), the conversation keeps its process while it has work and lets it
 * go once it has none: a turn with a long command in the foreground runs to its end, and the command is not cut off; a
 * message sent during that turn, which the program runs as its next turn, runs too; a question to the user keeps the
 * process until it is answered and its turn has ended; none of them is killed. A channel that starts the same program
 * through another path to its folder (a link to the folder) is no change, while a link to the program file under
 * another name is a different program; a channel changed and changed back while the conversation had something to do
 * keeps the process. The log says what changed.
 */
const fs = require('fs');
const path = require('path');

function setup({ tmp, root }, name, extra = {}) {
  const { createEngine } = require(path.join(root, 'src', 'engines', 'claude', 'index.js'));
  const { fakeProgram } = require('./96b-engine-claude.js');
  const dir = tmp(`relaunch-busy-${name}`);
  const fake = path.join(dir, 'fake-claude.js');
  fs.writeFileSync(fake, `'use strict';\n(${fakeProgram.toString()})();\n`);
  const log = path.join(dir, 'starts.jsonl');
  const s = { fake, log, lines: [], subs: new Set(), chans: [{ name: 'Claude Code', program: process.execPath, args: [fake], env: { FAKE_CLAUDE_LOG: log, ...(extra.env || {}) } }] };
  s.engine = createEngine({ env: { ...process.env, PATH: '/nowhere', CLAUDE_CONFIG_DIR: path.join(dir, 'config') }, storageDir: path.join(dir, 'store'),
    channels: () => s.chans, log: (l) => s.lines.push(l), relaunchSettleMs: 200,
    onDidChangeChannels: (fn) => { s.subs.add(fn); return { dispose: () => s.subs.delete(fn) }; } });
  s.change = (chans) => { s.chans = chans; for (const fn of s.subs) fn(); };
  s.withVar = (k, v) => s.chans.map((c) => ({ ...c, env: { ...c.env, [k]: v } }));
  s.starts = () => (fs.existsSync(log) ? fs.readFileSync(log, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)).filter((x) => Array.isArray(x.args)) : []);
  s.said = (re, from = 0) => s.lines.slice(from).some((l) => re.test(l));
  return s;
}
const STOPPED = /the engine stops it: the program its channel starts changed/;
const DEFERRED = /the program its channel starts changed \(variables RELAUNCH_MARK\); it goes once it has nothing to do/;
const KILLED = /killed, since it had not exited/;

async function heldPart(h) {
  const { eq, wait } = h;
  const s = setup(h, 'held');
  const until = async (fn, ms = 8000) => { const end = Date.now() + ms; while (Date.now() < end && !fn()) await wait(20); return fn(); };
  try {
    const c = await s.engine.createSession(h.tmp('relaunch-busy-held-cwd'), {});
    const evs = [];
    c.on((ev) => evs.push(ev));
    const first = c.send('pause long');
    await until(() => c.status === 'working' && s.starts().length === 1);
    s.change(s.withVar('RELAUNCH_MARK', '1'));
    await wait(300);
    eq([c.running(), s.said(DEFERRED), s.said(STOPPED)], [true, true, false],
      'a turn running when the channel changes keeps its process; the log names the change and says the process stops once idle');
    /* Longer than the 3 s a stopped process has to exit before it is killed. */
    const second = c.send('pause long');
    await until(() => evs.some((e) => e.type === 'userMessage' && e.held));
    const ends = await Promise.all([first, second].map((p) => Promise.race([p, wait(12000).then(() => 'timeout')])));
    eq(ends.map((e) => (e && e.type === 'turnEnd' ? e.reason : String(e && e.type || e))), ['endTurn', 'endTurn'],
      'the turn and the turn its queued message starts both run to their end');
    eq(await until(() => !c.running()), true, 'once both have ended, the process is let go');
    eq([s.said(STOPPED), s.said(KILLED), evs.some((e) => e.type === 'turnEnd' && e.reason === 'error')], [true, false, false],
      'the log gives the channel change as the reason, nothing is killed, and no turn ends in an error');
    await c.send('again');
    const st = s.starts();
    eq([st.length, st[st.length - 1].env && st[st.length - 1].env.FAKE_CHANNEL === null], [2, true], 'the next message starts the program again');
  } finally {
    await s.engine.dispose();
  }
}

async function foregroundPart(h) {
  const { eq, wait } = h;
  const s = setup(h, 'fg', { env: { FAKE_FG_MS: '2500' } });
  const until = async (fn, ms = 8000) => { const end = Date.now() + ms; while (Date.now() < end && !fn()) await wait(20); return fn(); };
  try {
    const c = await s.engine.createSession(h.tmp('relaunch-busy-fg-cwd'), {});
    const evs = [];
    c.on((ev) => evs.push(ev));
    const turn = c.send('fg');
    await until(() => evs.some((e) => e.type === 'toolCall' || e.type === 'foreground'));
    s.change(s.withVar('RELAUNCH_MARK', '1'));
    await wait(1200);
    eq([c.running(), s.said(STOPPED)], [true, false], 'a long command running in the foreground keeps its process when the channel changes');
    const end = await Promise.race([turn, wait(10000).then(() => null)]);
    const result = evs.find((e) => e.type === 'toolResult');
    eq([end && end.reason, !!result && !result.isError], ['endTurn', true], 'the command runs to completion, and its turn ends with it');
    eq([await until(() => !c.running()), s.said(STOPPED), s.said(KILLED)], [true, true, false], 'then the process is let go without being killed');
  } finally {
    await s.engine.dispose();
  }
}

async function questionPart(h) {
  const { eq, wait } = h;
  const s = setup(h, 'ask');
  const until = async (fn, ms = 8000) => { const end = Date.now() + ms; while (Date.now() < end && !fn()) await wait(20); return fn(); };
  try {
    const c = await s.engine.createSession(h.tmp('relaunch-busy-ask-cwd'), {});
    let asked = null;
    c.on((ev) => { if (ev.type === 'question') asked = ev; });
    const turn = c.send('ask');
    await until(() => !!asked);
    s.change(s.withVar('RELAUNCH_MARK', '1'));
    await wait(800);
    eq([c.running(), c.status, s.said(STOPPED)], [true, 'waiting', false], 'a question waiting for the user keeps its process when the channel changes');
    c.respondQuestion(asked.requestId, { action: 'accept', content: { q0: 'Blue' } });
    const end = await Promise.race([turn, wait(8000).then(() => null)]);
    eq(end && end.reason, 'endTurn', 'once it is answered, its turn runs to its end');
    eq([await until(() => !c.running()), s.said(STOPPED), s.said(KILLED)], [true, true, false], 'then the process is let go without being killed');
  } finally {
    await s.engine.dispose();
  }
}

async function samePart(h) {
  const { eq, wait, tmp } = h;
  const s = setup(h, 'same');
  const until = async (fn, ms = 8000) => { const end = Date.now() + ms; while (Date.now() < end && !fn()) await wait(20); return fn(); };
  try {
    const c = await s.engine.createSession(tmp('relaunch-busy-same-cwd'), {});
    await c.send('hello');
    /* The script's folder reached by another path, through a link. */
    const links = tmp('relaunch-busy-links');
    const folder = path.join(links, 'folder');
    let linked = true;
    try { fs.symlinkSync(path.dirname(s.fake), folder, 'dir'); } catch (_) { linked = false; }
    if (linked) {
      s.change(s.chans.map((x) => ({ ...x, args: [path.join(folder, path.basename(s.fake))] })));
      await wait(400);
      eq([c.running(), s.said(/the program its channel starts changed/)], [true, false], 'a channel that starts the same program through another path to its folder is no change');
      /* Shims are links to one file that act on the name they are called by, so a link with another name is a different
         program. */
      const shim = path.join(links, 'other-name.js');
      fs.symlinkSync(s.fake, shim);
      s.change(s.chans.map((x) => ({ ...x, args: [shim] })));
      eq(await until(() => !c.running()), true, 'so a link under another name lets the idle process go');
      await c.send('hello again');
    } else h.note('links cannot be made here, so another path to the same program is not checked');
    const mark = s.lines.length;
    const turn = c.send('pause long');
    await until(() => c.status === 'working');
    const was = s.chans;
    s.change(s.withVar('RELAUNCH_MARK', '1'));
    await wait(200);
    s.change(was);
    await Promise.race([turn, wait(10000)]);
    await wait(600);
    eq([c.running(), s.said(STOPPED, mark), s.said(/kept: its channel starts the program as it did again/, mark)], [true, false, true],
      'a channel changed and then changed back during a turn keeps the process');
    s.change(s.withVar('RELAUNCH_MARK', '2'));
    eq([await until(() => !c.running()), s.said(/the program its channel starts changed \(variables RELAUNCH_MARK\)$/)], [true, true],
      'when the conversation has nothing to do, a change stops the process at once and the log says what changed');
  } finally {
    await s.engine.dispose();
  }
}


/* A command left running in the background ends, and the program starts its own turn for it. The turn's first content
   comes well after relaunchSettleMs (the wait before a stop), but the program has already said it started that turn,
   so the turn runs to its end before the process goes. */
async function ownTurnPart(h) {
  const { eq, wait } = h;
  const s = setup(h, 'own', { env: { FAKE_OWN_MS: '1500' } });
  const until = async (fn, ms = 10000) => { const end = Date.now() + ms; while (Date.now() < end && !fn()) await wait(20); return fn(); };
  try {
    const c = await s.engine.createSession(h.tmp('relaunch-busy-own-cwd'), {});
    const evs = [];
    c.on((ev) => evs.push(ev));
    await c.send('bgown');
    s.change(s.withVar('RELAUNCH_MARK', '1'));
    eq(await until(() => evs.some((e) => e.type === 'turnStart' && e.unsolicited)), true, 'the program begins a turn of its own once its background command has ended');
    const stoppedBefore = s.said(STOPPED);
    eq(await until(() => !c.running()), true, 'the process stops after that turn ends');
    const ownEnd = evs.findIndex((e) => e.type === 'turnEnd' && evs.slice(0, evs.indexOf(e)).some((x) => x.type === 'turnStart' && x.unsolicited));
    eq([stoppedBefore, ownEnd >= 0 && evs[ownEnd].reason, s.said(KILLED), fs.readFileSync(s.log, 'utf8').includes('"ownTurn":true')], [false, 'endTurn', false, true],
      'that turn runs to its end, even while it has shown nothing yet, and nothing is killed');
  } finally {
    await s.engine.dispose();
  }
}

/* The user's own changes that restart the program (another channel, a rewind in place, Restart Claude) and Agent
   Tower's deletion of a temporary conversation are refused while the program still runs the conversation's background
   work, which they would end; they are allowed again once that work has ended. */
async function refusalsPart(h) {
  const { eq, wait } = h;
  const s = setup(h, 'refuse');
  s.chans = [s.chans[0], { ...s.chans[0], name: 'Other' }];
  const until = async (fn, ms = 8000) => { const end = Date.now() + ms; while (Date.now() < end && !fn()) await wait(20); return fn(); };
  const why = async (fn) => { try { await fn(); return ''; } catch (e) { return String((e && e.message) || e); } };
  try {
    const c = await s.engine.createSession(h.tmp('relaunch-busy-refuse-cwd'), {});
    const evs = [];
    c.on((ev) => { evs.push(ev); if (ev.type === 'foreground') c.runInBackground(ev.toolId); });
    await c.send('fgkeep');
    const bg = await until(() => evs.find((e) => e.type === 'background' && e.status === 'running'));
    const pid = c.pid();
    const channel = await why(() => c.setOption('channel', 'Other'));
    const rewind = await why(() => c.rewindTo({ at: '00000000-3333-4333-8333-000000000001', before: '00000000-3333-4333-8333-000000000002' }));
    const restart = await why(() => c.restartProgram());
    const temp = await s.engine.deleteTemporary(c.id);
    eq([!!bg, /changing the channel/.test(channel), /rewinding/.test(rewind), /Restart it once that has ended/.test(restart), temp && temp.outcome, c.pid() === pid],
      [true, true, true, true, 'refused', true],
      'with a command running in the background, all four are refused and the program goes on');
    await c.stopBackground(bg.id);
    await until(() => !c.hasWork());
    eq(await why(() => c.setOption('channel', 'Other')), '', 'once it has ended, the channel can be changed');
  } finally {
    await s.engine.dispose();
  }
}

/* A program that has not read the turns another process added to the transcript (conversation.js catchUp) is stopped
   only once the work it runs has ended; a message sent in the meantime goes to the program started next instead, which
   reads the transcript as it is then. */
async function stalePart(h) {
  const { eq, wait, tmp, root } = h;
  const { createConversation } = require(path.join(root, 'src', 'engines', 'claude', 'conversation.js'));
  const S = require(path.join(root, 'src', 'engines', 'claude', 'sessions.js'));
  const { fakeProgram } = require('./96b-engine-claude.js');
  const dir = tmp('relaunch-busy-stale');
  const fake = path.join(dir, 'fake-claude.js');
  fs.writeFileSync(fake, `'use strict';\n(${fakeProgram.toString()})();\n`);
  const log = path.join(dir, 'runs.jsonl');
  const config = path.join(dir, 'config');
  const cwd = tmp('relaunch-busy-stale-cwd');
  const env = { ...process.env, CLAUDE_CONFIG_DIR: config, PATH: '/nowhere' };
  for (const k of ['CLAUDECODE', 'CLAUDE_CODE_SESSION_ID', 'CLAUDE_CODE_ENTRYPOINT']) delete env[k];
  const lines = [];
  const c = createConversation({ ctx: { env, log: (l) => lines.push(l), channels: () => [{ name: 'Fake', program: process.execPath, args: [fake], env: { FAKE_CLAUDE_LOG: log } }] },
    cwd, elsewhere: () => null, relaunchSettleMs: 200 });
  const until = async (fn, ms = 8000) => { const end = Date.now() + ms; while (Date.now() < end && !fn()) await wait(20); return fn(); };
  const ran = () => (fs.existsSync(log) ? fs.readFileSync(log, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)).filter((x) => typeof x.ran === 'string') : []);
  try {
    const pdir = path.join(config, 'projects', S.projectName(cwd));
    fs.mkdirSync(pdir, { recursive: true });
    const file = path.join(pdir, `${c.id}.jsonl`);
    const rec = (o) => `${JSON.stringify({ parentUuid: null, isSidechain: false, cwd, sessionId: c.id, version: '2.1.346', entrypoint: 'sdk-cli', timestamp: new Date().toISOString(), ...o })}\n`;
    fs.writeFileSync(file, rec({ type: 'user', uuid: '00000000-2222-4222-8222-000000000001', message: { role: 'user', content: 'fgkeep' }, origin: { kind: 'human' } }));
    const evs = [];
    c.on((ev) => { evs.push(ev); if (ev.type === 'foreground') c.runInBackground(ev.toolId); });
    await c.send('fgkeep');
    const bg = await until(() => evs.find((e) => e.type === 'background' && e.status === 'running'));
    const pid = c.pid();
    fs.appendFileSync(file, rec({ type: 'user', uuid: '00000000-2222-4222-8222-000000000002', message: { role: 'user', content: 'from a terminal' }, origin: { kind: 'human' } })
      + rec({ type: 'assistant', uuid: '00000000-2222-4222-8222-000000000003', parentUuid: '00000000-2222-4222-8222-000000000002',
        message: { role: 'assistant', model: 'claude-fake-1', content: [{ type: 'text', text: 'TERMINAL' }], stop_reason: 'end_turn' } }));
    await c.catchUp();
    await wait(500);
    eq([!!bg, c.running(), c.pid() === pid, lines.some((l) => /another process added to its transcript; it goes once the work it runs has ended/.test(l))], [true, true, true, true],
      'a program with a command running in the background keeps running when another process adds to the conversation\'s transcript, and the log says it will stop once the command has ended');
    const next = c.send('after the terminal');
    await wait(600);
    eq(ran().filter((r) => r.pid === pid).map((r) => r.ran), ['fgkeep'], 'a message sent meanwhile is not written to the program that does not know the terminal\'s turn');
    await c.stopBackground(bg.id);
    const end = await Promise.race([next, wait(10000).then(() => null)]);
    const after = ran().filter((r) => r.ran === 'after the terminal');
    eq([!!end && end.type === 'turnEnd', after.length === 1 && after[0].pid !== pid], [true, true],
      'after the command ends, a new program takes over and runs the message');
  } finally {
    c.dispose();
  }
}

/* A temporary conversation that was let go of (its tab closed) while its program still runs a background command is
   deleted at once rather than refused: deleting it stops the program with what it runs. */
async function letGoDeletePart(h) {
  const { eq, wait } = h;
  const s = setup(h, 'letgo-delete');
  const until = async (fn, ms = 8000) => { const end = Date.now() + ms; while (Date.now() < end && !fn()) await wait(20); return fn(); };
  try {
    const c = await s.engine.createSession(h.tmp('relaunch-busy-letgo-cwd'), {});
    const evs = [];
    c.on((ev) => { evs.push(ev); if (ev.type === 'foreground') c.runInBackground(ev.toolId); });
    await c.send('fgkeep');
    const bg = await until(() => evs.find((e) => e.type === 'background' && e.status === 'running'));
    await until(() => c.status === 'idle');
    c.dispose();
    const ranBefore = c.running();
    const at = Date.now();
    const temp = await s.engine.deleteTemporary(c.id);
    eq([!!bg, ranBefore, temp && temp.outcome, temp && temp.reason, c.running(), Date.now() - at < 6000], [true, true, 'done', '', false, true],
      'once let go of, it is deleted at once: its program, still running the background command, is stopped rather than the delete refused');
  } finally {
    await s.engine.dispose();
  }
}

module.exports = async (h) => {
  await heldPart(h);
  await foregroundPart(h);
  await questionPart(h);
  await samePart(h);
  await ownTurnPart(h);
  await refusalsPart(h);
  await letGoDeletePart(h);
  await stalePart(h);
};
