// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The numbers on Claude Code's cards hidden while the focus is where a key types rather than answers, as the Claude
 * Code panel's new look hides them (media/claude-look.css), for test/vscode/chat/run.js on the stand-in claude program,
 * in Dark Modern, Light Modern and Default High Contrast:
 *   the request card   (helper/stand-in-turns/claude-mcp-wrap.js) the 4 before the box for other words is shown, in the
 *                      read ink of the card at .8, while the focus is elsewhere, and hidden while the focus is in the box;
 *                      hidden, it keeps its place and the box's words stay where they were. In Dark Modern also by the
 *                      keys: 4 takes the focus to the box, whose 4 then hides; a 4 typed there is typed into it and
 *                      answers nothing; the focus taken to the message box, the 4 shows again
 *   the question card  (helper/stand-in-turns/claude-other-box.js) every answer's number, Other's too, is shown while the
 *                      focus is elsewhere or on another answer, and hidden while the focus is on Other or in Other's box,
 *                      each number keeping its place. In Dark Modern also by the keys: Down from the first answer to
 *                      Other hides them and picks nothing; a 2 typed in Other's box is typed into it and picks nothing
 * Shown or hidden is read as the number's computed visibility. Lengths within half a pixel, colours within one of each
 * channel. The theme and the channel setting are put back as they were.
 */
const common = require('./t3-replies-common');
const { WRAP } = require('../helper/stand-in-turns/claude-mcp-wrap');
const { ASK } = require('../helper/stand-in-turns/claude-other-box');
const SP = require('./screen-px');
const { pointerAway } = require('./pointer-away');

const THEMES = Object.freeze([['dark', 'Default Dark Modern', 'vscode-dark'], ['light', 'Default Light Modern', 'vscode-light'], ['hc', 'Default High Contrast', 'vscode-high-contrast']]);
const DENY_BOX = '.permission:not(.settled) .perm-deny-row .perm-deny';
const ASK_FIELD = '.question.cc-ask.docked:not(.settled) .q-field:not([hidden])';
const OTHER_BOX = `${ASK_FIELD} .q-other-row .q-other`;
const WORDS = 'Mango';

/* In the page: the numbers of the open card of `which` ('deny' or 'ask'), where each is drawn, whether it is shown, and
   where the focus is. */
function readNumbers(which) {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 1;
  const cx = cv.getContext('2d', { willReadFrequently: true });
  const rgba = (c) => { cx.clearRect(0, 0, 1, 1); cx.fillStyle = '#000'; cx.fillStyle = c; cx.fillRect(0, 0, 1, 1); const d = cx.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], Math.round(d[3] / 255 * 1000) / 1000]; };
  const ink = (card, value) => { const p = document.createElement('span'); p.style.color = value; card.appendChild(p); const v = rgba(getComputedStyle(p).color); p.remove(); return v; };
  const at = (e, from) => { const b = e.getBoundingClientRect(), f = from.getBoundingClientRect(); return { x: b.left - f.left, y: b.top - f.top, w: b.width, h: b.height }; };
  const number = (n, from) => { const s = getComputedStyle(n); return { text: n.textContent, shown: s.visibility, ...at(n, from), color: rgba(s.color), opacity: Number(s.opacity) }; };
  const active = document.activeElement;
  if (which === 'deny') {
    const card = document.querySelector('.permission:not(.settled)');
    const box = card && card.querySelector('.perm-deny-row .perm-deny');
    if (!box || !box.getClientRects().length) return null;
    const row = box.closest('.perm-deny-row');
    const c = getComputedStyle(box);
    const b = box.getBoundingClientRect(), r = row.getBoundingClientRect();
    return { focused: active === box, inInput: active === document.getElementById('input'), value: box.value, name: box.getAttribute('aria-label'),
      numbers: [number(row.querySelector('.perm-key'), row)], words: b.left + parseFloat(c.borderLeftWidth) + parseFloat(c.paddingLeft) - r.left,
      read: ink(card, 'var(--at-ink-read)'), settled: !document.querySelector('.permission:not(.settled)') };
  }
  const card = document.querySelector('.question.cc-ask.docked:not(.settled)');
  const field = card && [...card.querySelectorAll('.q-field')].find((f) => !f.hidden);
  if (!field) return null;
  const answers = [...field.children].filter((c) => c.classList.contains('q-option'));
  const other = answers.find((a) => a.classList.contains('q-other-row'));
  const picks = answers.map((a) => a.querySelector('input[type="radio"], input[type="checkbox"]'));
  const box = other ? other.querySelector('.q-other') : null;
  return { focus: active === box ? 'box' : picks.indexOf(active), picked: picks.map((p) => !!p && p.checked), value: box ? box.value : null,
    boxShown: !!box && box.getClientRects().length > 0, name: box ? box.getAttribute('aria-label') : null,
    numbers: answers.map((a) => number(a.querySelector(':scope > .q-num'), field)),
    words: answers.map((a) => at(a.querySelector(':scope > span:not(.q-num):not(.q-hint)') || a.querySelector('.q-other-name'), field).x),
    quiet: ink(card, 'var(--at-ink-quiet, var(--muted))') };
}

