// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Claude Code question's card folded to its row of headers, as the Claude Code panel's new look folds it, for
 * test/vscode/chat/run.js on the stand-in claude program (lib/t2-cards.js, helper/stand-in-turns/claude-folded-ask.js).
 *
 * The turn asks one question under the header "Rates". Its card, open, keeps 10px above and below; the question fits,
 * so its header is cut to nothing and the row of the fold and cancel buttons stands 8px in from the card's top right
 * corner, the header in the card's quiet ink. Folded with its fold button, in Dark
 * 2026, Light 2026, Default High Contrast and Default High Contrast Light, the card keeps 4px above and below and the
 * row is the header's own height, so the card is its two borders, 4px, the header's height (28.4px) and 4px high, the
 * header at the row's top and nothing of the card under it; the header is in the strong ink, which is the panel's
 * formula for it from the theme's text colour. Opened again the card's spacing and the header's quiet ink come back.
 * Answered, the turn asks two questions on one card, open with its row of headers 1px over and 3px under them, which
 * folded is the same height with both headers in its row;
 * folded, "Waiting for your answer…" follows the headers at 12px in the quiet ink and the expand button ends the row, with no
 * × until it is opened again; opened and cancelled from its × the turn ends. Colours are compared as the page resolves them, lengths within half a pixel. The
 * theme is put back as it was.
 */
const C = require('./t2-cards');

const MESSAGE = '[turn:claude-folded-ask] Ask about the rates.';
const THEMES = [['Dark 2026', 'dark'], ['Light 2026', 'light'], ['Default High Contrast', 'high-contrast'], ['Default High Contrast Light', 'high-contrast-light']];
const NEAR = 0.5;
const near = (a, b) => typeof a === 'number' && typeof b === 'number' && Math.abs(a - b) <= NEAR;

/* The page's theme and the docked question card, if there is one ({ folded, card, border, padTop, padBottom, head,
   tabs, below, strong, panelStrong, quiet }): `strong` and `quiet` the page's strong and quiet inks as the card
   resolves them, `panelStrong` the Claude Code panel's new look's strong ink from the theme's text colour, `below` how
   many of the card's parts other than its row of headers are shown. */
function readAsk() {
  const r2 = (n) => Math.round(n * 100) / 100;
  const box = (e) => { if (!e) return null; const b = e.getBoundingClientRect(); return { left: r2(b.left), right: r2(b.right), top: r2(b.top), bottom: r2(b.bottom), width: r2(b.width), height: r2(b.height) }; };
  const shown = (e) => !!e && !e.hidden && e.getClientRects().length > 0;
  const colour = (value, inside) => { const p = document.createElement('span'); p.style.color = value; inside.append(p); const c = getComputedStyle(p).color; p.remove(); return c; };
  const b = document.body.classList;
  const theme = b.contains('vscode-high-contrast-light') ? 'high-contrast-light' : b.contains('vscode-high-contrast') ? 'high-contrast' : b.contains('vscode-light') ? 'light' : 'dark';
  /* The panel's strong ink: from its main text colour, itself from the theme's, in a dark and a light theme; the text
     colour in a high contrast one. */
  const PANEL = {
    dark: 'oklab(from oklab(from var(--vscode-foreground) max(l, clamp(0, (l - .45) * 1000, .79)) a b) max(l, min(l + .13, .95)) a b)',
    light: 'oklab(from oklab(from var(--vscode-foreground) min(l, max(.5, (l - .73) * 1000)) a b) min(l, max(l - .08, .17)) a b)',
    'high-contrast': 'var(--vscode-foreground)', 'high-contrast-light': 'var(--vscode-foreground)' };
  const out = { theme, question: null };
  const q = document.querySelector('.question.cc-ask.docked');
  if (!q) return out;
  const cs = getComputedStyle(q);
  const head = q.querySelector('.q-card-head');
  const hs = getComputedStyle(head);
  out.question = { folded: q.classList.contains('q-folded'), cut: q.dataset.oneHead === 'cut', card: box(q), border: parseFloat(cs.borderTopWidth), borderBottom: parseFloat(cs.borderBottomWidth),
    padTop: parseFloat(cs.paddingTop), padBottom: parseFloat(cs.paddingBottom), padLeft: parseFloat(cs.paddingLeft),
    head: { ...box(head), position: hs.position, marginTop: parseFloat(hs.marginTop), marginBottom: parseFloat(hs.marginBottom), marginRight: parseFloat(hs.marginRight),
      padTop: parseFloat(hs.paddingTop), padBottom: parseFloat(hs.paddingBottom) },
    tabs: [...head.querySelectorAll('.q-tab')].filter(shown).map((t) => ({ ...box(t), words: t.textContent.trim(), one: t.classList.contains('q-tab-one'),
      color: getComputedStyle(t).color, weight: getComputedStyle(t).fontWeight })),
    below: [...q.children].filter((c) => c !== head && shown(c)).length,
    strong: colour('var(--at-ink-strong)', q), panelStrong: colour(PANEL[theme], q), quiet: colour('var(--at-ink-quiet)', q) };
  /* The words after the headers while folded, the cancel button and the fold button. */
  const wait = q.querySelector('.q-card-wait');
  const ws = wait ? getComputedStyle(wait) : null;
  out.question.wait = wait ? { shown: shown(wait), words: getComputedStyle(wait, '::after').content, size: parseFloat(ws.fontSize), color: ws.color,
    quiet: colour('var(--cc-quiet)', q), spoken: wait.getAttribute('aria-hidden') !== 'true' } : null;
  out.question.close = shown(q.querySelector('.q-card-close'));
  out.question.fold = box(q.querySelector('.q-card-fold'));
  return out;
}

