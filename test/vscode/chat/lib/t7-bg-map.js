// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Claude Code conversation's Agent map, for test/vscode/chat/run.js on the fake backend. Before the conversation has
 * anything in the background, /tasks typed and sent with Enter opens the map with this conversation's card alone
 * ("Main agent"), and after it, while agentTower.chat.scheduledTasks is on, as by default, Agent Tower's Scheduled tasks
 * section with only its entry (lib/map-schedule-entry.js); no pill stays under the box once it closes. The stand-in claude program's turn t7-bg-map then
 * leaves a command running in the background and a `claude --bg` session: the pill counts them, and /tasks picked from
 * the command menu with the mouse opens the map and keeps it open (the click that follows the pick does not shut it).
 * The map lists the command under Background tasks and the session under claude --bg sessions. A click on the command
 * shows its details in the list's place, with its state, its command line and its Output, the end of the file its
 * output goes to, which grows as the file does; the back arrow goes back to the list, and a click on the session's card
 * opens it on what the session is doing, its task and the commands that reach it from a terminal. While the session
 * runs, its card's dot has the green of the command's row, the map's mark for work that runs. Then the work ends, and
 * the session's card shows its result. The step starts with every editor closed, so that no file an earlier step left
 * open goes with its messages.
 */
const kit = require('./t7-bg-kit');
const { MAP } = require('../helper/stand-in-turns/t7-bg-map');
const SE = require('./map-schedule-entry');

const ASK = '[turn:t7-bg-map] Leave a build log and a docs review running.';

/* The pill, the map's dialog and what it shows, as the page draws them. */
function readMap() {
  const text = (n) => (n ? n.textContent.replace(/\s+/g, ' ').trim() : '');
  const bg = document.getElementById('background');
  const dlg = bg ? bg.querySelector('.map-dialog') : null;
  const sections = dlg ? [...dlg.querySelectorAll('.map-section')].map((s) => ({ cls: [...s.classList].filter((c) => c !== 'map-section').join(' '),
    head: text(s.querySelector('.map-head')), cards: [...s.querySelectorAll('.map-card')].map((c) => ({ name: text(c.querySelector('.map-name')), meta: text(c.querySelector('.map-meta')) })) })) : [];
  const out = dlg ? dlg.querySelector('pre.map-out-text') : null;
  const intro = dlg ? dlg.querySelector('.map-body > .map-intro') : null;
  const fold = dlg ? dlg.querySelector('.map-sessions details.map-fold') : null;
  /* A dot's class and fill, and the colour the dialog resolves the map's working mark to. */
  const dotOf = (sel) => { const d = dlg ? dlg.querySelector(sel) : null; return d ? { cls: d.className, fill: getComputedStyle(d).backgroundColor } : null; };
  let mark = '';
  if (dlg) { const p = document.createElement('span'); p.style.backgroundColor = 'var(--map-working-mark)'; dlg.append(p); mark = getComputedStyle(p).backgroundColor; p.remove(); }
  return { dots: { session: dotOf('.map-sessions .map-card .map-dot'), task: dotOf('.map-work .map-card .map-dot') }, mark, pill: bg && !bg.hidden ? text(bg.querySelector('summary')) : null, open: !!bg && !bg.hidden && bg.open, solo: !!bg && bg.classList.contains('solo'),
    title: dlg ? text(dlg.querySelector('.map-top .map-title')) : '', back: !!(dlg && dlg.querySelector('.map-back')), sections, intro: text(intro),
    detail: dlg ? text(dlg.querySelector('.map-task-detail')) : '', cmdline: dlg ? text(dlg.querySelector('.map-cmdline')) : '',
    outLabel: dlg ? text(dlg.querySelector('.map-out-head')) : '', output: out ? out.textContent : '',
    session: fold ? { open: fold.open, body: text(fold.querySelector('.map-body-of')), copies: [...fold.querySelectorAll('.map-copy')].map(text) } : null,
    status: document.body.dataset.status || '', log: text(document.getElementById('log')), input: (document.getElementById('input') || {}).value || '' };
}
/* The rows of the command menu: their index and name. */
const menuRows = () => [...document.querySelectorAll('#menu .menu-item')].map((r) => ({ index: r.dataset.index, name: ((r.querySelector('.menu-name') || r).textContent || '').trim() }));

