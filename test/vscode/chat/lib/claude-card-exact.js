// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Claude Code request card standing exactly 6px over the message box, an MCP tool's grant named "this tool", and a
 * folded question card's fold button at the end of its row, as in the Claude Code panel's new look, for
 * test/vscode/chat/run.js on the stand-in claude program (lib/t2-cards.js, helper/stand-in-turns/claude-card-exact.js).
 *
 * The turn asks to call an MCP tool, suggesting a rule for the whole tool. Its card's second answer reads "Yes, allow
 * this tool for this project (just you)": no name in bold, "this tool" a span in the answer's own weight whose tooltip
 * is the rule. In Dark 2026 and Light 2026 the card's bottom is 6px over the box's top within a twentieth of a pixel
 * (open, with two lines typed in the message box, and folded to its title), whatever fraction of a pixel the bar under
 * the log is high: the card takes up the part of the bar's height beyond the whole pixels of the log's padding.
 * Allowed, the turn asks one question and then two on one card; each card open has its cancel button at the end of its
 * row, and when the card is folded its fold button stands where that button stood, within half a pixel, with no cancel
 * button. Cancelled from its ×, the turn ends with its reply, the page logging no error. The theme is put back as it
 * was.
 */
const C = require('./t2-cards');

const MESSAGE = '[turn:claude-card-exact] Add the rent to the ledger.';
const THEMES = [['Dark 2026', 'dark'], ['Light 2026', 'light']];
const GAP = 6;
/* The card's place is worked out to the browser's own fraction of a pixel, so it is held closer than the half pixel the
   other lengths are. */
const EXACT = 0.05;
const NEAR = 0.5;
const within = (a, b, d) => typeof a === 'number' && typeof b === 'number' && Math.abs(a - b) <= d;

/* The page's theme; the waiting request card ({ folded, bottom, rest, words, bold, tool }) or null, with the message
   box's top and the bar's height, its whole pixels and the log's bottom padding; and the docked question card
   ({ folded, headers, right, fold, close }) or null, `right` the right edge of its padding box, `fold` and `close` the
   right edges of its buttons, null for one not shown. */
function readExact() {
  const r3 = (n) => Math.round(n * 1000) / 1000;
  const shown = (e) => !!e && !e.hidden && e.getClientRects().length > 0;
  const b = document.body.classList;
  const out = { theme: b.contains('vscode-high-contrast-light') ? 'high-contrast-light' : b.contains('vscode-high-contrast') ? 'high-contrast' : b.contains('vscode-light') ? 'light' : 'dark',
    card: null, question: null };
  const bar = document.getElementById('bottom');
  const log = document.getElementById('log');
  out.boxTop = r3(document.getElementById('composer').getBoundingClientRect().top);
  out.bar = { height: r3(bar.getBoundingClientRect().height), whole: bar.offsetHeight, pad: log.style.paddingBottom };
  const card = [...document.querySelectorAll('#log > .permission:not(.settled)')].find(shown);
  if (card) {
    const c = card.getBoundingClientRect();
    const second = card.querySelector('button[data-decision="allowSession"]');
    const words = second && second.querySelector('.perm-words');
    const tool = words ? [...words.querySelectorAll('span')].find((s) => s.textContent === 'this tool') : null;
    out.card = { folded: card.classList.contains('folded'), bottom: r3(c.bottom), rest: getComputedStyle(card).getPropertyValue('--cc-bar-rest').trim(),
      words: words ? words.textContent : '', bold: words ? [...words.querySelectorAll('b')].map((x) => x.textContent) : [],
      weight: second ? getComputedStyle(second).fontWeight : '',
      tool: tool ? { title: tool.title, weight: getComputedStyle(tool).fontWeight } : null };
  }
  const q = document.querySelector('.question.cc-ask.docked');
  if (q) {
    const qs = getComputedStyle(q);
    const right = (e) => (shown(e) ? r3(e.getBoundingClientRect().right) : null);
    out.question = { folded: q.classList.contains('q-folded'), headers: [...q.querySelectorAll('.q-card-head .q-tab')].filter(shown).length,
      right: r3(q.getBoundingClientRect().right - parseFloat(qs.borderRightWidth) - parseFloat(qs.paddingRight)),
      fold: right(q.querySelector('.q-card-fold')), close: right(q.querySelector('.q-card-close')) };
  }
  return out;
}

