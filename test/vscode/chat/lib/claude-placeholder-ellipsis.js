// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The placeholders of two boxes on Claude Code's cards cut with an ellipsis when the box is too narrow for them, as the
 * Claude Code panel's new look cuts the placeholder it lays over each box (media/claude-look.css), for
 * test/vscode/chat/run.js on the stand-in claude program, in Dark Modern, Light Modern and Default High Contrast:
 *   the request card   "Tell Claude what to do instead" in the numbered box for other words under the answers
 *                      (helper/stand-in-turns/claude-mcp-wrap.js), on a page 240 pixels wide (the card 208): wider than
 *                      its box, drawn with an ellipsis, in the panel's quiet ink (--cc-quiet resolved on the card); the
 *                      words start 30px and end 9px inside the box, as the panel's do; on a page 332 pixels wide it fits.
 *                      Words typed into the box are not cut with an ellipsis, and the placeholder's ellipsis is back once
 *                      the box is empty again
 *   the question card  "Type your answer…" in the box Other opens (helper/stand-in-turns/claude-ask-count.js), on a page
 *                      220 pixels wide: wider than its box and drawn with an ellipsis, its words 9px inside the box on
 *                      each side
 * The ellipsis is read as the placeholder's computed text-overflow while the box does not have the focus (Chromium cuts a
 * focused input's placeholder without one). Lengths within half a pixel, colours within one of each channel. The theme,
 * the layout and the channel setting are put back as they were.
 */
const common = require('./t3-replies-common');
const { WRAP } = require('../helper/stand-in-turns/claude-mcp-wrap');
const { ASK } = require('../helper/stand-in-turns/claude-ask-count');
const SP = require('./screen-px');

const THEMES = Object.freeze([['dark', 'Default Dark Modern', 'vscode-dark'], ['light', 'Default Light Modern', 'vscode-light'], ['hc', 'Default High Contrast', 'vscode-high-contrast']]);
const DENY_PAGE = 240;
const WIDE_PAGE = 332;
const OTHER_PAGE = 220;
const DENY_WORDS = 'Tell Claude what to do instead';
const OTHER_WORDS = 'Type your answer…';
const TYPED = 'Read the problems of every file in the project and list them by file, then stop.';

/* In the page: the box of `which` ('deny' or 'other') on the open card, its placeholder's look and the room it has. */
function readBox(which) {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 1;
  const cx = cv.getContext('2d', { willReadFrequently: true });
  const rgba = (c) => { cx.clearRect(0, 0, 1, 1); cx.fillStyle = '#000'; cx.fillStyle = c; cx.fillRect(0, 0, 1, 1); const d = cx.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], Math.round(d[3] / 255 * 1000) / 1000]; };
  const card = which === 'deny' ? document.querySelector('.permission:not(.settled)') : document.querySelector('.question.cc-ask:not(.settled)');
  if (!card || !card.getClientRects().length) return null;
  const input = which === 'deny' ? card.querySelector('.perm-deny-row .perm-deny') : card.querySelector('.q-other-row .q-other');
  if (!input || !input.getClientRects().length) return { card: true, input: null };
  const row = which === 'deny' ? input.closest('.perm-deny-row') : input;
  const c = getComputedStyle(input), p = getComputedStyle(input, '::placeholder');
  const b = input.getBoundingClientRect(), r = row.getBoundingClientRect();
  const left = b.left + parseFloat(c.borderLeftWidth) + parseFloat(c.paddingLeft);
  const right = b.right - parseFloat(c.borderRightWidth) - parseFloat(c.paddingRight);
  const measure = document.createElement('canvas').getContext('2d');
  measure.font = `${c.fontStyle} ${c.fontWeight} ${c.fontSize} ${c.fontFamily}`;
  const probe = document.createElement('span');
  probe.style.color = 'var(--cc-quiet)';
  card.appendChild(probe);
  const quiet = rgba(getComputedStyle(probe).color);
  probe.remove();
  return { width: innerWidth, card: card.getBoundingClientRect().width, placeholder: input.placeholder, value: input.value, shown: input.matches(':placeholder-shown'),
    focused: document.activeElement === input, inputCut: c.textOverflow, cut: p.textOverflow, overflow: p.overflow, wrap: p.whiteSpace,
    color: rgba(p.color), quiet, room: right - left, words: measure.measureText(input.placeholder).width,
    inLeft: left - r.left, inRight: r.right - right };
}

