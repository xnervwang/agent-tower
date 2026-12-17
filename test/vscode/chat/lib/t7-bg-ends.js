// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The ends of the work a Claude Code conversation leaves running outside its program, for test/vscode/chat/run.js on
 * the fake backend, on every system: the stand-in claude program's turn t7-bg-ends starts a `claude -p` worker (a
 * process of its own with a worker's session record) and a `claude --bg` session. The Agent map, opened with /tasks,
 * lists the worker under claude -p sessions, and its Stop ends the worker's process and the process the worker started,
 * and the map then no longer lists the worker. The session then fails, as its record says: its card's dot turns to the failed one, and the conversation is
 * told with a notice of its own, a message to the program that begins with the engine's notice head and says that a
 * `claude --bg` session it started has news.
 */
const kit = require('./t7-bg-kit');
const { ENDS } = require('../helper/stand-in-turns/t7-bg-ends');

const ASK = '[turn:t7-bg-ends] Start a worker on the changelog and a background session on the docs.';
/* The first words of every notice the engine sends a conversation (src/engines/claude/notices.js NOTICE_HEAD). */
const NOTICE_HEAD = 'Agent Tower notice, not a message from the user:';
const NEWS = 'News of a `claude --bg` session this conversation started.';

/* The map's sections, the worker's and the session's cards, and the page's state. */
function readEnds() {
  const text = (n) => (n ? n.textContent.replace(/\s+/g, ' ').trim() : '');
  const bg = document.getElementById('background');
  const dlg = bg ? bg.querySelector('.map-dialog') : null;
  const cards = (cls) => (dlg ? [...dlg.querySelectorAll(`.${cls} .map-card`)].map((c) => ({ name: text(c.querySelector('.map-name')), meta: text(c.querySelector('.map-meta')),
    dot: ((c.querySelector('.map-dot') || {}).className || '') })) : []);
  const stop = dlg ? dlg.querySelector('.map-workers .map-stop') : null;
  return { open: !!bg && !bg.hidden && bg.open, workers: cards('map-workers'), sessions: cards('map-sessions'),
    stop: stop ? { off: stop.classList.contains('off') || stop.disabled, title: stop.title || '' } : null,
    status: document.body.dataset.status || '', log: text(document.getElementById('log')) };
}

/* Whether process `pid` still runs. */
function alive(pid) {
  try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; }
}

/* t: { page, call, check, shot, until, sleep, folder, root } */
async function run(t) {
  const { check, shot, until } = t;
  const c = await kit.conversation(t, 'ends');
  if (!c) return;
  const read = () => c.f.evaluate(readEnds);
  let pid = 0;
  let kid = 0;
  try {
    // E1. A turn that starts a claude -p worker and a claude --bg session, both still running once it ends.
    await c.send(ASK);
    const done = await until(async () => { const m = await read(); return m.status === 'idle' && m.log.includes(ENDS.closing) ? m : null; }, 60000, 300);
    pid = Number(c.wrote(ENDS.workerPid)) || 0;
    kid = Number(await until(() => c.wrote(ENDS.childPid) || null, 15000, 200)) || 0;
    if (!check(!!done && pid > 0 && alive(pid) && kid > 0 && alive(kid), 'the turn ends with the worker\'s process running, and the process the worker started',
      { page: done || await read(), pid, kid })) return;

    // E2. The map lists the worker; its Stop ends the worker's process, and the map no longer lists it.
    await c.f.fill('#input', '/tasks');
    await c.f.press('#input', 'Enter');
    const listed = await until(async () => { const m = await read(); return m.open && m.workers.length === 1 && m.stop && !m.stop.off ? m : null; }, 60000, 300);
    const l = listed || await read();
    check(!!listed && l.workers[0].name === ENDS.worker.name && l.workers[0].meta.includes(`pid ${pid}`),
      'the Agent map lists the worker under claude -p sessions, by its name, with its pid, and its Stop can be pressed', l);
    check(l.sessions.length === 1 && l.sessions[0].name === ENDS.session.name && /\bdot-working\b/.test(l.sessions[0].dot),
      'and the claude --bg session at work under claude --bg sessions', l.sessions);
    await shot('t7-bg-ends-01-listed', { features: ['claude-left-work-ends'], part: kit.EDITOR,
      expect: `The Agent map near the top of the chat tab: a section headed "claude -p sessions" with one card "${ENDS.worker.name}" whose second line names pid ${pid}, a Stop button beside it; a section headed "claude --bg sessions" with one card "${ENDS.session.name}" with a green dot and its own Stop.` });
    if (!listed) return;
    await c.f.click('#background .map-workers .map-stop');
    const stopped = await until(async () => { const m = await read(); return !alive(pid) && !alive(kid) && !m.workers.length ? m : null; }, 60000, 300);
    check(!!stopped, 'the worker\'s Stop ends its process and the process it started, and the map no longer lists the worker',
      { worker: alive(pid), started: alive(kid), page: stopped || await read() });

    // E3. The session fails: its card's dot is the failed one, and the conversation is told in a notice of its own.
    c.open(ENDS.fail);
    const failed = await until(async () => { const m = await read(); return m.sessions.length === 1 && /\bdot-failed\b/.test(m.sessions[0].dot) ? m : null; }, 60000, 300);
    check(!!failed, 'once the session\'s record says it failed, its card in the map has the failed dot', (failed || await read()).sessions);
    const told = await until(() => c.received().find((x) => String(x).startsWith(NOTICE_HEAD) && String(x).includes(NEWS)) || null, 120000, 500);
    check(!!told && String(told).includes(ENDS.session.job),
      'and the conversation is told in a notice of the engine\'s own, which says that a claude --bg session it started has news and names its job', { told, received: c.received() });
    await until(async () => { const m = await read(); return m.status === 'idle' ? m : null; }, 120000, 500);
    await kit.clean(t, c, 'ends of left work');
    await c.f.click('#background .map-close').catch(() => {});
  } finally {
    for (const p of [pid, kid]) if (p > 0 && alive(p)) { try { process.kill(p); } catch (_) { /* gone */ } }
    c.open(ENDS.fail);
    await c.close();
  }
}

module.exports = { run, ASK };