/* t: { page, call, check, shot, until, frameWith, folder, root } */
async function run(t) {
  const { call, check, shot, until } = t;
  const { EXACT: TURN } = C.turnOf('claude-card-exact');
  const themeWas = await call('return vscode.workspace.getConfiguration("workbench").inspect("colorTheme").globalValue;');
  const setTheme = (id) => call('await vscode.workspace.getConfiguration("workbench").update("colorTheme", arg === null ? undefined : arg, vscode.ConfigurationTarget.Global); return true;',
    id === undefined ? null : id);
  const conv = await C.open(t, { channel: 'Stand-in card exact' });
  if (!conv) return;
  const { f } = conv;
  const read = () => f.evaluate(readExact);
  const once = async (test, ms = 20000) => (await until(async () => { const x = await read(); return test(x) ? x : null; }, ms, 100)) || read();
  /* The card's bottom 6px over the box's top, to the browser's fraction of a pixel. */
  const stands = (x) => !!x.card && within(x.boxTop - x.card.bottom, GAP, EXACT);
  const gapOf = (x) => ({ gap: x.card && Math.round((x.boxTop - x.card.bottom) * 1000) / 1000, bar: x.bar, rest: x.card && x.card.rest });
  /* The bar's height and the whole pixels it is laid out at, put in the check's text so that the log shows the
     fraction. */
  const barSaid = (x) => `the bar ${x.bar.height}px, laid out at ${x.bar.whole}px`;
  let changedTheme = false;
  try {
    await C.send(f, MESSAGE);

    // CX1. The MCP tool's card: its second answer names the whole tool "this tool", the rule its tooltip.
    const first = await once((x) => !!x.card && !x.card.folded, 30000);
    if (!check(!!first.card, 'the MCP tool\'s call asks for permission with its card, open', first)) return;
    const c1 = first.card;
    check(c1.words === 'Yes, allow this tool for this project (just you)' && !c1.bold.length,
      'the second answer reads "Yes, allow this tool for this project (just you)", no name in bold', { words: c1.words, bold: c1.bold });
    check(!!c1.tool && c1.tool.title === TURN.tool && c1.tool.weight === c1.weight,
      '"this tool" has the rule for its tooltip and the answer\'s own weight', { tool: c1.tool, weight: c1.weight });

    // CX2. In each theme the card stands exactly 6px over the box: open, with two lines in the message box, and folded.
    for (const [themeName, tag] of THEMES) {
      changedTheme = true;
      await setTheme(themeName);
      const x = await once((v) => v.theme === tag && !!v.card && !v.card.folded && stands(v));
      check(x.theme === tag && stands(x), `${themeName}: open, the card's bottom 6px over the message box's top (${barSaid(x)})`, gapOf(x));
      if (tag === 'dark') {
        await shot('claude-card-exact-01-mcp-dark', { features: ['claude-card-exact'], part: C.EDITOR,
          expect: 'A Claude Code chat tab in Dark 2026 with the request card "Allow MCP tool add_entry from ledger?" right above the message box, a thin strip of the dark page between them. Answer 2 reads "Yes, allow this tool for this project (just you)": "this tool" in the same weight as "Yes, allow" around it, "this project (just you)" underlined with dots. Not: the name mcp__ledger__add_entry anywhere in answer 2, a word of answer 2 in bold.' });
      }
    }
    await f.fill('#input', 'First line of a draft\nSecond line of a draft');
    const two = await once((v) => !!v.card && v.bar.height > first.bar.height + 1 && stands(v));
    check(two.bar.height > first.bar.height + 1 && stands(two), `with two lines in the message box, the card still stands 6px over its top (${barSaid(two)})`, { before: gapOf(first), after: gapOf(two) });
    await f.fill('#input', '');
    await C.tap(f, '#log > .permission:not(.settled) .perm-fold');
    const folded = await once((v) => !!v.card && v.card.folded && stands(v));
    check(!!folded.card && folded.card.folded && stands(folded), 'folded to its title, the card stands 6px over the box', gapOf(folded));
    await C.tap(f, '#log > .permission:not(.settled) .perm-fold');
    await once((v) => !!v.card && !v.card.folded);
    await C.tap(f, '#log > .permission:not(.settled) button[data-decision="allowOnce"]');

    // CX3. One question: open, its cancel button ends the row; folded, the fold button stands there instead.
    const one = await once((x) => !x.card && !!x.question && x.question.headers === 1 && !x.question.folded && x.question.close !== null, 30000);
    if (!check(!!one.question, 'allowed, the turn asks one question on a card, open with its cancel button', one)) return;
    await C.tap(f, '.question.cc-ask.docked .q-card-fold');
    const one2 = await once((x) => !!x.question && x.question.folded);
    check(!!one2.question && one2.question.close === null && within(one2.question.fold, one.question.close, NEAR),
      'folded, the fold button stands at the row\'s end where the cancel button stood, and there is no cancel button', { open: one.question, folded: one2.question });
    await shot('claude-card-exact-02-folded-one-light', { features: ['claude-card-exact'], part: C.EDITOR,
      expect: 'The same tab in Light 2026: right above the message box the question\'s card folded to one thin row, a small blue dot and "Ledger" at its left, then "Waiting for your answer…" in grey and an upward arrow right at the row\'s end, a few pixels in from the card\'s right edge. Not: a × at the row\'s end, an empty room as wide as a button between the arrow and the card\'s right edge.' });
    await C.tap(f, '.question.cc-ask.docked .q-card-fold');
    await once((x) => !!x.question && !x.question.folded);
    await f.locator('.question.cc-ask.docked .q-field:not([hidden]) label.q-option', { hasText: TURN.one[0].options[0].label }).first().click();
    await C.tap(f, '.question.cc-ask.docked .q-submit');

    // CX4. Two questions on one card: the same, open and folded.
    const pair = await once((x) => !!x.question && x.question.headers === 2 && !x.question.folded && x.question.close !== null, 30000);
    if (!check(!!pair.question, 'answered, the turn asks two questions on one card, open with its cancel button', pair)) return;
    await C.tap(f, '.question.cc-ask.docked .q-card-fold');
    const pair2 = await once((x) => !!x.question && x.question.folded && x.question.headers === 2);
    check(!!pair2.question && pair2.question.close === null && within(pair2.question.fold, pair.question.close, NEAR),
      'folded, the card of two questions has its fold button where the cancel button stood', { open: pair.question, folded: pair2.question });

    // CX5. Opened and cancelled from its ×: the turn ends with its reply, the page logging no error.
    await C.tap(f, '.question.cc-ask.docked .q-card-fold');
    await once((x) => !!x.question && !x.question.folded);
    await C.tap(f, '.question.cc-ask.docked .q-card-close');
    const ended = await until(async () => { const r = await f.evaluate(C.readCards); return r.status === 'idle' && r.log.includes(TURN.done) ? r : null; }, 30000, 300);
    check(!!ended && !ended.broken.length && !C.BROKEN.test(ended.log) && !ended.errors.length, 'cancelled, the turn ends with its reply, the page logging no error',
      ended && { broken: ended.broken, errors: ended.errors });
  } finally {
    if (changedTheme) await setTheme(themeWas).catch(() => {});
    await t.page.mouse.move(5, 5).catch(() => {});
    await conv.close();
  }
}

module.exports = { run, readExact };
