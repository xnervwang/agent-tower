// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The space between the answers of Claude Code's request cards, for test/vscode/chat/run.js on the stand-in claude
 * program (helper/stand-in-turns/claude-hc-answer-gap.js): a Bash command's card, then a plan's card, each in Dark
 * Modern, Light Modern, Default High Contrast and Default High Contrast Light. The spacing is checked for being even
 * rather than for the panel's pixels (media/claude-look.css): the rows of the card's answer list, its answers and the
 * box for other words under them, apart by the list's own gap, the same between every two rows, more than none and no
 * more than the words' size, so that no two framed rows touch; the list clear of the part of the card over it and
 * close under it. Read from getComputedStyle and the rows' boxes, every length within half a pixel; each theme waited
 * for until the page has its class. The theme, the channel setting and the tab are put back as they were.
 */
const path = require('path');
const { kit, sentIn } = require('./t1-menu');
const { GAP } = require('../helper/stand-in-turns/claude-hc-answer-gap');
const SP = require('./screen-px');

const EDITOR = '#workbench\\.parts\\.editor';
const MESSAGE = '[turn:claude-hc-answer-gap] List the notes and plan.';
/* [name, theme, the class the page's body has in it]. */
const THEMES = Object.freeze([
  ['dark', 'Default Dark Modern', 'vscode-dark'],
  ['light', 'Default Light Modern', 'vscode-light'],
  ['hc', 'Default High Contrast', 'vscode-high-contrast'],
  ['hcl', 'Default High Contrast Light', 'vscode-high-contrast-light'],
]);

/* In the page: the open request card's question, where the part of the card just over its answer list ends, the
   list's gap, top margin, font size and top as computed, and the list's rows shown, each with its top and bottom and its own margins over and under it;
   the body's classes. */
function readGap() {
  const vis = (e) => !!e && e.getClientRects().length > 0;
  const card = [...document.querySelectorAll('#log .permission:not(.settled)')].find(vis);
  if (!card) return null;
  const list = card.querySelector(':scope > .perm-actions');
  if (!vis(list)) return null;
  const c = getComputedStyle(list);
  const label = card.querySelector('.perm-label') || card.querySelector('.perm-title');
  return {
    question: label ? label.textContent.trim() : '', body: document.body.className,
    gap: c.rowGap, marginTop: c.marginTop, cardHeight: card.getBoundingClientRect().height, font: parseFloat(c.fontSize),
    listTop: list.getBoundingClientRect().top, aboveBottom: (() => { let p = list.previousElementSibling; while (p && !vis(p)) p = p.previousElementSibling; return p ? p.getBoundingClientRect().bottom : null; })(),
    rows: [...list.children].filter(vis).map((e) => {
      const b = e.getBoundingClientRect(), s = getComputedStyle(e);
      return { what: e.dataset.decision || e.className, answer: !!e.dataset.decision, top: b.top, bottom: b.bottom,
        over: parseFloat(s.marginTop) || 0, under: parseFloat(s.marginBottom) || 0 };
    }),
  };
}

/* A length as the screen draws it: within one screen pixel too where the window is zoomed out (screen-px.js). */
let PX = 1;
const near = (a, b, d = 0.5) => SP.near(a, b, PX, d);
const r2 = (v) => Math.round(v * 100) / 100;
/* The space between each row of the list and the one after it, less the two rows' own margins there: the list's gap. */
const spaces = (x) => x.rows.slice(1).map((r, i) => r2(r.top - x.rows[i].bottom - x.rows[i].under - r.over));
/* The space between each answer and the answer after it, which have no margins of their own. */
const answerSpaces = (x) => x.rows.slice(1).map((r, i) => [x.rows[i], r]).filter(([a, b]) => a.answer && b.answer)
  .map(([a, b]) => ({ space: r2(b.top - a.bottom), margins: a.under + b.over }));

