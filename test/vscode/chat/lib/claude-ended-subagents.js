// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Claude Code conversation's agent map once a subagent the turn waited for has ended, as the Claude Code panel's new
 * look keeps it, for test/vscode/chat/run.js, on the stand-in claude program (helper/stand-in-turns/
 * claude-ended-subagents.js, on the background profile of lib/t7-bg-kit.js), in a dark, a light and a high contrast
 * theme:
 *   - the conversation has no line of a task's end: none for the subagent, whose end the program tells the model in
 *     its call's result alone, as the panel draws none for it, and none for the command the subagent ran itself in the
 *     background, whose end the program tells the subagent;
 *   - while only a command it left in the background runs, the pill says "1 task" and the map lists the subagent that
 *     ended under the conversation's row, "Finished", how long it ran and "13.7k tokens", with its dot in the success
 *     green (--cc-success-mark);
 *   - a click on the subagent's row shows its details with its report, the call's result without its hand-back frame
 *     line, its indent, the subagent's id and usage: two paragraphs formatted as a reply is, in the reading ink
 *     (--cc-ink-read), not in a box of the call's result;
 *   - once that command has ended too and nothing runs, the pill stays: "Agents", its dot the quiet ink (--cc-quiet) at
 *     three quarters, smaller than its words, its hover "No agents are working · Click to open the agent map", and a click on it
 *     opens the map, which still lists the subagent, whose details still have its report.
 * The theme and the tab are put back as they were.
 */
const MAP_DIALOG = require('./map-dialog');
const kit = require('./t7-bg-kit');
const { pointerAway } = require('./pointer-away');
const { RUN } = require('../helper/stand-in-turns/claude-ended-subagents');
const SP = require('./screen-px');

/* One screen pixel in page pixels (screen-px.js), read once a run starts. */
let PX = 1;
/* A tolerance of `d` pixels, or one screen pixel where the window is zoomed out and that is more (screen-px.js). */
const tol = (d) => (PX > 1 ? Math.max(d, PX) : d);

const THEMES = [['dark', 'Default Dark Modern'], ['light', 'Default Light Modern'], ['hc', 'Default High Contrast']];
const IDLE_TIP = 'No agents are working · Click to open the agent map';

/* In the page: the pill, its dot and what the map shows. */
function read() {
  const text = (n) => (n ? n.textContent.replace(/\s+/g, ' ').trim() : '');
  const ink = (v, prop = 'color') => {
    const p = document.createElement('span');
    p.style[prop] = v;
    document.body.append(p);
    const got = getComputedStyle(p)[prop];
    p.remove();
    return got;
  };
  const bg = document.getElementById('background');
  const sum = bg ? bg.querySelector('summary') : null;
  const dlg = bg ? bg.querySelector('.map-dialog') : null;
  const before = sum ? getComputedStyle(sum, '::before') : null;
  const cards = dlg ? [...dlg.querySelectorAll('.map-card')].map((c) => {
    const dot = c.querySelector('.map-dot');
    const ds = dot ? getComputedStyle(dot) : null;
    return { name: text(c.querySelector('.map-name')), meta: text(c.querySelector('.map-meta')), all: text(c), detail: c.dataset.detail || '',
      dot: dot ? { cls: dot.className, fill: ds.backgroundColor, opacity: ds.opacity } : null };
  }) : [];
  /* A subagent's details, shown in the list's place: its report and what holds it. */
  const det = dlg ? dlg.querySelector('.map-sub') : null;
  const rep = det ? det.querySelector('.map-report') : null;
  const body = rep ? rep.querySelector('.map-report-body') : null;
  const rs = rep ? getComputedStyle(rep) : null;
  const detail = det ? {
    state: text(det.querySelector('.map-meta')), back: !!dlg.querySelector('.map-back'),
    paras: body ? [...body.querySelectorAll('p')].map(text) : [], words: body ? text(body) : '', formatted: !!body && body.classList.contains('md'),
    color: rs ? rs.color : '', lineHeight: rs ? parseFloat(rs.lineHeight) : 0, fontSize: rs ? parseFloat(rs.fontSize) : 0,
    boxes: [...det.querySelectorAll('pre')].map((p) => p.textContent),
  } : null;
  const t = (document.body.className.match(/vscode-(high-contrast|dark|light)/) || [])[1] || '';
  return {
    theme: t === 'high-contrast' ? 'hc' : t,
    shown: !!bg && !bg.hidden, open: !!bg && !bg.hidden && bg.open, solo: !!bg && bg.classList.contains('solo'),
    label: text(sum), title: sum ? sum.title : '', dotState: bg ? bg.dataset.dot || '' : '', labelSize: sum ? parseFloat(getComputedStyle(sum).fontSize) : 0,
    dot: before ? { fill: before.backgroundColor, opacity: before.opacity, width: parseFloat(before.width), height: parseFloat(before.height) } : null,
    quiet: ink('var(--cc-quiet)'), success: ink('var(--cc-success-mark)', 'backgroundColor'), readInk: ink('var(--cc-ink-read)'),
    cards, detail, status: document.body.dataset.status || '', log: text(document.getElementById('log')).slice(-400),
    /* The lines of task ends in the conversation: [kind, name, end]. */
    ends: [...document.querySelectorAll('#log .task-line')].map((l) => [text(l.querySelector('.task-kind')), text(l.querySelector('.task-name')), text(l.querySelector('.task-end'))]),
  };
}

