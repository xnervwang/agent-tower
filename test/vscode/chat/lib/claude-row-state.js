// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The words at the end of a Claude Code page's call rows, for test/vscode/chat/run.js, on the stand-in claude program
 * (lib/t3-replies-common.js, helper/stand-in-turns/claude-row-state.js), as the Claude Code panel's new look writes its
 * rows' secondary line (chat/media/claude-row-look.css), in Dark 2026, Light 2026 and the two high contrast themes:
 *   No output, Fetched   at 12/13 of the chat's text, figures of one width, weight 400, in the panel's quiet ink;
 *                        Fetched in the text colour under the pointer, and always in a high contrast theme
 *   Declined, Stopped    a pill at the same size: weight 500, the reading ink (the strong ink in a light theme) on 17%
 *                        (15%) of itself, round ends, 6px in at either side, no higher than the words' own box; in a
 *                        high contrast theme no fill, an edge of the contrast border, 1px over and under the words
 * and what the boxes of the declined and stopped commands show, as the panel shows such a call's result: nothing under
 * the declined one's command, nor under that of the one whose result is the program's own sentence for a call stopped
 * while it ran; the result as it is under the command of the one stopped in other words, in the box's own ink. Two
 * Plan mode rows end in Entered: where the call's result is in other words than the program's own for entering plan
 * mode, Entered opens that result in an editor, as the panel's does; where it is the program's own, Entered opens
 * nothing.
 * Each colour is compared with what the theme's variables give on the page. The theme and the tab are put back as they
 * were.
 */
const common = require('./t3-replies-common');
const { ROWS, STOPPED, PLAN_OTHER } = require('../helper/stand-in-turns/claude-row-state');
const SP = require('./screen-px');
const LP = require('./log-place');

const THEMES = [['Dark 2026', 'dark'], ['Light 2026', 'light'], ['Default High Contrast', 'high-contrast'], ['Default High Contrast Light', 'high-contrast-light']];
/* How far two lengths may be apart and still be the same. */
const NEAR = 0.5;
/* A length as the screen draws it: within one screen pixel too where the window is zoomed out (screen-px.js). */
let PX = 1;

/* The page's theme, its chat's text size, what the variables a row's words are drawn with give on it, and for each call
   row its tool, its words and how its state's words are drawn. */
