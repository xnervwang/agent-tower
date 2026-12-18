// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Opening an old Claude Code conversation that left work running outside its program, for test/vscode/chat/run.js on
 * the fake backend, on the stand-in claude program (helper/claude-stand-in.js), whose log says each message its program
 * was sent.
 *
 * O1. Old conversations of every kind are written into the window's Claude Code folder as Claude Code 2.1.351 keeps
 *     them: one that started a `claude --bg` session which finished days ago (its record's times as Claude Code writes
 *     them, ISO strings, and once as numbers of milliseconds), one whose session record still says it is running though
 *     its process is long gone, one whose session waits for an answer (`needs`) with its process alive, one whose
 *     session finished half a minute ago, one that left a `nohup` command that ended long ago, and a plain one. Each is
 *     opened in a tab of its own three times, with a fresh set of conversations each time: in the default token mode
 *     with its end notices on, in that mode with agentTower.chat.claude.detachedEndNotices off, and in the Custom token
 *     mode with it off. However long the tab stays open, its program is sent no message and its page gets no new
 *     message: opening a conversation starts no turn. What each conversation's program was sent, and whether a turn
 *     started, is written to <out>/old-bg-open/observed.json.
 * O2. After a window reload the conversations of the first set are opened again: still no message.
 * O3. A conversation open in its tab starts a `claude --bg` session (the stand-in's turn t7-bg-ends) and the session
 *     then fails: the conversation gets one notice, the engine's own, naming the job. A minute later, after a window
 *     reload and after its tab is closed and opened again, it still has just that one.
 * O4. With a conversation corpus (--corpus, test/vscode/lib/corpus.js), its two smallest conversations of the bg-job
 *     shape in the window's folder (a turn that started a `claude --bg` session, with the session's record) are opened
 *     too, and again after a window reload: their program is sent no message.
 * The token mode and the settings are put back as they were, and the processes the step started are stopped.
 */
const fs = require('fs');
const path = require('path');
const cp = require('child_process');
const kit = require('./t7-bg-kit');
const { ENDS } = require('../helper/stand-in-turns/t7-bg-ends');
const { TURN } = require('../helper/claude-stand-in');

const STAND_IN = path.join(__dirname, '..', 'helper', 'claude-stand-in.js');
/* The first words of every notice the engine sends a conversation (src/engines/claude/notices.js NOTICE_HEAD). */
const NOTICE_HEAD = 'Agent Tower notice, not a message from the user:';
const LIVE_ASK = '[turn:t7-bg-ends] Start a worker on the changelog and a background session on the docs.';
/* Longer than the engine waits before it reports what ended and reads a session's record again (BATCH_QUIET_MS, 15 s). */
const SETTLE_MS = 40000;
const DAY = 24 * 3600e3;
const VERSION = '2.1.351';
const MODEL = 'claude-sonnet-4-5-20250929';
const iso = (ms) => new Date(Math.round(ms)).toISOString();
const projectName = (cwd) => String(cwd).replace(/[^a-zA-Z0-9]/g, '-');
const hex = (n, w) => n.toString(16).padStart(w, '0');

/*
 * The kinds of old conversation, each with what its transcript started and its session's record, `at` being when the
 * conversation is opened. `live` gives the session a running process on this machine.
 */