/* t: { page, call, check, shot, until, folder, root } */
async function run(t) {
  PX = await SP.screenPx(t.page);
  const { call, check, shot, until, folder, root } = t;
  const k = kit(t);
  const was = await k.channels();
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (id) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', id);
  const log = path.join(root, 'claude-hc-answer-gap.jsonl');
  let id = '', f = null;
  try {
    await k.standIn('Stand-in answer gap', '', log);
    const trust = await k.trust(folder);
    check(!!trust && trust.trusted, 'the workspace folder is trusted for Claude Code, as Claude Code records it', trust);
    const c = await k.open();
    id = c.id;
    f = c.f;
    if (!check(!!f && (await f.evaluate(() => document.body.dataset.agent)) === 'Claude Code', 'New Claude Code Conversation opens a Claude Code chat page in a tab of its own', c.id)) return;
    const went = await k.send(f, log, MESSAGE);
    check(went && !!(await k.readIn(log, (w) => w.startsWith('[turn:claude-hc-answer-gap]'))), 'the message goes to the stand-in program', sentIn(log));

    /* Puts theme [name, id, class] on and waits until the page's body has the theme's class, and no high contrast light
       class in the dark high contrast theme. */
    const inTheme = ([, idOf, kind]) => theme(idOf).then(() => until(() => f.evaluate((x) => document.body.classList.contains(x)
      && (x !== 'vscode-high-contrast' || !document.body.classList.contains('vscode-high-contrast-light')) || null, kind), 15000, 100));
    /* Each theme on the card whose question `is` matches, the space between its answers measured. */
    const measure = async (what, is, pictures) => {
      const first = await until(async () => { const x = await f.evaluate(readGap); return x && is(x) ? x : null; }, 30000, 200);
      if (!check(!!first, `the turn asks for ${what}`, first || await f.evaluate(() => document.body.innerText.slice(-400)))) return false;
      for (const th of THEMES) {
        const [name] = th;
        const on = await inTheme(th);
        const x = on ? await f.evaluate(readGap) : null;
        const at = `${what}, ${name}`;
        if (!check(!!x && is(x), `${at}: the page follows the theme, the card still open`, x || { theme: name })) continue;
        check(x.rows.filter((r) => r.answer).length >= 3 && x.rows.length >= 4,
          `${at}: the card's list has its answers and the box for other words under them`, x.rows.map((r) => r.what));
        /* The gap a sixth of the words' size to one: framed rows clear of each other, and not set apart. The list's top
           under the part of the card over it by no more than twice that size. */
        const gap = parseFloat(x.gap);
        const under = x.aboveBottom === null ? null : r2(x.listTop - x.aboveBottom);
        check(gap >= x.font / 6 && gap <= x.font && under !== null && under >= 0 && under <= x.font * 2,
          `${at}: the answer list's gap is more than none and no more than its words' size, and the list is clear of the part of the card over it and close under it`, { gap: x.gap, font: x.font, marginTop: x.marginTop, under });
        const answers = answerSpaces(x);
        check(answers.length >= 2 && answers.every((a) => a.margins === 0 && near(a.space, gap)), `${at}: each answer is the list's gap under the one before it, the same each time`,
          { answers, gap, cardHeight: r2(x.cardHeight) });
        const between = spaces(x);
        check(between.length >= 3 && between.every((s) => near(s, gap)), `${at}: the box for other words is the list's gap past its own margin under the last answer, as between the answers`,
          { between, gap, rows: x.rows.map((r) => [r.what, r2(r.top), r2(r.bottom), r.over, r.under]) });
        if (pictures[name]) await pictures[name]();
      }
      return true;
    };

    const asked = await measure('the command\'s card', (x) => x.question === 'Allow this bash command?', {
      dark: () => shot('claude-hc-answer-gap-01-dark', { features: ['claude-hc-answer-gap'], part: EDITOR,
        expect: 'A Claude Code chat tab in Dark Modern with the request card "Allow this bash command?" for "ls notes" over the message box. Under "$ ls notes" and "List the notes folder", the answers 1 Yes (lit), 2 Yes, allow ls * for this project (just you), its place underlined and an arrow at its right end, and 3 No with Esc at its right, then 4 Tell Claude what to do instead in a box of its own, each in its own row with only a narrow strip of the card between two rows; no row overlaps the next and no answer is framed.' }),
      hc: () => shot('claude-hc-answer-gap-02-hc', { features: ['claude-hc-answer-gap'], part: EDITOR,
        expect: 'The same card in Default High Contrast (black ground, cyan edges): the three answers and the box for other words each framed by a thin line, with a clear black gap between one frame and the next, twice as wide as in the dark picture; no two frames touch or overlap.' }),
    });
    if (!asked) return;
    await f.locator('#log .permission:not(.settled) .perm-actions > button[data-decision]').first().click();

    const planned = await measure('the plan\'s card', (x) => x.question === 'Accept this plan?', {
      hcl: () => shot('claude-hc-answer-gap-03-plan-hcl', { features: ['claude-hc-answer-gap'], part: EDITOR,
        expect: 'A Claude Code chat tab in Default High Contrast Light (white ground, dark blue edges) with the plan\'s card "Accept this plan?" over the message box; under it the answers "Yes, and auto-accept edits", "Yes, and manually approve edits", "No, keep planning", then the box for other words, each framed by a thin dark line with a clear white gap between one frame and the next; no two frames touch. The plan may show in a tab of its own beside the conversation.' }),
    });
    if (!planned) return;
    await theme('Default Dark Modern');
    await f.locator('#log .permission:not(.settled) .perm-actions > button[data-decision]').first().click();
    const done = await until(async () => (await f.evaluate(() => document.body.dataset.status || '')) === 'idle' || null, 30000, 200);
    const said = done ? await f.evaluate((w) => document.getElementById('log').innerText.includes(w), GAP.done) : false;
    check(!!done && said, `the turn ends once the plan is accepted, with "${GAP.done}"`, await f.evaluate(() => document.body.innerText.slice(-300)));
  } finally {
    await theme(themeWas || 'Default Dark Modern').catch(() => {});
    await call('await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return true;').catch(() => {});
    if (id) await k.close(id);
    await k.putBack(was).catch(() => {});
  }
}

module.exports = { run, readGap };