/* A length as the screen draws it: within one screen pixel too where the window is zoomed out (screen-px.js). */
let PX = 1;
const near = (a, b, d = 0.5) => SP.near(a, b, PX, d);
const same = (a, b) => !!a && !!b && a.slice(0, 3).every((v, i) => Math.abs(v - b[i]) <= 1) && Math.abs(a[3] - b[3]) <= 0.01;
/* Whether the numbers of `x` are where those of `was` are, and their words too. */
const kept = (x, was) => x.numbers.length === was.numbers.length && x.numbers.every((n, i) => near(n.x, was.numbers[i].x) && near(n.y, was.numbers[i].y) && near(n.w, was.numbers[i].w))
  && [].concat(x.words).every((w, i) => near(w, [].concat(was.words)[i]));
const place = (x) => x && { numbers: x.numbers.map((n) => ({ text: n.text, shown: n.shown, x: n.x, y: n.y, w: n.w })), words: x.words };

/* t: { page, call, check, shot, until, folder, root } */
async function run(t) {
  PX = await SP.screenPx(t.page);
  const { page, call, check, shot, until } = t;
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (id) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', id);
  const c = await common.open(t, 'focus-hides-number');
  if (!c) return;
  const EDITOR = common.EDITOR;
  try {
    const follow = async (id, kind) => {
      await theme(id);
      return until(async () => (await c.f.evaluate((k) => document.body.classList.contains(k), kind)) || null, 15000, 200);
    };
    const read = (which, want, ms = 20000) => until(async () => { const r = await c.f.evaluate(readNumbers, which); return r && want(r) ? r : null; }, ms, 150);
    const shownAll = (x) => x.numbers.every((n) => n.shown === 'visible');
    const hiddenAll = (x) => x.numbers.every((n) => n.shown === 'hidden');
    /* Takes the focus off the page's controls. */
    const rest = () => c.f.evaluate(() => { if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur(); });

    /* ---------- the request card's box for other words ---------- */
    await pointerAway(page, c.f, until);
    await c.send('[turn:claude-mcp-wrap] Read the problems.');
    const asked = await read('deny', () => true, 30000);
    if (!check(!!asked, `the turn asks to call ${WRAP.tool}, its card with the numbered box for other words`, asked || await c.f.evaluate(() => document.body.innerText.slice(-400)))) return;
    const field = c.f.locator(DENY_BOX).first();
    for (const [name, id, kind] of THEMES) {
      if (!check(!!(await follow(id, kind)), `the page follows ${id}`, await c.f.evaluate(() => document.body.className))) continue;
      await rest();
      const away = await read('deny', (r) => !r.focused);
      if (!check(!!away, `${name}: the box for other words is without the focus`, away)) continue;
      const key = away.numbers[0];
      check(key.text === '4' && key.shown === 'visible' && same(key.color, away.read) && near(key.opacity, 0.8, 0.01),
        `${name}: with the focus elsewhere, the 4 before the box shows, in the card's read ink at .8`, { key, read: away.read });
      await field.focus();
      const into = await read('deny', (r) => r.focused);
      if (!check(!!into, `${name}: the focus is in the box`, into)) continue;
      check(hiddenAll(into), `${name}: with the focus in the box, its 4 is hidden`, into.numbers);
      check(kept(into, away), `${name}: hidden, the 4 keeps its place and the box's words stay where they were`, { focused: place(into), away: place(away) });
      check(into.name === 'Tell Claude what to do instead. Enter denies the request with these words.', `${name}: the box keeps its own name for a screen reader`, into.name);
      if (name === 'dark') {
        await shot('claude-focus-hides-number-01-deny-dark', { features: ['claude-focus-hides-number'], part: EDITOR,
          expect: `A Claude Code chat tab in Dark Modern, its request card for getDiagnostics over the message box: the answers 1, 2 and 3, and under them the box for other words with the focus in it, ringed in blue, empty, showing the grey placeholder "Tell Claude what to do instead" (or the start of it). The left end of the box before the placeholder is empty: no 4 there, and the placeholder starts as far in as the answers' words do. Not: a 4 at the left of the box, or the placeholder moved to the box's left edge.` });
        /* The keys: 4 takes the focus to the box, a 4 typed there is typed, and the focus taken to the message box. */
        await rest();
        await read('deny', (r) => !r.focused && shownAll(r));
        await page.keyboard.press('4');
        const keyed = await read('deny', (r) => r.focused);
        check(!!keyed && hiddenAll(keyed) && keyed.value === '', '4 with the focus on no control takes it to the empty box, whose 4 then hides', keyed);
        await page.keyboard.press('4');
        const typed = await read('deny', (r) => r.value === '4');
        check(!!typed && typed.focused && !typed.settled && hiddenAll(typed), 'a 4 typed in the box goes into it and answers nothing, the 4 before it still hidden', typed);
        await field.fill('');
        /* Esc in the box declines the request (claude-deny-box-lit.js), so the focus goes to the message box by itself. */
        await c.f.locator('#input').focus();
        const left = await read('deny', (r) => !r.focused && r.inInput);
        check(!!left && shownAll(left) && kept(left, away), 'the focus gone from the box to the message box, the 4 shows again where it was', left && { ...place(left), inInput: left.inInput });
      } else if (name === 'hc') {
        await shot('claude-focus-hides-number-03-deny-high-contrast', { features: ['claude-focus-hides-number'], part: EDITOR,
          expect: 'The same request card in Default High Contrast on a black page, the focus in the box for other words, which has the focus ring of the theme: before its placeholder the box is empty, no 4. The answers 1, 2 and 3 above it keep their numbers. Not: a 4 at the left of the box.' });
      }
      await rest();
      const back = await read('deny', (r) => !r.focused);
      check(!!back && shownAll(back) && kept(back, away), `${name}: the focus gone, the 4 shows again where it was`, place(back));
    }
    await follow('Default Dark Modern', 'vscode-dark');
    await c.f.locator('.permission:not(.settled) .perm-actions > button[data-decision]').first().click();
    const allowed = await c.ended(WRAP.done);
    check(!!allowed, 'the turn ends once the call is allowed', allowed && allowed.log.slice(-300));

    /* ---------- the question card's answers and Other ---------- */
    await c.send('[turn:claude-other-box] Ask one question.');
    const opened = await read('ask', (r) => r.numbers.length === ASK.questions[0].options.length + 1, 30000);
    if (!check(!!opened, `the turn asks "${ASK.questions[0].question}", its answers numbered and Other the last`, opened || await c.f.evaluate(() => document.body.innerText.slice(-400)))) return;
    const pick = (i) => c.f.locator(`${ASK_FIELD} > .q-option`).nth(i).locator('input[type="radio"]').first();
    const last = opened.numbers.length - 1;
    for (const [name, id, kind] of THEMES) {
      if (!check(!!(await follow(id, kind)), `the page follows ${id}`, await c.f.evaluate(() => document.body.className))) continue;
      await rest();
      const away = await read('ask', (r) => r.focus === -1);
      if (!check(!!away, `${name}: the focus on none of the answers`, away)) continue;
      check(shownAll(away) && away.numbers.map((n) => n.text).join(' ') === '1 2 3' && away.numbers.every((n) => same(n.color, away.quiet)),
        `${name}: with the focus elsewhere, the numbers 1, 2 and 3 show, in the quiet ink`, { numbers: away.numbers, quiet: away.quiet });
      await pick(0).focus();
      const first = await read('ask', (r) => r.focus === 0);
      check(!!first && shownAll(first) && kept(first, away), `${name}: with the focus on the first answer, every number shows`, place(first));
      if (name === 'dark') {
        await page.keyboard.press('ArrowDown');
        await page.keyboard.press('ArrowDown');
      } else await pick(last).focus();
      const onOther = await read('ask', (r) => r.focus === last);
      if (check(!!onOther, `${name}: the focus is on Other${name === 'dark' ? ', by Down twice from the first answer' : ''}`, onOther)) {
        check(hiddenAll(onOther), `${name}: with the focus on Other, none of the answers shows its number`, onOther.numbers);
        check(kept(onOther, away), `${name}: hidden, the numbers keep their places and the answers' words stay where they were`, { onOther: place(onOther), away: place(away) });
        if (name === 'dark') check(onOther.picked.every((p) => !p), 'Down to Other picks nothing', onOther.picked);
      }
      if (!away.picked[last]) await c.f.locator(`${ASK_FIELD} .q-other-row .q-other-name`).first().click();
      else await c.f.locator(OTHER_BOX).first().focus();
      const inBox = await read('ask', (r) => r.focus === 'box' && r.boxShown);
      if (!check(!!inBox, `${name}: Other is picked and the focus is in its box`, inBox)) continue;
      check(hiddenAll(inBox), `${name}: with the focus in Other's box, none of the answers shows its number`, inBox.numbers);
      check(inBox.numbers.every((n, i) => near(n.x, away.numbers[i].x) && near(n.w, away.numbers[i].w)), `${name}: and each number keeps its place across the row`, place(inBox));
      check(typeof inBox.name === 'string' && !!inBox.name.trim() && !/^\d+$/.test(inBox.name.trim()), `${name}: Other's box keeps a name of its own for a screen reader`, inBox.name);
      if (name === 'dark') {
        await page.keyboard.press('2');
        const typed = await read('ask', (r) => r.value === '2');
        check(!!typed && typed.focus === 'box' && typed.picked[last] && !typed.picked[1] && hiddenAll(typed), 'a 2 typed in Other\'s box goes into it and picks nothing else, the numbers still hidden', typed);
        await c.f.fill(OTHER_BOX, '');
      } else if (name === 'light') {
        await shot('claude-focus-hides-number-02-ask-light', { features: ['claude-focus-hides-number'], part: EDITOR,
          expect: `A Claude Code chat tab in Light Modern, the question card "${ASK.questions[0].question}" over the message box: the answers Apple (A crisp one) and Banana (A soft one), and Other picked, its box under it ringed in blue with the focus in it, showing the grey placeholder "Type your answer…". No number shows at the left of any answer: the space before each round button is empty, and the buttons and names are where they are with numbers. Not: 1, 2 or 3 before the answers.` });
      }
      await rest();
      const back = await read('ask', (r) => r.focus === -1);
      check(!!back && shownAll(back) && kept(back, away), `${name}: the focus gone, the numbers show again where they were`, place(back));
    }

    /* The words written in Other's box are the answer the turn gets. */
    await follow('Default Dark Modern', 'vscode-dark');
    await c.f.fill(OTHER_BOX, WORDS);
    await read('ask', (r) => r.value === WORDS);
    await c.f.locator('.question.cc-ask.docked:not(.settled) .perm-actions button.q-submit').first().click();
    const ended = await c.ended(`${ASK.done} ${WORDS}`);
    check(!!ended, `submitting sends "${WORDS}" as the answer and the turn ends`, ended && ended.log.slice(-300));
    common.drewCleanly(check, ended, 'the numbers hidden with the focus');
  } finally {
    await theme(themeWas || 'Default Dark Modern').catch(() => {});
    await c.close();
  }
}

module.exports = { run, readNumbers };