const KINDS = Object.freeze([
  { kind: 'done-days-ago', launch: true,
    record: (at, r) => ({ state: 'done', detail: '', output: { result: r }, createdAt: iso(at - 3 * DAY - 120e3), updatedAt: iso(at - 3 * DAY),
      firstTerminalAt: iso(at - 3 * DAY), lastTerminalAt: iso(at - 3 * DAY) }) },
  { kind: 'done-days-ago-times-in-ms', launch: true,
    record: (at, r) => ({ state: 'done', detail: '', output: { result: r }, createdAt: Math.round(at - 3 * DAY - 120e3), updatedAt: Math.round(at - 3 * DAY),
      firstTerminalAt: Math.round(at - 3 * DAY), lastTerminalAt: Math.round(at - 3 * DAY) }) },
  { kind: 'working-process-gone', launch: true,
    record: (at) => ({ state: 'working', detail: 'Reading docs/links.md', output: null, createdAt: iso(at - 2 * DAY - 120e3), updatedAt: iso(at - 2 * DAY), firstTerminalAt: null }) },
  { kind: 'waiting-for-answer', launch: true, live: true,
    record: (at) => ({ state: 'blocked', detail: '', needs: 'login required — run /login', output: null, createdAt: iso(at - 600e3), updatedAt: iso(at - 590e3),
      firstTerminalAt: null }) },
  { kind: 'done-half-a-minute-ago', launch: true,
    record: (at, r) => ({ state: 'done', detail: '', output: { result: r }, createdAt: iso(at - 300e3), updatedAt: iso(at - 30e3), firstTerminalAt: iso(at - 30e3),
      lastTerminalAt: iso(at - 30e3) }) },
  { kind: 'nohup-ended-long-ago', nohup: true },
  { kind: 'plain' },
]);
/* The three ways the notices are set: the token mode, and agentTower.chat.claude.detachedEndNotices. */
const SETS = Object.freeze([
  { name: 'default', mode: 'all', notices: true },
  { name: 'setting-off', mode: 'all', notices: false },
  { name: 'custom-off', mode: 'custom', notices: false },
]);

/* Made-up ids: set `s`, kind `k`. */
const sessionOf = (s, k) => `0b1d${hex(s, 2)}${hex(k, 2)}-7a3c-4e21-9b8d-${hex(s * 16 + k, 12)}`;
const jobOf = (s, k) => `b1d0${hex(s, 2)}${hex(k, 2)}`;
const resultOf = (job) => `Background session ${job} checked 42 links and found none broken.`;

/* The transcript of an old conversation of kind `k` started in `cwd`: a prompt, the call it made and its result, and
   a closing reply, days ago. */
function transcriptOf(k, { sessionId, job, cwd, at }) {
  let parent = null;
  let n = 0;
  const lines = [];
  const head = (type, t, extra) => {
    const uuid = `${sessionId.slice(0, 24)}${hex(++n, 12)}`;
    const rec = { parentUuid: parent, isSidechain: false, userType: 'external', cwd, sessionId, version: VERSION, gitBranch: 'main', entrypoint: 'claude-vscode', type, ...extra,
      uuid, timestamp: iso(t) };
    parent = uuid;
    lines.push(JSON.stringify(rec));
  };
  const usage = { input_tokens: 12, cache_creation_input_tokens: 0, cache_read_input_tokens: 20000, output_tokens: 40, service_tier: 'standard' };
  const reply = (content, t, stop, i) => head('assistant', t, { message: { id: `msg_${sessionId.slice(-12)}${i}`, type: 'message', role: 'assistant', model: MODEL, content,
    stop_reason: stop, stop_sequence: null, usage }, requestId: `req_${sessionId.slice(-12)}${i}` });
  const t0 = at - 4 * DAY;
  const ask = k.launch ? 'Check every link in the docs folder in the background.' : k.nohup ? 'Start the link checker detached and leave it running.' : 'What does sum.js do?';
  head('user', t0, { message: { role: 'user', content: ask }, origin: { kind: 'human' }, permissionMode: 'default', promptId: `${sessionId.slice(0, 30)}aaaaaa` });
  if (k.launch || k.nohup) {
    const call = `toolu_${sessionId.replace(/-/g, '').slice(0, 24)}`;
    const command = k.launch ? 'claude --bg "Check every link in the docs folder"' : 'nohup node scripts/check-links.js > links.log 2>&1 &';
    const out = k.launch ? [`backgrounded · ${job}`, `  claude attach ${job}   open in this terminal`, `  claude logs ${job}     show recent output`,
      `  claude stop ${job}     stop this session`].join('\n') : '';
    reply([{ type: 'tool_use', id: call, name: 'Bash', input: { command, description: k.launch ? 'Start a background session' : 'Start the link checker detached' } }], t0 + 4000, 'tool_use', 1);
    head('user', t0 + 6000, { message: { role: 'user', content: [{ tool_use_id: call, type: 'tool_result', content: out, is_error: false }] },
      toolUseResult: { stdout: out, stderr: '', interrupted: false, isImage: false } });
    reply([{ type: 'text', text: k.launch ? 'The session checks the links in the background.' : 'The link checker runs detached.' }], t0 + 9000, 'end_turn', 2);
  } else {
    reply([{ type: 'text', text: 'It exports a function that adds two numbers.' }], t0 + 5000, 'end_turn', 1);
  }
  return `${lines.join('\n')}\n`;
}