/* t: { page, call, check, shot, until, sleep, folder, root } */
async function run(t) {
  const { check, shot, until, sleep } = t;
  /* A file an earlier step left open would go with this step's messages (<ide_opened_file>), and the stand-in would
     then not play the turn a message names: the step starts with no editor open. */
  await t.call('await vscode.commands.executeCommand("workbench.action.closeAllEditors"); return true;').catch(() => {});
  const sched = await SE.scheduledOn(t.call).catch(() => null);
  const c = await kit.conversation(t, 'map');
  if (!c) return;
  const read = () => c.f.evaluate(readMap);
  const section = (m, cls) => m.sections.find((s) => s.cls.split(' ').includes(cls)) || null;
  try {
    // M1. /tasks with nothing in the background: the map with this conversation's card alone, and no pill once it closes.
    await c.f.fill('#input', '/tasks');
    await c.f.press('#input', 'Enter');
    const solo = await until(async () => { const m = await read(); return m.open && m.solo ? m : null; }, 15000, 200);
    const s0 = solo || await read();
    const me = section(s0, 'map-me');
    check(!!solo && SE.others(s0.sections, (s) => s.cls).length === 1 && !!me && me.cards.length === 1 && /^Main agent\b/.test(me.cards[0].meta),
      '/tasks sent while nothing runs in the background opens the Agent map with this conversation\'s card alone, "Main agent"', s0);
    const tail = await until(async () => { const x = await c.f.evaluate(SE.readSchedule); return SE.bare(x, sched) ? x : null; }, 5000, 200);
    check(!!tail, sched ? `and after it, as ${SE.SETTING} is on, Agent Tower's Scheduled tasks section with no count and no card, only "${SE.ENTRY}"`
      : `and, as ${SE.SETTING} is off, no Scheduled tasks section`, tail || { on: sched, sections: await c.f.evaluate(SE.readSchedule) });
    check(!!me && me.head === '' && s0.intro === 'Agents and tasks show here while they run.',
      'with no section heading over it, under the line the Claude Code panel writes while nothing runs', { head: me && me.head, intro: s0.intro });
    await shot('t7-bg-map-01-solo', { features: ['claude-agent-map-work'], part: kit.EDITOR,
      expect: `A Claude Code chat tab with the Agent map open near its top: the title "Agent map" and a close cross, the quiet line "Agents and tasks show here while they run.", then with no section heading one row "This session" whose second line starts with "Main agent".${sched ? ` Under it a section headed "SCHEDULED TASKS" with no count, holding only a "${SE.ENTRY}" button.` : ''} No other row, no "Nothing is running in the background" text.` });
    await c.f.click('#background .map-close');
    const gone = await until(async () => { const m = await read(); return !m.open && m.pill === null ? m : null; }, 10000, 200);
    check(!!gone, 'once that map closes, no pill is left under the box', gone || await read());

    // M2. A turn that leaves a background command and a claude --bg session: the pill counts both.
    await c.send(ASK);
    const left = await until(async () => {
      const m = await read();
      return m.status === 'idle' && m.log.includes(MAP.closing) && /\b1 task\b/.test(m.pill || '') && /\b1 claude --bg\b/.test(m.pill || '') ? m : null;
    }, 60000, 300);
    check(!!left, 'the turn ends with a command in the background and a claude --bg session working, and the pill under the box says "1 task · 1 claude --bg"',
      { page: left || await read(), received: c.received() });
    if (!left) return;

    // M3. /tasks picked from the command menu with the mouse: the map opens and stays open, listing both.
    await c.f.fill('#input', '/tasks');
    const rows = await until(async () => { const r = await c.f.evaluate(menuRows); return r.some((x) => x.name === '/tasks') ? r : null; }, 10000, 200);
    const row = (rows || []).find((x) => x.name === '/tasks');
    if (!check(!!row, 'typing /tasks lists tasks in the command menu', rows)) return;
    await c.f.click(`#menu .menu-item[data-index="${row.index}"]`);
    const opened = await until(async () => { const m = await read(); return m.open && !m.solo ? m : null; }, 10000, 200);
    await sleep(1500);
    const list = await read();
    const work = section(list, 'map-work'), bgs = section(list, 'map-sessions');
    check(!!opened && list.open, 'the map that /tasks picked with the mouse opens stays open after the click that picked it', { opened, now: list });
    check(!!work && work.cards.length === 1 && work.cards[0].name === MAP.description && /\bshell\b/.test(work.cards[0].meta),
      'the map lists the command under Background tasks, by its description, as a shell', work);
    check(!!work && work.head === '1 background task' && !list.intro,
      'under the line the Claude Code panel draws over its background tasks, "1 background task", and with no line under the title, as there with a task and no subagent',
      { head: work && work.head, intro: list.intro });
    check(!!bgs && /claude --bg/.test(bgs.head) && bgs.cards.length === 1 && bgs.cards[0].name === MAP.session.name,
      'and the claude --bg session under claude --bg sessions, by its name', bgs);
    /* While the session runs, its card's dot is the same green as the background task's row, the map's working mark for
       everything that runs in it, and not the page's other green. */
    const dots = list.dots || {};
    check(!!dots.session && /\bdot-working\b/.test(dots.session.cls) && !!dots.task && dots.session.fill === dots.task.fill && dots.session.fill === list.mark,
      `while the claude --bg session runs, its card's dot is the same green as the background task's row, the map's working mark ${list.mark}`, { dots, mark: list.mark });
    await shot('t7-bg-map-02-list', { features: ['claude-agent-map-work'], part: kit.EDITOR,
      expect: `The Agent map near the top of the chat tab: this conversation's row with its "Main agent" line and no heading over it; under a thin line the quiet words "1 background task" and one row "${MAP.description}" over "shell", a running time at its right and a chevron; a section headed "claude --bg sessions" with the badge 1 and one card "${MAP.session.name}" with a green dot, the same bright green as the mark of the command's row above it. The command menu is closed. Not: the card's dot in a paler, greyer green than that mark.` });

    // M4. A click on the command: its details in the list's place, with its command line and its Output, which grows.
    await c.f.click('#background .map-work .map-card');
    const detail = await until(async () => { const m = await read(); return m.back && m.output.includes(MAP.output[1]) ? m : null; }, 15000, 200);
    const d = detail || await read();
    check(!!detail && d.title === MAP.description && /\bRunning\b/.test(d.detail) && /\bshell\b/.test(d.detail) && d.cmdline === `$ ${MAP.command}`
      && /^Output\b/.test(d.outLabel) && MAP.output.every((l) => d.output.includes(l)),
    'a click on the command shows its details in the list\'s place: Running, shell, "$ " and its command line, and its Output, the lines its file holds', d);
    await shot('t7-bg-map-03-task', { features: ['claude-agent-map-work'], part: kit.EDITOR,
      expect: `The Agent map now shows the command's details: a back arrow, a dot and the title "${MAP.description}", then "Running · shell" and a time; a box "$ ${MAP.command}"; a part "Output" with the lines "${MAP.output.join('" and "')}" in a code font; buttons "Show in conversation" and "Stop".` });
    c.open(MAP.more);
    const grew = await until(async () => { const m = await read(); return m.output.includes(MAP.later) ? m : null; }, 15000, 300);
    check(!!grew, 'the Output shows what the command writes later, as its file grows', grew || await read());

    // M5. Back to the list, and the session's card opened.
    await c.f.click('#background .map-back');
    const back = await until(async () => { const m = await read(); return !m.back && !!section(m, 'map-sessions') ? m : null; }, 10000, 200);
    check(!!back, 'the back arrow goes back to the list', back || await read());
    await c.f.click('#background .map-sessions details.map-fold > summary');
    const unfolded = await until(async () => { const m = await read(); return m.session && m.session.open ? m : null; }, 10000, 200);
    const sv = unfolded || await read();
    check(!!unfolded && sv.session.body.includes(MAP.session.detail) && sv.session.copies.includes(`claude attach ${MAP.session.job}`) && sv.session.copies.includes(`claude logs ${MAP.session.job}`),
      'a click on the session\'s card opens it on what it is doing and the commands that reach it from a terminal', sv.session);
    await shot('t7-bg-map-04-session', { features: ['claude-agent-map-work'], part: kit.EDITOR,
      expect: `The Agent map's list again, the "${MAP.session.name}" card under claude --bg sessions opened: under it "${MAP.session.detail}", a closed "Task" part, and buttons "claude attach ${MAP.session.job}" and "claude logs ${MAP.session.job}"; a Stop under the card.` });

    // M6. The session ends with its result, which its card shows; the command's task ends too.
    c.open(MAP.sessionEnd);
    const result = await until(async () => { const m = await read(); return m.session && m.session.body.includes(MAP.session.result) ? m : null; }, 30000, 300);
    check(!!result, 'once the session ends its card shows its result', (result || await read()).session);
    c.open(MAP.taskEnd, 'completed');
    const over = await until(async () => { const m = await read(); return !section(m, 'map-work') ? m : null; }, 30000, 300);
    check(!!over, 'once the command\'s task ends the map no longer lists it', over || await read());
    await kit.clean(t, c, 'agent map');
    await c.f.click('#background .map-close').catch(() => {});
  } finally {
    await c.close();
  }
}

module.exports = { run, ASK };