function readRows() {
  const probe = (css) => { const p = document.createElement('span'); p.style.cssText = css; p.textContent = 'Declined'; document.body.append(p); const s = getComputedStyle(p); const out = { color: s.color, bg: s.backgroundColor, h: p.getBoundingClientRect().height }; p.remove(); return out; };
  const look = (e) => {
    const s = getComputedStyle(e);
    const b = e.getBoundingClientRect();
    return { text: e.textContent, size: parseFloat(s.fontSize), figures: s.fontVariantNumeric, weight: s.fontWeight, color: s.color, bg: s.backgroundColor,
      outline: `${s.outlineStyle} ${s.outlineWidth} ${s.outlineColor}`, ring: { style: s.outlineStyle, width: s.outlineWidth, color: s.outlineColor }, offset: s.outlineOffset, radius: s.borderRadius,
      pad: [s.paddingTop, s.paddingRight, s.paddingBottom, s.paddingLeft].map(parseFloat), underline: s.textDecorationLine, height: Math.round(b.height * 10) / 10,
      classes: [...e.classList] };
  };
  const body = getComputedStyle(document.body);
  const chat = parseFloat(body.getPropertyValue('--vscode-chat-font-size')) || 13;
  const ink = {
    quiet: probe('color: var(--cc-quiet)').color,
    primary: probe('color: var(--cc-primary)').color,
    read: probe('color: var(--cc-ink-read)').color,
    strong: probe('color: var(--cc-ink-strong)').color,
    border: probe('color: var(--vscode-contrastBorder)').color,
    error: probe('color: var(--cc-error-text)').color,
    fill17: probe('background: color-mix(in srgb, var(--cc-ink-read) 17%, transparent)').bg,
    fill15: probe('background: color-mix(in srgb, var(--cc-ink-strong) 15%, transparent)').bg,
    /* The height of words of the state's size in a line of their own, the box the panel's pill draws round them. */
    words: probe(`font-size: ${chat * 12 / 13}px; font-weight: 500`).h,
  };
  const rows = [...document.querySelectorAll('#log .tool.tl')].map((row) => {
    const head = row.querySelector(':scope > .tool-head');
    const state = head && head.querySelector(':scope > .tool-state');
    /* What the row's box shows of the call's result: the words in its OUT box where that shows, '' for none. */
    const out = row.querySelector(':scope > .tool-body > .tool-out');
    const outShown = !!out && !out.hidden && out.getClientRects().length > 0 && out.getBoundingClientRect().height > 0;
    const outPre = out && out.querySelector('pre');
    return { tool: (head.querySelector('.tool-name') || {}).textContent || '', summary: (head.querySelector('.tool-summary') || {}).textContent || '',
      state: state ? look(state) : null, classes: [...row.classList], out: outShown && outPre ? outPre.textContent.trim() : '',
      /* Whether any of those words is drawn as a failure's, in the error ink (claude-shell-failure.js, claude-failed-out.js). */
      outFails: !!outPre && !!outPre.querySelector('.fail-last, .out-error'),
      /* The part of the call its words open, where they open one (chat.js dataset.opens). */
      opens: state ? state.dataset.opens || '' : '',
      outInk: outShown && outPre ? getComputedStyle(outPre.querySelector('span') || outPre).color : '' };
  });
  const cls = document.body.classList;
  return { theme: cls.contains('vscode-high-contrast-light') ? 'high-contrast-light' : cls.contains('vscode-high-contrast') ? 'high-contrast' : cls.contains('vscode-light') ? 'light' : 'dark',
    chat, ink, rows };
}