/* Starts a process that only waits, standing in for a session's process, and returns its pid. */
function waiter() {
  const kid = cp.spawn(process.execPath, ['-e', 'setInterval(() => {}, 1 << 30)'], { detached: true, stdio: 'ignore', windowsHide: true });
  kid.unref();
  return kid.pid;
}
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } };

/* The page's log text and state. */
function readLog() {
  const log = document.getElementById('log');
  return { status: document.body.dataset.status || '', log: log ? log.textContent.replace(/\s+/g, ' ').trim() : '' };
}

/* The conversations O4 opens: the two smallest of the corpus's bg-job conversations in the window's folder. */
function corpusPicks(corpus, folder) {
  const corpusHome = require('../../lib/corpus');
  let convs = [];
  try { convs = fs.readFileSync(path.join(corpus.home, 'conversations.jsonl'), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)); } catch (_) { return []; }
  const sizeOf = (c) => { try { return fs.statSync(corpusHome.movedPath(corpus, c.file)).size; } catch (_) { return Infinity; } };
  return convs.filter((c) => c.agent === 'claude' && c.shape === 'bg-job' && c.kind !== 'subagent' && c.file
    && path.resolve(corpusHome.movedPath(corpus, c.folder)) === path.resolve(folder)).sort((a, b) => sizeOf(a) - sizeOf(b)).slice(0, 2).map((c) => ({ key: c.key, sessionId: c.id }));
}

