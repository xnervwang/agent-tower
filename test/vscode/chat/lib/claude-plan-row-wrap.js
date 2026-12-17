// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Claude Code plan call's row whose title does not fit on one line, laid out as in the Claude Code panel's new look,
 * for test/vscode/chat/run.js on the stand-in claude program (lib/t6-asks-claude.js), in a dark and a light theme
 * (media/claude-plan-states.css):
 *   - on a narrow log the title goes on after "Claude's plan" on its first line, and the lines it wraps onto start at
 *     the row's start, not under the title, whether the call is still waiting or ended with "Stayed in plan mode";
 *   - that ending stands at the row's right end, on the title's last line or on a line of its own under it, never
 *     squeezing the title into a column between "Claude's plan" and itself;
 *   - on a wide log the ended row keeps its title beside "Claude's plan" and the ending on the title's first line.
 * The step gives the page the calls as Claude Code's engine maps them (api.test.dispatchTo), sets the width of the log
 * to read each layout (the log is the container the narrow layout is measured against), then puts it and the theme
 * back and closes the conversation.
 */
const { open } = require('./t6-asks-claude');
const common = require('./t3-replies-common');

const PLAN = '# Add `--version` flag to the `expenses` CLI and print the build date\n\nOne step.\n';
const KEPT = 'The user doesn\'t want to proceed with this tool use. The tool use was rejected (eg. if it was a file edit, the new_string was NOT written to the file). STOP what you are doing and wait for the user to tell you how to proceed.';
const THEMES = [['dark', 'Default Dark Modern'], ['light', 'Default Light Modern']];

/* In the page: the layout of the two plan rows, the ended one and the waiting one, with the log `w` px wide, its sides
   included as a view of that width has it (or 0 to leave the log as it is). The left and top of each title line and of
   the name, the ending's box, and the head's inner edges. */
function layout(w) {
  const log = document.getElementById('log');
  if (w) { log.style.flex = 'none'; log.style.boxSizing = 'border-box'; log.style.width = `${w}px`; } else { for (const k of ['flex', 'box-sizing', 'width']) log.style.removeProperty(k); }
  const rows = [...document.querySelectorAll('#log .tool[data-tool="ExitPlanMode"]')];
  const read = (row) => {
    if (!row) return null;
    const head = row.querySelector(':scope > .tool-head');
    const name = head && head.querySelector(':scope > .tool-lead > .tool-name, :scope > .tool-name');
    const sum = head && head.querySelector(':scope > .tool-lead > .tool-summary, :scope > .tool-summary');
    const state = head && head.querySelector(':scope > .tool-state');
    if (!name || !sum || !state) {
      return { missing: { row: row.className, parts: [...row.children].map((x) => `${x.tagName.toLowerCase()}.${x.className}`),
        head: head ? [...head.children].map((x) => `${x.tagName.toLowerCase()}.${x.className}`) : null } };
    }
    const hs = getComputedStyle(head);
    const hb = head.getBoundingClientRect();
    const nb = name.getBoundingClientRect();
    const lines = [...sum.getClientRects()].filter((r) => r.width > 0).map((r) => ({ left: r.left, top: r.top, width: r.width, bottom: r.bottom }));
    const sb = state.getBoundingClientRect();
    return { display: hs.display, inner: { left: hb.left + parseFloat(hs.paddingLeft), right: hb.right - parseFloat(hs.paddingRight) },
      name: { left: nb.left, top: nb.top, bottom: nb.bottom }, lines, words: state.textContent,
      state: state.textContent ? { left: sb.left, right: sb.right, top: sb.top, bottom: sb.bottom } : null, height: hb.height };
  };
  const ended = rows.find((r) => r.classList.contains('state-aborted') || /Stayed in plan mode/.test(r.textContent));
  const waiting = rows.find((r) => r !== ended);
  return { theme: document.body.className, width: log.getBoundingClientRect().width, ended: read(ended), waiting: read(waiting) };
}

/* A row laid out on its name's line: its title starts after the name, on the same line, and every line after the first
   starts at the start of the row, level with the name (within 0.5px). */
const runsOn = (r) => !!r && Array.isArray(r.lines) && r.lines.length >= 2 && Math.abs(r.lines[0].top - r.name.top) <= 0.5 && r.lines[0].left > r.name.left
  && r.lines.slice(1).every((l) => Math.abs(l.left - r.name.left) <= 0.5);