/* t: { page, call, check, shot, until, sleep, folder, root } */
async function run(t) {
  PX = await SP.screenPx(t.page);
  const { call, check, shot, until } = t;
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (name) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', name);
  const c = await common.open(t, 'row-state');
  if (!c) return;
  try {
    await c.send('[turn:claude-row-state]');
    const ended = await c.ended(ROWS.done);
    check(!!ended, 'the turn of a silent command, a fetch, a declined command, two stopped ones, and one left running ends', ended && ended.log.slice(-400));
    common.drewCleanly(check, ended, 'the rows and their words');
    const near = (a, b) => SP.near(a, b, PX, NEAR);
    /* The pointer onto the log's empty corner, until no row is pointed at. */
    const away = async () => {
      await c.f.locator('#log').hover({ position: { x: 4, y: 4 } }).catch(() => {});
      await until(() => c.f.evaluate(() => !document.querySelector('#log .tool-head:hover')), 5000, 100);
    };

    for (const [name, tag] of THEMES) {
      await theme(name);
      await c.again();
      await away();
      const got = await until(async () => { const v = await c.f.evaluate(readRows); return v.theme === tag && v.rows.length >= 8 ? v : null; }, 20000, 300)
        || await c.f.evaluate(readRows);
      check(got.theme === tag, `${name}: the page is in the theme`, got.theme);
      const hc = tag.startsWith('high-contrast');
      const size = got.chat * 12 / 13;
      const row = (summary) => got.rows.find((r) => r.summary === summary) || null;
      const silent = row(ROWS.silent.description), fetch = got.rows.find((r) => r.classes.includes('tool-line') && r.state && r.state.text === 'Fetched') || null;
      const declined = row(ROWS.declined.description), stopped = row(ROWS.stopped.description), ran = row(ROWS.ran.description), left = row(ROWS.left.description);

      for (const [r, words] of [[silent, 'No output'], [fetch, 'Fetched']]) {
        const s = r && r.state;
        check(!!s && s.text === words && near(s.size, size) && s.figures === 'tabular-nums' && s.weight === '400',
          `${name}: "${words}" is at 12/13 of the chat's text (${size.toFixed(2)}px), with figures of one width, in weight 400`, s);
        const ink = words === 'Fetched' && hc ? got.ink.primary : got.ink.quiet;
        check(!!s && s.color === ink && s.bg === 'rgba(0, 0, 0, 0)', `${name}: "${words}" is in the ${ink === got.ink.primary ? 'text colour' : "panel's quiet ink"}, on no fill`, { state: s, ink });
      }
      check(!!fetch && fetch.state.underline === 'underline', `${name}: Fetched is underlined, a link to the page it got`, fetch && fetch.state);

      const fill = hc ? 'rgba(0, 0, 0, 0)' : tag === 'light' ? got.ink.fill15 : got.ink.fill17;
      const ink = tag === 'light' ? got.ink.strong : got.ink.read;
      for (const [r, words] of [[declined, 'Declined'], [stopped, 'Stopped'], [ran, 'Stopped'], [left, 'Stopped']]) {
        const s = r && r.state;
        const what = r === left ? 'the command the turn left running' : r === stopped ? 'the command stopped while it ran'
          : r === ran ? 'the command stopped while it ran, in the program\'s own words' : 'the declined command';
        check(!!s && s.text === words && near(s.size, size) && s.figures === 'tabular-nums' && s.weight === '500',
          `${name}: ${what} says "${words}" at the same size, in weight 500`, s);
        check(!!s && s.color === ink && s.bg === fill, `${name}: ${what}'s "${words}" is in the ${tag === 'light' ? 'strong' : 'reading'} ink ${hc ? 'on no fill' : `on ${tag === 'light' ? 15 : 17}% of it`}`,
          { state: s, ink, fill });
        check(!!s && near(parseFloat(s.radius), size) && near(s.pad[1], size / 2) && near(s.pad[3], size / 2) && near(s.pad[0], hc ? 1 : 0) && near(s.pad[2], hc ? 1 : 0),
          `${name}: ${what}'s pill has round ends and its words ${(size / 2).toFixed(1)}px in at either side${hc ? ', 1px over and under them' : ''}`, s && { radius: s.radius, pad: s.pad });
        /* A 1px edge, 1px inside: one screen pixel each where the window is zoomed out. */
        check(!!s && s.ring.style === 'solid' && SP.isEdge(s.ring.width, 1, PX) && s.ring.color === (hc ? got.ink.border : 'rgba(0, 0, 0, 0)') && SP.isEdge(-parseFloat(s.offset), 1, PX),
          `${name}: ${what}'s pill has ${hc ? "an edge of the theme's contrast border" : 'an edge drawn in nothing'}, inside it`, s && { outline: s.outline, offset: s.offset, border: got.ink.border });
        check(!!s && near(s.height, got.ink.words + (hc ? 2 : 0)), `${name}: ${what}'s pill is as high as its words' own box${hc ? ' and 2px more' : ''}`, s && { height: s.height, words: got.ink.words });
      }

      /* What each box shows of the result: nothing for the program's own sentence of such an end, the words as they are
         for any other, as the panel shows them. */
      if (tag === 'dark') {
        check(!!declined && declined.out === '', 'nothing shows under the declined command: its result is the program\'s own sentence for that', declined && declined.out);
        check(!!ran && ran.out === '', 'nor under the command stopped while it ran whose result is the program\'s own sentence for that', ran && ran.out);
        check(!!stopped && stopped.out === STOPPED, 'under the command stopped in other words, its OUT box shows the result as it is', stopped && stopped.out);
        check(!!stopped && !stopped.outFails && stopped.outInk !== got.ink.error, 'in the box\'s own ink, not as a failure\'s in the error ink: the call did not fail', stopped && { fails: stopped.outFails, ink: stopped.outInk, error: got.ink.error });
        /* Plan mode's Entered opens a result in words other than the program's own, and nothing for those. */
        const plans = got.rows.filter((r) => r.tool === 'Plan mode');
        check(plans.length === 2 && plans.every((r) => r.state && r.state.text === 'Entered'), 'two Plan mode rows end in Entered', plans);
        check(plans.length === 2 && plans[0].opens === 'output' && plans[1].opens === '',
          'Entered opens the result where it is in other words than the program\'s own for entering plan mode, and nothing where it is those', plans.map((r) => r.opens));
        await call('for (const g of vscode.window.tabGroups.all) for (const x of g.tabs) if (x.input && x.input.uri && x.input.uri.scheme === "agent-tower-content") await vscode.window.tabGroups.close(x); return true;').catch(() => {});
        await c.f.locator('#log .tool.tl', { hasText: 'Plan mode' }).first().locator(':scope > .tool-head > .tool-state').click().catch(() => {});
        const tab = await until(() => call(`const e = vscode.window.activeTextEditor;
          return e && e.document.uri.scheme === "agent-tower-content" ? { text: e.document.getText() } : null;`), 15000, 200);
        check(!!tab && tab.text === PLAN_OTHER, 'clicked, that Entered opens the result in an editor', tab && { text: tab.text.slice(0, 120) });
        if (tab) await call('await vscode.commands.executeCommand("workbench.action.closeActiveEditor"); return true;').catch(() => {});
      }

      /* Pointed at, Fetched takes the text colour; the window's picture does not follow the pointer inside the page, so this
         is read from the page. */
      if (fetch) {
        const FETCHED = '#log .tool.tl.tool-line > .tool-head > .tool-state.fetched-open';
        await c.f.locator(FETCHED).first().hover();
        await until(() => c.f.evaluate((sel) => document.querySelector(sel).matches(':hover'), FETCHED), 5000, 100);
        const over = await c.f.evaluate((sel) => { const e = document.querySelector(sel); return { over: e.matches(':hover'), color: getComputedStyle(e).color }; }, FETCHED);
        check(over.over && over.color === got.ink.primary, `${name}: pointed at, Fetched is in the text colour`, { over, primary: got.ink.primary });
        await away();
      }

      const opts = { features: ['claude-row-state'], part: common.EDITOR,
        expect: `A Claude Code conversation in ${name}, its log at its top: your message, then eight call rows: "Bash ${ROWS.silent.description}" with "No output" at its right end in small ${hc ? 'dim' : 'grey'} words; "Web fetch ${ROWS.fetch.url}" with "Fetched" at its right end, underlined, in ${hc ? 'the text colour' : 'the same small grey words'}; "Bash ${ROWS.declined.description}" with "Declined" at its right end in a small rounded pill, its words a little bolder than the grey words, ${hc ? 'outlined in the theme\'s border colour and not filled' : 'on a faint fill of their own colour'}, and nothing under its command; "Bash ${ROWS.stopped.description}" with "Stopped" in the same pill and under its command a box beginning "The user doesn't want to proceed with this tool use", in the box's usual text colour, not red; "Bash ${ROWS.ran.description}" and "Bash ${ROWS.left.description}" each with "Stopped" in the same pill and nothing under the command; two "Plan mode" rows each with "Entered" at its right end, the first underlined as a link. The reply after them, "${ROWS.done}", can be below the view, the round jump-to-end button then over the message box. Not: any of those words bigger than the other small words of the rows, nor "Declined" or "Stopped" as plain words without a pill.` };
      /* The eight rows from the log's top: the clicks and hovers above leave the log wherever they moved it. */
      await LP.logAt(c.f, 'top');
      if (tag === 'dark') await shot('claude-row-state-01-dark', opts);
      else if (tag === 'light') await shot('claude-row-state-02-light', opts);
      else if (tag === 'high-contrast') await shot('claude-row-state-03-high-contrast', opts);
      else await shot('claude-row-state-04-high-contrast-light', opts);
    }
  } finally {
    await theme(themeWas === undefined ? null : themeWas).catch(() => {});
    await c.close();
  }
}

module.exports = { run, readRows };