/* The report's paragraphs as the details draw them, and the words of the call's result the model reads, which the
   details leave out. */
const PARAS = RUN.agent.report.split('\n\n');
const FRAME_WORDS = /\[Subagent hand-back\]|agentId:|<usage>|subagent_tokens/;

/* t: { page, call, check, shot, until, sleep, folder, root } */
async function run(t) {
  PX = await SP.screenPx(t.page);
  const { page, call, check, shot, until } = t;
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (name) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', name);
  await theme(THEMES[0][1]);
  const c = await kit.conversation(t, 'ended-subagents');
  if (!c) { await theme(themeWas === undefined ? null : themeWas).catch(() => {}); return; }
  const now = () => c.f.evaluate(read);
  const when = (ok, ms = 20000) => until(async () => { const r = await now().catch(() => null); return r && ok(r) ? r : null; }, ms, 200);
  const sub = (r) => r.cards.find((x) => x.name === RUN.agent.description) || null;
  const openMap = async () => { await MAP_DIALOG.open(c.f); return when((r) => r.open && !!sub(r)); };
  const closeMap = async () => { await c.f.click('#background .map-close').catch(() => {}); await when((r) => !r.open, 10000); };
  /* Shows the subagent's details from the map's list `m` and checks its report there; whether they show it. */
  const report = async (tag, m) => {
    const s = m && sub(m);
    if (!s || !s.detail) { check(false, `${tag}: the subagent's row opens its details`, m); return false; }
    await c.f.click(`#background .map-card[data-detail=${JSON.stringify(s.detail)}]`);
    const d = await when((r) => !!r.detail && r.detail.back && r.detail.paras.length > 0, 10000);
    const got = d && d.detail;
    check(!!got && /^Finished\b/.test(got.state) && JSON.stringify(got.paras) === JSON.stringify(PARAS) && got.formatted,
      `${tag}: the subagent's details show its report, two paragraphs formatted as a reply is: ${PARAS.join(' / ')}`, got || await now());
    check(!!got && !FRAME_WORDS.test(got.words) && !got.boxes.some((b) => b.includes(PARAS[0])),
      `${tag}: without the hand-back frame line, the subagent's id or its usage, and not in a box of the call's result`, got);
    check(!!got && got.color === d.readInk && got.fontSize > 0 && got.lineHeight >= got.fontSize * 1.15 && got.lineHeight <= got.fontSize * 2,
      `${tag}: the report in the reading ink, ${d ? d.readInk : '?'}, on lines neither crowded nor loose`, got && { color: got.color, readInk: d.readInk, lineHeight: got.lineHeight, fontSize: got.fontSize });
    return !!got;
  };
  /* Back from the details to the map's list. */
  const back = async () => { await c.f.click('#background .map-back').catch(() => {}); await when((r) => !r.detail && !!sub(r), 10000); };
  const reportLook = (tag) => ({ features: ['claude-subagent-report'], part: kit.EDITOR,
    expect: `A Claude Code chat tab in a ${tag} theme with the Agent map showing the details of "${RUN.agent.description}": a back arrow and its title, a line "Finished" with a time in seconds and "13.7k tokens", the report as two plain paragraphs, "${PARAS[0]}" and "${PARAS[1]}", in the dialog's normal text colour under a small "Show as written" button, then "Prompt" and the buttons below. Not: "[Subagent hand-back]", "agentId:", "<usage>" or "subagent_tokens" anywhere in the details, the report in a monospace box, a "transcript isn't available" line in its place, an empty space where the report should be.` });
  try {
    check(await c.send(`[turn:claude-ended-subagents] List the expense files, then wait in the background.`), 'the message goes to the stand-in program', await now());
    const left = await when((r) => r.status === 'idle' && r.log.includes(RUN.closing) && r.shown && r.label === '1 task', 60000);
    check(!!left, 'the turn ends with its subagent finished and a command left in the background: the pill says "1 task"', left || await now());
    check(!!left && JSON.stringify(left.ends) === JSON.stringify([]),
      `no task-end line is drawn for the subagent the turn waited for (the Claude Code panel draws none) or for its command “${RUN.own.description}”`, left && left.ends);
    await shot('claude-ended-subagents-06-lines', { features: ['claude-subagent-end-lines'], part: kit.EDITOR,
      expect: `A Claude Code chat tab in a dark theme after a turn that ran a subagent: the subagent's row "Agent ${RUN.agent.description}", the command "Wait in the background" started in the background and the reply "${RUN.closing}"; under the box a pill "1 task". Not: a line "Agent “${RUN.agent.description}” Finished", a line "Command “${RUN.own.description}” Finished" or any other line of a task's end.` });

    // While only the command runs: the map lists the subagent that ended.
    const m1 = left ? await openMap() : null;
    const s1 = m1 && sub(m1);
    check(!!s1 && /^Finished\b/.test(s1.meta) && /\d+s · 13\.7k tokens$/.test(s1.all),
      'with only the background command running, the map lists the subagent that ended: Finished, how long it ran, 13.7k tokens', m1 || await now());
    check(!!s1 && !!s1.dot && /\bdot-done\b/.test(s1.dot.cls) && s1.dot.fill === m1.success && s1.dot.opacity === '1',
      `its dot in the success green, ${m1 ? m1.success : '?'}`, s1);
    check(!!m1 && m1.cards.some((x) => x.name === RUN.command.description), 'and the command that still runs', m1 && m1.cards.map((x) => x.name));
    await shot('claude-ended-subagents-01-task', { features: ['claude-ended-subagents'], part: kit.EDITOR,
      expect: 'A Claude Code chat tab in a dark theme with the Agent map open near its top: the title "Agent map", a close cross, this conversation\'s row, a row "List expense files" whose line says "Finished" with a time in seconds and "13.7k tokens" by a green dot, and a row "Wait in the background" for the command that runs. Not: an empty map, a "Nothing is running" line, an error.' });
    // Its details: the report its call's result gave.
    if (await report('dark', m1)) await shot('claude-ended-subagents-04-report', reportLook('dark'));
    await back();
    await closeMap();

    // Once the command has ended too: the pill stays, grey, and opens the map.
    c.open(RUN.end, 'completed');
    for (const [tag, name] of THEMES) {
      await theme(name);
      await pointerAway(page, c.f, until);
      const idle = await when((r) => r.theme === tag && r.shown && !r.solo && r.dotState === 'idle' && r.label === 'Agents', 30000);
      check(!!idle, `${tag}: once nothing runs the pill stays under the box, "Agents" with a grey dot`, idle || await now());
      if (!idle) continue;
      check(idle.title.split('\n').pop() === IDLE_TIP, `${tag}: its hover says "${IDLE_TIP}"`, idle.title);
      check(!!idle.dot && idle.dot.fill === idle.quiet && idle.dot.opacity === '0.75' && idle.dot.width > 0 && Math.abs(idle.dot.width - idle.dot.height) <= tol(0.5) && idle.dot.width < idle.labelSize,
        `${tag}: its dot is a small round one, smaller than the pill's words, of the quiet ink, ${idle.quiet}, at three quarters`, { dot: idle.dot, words: idle.labelSize });
      const m2 = await openMap();
      const s2 = m2 && sub(m2);
      check(!!s2 && /^Finished\b/.test(s2.meta) && /\b13\.7k tokens\b/.test(s2.all) && !m2.cards.some((x) => x.name === RUN.command.description),
        `${tag}: a click on it opens the map, which lists the subagent that ended and no command`, m2 || await now());
      const opts = { features: ['claude-ended-subagents'], part: kit.EDITOR,
        expect: `A Claude Code chat tab in a ${tag} theme with the Agent map open near its top: this conversation's row and a row "List expense files" whose line says "Finished" with a time in seconds and "13.7k tokens". Under the message box, behind the dimmed page, a pill "Agents" with a small grey dot. Not: a row for "Wait in the background", an empty map, an error.` };
      if (tag === 'dark') await shot('claude-ended-subagents-02-dark', opts);
      else if (tag === 'light') await shot('claude-ended-subagents-03-light', opts);
      // The window's record of it keeps the report once nothing runs.
      if (await report(tag, m2) && tag === 'light') await shot('claude-ended-subagents-05-report-light', reportLook(tag));
      await back();
      await closeMap();
    }
  } finally {
    await theme(themeWas === undefined ? null : themeWas).catch(() => {});
    await c.close();
  }
}

module.exports = { run, read, IDLE_TIP };