/* t: { page, call, ext, check, shot, until, folder, root } */
async function run(t) {
  const { ext, call, check, shot, until } = t;
  const conv = await open(t, 'claude-plan-row-wrap');
  if (!conv) return;
  const { id } = conv;
  const c = conv.page;
  const give = (ev) => ext('return api.test.dispatchTo(arg.id, arg.ev);', { id, ev: { at: Date.now(), ...ev } });
  const theme = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  try {
    await give({ type: 'turnStart', turnId: 'plan-row-wrap' });
    await give({ type: 'toolCall', id: 'toolu_planrow01', name: 'ExitPlanMode', input: { plan: PLAN } });
    await give({ type: 'toolResult', id: 'toolu_planrow01', content: KEPT, isError: true, outcome: 'kept' });
    await give({ type: 'toolCall', id: 'toolu_planrow02', name: 'ExitPlanMode', input: { plan: PLAN } });
    const drawn = await until(() => c.evaluate(() => {
      const rows = [...document.querySelectorAll('#log .tool[data-tool="ExitPlanMode"]')];
      return rows.length === 2 && rows.some((r) => /Stayed in plan mode/.test(r.textContent)) ? rows.length : null;
    }), 15000);
    check(!!drawn, 'the log shows the two plan rows, one ended with "Stayed in plan mode", one waiting', drawn);
    if (!drawn) return;
    for (const [tag, name] of THEMES) {
      await call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', name);
      await until(() => c.evaluate((dark) => document.body.classList.contains(dark ? 'vscode-dark' : 'vscode-light'), tag === 'dark'), 15000);
      for (const w of [262, 346, 393]) {
        /* Reading the boxes forces a layout at the width just set, so one read gives the layout at that width. */
        const n = await c.evaluate(layout, w).catch((e) => ({ error: String(e && e.message || e) }));
        check(!!n && !n.error && Math.abs(n.width - w) <= 0.5, `${tag}: the log is ${w}px wide when read`, n);
        const e = n && n.ended && n.ended.lines ? n.ended : null;
        const s = e && e.state;
        check(runsOn(e), `${tag}, log ${w}px: the ended plan row's title runs on after "Claude's plan" and its next lines start at the row's start, not under the title`, n);
        check(!!s && e.words === 'Stayed in plan mode' && Math.abs(s.right - e.inner.right) <= 0.5 && s.top >= e.lines[e.lines.length - 1].top - 0.5,
          `${tag}, log ${w}px: "Stayed in plan mode" stands at the row's right end, on the title's last line or under it`, n);
        check(!!e && e.lines.every((l, i) => i === 0 || i === e.lines.length - 1 || l.width >= 0.4 * (e.inner.right - e.inner.left)),
          `${tag}, log ${w}px: no line of the title between its first and its last is squeezed into a narrow column`, n);
        check(runsOn(n && n.waiting), `${tag}, log ${w}px: the waiting plan row's title runs on after "Claude's plan" and wraps to the row's start`, n);
        if (w === 262) {
          const opts = { features: ['claude-plan-row-wrap'], part: common.EDITOR,
            expect: `A Claude Code chat tab in a ${tag} theme whose log is narrowed to 262px: two rows "Claude's plan Add \`--version\` flag to the \`expenses\` CLI and print the build date", the title in the link colour going on after "Claude's plan" on the same line, its next lines starting at the row's left edge under "Claude's plan"; the first row ends with a grey "Stayed in plan mode" pill at the right end of the row, on the title's last line or a line of its own. No title is drawn as a narrow column of one or two characters per line, and the pill does not cover the title.` };
          if (tag === 'dark') await shot('claude-plan-row-wrap-01-dark-262', opts);
          else await shot('claude-plan-row-wrap-01-light-262', opts);
        }
      }
      const wide = await c.evaluate(layout, 700).catch((e) => ({ error: String(e && e.message || e) }));
      const we = wide && wide.ended && wide.ended.lines ? wide.ended : null;
      check(!!we && we.display === 'flex' && !!we.state && we.state.top < we.name.bottom && we.lines.length >= 1 && we.lines[0].left > we.name.left,
        `${tag}, log 700px: the ended plan row keeps its title beside "Claude's plan" and "Stayed in plan mode" on the title's first line`, wide);
    }
  } finally {
    await c.evaluate(layout, 0).catch(() => {});
    await call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', theme).catch(() => {});
    await give({ type: 'turnEnd', turnId: 'plan-row-wrap', reason: 'endTurn' }).catch(() => {});
    await conv.close();
  }
}

module.exports = { run, layout, runsOn };