/* A length as the screen draws it: within one screen pixel too where the window is zoomed out (screen-px.js). */
let PX = 1;
const near = (a, b, d = 0.5) => SP.near(a, b, PX, d);
const same = (a, b) => !!a && !!b && a.slice(0, 3).every((v, i) => Math.abs(v - b[i]) <= 1) && Math.abs(a[3] - b[3]) <= 0.01;
const r2 = (v) => Math.round(v * 100) / 100;

/* t: { page, call, check, shot, until, sleep, folder, root } */
async function run(t) {
  PX = await SP.screenPx(t.page);
  const { page, call, check, shot, until } = t;
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (id) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', id);
  const c = await common.open(t, 'placeholder-ellipsis');
  if (!c) return;
  const EDITOR = common.EDITOR;
  try {
    /* The chat's group `px` wide, an empty group beside it, until the page is that wide. */
    const width = async (px) => {
      for (let i = 0; i < 3; i++) {
        const area = await page.evaluate(() => { const e = document.querySelector('#workbench\\.parts\\.editor'); return e ? e.getBoundingClientRect().width : 0; });
        await call('await vscode.commands.executeCommand("vscode.setEditorLayout", { orientation: 0, groups: [{ size: arg.a }, { size: arg.b }] }); return true;', { a: px, b: Math.max(200, area - px) });
        const w = await until(async () => { await c.again(); const x = c.f ? await c.f.evaluate(() => innerWidth) : 0; return Math.abs(x - px) <= 1 ? x : null; }, 5000, 200);
        if (w) return w;
      }
      return c.f ? c.f.evaluate(() => innerWidth) : 0;
    };
    const follow = async (id, kind) => {
      await theme(id);
      return until(async () => (await c.f.evaluate((k) => document.body.classList.contains(k), kind)) || null, 15000, 200);
    };
    const box = (which, want, ms = 20000) => until(async () => { const r = await c.f.evaluate(readBox, which); return r && r.input !== null && want(r) ? r : null; }, ms, 150);
    /* Takes the focus off the page's boxes, so that the placeholder is drawn as at rest. */
    const rest = () => c.f.evaluate(() => { if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur(); });

    /* ---------- the request card's box for other words ---------- */
    check(near(await width(DENY_PAGE), DENY_PAGE, 1), `the chat's page is ${DENY_PAGE} pixels wide`, await c.f.evaluate(() => innerWidth));
    await c.send('[turn:claude-mcp-wrap] Read the problems.');
    const asked = await box('deny', (r) => r.placeholder === DENY_WORDS, 30000);
    if (!check(!!asked, `the turn asks to call ${WRAP.tool}, its card with the numbered box for other words`, asked || await c.f.evaluate(() => document.body.innerText.slice(-400)))) return;
    for (const [name, id, kind] of THEMES) {
      if (!check(!!(await follow(id, kind)), `the page follows ${id}`, await c.f.evaluate(() => document.body.className))) continue;
      await rest();
      const x = await box('deny', (r) => !r.focused && r.shown);
      const at = `${name}, the card ${x ? r2(x.card) : '?'}px wide`;
      if (!check(!!x, `${name}: the box for other words is empty, without the focus, its placeholder shown`, x)) continue;
      check(x.words > x.room + 1, `${at}: "${DENY_WORDS}" (${r2(x.words)}px) is wider than its box (${r2(x.room)}px), so the ellipsis is tested`, { words: x.words, room: x.room });
      check(x.inputCut === 'ellipsis' && x.cut === 'ellipsis' && x.overflow === 'hidden' && /^(pre|nowrap)$/.test(x.wrap),
        `${at}: the placeholder is kept on one line and cut with an ellipsis`, { input: x.inputCut, placeholder: x.cut, overflow: x.overflow, wrap: x.wrap });
      check(near(x.inLeft, 30) && near(x.inRight, 9), `${at}: the placeholder's words start 30px and end 9px inside the box, as the panel's do`, { left: r2(x.inLeft), right: r2(x.inRight) });
      check(same(x.color, x.quiet), `${at}: the placeholder in the panel's quiet ink (--cc-quiet, ${x.quiet})`, { color: x.color, quiet: x.quiet });
      if (name === 'dark') {
        await shot('claude-placeholder-ellipsis-01-deny-dark', { features: ['claude-placeholder-ellipsis'], part: EDITOR,
          expect: `A Claude Code chat tab in Dark Modern about ${DENY_PAGE} pixels wide, its request card for getDiagnostics over the message box. Under the answers 1, 2 and 3 a dark box numbered 4 holds the grey placeholder "Tell Claude what to..." cut short and ending in an ellipsis just inside the box's right side. Not: the placeholder cut off part way through a letter with no ellipsis, or running past the box.` });
      } else if (name === 'hc') {
        await shot('claude-placeholder-ellipsis-03-deny-high-contrast', { features: ['claude-placeholder-ellipsis'], part: EDITOR,
          expect: 'The same card in Default High Contrast on a black page: the box numbered 4 has a thin outline and holds the light grey placeholder "Tell Claude what to..." cut short and ending in an ellipsis inside the outline. Not: the placeholder cut off part way through a letter with no ellipsis.' });
      }
    }

    /* Dark Modern again: on a wider page the placeholder fits; words typed in are not cut with an ellipsis. */
    await follow('Default Dark Modern', 'vscode-dark');
    check(near(await width(WIDE_PAGE), WIDE_PAGE, 1), `the chat's page is ${WIDE_PAGE} pixels wide`, await c.f.evaluate(() => innerWidth));
    await rest();
    const wide = await box('deny', (r) => !r.focused && r.shown && r.width >= WIDE_PAGE - 1);
    check(!!wide && wide.words <= wide.room, `on a page ${WIDE_PAGE} pixels wide the placeholder fits its box whole`, wide && { words: wide.words, room: wide.room });
    await width(DENY_PAGE);
    const field = c.f.locator('.permission:not(.settled) .perm-deny-row .perm-deny').first();
    await field.fill(TYPED);
    await rest();
    const typed = await box('deny', (r) => !r.focused && r.value === TYPED);
    check(!!typed && !typed.shown && typed.inputCut !== 'ellipsis', 'words typed into the box are not cut with an ellipsis once it loses the focus; only the placeholder is',
      typed && { shown: typed.shown, cut: typed.inputCut });
    await field.fill('');
    await rest();
    const empty = await box('deny', (r) => !r.focused && r.value === '' && r.shown);
    check(!!empty && empty.inputCut === 'ellipsis' && empty.cut === 'ellipsis', 'emptied again, the box shows its placeholder cut with an ellipsis', empty);
    await c.f.locator('.permission:not(.settled) .perm-actions > button[data-decision]').first().click();
    const allowed = await c.ended(WRAP.done);
    check(!!allowed, 'the turn ends once the call is allowed', allowed && allowed.log.slice(-300));

    /* ---------- the question card's box for an answer of one's own ---------- */
    check(near(await width(OTHER_PAGE), OTHER_PAGE, 1), `the chat's page is ${OTHER_PAGE} pixels wide`, await c.f.evaluate(() => innerWidth));
    await c.send('[turn:claude-ask-count] Ask two questions.');
    const opened = await until(async () => (await c.f.evaluate(() => !!document.querySelector('.question.cc-ask:not(.settled) .q-field:not([hidden]) .q-other-row'))) || null, 30000, 150);
    if (!check(!!opened, `the turn asks "${ASK.questions[0].question}", its card with Other as the last answer`, await c.f.evaluate(() => document.body.innerText.slice(-400)))) return;
    await c.f.locator('.question.cc-ask:not(.settled) .q-field:not([hidden]) .q-other-row .q-other-name').first().click();
    const other = await box('other', (r) => r.placeholder === OTHER_WORDS);
    if (!check(!!other, 'picking Other opens its box for an answer of one\'s own', other || await c.f.evaluate(() => document.body.innerText.slice(-400)))) return;
    for (const [name, id, kind] of THEMES) {
      if (!check(!!(await follow(id, kind)), `the page follows ${id}`, await c.f.evaluate(() => document.body.className))) continue;
      await rest();
      const x = await box('other', (r) => !r.focused && r.shown);
      const at = `${name}, the page ${x ? x.width : '?'}px wide`;
      if (!check(!!x, `${name}: Other's box is empty, without the focus, its placeholder shown`, x)) continue;
      check(x.words > x.room + 1, `${at}: "${OTHER_WORDS}" (${r2(x.words)}px) is wider than its box (${r2(x.room)}px), so the ellipsis is tested`, { words: x.words, room: x.room });
      check(x.inputCut === 'ellipsis' && x.cut === 'ellipsis' && x.overflow === 'hidden' && /^(pre|nowrap)$/.test(x.wrap),
        `${at}: Other's placeholder is kept on one line and cut with an ellipsis`, { input: x.inputCut, placeholder: x.cut, overflow: x.overflow, wrap: x.wrap });
      check(near(x.inLeft, 9) && near(x.inRight, 9), `${at}: its words 9px inside the box on each side, as the panel's are`, { left: r2(x.inLeft), right: r2(x.inRight) });
      if (name === 'light') {
        await shot('claude-placeholder-ellipsis-02-other-light', { features: ['claude-placeholder-ellipsis'], part: EDITOR,
          expect: `A Claude Code chat tab in Light Modern about ${OTHER_PAGE} pixels wide, its question card "${ASK.questions[0].question}" over the message box with Other picked. Under Other's name a box holds the grey placeholder "Type your..." cut short and ending in an ellipsis just inside the box's right side. Not: the placeholder cut off part way through a letter with no ellipsis.` });
      }
    }
    /* Tea answers the first question, which takes the card on to the second; Red answers that and Submit sends both. */
    await follow('Default Dark Modern', 'vscode-dark');
    const pick = async (words) => c.f.locator('.question.cc-ask:not(.settled) .q-field:not([hidden]) label.q-option', { hasText: words }).first().click();
    await pick('Tea');
    const second = await until(async () => (await c.f.evaluate((q) => { const l = document.querySelector('.question.cc-ask:not(.settled) .q-field:not([hidden]) legend'); return !!l && l.textContent === q; }, ASK.questions[1].question)) || null, 20000, 150);
    check(!!second, `picking Tea goes on to "${ASK.questions[1].question}"`, await c.f.evaluate(() => document.body.innerText.slice(-300)));
    await pick('Red');
    await c.f.locator('.question.cc-ask:not(.settled) .perm-actions button.q-submit:not([disabled])').first().click();
    const ended = await c.ended(ASK.done);
    check(!!ended, 'the turn ends once both are answered', ended && ended.log.slice(-300));
    common.drewCleanly(check, ended, 'the placeholders cut with an ellipsis');
  } finally {
    await theme(themeWas || 'Default Dark Modern').catch(() => {});
    await call('await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return true;').catch(() => {});
    await c.close();
  }
}

module.exports = { run, readBox };