/* t: { page, call, check, shot, until, sleep, reload, folder, root, home, out, corpus } */
async function run(t) {
  const { page, call, check, shot, until, sleep, reload, folder, root, home, out, corpus } = t;
  const setting = (key, value) => call('await vscode.workspace.getConfiguration().update(arg.key, arg.value, vscode.ConfigurationTarget.Global); return true;', { key, value });
  const globalOf = (key) => call('return vscode.workspace.getConfiguration().inspect(arg).globalValue;', key);
  const tabs = () => call(`return vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom && x.input.viewType === "agentTower.chat.chat")
    .map((x) => ({ id: x.input.uri.path.split("/")[1], active: x.isActive }));`);
  const closeAll = () => call('await vscode.commands.executeCommand("workbench.action.closeAllEditors"); return true;').catch(() => false);
  const pageOf = async (id) => {
    for (const fr of page.frames()) {
      try { if (await fr.evaluate((x) => !!document.getElementById('input') && document.body.dataset.conversation === x, id)) return fr; } catch (_) { /* not ready */ }
    }
    return null;
  };
  const claudeHome = path.join(home, '.claude');
  const dir = path.join(out, 'old-bg-open');
  fs.mkdirSync(dir, { recursive: true });
  const standInLog = path.join(dir, 'stand-in.jsonl');
  const lines = () => { try { return fs.readFileSync(standInLog, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)); } catch (_) { return []; } };
  /* The programs started for conversation `id` and the messages they were sent. */
  const sentTo = (id) => {
    const all = lines();
    const pids = new Set(all.filter((l) => Array.isArray(l.args) && l.args.includes(id)).map((l) => l.pid));
    return { started: pids.size, received: all.filter((l) => pids.has(l.pid) && typeof l.received === 'string').map((l) => l.received) };
  };
  const was = { channels: await globalOf('agentTower.chat.claude.channels'), notices: await globalOf('agentTower.chat.claude.detachedEndNotices'),
    mode: await globalOf('agentTower.tokenMode') };
  const waiters = [];
  const observed = { sets: [], reopened: [], live: null };
  const keep = () => fs.writeFileSync(path.join(dir, 'observed.json'), `${JSON.stringify(observed, null, 2)}\n`);
  const project = path.join(claudeHome, 'projects', projectName(folder));
  /* Opens conversation `id` in a tab of its own and returns whether its page showed up. */
  const open = async (id) => {
    await call('await vscode.commands.executeCommand("agentTower.chat.openConversation", { id: arg }); return true;', id).catch(() => false);
    const tab = await until(async () => ((await tabs()) || []).some((x) => x.id === id && x.active) || null, 30000, 200);
    return !!tab && !!(await until(() => pageOf(id), 30000, 300));
  };
  /* What the page of conversation `id` shows, brought to the front. */
  const shown = async (id) => {
    if (!await open(id)) return null;
    const f = await pageOf(id);
    return f ? f.evaluate(readLog).catch(() => null) : null;
  };
  /* Writes conversation `k` of set `s`: its transcript, its session's record and, for a live one, its process. */
  const write = (s, ki) => {
    const k = KINDS[ki];
    const sessionId = sessionOf(s, ki), job = jobOf(s, ki), at = Date.now();
    fs.mkdirSync(project, { recursive: true });
    fs.writeFileSync(path.join(project, `${sessionId}.jsonl`), transcriptOf(k, { sessionId, job, cwd: folder, at }));
    const old = new Date(at - 4 * DAY + 10000);
    fs.utimesSync(path.join(project, `${sessionId}.jsonl`), old, old);
    if (k.record) {
      const jobDir = path.join(claudeHome, 'jobs', job);
      fs.mkdirSync(jobDir, { recursive: true });
      fs.writeFileSync(path.join(jobDir, 'state.json'), JSON.stringify({ ...k.record(at, resultOf(job)), name: 'Check the docs links', intent: 'Check every link in the docs folder',
        tokens: 2400, template: 'bg', sessionId: `${job}-1111-4222-8333-${hex(s * 16 + ki, 12)}`, cwd: folder, backend: 'daemon' }, null, 2));
    }
    if (k.live) {
      const pid = waiter();
      waiters.push(pid);
      fs.mkdirSync(path.join(claudeHome, 'sessions'), { recursive: true });
      fs.writeFileSync(path.join(claudeHome, 'sessions', `${pid}.json`), JSON.stringify({ pid, sessionId: `${job}-1111-4222-8333-${hex(s * 16 + ki, 12)}`, cwd: folder,
        startedAt: at - 600e3, kind: 'bg', jobId: job, entrypoint: 'sdk-cli', status: 'busy' }));
    }
    return { kind: k.kind, sessionId, job };
  };

  try {
    await setting('agentTower.chat.claude.channels', [{ name: 'Stand-in', program: process.execPath, args: [STAND_IN], env: { CLAUDE_STAND_IN_LOG: standInLog } }]);
    const trust = await call(`const e = vscode.extensions.getExtension("xnervwang.agent-tower");
      const t = require(require("path").join(e.extensionPath, "src", "engines", "claude", "trust.js")).trustFolder(arg);
      return { trusted: t.trusted };`, folder);
    if (!check(!!trust && trust.trusted, 'old-bg-open: Claude Code\'s records show the workspace folder as trusted', trust)) return;

    // O4. The corpus's bg-job conversations, opened, and opened again after a window reload.
    const picks = corpus ? corpusPicks(corpus, folder) : [];
    if (corpus) {
      await call('await vscode.workspace.getConfiguration().update("agentTower.tokenMode", arg, vscode.ConfigurationTarget.Global); return true;', 'all');
      await setting('agentTower.chat.claude.detachedEndNotices', true);
      observed.corpus = { picks, opened: [], reopened: [] };
      check(picks.length === 2, 'old-bg-open corpus: the corpus has two conversations of the bg-job shape in the window\'s folder', picks);
      for (const round of ['opened', 'reopened']) {
        if (round === 'reopened') { await closeAll(); await reload(); await until(() => call('return true;').catch(() => null), 60000, 500); }
        for (const c of picks) await open(c.sessionId);
        await sleep(SETTLE_MS);
        for (const c of picks) {
          const r = { key: c.key, sessionId: c.sessionId, ...sentTo(c.sessionId) };
          const s = await shown(c.sessionId);
          r.page = s ? { status: s.status, turnRan: s.log.includes(TURN.closing), finished: /background job/.test(s.log) } : null;
          observed.corpus[round].push(r);
          check(!r.received.length && !!r.page && !r.page.turnRan && !r.page.finished,
            `old-bg-open corpus: ${round === 'opened' ? 'opening' : 'after a window reload, opening again'} the corpus conversation ${c.key} sends its program no message and adds no background job's message to its page`, r);
        }
        keep();
      }
      await closeAll();
    }

    // O1. Each kind of old conversation, opened with the notices set each way.
    for (const [si, set] of SETS.entries()) {
      await closeAll();
      await call('await vscode.workspace.getConfiguration().update("agentTower.tokenMode", arg, vscode.ConfigurationTarget.Global); return true;', set.mode);
      await setting('agentTower.chat.claude.detachedEndNotices', set.notices);
      await sleep(1000);
      const convs = [];
      for (const ki of KINDS.keys()) {
        const c = write(si + 1, ki);
        c.opened = await open(c.sessionId);
        convs.push(c);
        await sleep(500);
      }
      await sleep(SETTLE_MS);
      for (const c of convs) {
        Object.assign(c, sentTo(c.sessionId));
        const s = await shown(c.sessionId);
        c.page = s ? { status: s.status, turnRan: s.log.includes(TURN.closing), resultShown: s.log.includes(resultOf(c.job)), notice: s.log.includes('Agent Tower notice') } : null;
      }
      observed.sets.push({ set: set.name, tokenMode: set.mode, detachedEndNotices: set.notices, conversations: convs });
      keep();
      for (const c of convs) {
        check(c.opened, `old-bg-open ${set.name}: the old conversation "${c.kind}" opens in a tab of its own`, c);
        check(!c.received.length && !!c.page && !c.page.turnRan && !c.page.resultShown,
          `old-bg-open ${set.name}: opening the old conversation "${c.kind}" sends its program no message and adds no message to its page`, c);
      }
      if (si === 0) {
        const done = convs.find((c) => c.kind === 'done-days-ago');
        if (done && await open(done.sessionId)) {
          await shot('claude-old-bg-open-01-old', { features: ['claude-old-bg-open'], part: kit.EDITOR,
            expect: 'A Claude Code chat tab of an old conversation opened some forty seconds ago: its one prompt, a Bash row "Start a background session" whose output begins "backgrounded ·", and the reply "The session checks the links in the background." as the last row. Not: a message of a background job after it, a "Finished" or a result line, or a turn of the agent.' });
        }
      }
    }

    // O2. A window reload, and the first set opened again.
    await closeAll();
    await call('await vscode.workspace.getConfiguration().update("agentTower.tokenMode", arg, vscode.ConfigurationTarget.Global); return true;', 'all');
    await setting('agentTower.chat.claude.detachedEndNotices', true);
    const before = new Map(observed.sets[0].conversations.map((c) => [c.sessionId, sentTo(c.sessionId).received.length]));
    await reload();
    await until(() => call('return true;').catch(() => null), 60000, 500);
    for (const c of observed.sets[0].conversations) await open(c.sessionId);
    await sleep(SETTLE_MS);
    for (const c of observed.sets[0].conversations) {
      const now = sentTo(c.sessionId);
      const r = { kind: c.kind, sessionId: c.sessionId, before: before.get(c.sessionId), received: now.received.length, started: now.started };
      observed.reopened.push(r);
      check(r.received === r.before, `old-bg-open reload: opened again after a window reload, the old conversation "${c.kind}" is sent no new message`, r);
    }
    keep();

    // O3. A session started while the conversation is open ends: one notice, and no second one later.
    await closeAll();
    const live = await kit.conversation(t, 'old-bg-live');
    if (!live) return;
    let pids = [];
    const told = () => live.received().filter((x) => String(x).startsWith(NOTICE_HEAD) && String(x).includes(ENDS.session.job));
    try {
      await live.send(LIVE_ASK);
      const idle = await until(async () => { const s = await live.f.evaluate(readLog).catch(() => null); return s && s.status === 'idle' && s.log.includes(ENDS.closing) ? s : null; }, 60000, 300);
      pids = [Number(live.wrote(ENDS.workerPid)) || 0, Number(await until(() => live.wrote(ENDS.childPid) || null, 15000, 200)) || 0];
      if (!check(!!idle, 'old-bg-open live: a turn starts a claude --bg session that runs on after it', await live.state().catch(() => null))) return;
      live.open(ENDS.fail);
      const first = await until(() => (told().length ? told() : null), 120000, 500);
      check(!!first && first.length === 1, 'old-bg-open live: once the session it started while open has failed, the conversation gets one notice, the engine\'s own, naming the job',
        { told: told(), received: live.received() });
      await until(async () => { const s = await live.f.evaluate(readLog).catch(() => null); return s && s.status === 'idle' ? s : null; }, 120000, 500);
      await shot('claude-old-bg-open-02-told-once', { features: ['claude-old-bg-open'], part: kit.EDITOR,
        expect: `A Claude Code chat tab: the message that started the session and its turn, closing "${ENDS.closing}", then once only the background job's message that says the session failed ("${ENDS.session.error}") and the turn it began. Not: that message twice.` });
      await sleep(SETTLE_MS);
      const later = told().length;
      await reload();
      await until(() => call('return true;').catch(() => null), 60000, 500);
      await open(live.id);
      await sleep(SETTLE_MS);
      const reloaded = told().length;
      await closeAll();
      await sleep(2000);
      await open(live.id);
      await sleep(SETTLE_MS);
      const reopened = told().length;
      /* Finds the page again: the one from before the reload and the close is gone. */
      await live.refind(30000);
      observed.live = { job: ENDS.session.job, first: first ? first.length : 0, later, reloaded, reopened };
      keep();
      check(later === 1 && reloaded === 1 && reopened === 1,
        'old-bg-open live: a minute later, after a window reload and after its tab is closed and opened again, the conversation still has only the one notice about the session', observed.live);
      await kit.clean(t, live, 'old-bg-open live');
    } finally {
      for (const p of pids) if (p > 0 && alive(p)) { try { process.kill(p); } catch (_) { /* gone */ } }
      live.open(ENDS.fail);
      await live.close();
    }
  } finally {
    for (const p of waiters) if (alive(p)) { try { process.kill(p); } catch (_) { /* gone */ } }
    keep();
    await closeAll();
    await call('await vscode.workspace.getConfiguration().update("agentTower.tokenMode", arg, vscode.ConfigurationTarget.Global); return true;', was.mode === undefined ? null : was.mode).catch(() => {});
    await setting('agentTower.chat.claude.detachedEndNotices', was.notices === undefined ? null : was.notices).catch(() => {});
    await setting('agentTower.chat.claude.channels', was.channels === undefined ? null : was.channels).catch(() => {});
  }
}

module.exports = { run, KINDS, SETS, transcriptOf };