/* Whether two resolved colours are the same: the same function and colour space, and each number within a rounding
   step (a channel of rgb() in 0 to 255, any other number in 0 to 1). */
function sameColour(a, b) {
  const parts = (c) => { const m = /^(\w+)\((.*)\)$/.exec(String(c || '').trim()); return m ? { fn: m[1], t: m[2].split(/[\s,/]+/).filter(Boolean) } : null; };
  const x = parts(a), y = parts(b);
  if (!x || !y || x.fn !== y.fn || x.t.length !== y.t.length) return false;
  const step = x.fn.startsWith('rgb') ? 1 : 0.002;
  return x.t.every((v, i) => (Number.isNaN(Number(v)) || Number.isNaN(Number(y.t[i])) ? v === y.t[i] : Math.abs(Number(v) - Number(y.t[i])) <= step));
}

/* t: { page, call, check, shot, until, sleep, frameWith, folder, root } */
async function run(t) {
  const { call, check, shot, until } = t;
  const { ASK } = C.turnOf('claude-folded-ask');
  const themeWas = await call('return vscode.workspace.getConfiguration("workbench").inspect("colorTheme").globalValue;');
  const setTheme = (id) => call('await vscode.workspace.getConfiguration("workbench").update("colorTheme", arg === null ? undefined : arg, vscode.ConfigurationTarget.Global); return true;',
    id === undefined ? null : id);
  const conv = await C.open(t, { channel: 'Stand-in folded ask' });
  if (!conv) return;
  const { f } = conv;
  const read = () => f.evaluate(readAsk);
  /* Waits until the page's state passes `test`, and gives it; the last state read when it does not within `ms`. */
  const once = async (test, ms = 20000) => (await until(async () => { const x = await read(); return test(x) ? x : null; }, ms, 100)) || read();
  /* Folded as the panel folds it: 4px above and below, the row of headers with nothing over or under it and as high as
     its headers, at the card's top padding; the card its borders, 4px, a header's height and 4px high, nothing of it
     under the row. */
  const foldedCard = (q, headers) => !!q && q.folded && q.padTop === 4 && q.padBottom === 4 && q.head.marginTop === 0 && q.head.marginBottom === 0
    && q.head.padTop === 0 && q.head.padBottom === 0 && q.tabs.length === headers && q.tabs.every((x) => near(x.height, 28.4) && near(x.top, q.head.top))
    && near(q.head.height, q.tabs[0].height) && near(q.head.top, q.card.top + q.border + 4)
    && near(q.card.height, q.border + 4 + q.tabs[0].height + 4 + q.borderBottom) && near(q.card.height, 38.4) && q.below === 0;
  /* Open: 10px above and below; the row 1px over and 3px under its headers, 4px of it over the card's top padding, or,
     for one question that fits (`cut`), the row laid over the card's top 8px in from its edge with nothing around it. */
  const openCard = (q, cut = false) => !!q && !q.folded && q.padTop === 10 && q.padBottom === 10 && q.below > 0 && q.cut === cut
    && (cut ? q.head.position === 'absolute' && q.head.marginTop === 0 && q.head.padTop === 0 && q.head.padBottom === 0 && near(q.head.top, q.card.top + q.border + 8)
      : q.head.marginTop === -4 && q.head.padTop === 1 && q.head.padBottom === 3);
  let changedTheme = false;
  try {
    await C.send(f, MESSAGE);

    // FA1. The question's card, open: the card's and the row's spacing as before, its one header quiet.
    const asked = await once((x) => !!x.question && x.question.tabs.length === 1, 30000);
    const q1 = asked.question;
    if (!check(!!q1 && !q1.folded && q1.tabs[0].one && q1.tabs[0].words === ASK.one[0].header, 'the question comes as a card above the message box, open, headed by "Rates" alone', asked)) return;
    check(openCard(q1, true), 'open, the card keeps 10px above and below, "Rates" cut and the row of its buttons 8px in from the card\'s top right corner', q1);
    check(sameColour(q1.tabs[0].color, q1.quiet) && !sameColour(q1.tabs[0].color, q1.strong) && q1.tabs[0].weight === '600', 'open, "Rates" is in the card\'s quiet ink, in bold', q1 && { tab: q1.tabs[0], quiet: q1.quiet, strong: q1.strong });

    // FA2. Folded with its fold button: 4px above and below the header, which is in the strong ink, in each theme.
    await C.tap(f, '.question.cc-ask.docked .q-card-fold');
    for (const [themeName, tag] of THEMES) {
      changedTheme = true;
      await setTheme(themeName);
      const x = await once((v) => v.theme === tag && !!v.question && v.question.folded);
      const q = x.question;
      check(foldedCard(q, 1), `${themeName}: folded, the card keeps 4px above and below "Rates", its row as high as the header with nothing over or under it, the card 38.4px high`, q);
      check(!!q && sameColour(q.tabs[0].color, q.strong) && sameColour(q.strong, q.panelStrong) && (tag.startsWith('high-contrast') || !sameColour(q.tabs[0].color, q.quiet)),
        `${themeName}: folded, "Rates" is in the strong ink, the panel's from the theme's text colour`, q && { tab: q.tabs[0].color, strong: q.strong, panel: q.panelStrong, quiet: q.quiet });
      check(!!q && !!q.wait && q.wait.shown && /Waiting for your answer\u2026/.test(q.wait.words) && near(q.wait.size, 12) && sameColour(q.wait.color, q.wait.quiet) && !q.wait.spoken
        && !q.close && !!q.fold && near(q.fold.right, q.head.right),
        `${themeName}: folded, "Waiting for your answer\u2026" follows "Rates" at 12px in the quiet ink, unspoken, with no \u00d7, the expand button ending the row`, q && { wait: q.wait, close: q.close, fold: q.fold, head: q.head });
      const look = { features: ['claude-folded-ask'], part: C.EDITOR };
      const tail = 'Not: a \u00d7 button, the question or its answers under the row, a gap above "Rates" larger than the one under it, "Rates" in the grey of the expand button.';
      if (tag === 'dark') {
        await shot('claude-folded-ask-01-dark', { ...look,
          expect: `A Claude Code chat tab in Dark 2026. Right above the message box the question's card folded to one thin row: a small blue dot, then "Rates" in bold in a bright, near white ink, then at the right "Waiting for your answer\u2026" in small grey words and the grey expand arrow ending the row, with as little room above the word as below it. ${tail}` });
      } else if (tag === 'light') {
        await shot('claude-folded-ask-02-light', { ...look,
          expect: `The same tab in Light 2026: the folded card one thin row, "Rates" in bold in a near black ink, darker than the small grey "Waiting for your answer\u2026" and the grey expand arrow at the right, with as little room above it as below it. ${tail}` });
      } else if (tag === 'high-contrast') {
        await shot('claude-folded-ask-03-high-contrast', { ...look,
          expect: `The same tab in the black high contrast theme: the folded card framed in the theme's border colour, one thin row, "Rates" in bold in white, "Waiting for your answer\u2026" and the expand arrow at the right. ${tail}` });
      } else {
        await shot('claude-folded-ask-04-high-contrast-light', { ...look,
          expect: `The same tab in the white high contrast theme: the folded card framed in the theme's border colour, one thin row, "Rates" in bold in near black, "Waiting for your answer\u2026" and the expand arrow at the right. ${tail}` });
      }
    }
    if (changedTheme) {
      await setTheme(themeWas);
      changedTheme = false;
    }

    // FA3. Opened again: the open card's spacing and the quiet header come back.
    await C.tap(f, '.question.cc-ask.docked .q-card-fold');
    const opened = await once((x) => !!x.question && !x.question.folded && x.question.below > 0);
    const qo = opened.question;
    check(openCard(qo, true) && sameColour(qo.tabs[0].color, qo.quiet), 'opened again, the card keeps 10px above and below and "Rates" is quiet and cut again', qo);
    check(!!qo && !!qo.wait && !qo.wait.shown && qo.close, 'opened again, the \u00d7 is back and the words of waiting are gone', qo && { wait: qo.wait, close: qo.close });

    // FA4. Answered: two questions on one card, which folded is as high as the one question's, both headers in its row.
    await f.locator('.question.cc-ask.docked .q-field:not([hidden]) label.q-option', { hasText: ASK.one[0].options[0].label }).first().click();
    await C.tap(f, '.question.cc-ask.docked .q-submit');
    const two = await once((x) => !!x.question && x.question.tabs.length === 2 && !x.question.folded, 30000);
    if (!check(!!two.question && two.question.tabs.map((x) => x.words).join(' | ').includes(ASK.two[0].header) && openCard(two.question),
      'answered, the turn asks two questions on one card, open, headed by "Region" and "Currency"', two.question)) return;
    await C.tap(f, '.question.cc-ask.docked .q-card-fold');
    const fold2 = await once((x) => !!x.question && x.question.folded && x.question.tabs.length === 2);
    check(foldedCard(fold2.question, 2), 'folded, the card of two questions keeps 4px above and below its two headers and is 38.4px high', fold2.question);
    await shot('claude-folded-ask-05-two', { features: ['claude-folded-ask'], part: C.EDITOR,
      expect: 'A Claude Code chat tab. Right above the message box the card of two questions folded to one thin row: a small blue dot, then the headers "Region" (underlined) and "Currency", then "Waiting for your answer\u2026" in small grey words where the row has room for them and the expand arrow at the right end, as thin as the one question\'s folded card. Not: a \u00d7 button, a question or its answers under the row, the row taller than its headers.' });
    check(!!fold2.question && !fold2.question.close, 'folded, the card of two questions has no \u00d7 either', fold2.question && { close: fold2.question.close });

    // FA5. Opened and cancelled from its ×: the card goes and the turn ends with its reply, the page logging no error.
    await C.tap(f, '.question.cc-ask.docked .q-card-fold');
    const reopened = await once((x) => !!x.question && !x.question.folded && x.question.close);
    if (!check(!!reopened.question && reopened.question.close, 'opened, the card of two questions has its \u00d7 back', reopened.question)) return;
    await C.tap(f, '.question.cc-ask.docked .q-card-close');
    const ended = await until(async () => { const r = await f.evaluate(C.readCards); return r.status === 'idle' && r.log.includes(ASK.done) ? r : null; }, 30000, 300);
    const gone = await read();
    check(!!ended && !gone.question && !ended.broken.length && !C.BROKEN.test(ended.log) && !ended.errors.length, 'cancelled, the card goes and the turn ends with its reply, the page logging no error',
      ended && { question: gone.question, broken: ended.broken, errors: ended.errors });
  } finally {
    if (changedTheme) await setTheme(themeWas).catch(() => {});
    await t.page.mouse.move(5, 5).catch(() => {});
    await conv.close();
  }
}

module.exports = { run, readAsk, sameColour };
