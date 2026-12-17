// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Claude Code conversation's agent map once a subagent the turn waited for has ended, as the Claude Code panel's new
 * look keeps it, for test/vscode/chat/run.js, on the stand-in claude program (helper/stand-in-turns/
 * claude-ended-subagents.js, on the background profile of lib/t7-bg-kit.js), in a dark, a light and a high contrast
 * theme:
 *   - while only a command it left in the background runs, the pill says "1 task" and the map lists the subagent that
 *     ended under the conversation's row, "Finished", how long it ran and "13.7k tokens", with its dot in the success
 *     green (--cc-success-mark);
 *   - once that command has ended too and nothing runs, the pill stays: "Agents", its dot the quiet ink (--cc-quiet) at
 *     three quarters, 6px across, its hover "No agents are working · Click to open the agent map", and a click on it
 *     opens the map, which still lists the subagent.
 * The theme and the tab are put back as they were.
 */
const kit = require('./t7-bg-kit');
const { pointerAway } = require('./pointer-away');
const { RUN } = require('../helper/stand-in-turns/claude-ended-subagents');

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
    return { name: text(c.querySelector('.map-name')), meta: text(c.querySelector('.map-meta')), all: text(c),
      dot: dot ? { cls: dot.className, fill: ds.backgroundColor, opacity: ds.opacity } : null };
  }) : [];
  const t = (document.body.className.match(/vscode-(high-contrast|dark|light)/) || [])[1] || '';
  return {
    theme: t === 'high-contrast' ? 'hc' : t,
    shown: !!bg && !bg.hidden, open: !!bg && !bg.hidden && bg.open, solo: !!bg && bg.classList.contains('solo'),
    label: text(sum), title: sum ? sum.title : '', dotState: bg ? bg.dataset.dot || '' : '',
    dot: before ? { fill: before.backgroundColor, opacity: before.opacity, width: parseFloat(before.width), height: parseFloat(before.height) } : null,
    quiet: ink('var(--cc-quiet)'), success: ink('var(--cc-success-mark)', 'backgroundColor'),
    cards, status: document.body.dataset.status || '', log: text(document.getElementById('log')).slice(-400),
  };
}

/* t: { page, call, check, shot, until, sleep, folder, root } */
async function run(t) {
  const { page, call, check, shot, until } = t;
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (name) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', name);
  await theme(THEMES[0][1]);
  const c = await kit.conversation(t, 'ended-subagents');
  if (!c) { await theme(themeWas === undefined ? null : themeWas).catch(() => {}); return; }
  const now = () => c.f.evaluate(read);
  const when = (ok, ms = 20000) => until(async () => { const r = await now().catch(() => null); return r && ok(r) ? r : null; }, ms, 200);
  const sub = (r) => r.cards.find((x) => x.name === RUN.agent.description) || null;
  const openMap = async () => { await c.f.click('#background > summary'); return when((r) => r.open && !!sub(r)); };
  const closeMap = async () => { await c.f.click('#background .map-close').catch(() => {}); await when((r) => !r.open, 10000); };
  try {
    check(await c.send(`[turn:claude-ended-subagents] List the expense files, then wait in the background.`), 'the message goes to the stand-in program', await now());
    const left = await when((r) => r.status === 'idle' && r.log.includes(RUN.closing) && r.shown && r.label === '1 task', 60000);
    check(!!left, 'the turn ends with its subagent finished and a command left in the background: the pill says "1 task"', left || await now());

    // While only the command runs: the map lists the subagent that ended.
    const m1 = left ? await openMap() : null;
    const s1 = m1 && sub(m1);
    check(!!s1 && /^Finished\b/.test(s1.meta) && /\b\d+s\b/.test(s1.all) && /\b13\.7k tokens\b/.test(s1.all),
      'with only the background command running, the map lists the subagent that ended: Finished, how long it ran, 13.7k tokens', m1 || await now());
    check(!!s1 && !!s1.dot && /\bdot-done\b/.test(s1.dot.cls) && s1.dot.fill === m1.success && s1.dot.opacity === '1',
      `its dot in the success green, ${m1 ? m1.success : '?'}`, s1);
    check(!!m1 && m1.cards.some((x) => x.name === RUN.command.description), 'and the command that still runs', m1 && m1.cards.map((x) => x.name));
    await shot('claude-ended-subagents-01-task', { features: ['claude-ended-subagents'], part: kit.EDITOR,
      expect: 'A Claude Code chat tab in a dark theme with the Agent map open near its top: the title "Agent map", a close cross, this conversation\'s row, a row "List expense files" whose line says "Finished" with a time in seconds and "13.7k tokens" by a green dot, and a row "Wait in the background" for the command that runs. Not: an empty map, a "Nothing is running" line, an error.' });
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
      check(!!idle.dot && idle.dot.fill === idle.quiet && idle.dot.opacity === '0.75' && Math.abs(idle.dot.width - 6) <= 0.5 && Math.abs(idle.dot.height - 6) <= 0.5,
        `${tag}: its dot is 6px of the quiet ink, ${idle.quiet}, at three quarters`, idle.dot);
      const m2 = await openMap();
      const s2 = m2 && sub(m2);
      check(!!s2 && /^Finished\b/.test(s2.meta) && /\b13\.7k tokens\b/.test(s2.all) && !m2.cards.some((x) => x.name === RUN.command.description),
        `${tag}: a click on it opens the map, which lists the subagent that ended and no command`, m2 || await now());
      const opts = { features: ['claude-ended-subagents'], part: kit.EDITOR,
        expect: `A Claude Code chat tab in a ${tag} theme with the Agent map open near its top: this conversation's row and a row "List expense files" whose line says "Finished" with a time in seconds and "13.7k tokens". Under the message box, behind the dimmed page, a pill "Agents" with a small grey dot. Not: a row for "Wait in the background", an empty map, an error.` };
      if (tag === 'dark') await shot('claude-ended-subagents-02-dark', opts);
      else if (tag === 'light') await shot('claude-ended-subagents-03-light', opts);
      await closeMap();
    }
  } finally {
    await theme(themeWas === undefined ? null : themeWas).catch(() => {});
    await c.close();
  }
}

module.exports = { run, read, IDLE_TIP };
