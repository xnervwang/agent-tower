// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Parts of Claude Code's question card as the Claude Code panel's new look draws them (media/chat.js ccAskCard,
 * questionForm, oneQuestionTab; media/claude-look.css), for test/vscode/chat/run.js on the stand-in claude program (the
 * turn of helper/stand-in-turns/claude-ask-count.js, two questions headed Drink and Color, and of claude-ask-words.js,
 * four questions of different words, then one short question, then one tall question):
 *   the main button   Next question and Submit answers with their words whole, inside the card, at least a line of
 *                     them high; the edge a ring inside it in the page's accent and the fill kept under the pointer in
 *                     Dark Modern and Light Modern; in Default High Contrast and Default High Contrast Light the words
 *                     drawn bolder, the edge the contrast border at rest and the focus colour under the pointer; the
 *                     ring of the keys' focus in the accent (the focus colour in a high contrast theme) outside the
 *                     button and inside the card
 *   the fold button   named Collapse for the pointer and a screen reader, Expand once the card is folded; with the
 *                     keys' focus on the faint fill, none in a high contrast theme, ringed inside the card in the
 *                     accent, the focus colour in a high contrast theme
 *   a header          with the keys' focus no ring of its own: a ring drawn on its ::after round its words, inside
 *                     the card and clear of the other headers' words, coloured as the fold button's
 *   the words         at about the chat's size on lines neither crowded nor far apart, whole and between the card's
 *                     sides: a short question and one of 100 to 240 characters bolder than plain in the strong ink; in
 *                     two paragraphs, the one that does not ask in a regular weight in the read ink, over the question
 *                     and clear of it, the two starting at one edge; one over 240 characters as that paragraph
 *   one question      while the open card fits, its header cut to 1px, its fold and cancel buttons side by side at the
 *                     card's top right and the question starting on their line, its words clear of them; folded, the
 *                     header in its row again; one too tall to fit, its questions' box scrolling and the card not
 *                     (media/claude-ask-room.js), keeps its header in its row, in the quiet ink
 * Colours are compared with the panel's formulas worked out from the theme's colours in the page, a channel off by one
 * at most; positions within half a pixel. In a zoomed-out window a length is within a screen pixel (lib/screen-px.js).
 * Each click and key is followed by waiting for the card to show it; the theme and the channel setting are put back as
 * they were.
 */
const common = require('./t3-replies-common');
const { inks, EXPECT } = require('./claude-styleset');
const { ASK } = require('../helper/stand-in-turns/claude-ask-count');
const WORDS = require('../helper/stand-in-turns/claude-ask-words');
const SP = require('./screen-px');

const [DRINK, COLOR] = ASK.questions;
const CARD = '.question.cc-ask.docked:not(.settled)';
/* [name, theme, the class the page's body has, the formulas of the colours]: $P, $G and the light ones as the styleset
   step works them out; a high contrast theme's are the theme's own. */
const HCF = { quiet: 'var(--vscode-descriptionForeground)', accent: 'var(--vscode-focusBorder)', strong: 'var(--vscode-foreground)', read: 'var(--vscode-foreground)',
  contrast: 'var(--vscode-contrastBorder)', fill: 'rgba(0, 0, 0, 0)' };
const THEMES = Object.freeze({
  dark: ['dark', 'Default Dark Modern', 'vscode-dark', { ...EXPECT.dark, fill: 'color-mix(in srgb, $P 14%, transparent)' }],
  light: ['light', 'Default Light Modern', 'vscode-light', { ...EXPECT.light, fill: 'color-mix(in srgb, $P 11%, transparent)' }],
  hc: ['hc', 'Default High Contrast', 'vscode-high-contrast', HCF],
  hcl: ['hcl', 'Default High Contrast Light', 'vscode-high-contrast-light', HCF],
});

/* In the page: the open question card's parts that these checks read. */
function readParts() {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 1;
  const cx = cv.getContext('2d', { willReadFrequently: true });
  const rgba = (c) => { cx.clearRect(0, 0, 1, 1); cx.fillStyle = '#000'; cx.fillStyle = c; cx.fillRect(0, 0, 1, 1); const d = cx.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], Math.round(d[3] / 255 * 1000) / 1000]; };
  const card = document.querySelector('.question.cc-ask.docked:not(.settled)');
  if (!card || !card.getClientRects().length) return null;
  const rect = (e) => { if (!e) return null; const b = e.getBoundingClientRect(); return { x: b.left, y: b.top, right: b.right, bottom: b.bottom, w: b.width, h: b.height }; };
  const ring = (s) => ({ style: s.outlineStyle, width: parseFloat(s.outlineWidth), color: rgba(s.outlineColor), offset: parseFloat(s.outlineOffset) });
  /* The colour of a 1px ring inside an element (its box-shadow), in whatever notation the page resolves it to. */
  const shadow = (s) => { const m = /^(.+?)\s+0px 0px 0px 1px inset$/.exec(s.boxShadow); return m ? rgba(m[1]) : s.boxShadow; };
  const cs = getComputedStyle(card);
  /* The box of an element's words, and the boxes of its lines. */
  const textBox = (e) => { const r = document.createRange(); r.selectNodeContents(e); const b = r.getBoundingClientRect(); return b.width ? { x: b.left, y: b.top, right: b.right, bottom: b.bottom, w: b.width, h: b.height } : null; };
  const lineBoxes = (e) => { const r = document.createRange(); r.selectNodeContents(e); return [...r.getClientRects()].filter((b) => b.width > 0.5).map((b) => ({ x: b.left, y: b.top, right: b.right, bottom: b.bottom })); };
  const cb = card.getBoundingClientRect();
  const head = card.querySelector('.q-card-head');
  const fold = card.querySelector('.q-card-fold');
  const close = card.querySelector('.q-card-close');
  const main = card.querySelector('.perm-actions button.q-submit');
  const box = [...card.querySelectorAll('.q-field')].find((b) => !b.hidden);
  const legend = box ? box.querySelector('legend') : null;
  const a = document.activeElement;
  const tab = a && a.classList && a.classList.contains('q-tab') ? a : null;
  const one = card.querySelector('.q-tab.q-tab-one');
  const ms = main ? getComputedStyle(main) : null;
  const fs = fold ? getComputedStyle(fold) : null;
  const ts = tab ? getComputedStyle(tab) : null;
  const ta = tab ? getComputedStyle(tab, '::after') : null;
  const os = one ? getComputedStyle(one) : null;
  return {
    em: parseFloat(getComputedStyle(document.body).getPropertyValue('--vscode-chat-font-size')) || 13,
    card: { ...rect(card), border: parseFloat(cs.borderTopWidth), borderRight: parseFloat(cs.borderRightWidth), padTop: parseFloat(cs.paddingTop), scrolls: card.scrollHeight > card.clientHeight + 1,
      cut: card.dataset.oneHead === 'cut', folded: card.classList.contains('q-folded'),
      inner: { x: cb.left + parseFloat(cs.borderLeftWidth), y: cb.top + parseFloat(cs.borderTopWidth), right: cb.right - parseFloat(cs.borderRightWidth), bottom: cb.bottom - parseFloat(cs.borderBottomWidth) } },
    /* The card's questions' box, which scrolls in place of the card once they do not fit (media/claude-ask-room.js). */
    form: (() => { const q = card.querySelector('.q-form'); return q ? { scrolls: q.scrollHeight > q.clientHeight + 1 } : null; })(),
    head: head ? { ...rect(head), position: getComputedStyle(head).position } : null,
    shown: legend ? legend.textContent.replace(/\s+/g, ' ').trim() : '',
    main: main ? { ...rect(main), words: (main.firstChild && main.firstChild.nodeType === 3 ? main.firstChild.data : main.textContent).trim(), enabled: !main.disabled,
      border: ['Top', 'Right', 'Bottom', 'Left'].map((k) => parseFloat(ms[`border${k}Width`])), pad: [ms.paddingTop, ms.paddingRight, ms.paddingBottom, ms.paddingLeft].map(parseFloat),
      edge: shadow(ms), stroke: parseFloat(ms.webkitTextStrokeWidth) || 0, fill: rgba(ms.backgroundColor), ring: ring(ms), hover: main.matches(':hover'), keys: main.matches(':focus-visible'),
      cut: main.scrollWidth > main.clientWidth + 1 } : null,
    fold: fold ? { ...rect(fold), label: fold.getAttribute('aria-label'), title: fold.getAttribute('data-tip') ?? fold.title, expanded: fold.getAttribute('aria-expanded'), ring: ring(fs), fill: rgba(fs.backgroundColor), keys: fold.matches(':focus-visible') } : null,
    close: rect(close),
    tab: tab ? { words: tab.textContent.trim(), keys: tab.matches(':focus-visible'), own: ring(ts), after: { content: ta.content, position: ta.position, inset: [ta.top, ta.right, ta.bottom, ta.left].map(parseFloat),
      radius: ta.borderTopLeftRadius, ring: ring(ta) }, ...rect(tab), text: textBox(tab),
      others: [...card.querySelectorAll('.q-tab')].filter((x) => x !== tab && x.getClientRects().length).map(textBox).filter(Boolean) } : null,
    one: one ? { ...rect(one), clip: os.clipPath, tabIndex: one.tabIndex, color: rgba(os.color) } : null,
    legend: legend ? { ...rect(legend), padRight: parseFloat(getComputedStyle(legend).paddingRight), cut: legend.scrollWidth > legend.clientWidth + 1, lines: lineBoxes(legend) } : null,
    parts: legend ? [...legend.children].filter((p) => p.classList.contains('q-ask-part')).map((p) => {
      const s = getComputedStyle(p);
      return { kind: p.classList.contains('q-ask-large') ? (p.hasAttribute('data-long') ? 'long' : 'large') : 'text', ...rect(p),
        weight: s.fontWeight, size: parseFloat(s.fontSize), line: parseFloat(s.lineHeight), color: rgba(s.color), display: s.display };
    }) : [],
  };
}

const same = (a, b) => !!a && !!b && Array.isArray(a) && a.slice(0, 3).every((v, i) => Math.abs(v - b[i]) <= 1) && Math.abs(a[3] - b[3]) <= 0.01;
let PX = 1;
/* A tolerance of `d` pixels, or one screen pixel where the window is zoomed out and that is more (screen-px.js). */
const tol = (d) => (PX > 1 ? Math.max(d, PX) : d);
const near = (a, b, d = 0.5) => SP.near(a, b, PX, d);
/* Whether outline `r` is drawn and in `color`, at least one screen pixel wide. */
const ringShows = (r, color) => !!r && r.style === 'solid' && r.width >= Math.min(1, PX) - 0.01 && same(r.color, color);
/* The outer edge of outline `r` round box `b`. */
const ringBox = (b, r) => { const o = r.offset + r.width; return { x: b.x - o, y: b.y - o, right: b.right + o, bottom: b.bottom + o }; };
/* Whether box `a` lies inside box `b`; whether boxes `a` and `b` cross. Half a pixel is allowed. */
const within = (a, b) => !!a && !!b && a.x >= b.x - tol(0.5) && a.y >= b.y - tol(0.5) && a.right <= b.right + tol(0.5) && a.bottom <= b.bottom + tol(0.5);
const cross = (a, b) => !!a && !!b && Math.min(a.right, b.right) - Math.max(a.x, b.x) > 0.5 && Math.min(a.bottom, b.bottom) - Math.max(a.y, b.y) > 0.5;
/* Whether lines of a question's words read well at size `size`: neither crowded on each other nor far apart. */
const lineOk = (size, line) => line >= size * 1.15 && line <= size * 2;

/* t: { page, call, check, shot, until, sleep, folder, root } */
async function run(t) {
  const { page, call, check, shot, until } = t;
  PX = await SP.screenPx(page);
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (id) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', id);
  const c = await common.open(t, 'ask-card-parts');
  if (!c) return;
  const EDITOR = common.EDITOR;
  try {
    const now = () => c.f.evaluate(readParts);
    /* Puts theme `th` on: the colours of its formulas once the page has it. */
    let accentWas = null;
    let current = null;
    const inTheme = async ([, id, kind, formulas]) => {
      if (id === current) return c.f.evaluate(inks, formulas);
      current = id;
      await theme(id);
      const want = await until(async () => {
        if (!(await c.f.evaluate((k) => document.body.classList.contains(k) && (k !== 'vscode-high-contrast' || !document.body.classList.contains('vscode-high-contrast-light')), kind))) return null;
        const w = await c.f.evaluate(inks, formulas);
        return w.accent && !same(w.accent, accentWas) ? w : null;
      }, 15000, 200);
      check(!!want, `the page follows ${id}`, await c.f.evaluate(() => document.body.className));
      accentWas = want && want.accent;
      return want || {};
    };
    /* The pointer over element `sel` of the page, as a mouse moves it there. */
    const pointAt = async (sel) => {
      const fr = await (await c.f.frameElement()).boundingBox();
      const b = await c.f.evaluate((s) => { const e = document.querySelector(s); if (!e) return null; const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }, sel);
      if (fr && b) await page.mouse.move(fr.x + b[0], fr.y + b[1]);
    };
    const away = () => pointAt(`${CARD} .q-field:not([hidden]) legend`);
    /* The card as it is once `test` passes, or the last one read after 15 s. */
    const once = async (test) => (await until(async () => { const r = await now(); return r && test(r) ? r : null; }, 15000, 100)) || now();
    const focusAnswer = (name) => c.f.evaluate((n) => { const l = [...document.querySelectorAll('.question.cc-ask.docked:not(.settled) .q-field:not([hidden]) label.q-option')].find((x) => x.textContent.includes(n)); const i = l && l.querySelector('input'); if (i) i.focus(); return !!i; }, name);
    /* Tab or Shift+Tab until the focus is on what `cls` names: whether it got there. */
    const tabTo = async (cls, back) => {
      for (let i = 0; i < 8; i++) {
        if (await c.f.evaluate((k) => !!document.activeElement && document.activeElement.classList.contains(k), cls)) return true;
        await page.keyboard.press(back ? 'Shift+Tab' : 'Tab');
      }
      return c.f.evaluate((k) => !!document.activeElement && document.activeElement.classList.contains(k), cls);
    };
    const pick = async (name, then) => {
      await c.f.locator(`${CARD} .q-field:not([hidden]) label.q-option`, { hasText: name }).first().click();
      return once(then);
    };
    const header = async (name) => {
      await c.f.locator(`${CARD} .q-tab`, { hasText: name }).first().click();
      return once((r) => r.shown === name || r.shown.length > 0);
    };

    // P1. The main button, Next question then Submit answers, in each theme: at rest, under the pointer, from the keys.
    let want = await inTheme(THEMES.dark);
    await c.send('[turn:claude-ask-count] Ask two questions.');
    const first = await once((r) => r.shown === DRINK.question);
    if (!check(!!first && first.shown === DRINK.question, 'the turn asks two questions, the card open on the first', first)) return;
    await pick('Tea', (r) => r.shown === COLOR.question);
    await c.f.locator(`${CARD} .q-tab`, { hasText: DRINK.header }).first().click();
    const next = await once((r) => r.shown === DRINK.question && r.main.enabled && r.main.words === 'Next question');
    check(!!next && next.main.words === 'Next question' && next.main.enabled, 'back on the first question with the second unanswered, the main button is Next question and can be pressed', next && next.main);
    const mainIn = async (th, words, name) => {
      want = await inTheme(th);
      const hc = th[0].startsWith('hc');
      await focusAnswer(name);
      await away();
      const rest = await once((r) => !r.main.hover);
      check(!!rest && !rest.main.cut && rest.main.h >= rest.em * 1.4 && rest.main.h <= rest.em * 3 && within(rest.main, rest.card.inner),
        `${th[1]}: ${words} shows its words whole, inside the card, at least a line of them high and not tall`, rest && { main: rest.main, card: rest.card.inner, em: rest.em });
      check(!!rest && same(rest.main.edge, hc ? want.contrast : want.accent) && (hc ? rest.main.stroke > 0 : rest.main.stroke === 0),
        `${th[1]}: ${words}'s edge a ring inside it in ${hc ? 'the contrast border, its words drawn bolder' : 'the page\'s accent, its words not drawn bolder'}`, rest && { main: rest.main, want: hc ? want.contrast : want.accent });
      await pointAt(`${CARD} .perm-actions button.q-submit`);
      const over = await once((r) => r.main.hover);
      check(!!over && same(over.main.fill, rest.main.fill) && same(over.main.edge, want.accent),
        `${th[1]}: under the pointer ${words} keeps its fill${hc ? ' and its edge is the focus colour' : ' and its edge'}`, over && { over: over.main, rest: rest.main.fill, want: want.accent });
      await away();
      await focusAnswer(name);
      const keyed = await tabTo('q-submit');
      const k = await once((r) => r.main.keys);
      check(keyed && !!k && ringShows(k.main.ring, want.accent) && k.main.ring.offset >= 0 && within(ringBox(k.main, k.main.ring), k.card.inner) && same(k.main.edge, hc ? want.contrast : want.accent),
        `${th[1]}: with the keys' focus ${words} is ringed in ${hc ? 'the focus colour' : 'the accent'} clear of its words and inside the card, its edge as at rest`, k && { main: k.main, card: k.card.inner, want: want.accent });
      return k;
    };
    for (const th of [THEMES.dark, THEMES.light, THEMES.hc, THEMES.hcl]) {
      await mainIn(th, 'Next question', 'Tea');
      if (th === THEMES.hc) {
        await pointAt(`${CARD} .q-field:not([hidden]) label.q-option`);
        await focusAnswer('Tea');
        await pointAt(`${CARD} .perm-actions button.q-submit`);
        await shot('claude-ask-card-parts-01-hc-next', { features: ['claude-ask-card-parts'], part: EDITOR,
          expect: 'A Claude Code tab in Default High Contrast on a black page, the question card over the message box on "Which drink?" with "1 Tea" picked and its row inside an orange ring, the focus being on it, and under the answers a white "Next question" bar with black words a little bolder than plain, framed by a thin orange line inside its edge where the pointer is over it. Not: a light blue or white frame round the bar, a gap between its edge and its frame, or the bar greyed.' });
      }
    }

    // P2. The fold button's name, and the keys' rings round it and round a header, in each theme.
    want = await inTheme(THEMES.dark);
    const named = await now();
    check(!!named && named.fold.label === 'Collapse' && named.fold.title === 'Collapse' && named.fold.expanded === 'true', 'open, the fold button is named Collapse for the pointer and for a screen reader', named && named.fold);
    await c.f.locator(`${CARD} .q-card-fold`).first().click();
    const shut = await once((r) => r.card.folded);
    check(!!shut && shut.fold.label === 'Expand' && shut.fold.title === 'Expand' && shut.fold.expanded === 'false', 'folded, the fold button is named Expand', shut && shut.fold);
    await c.f.locator(`${CARD} .q-card-fold`).first().click();
    const back = await once((r) => !r.card.folded);
    check(!!back && back.fold.label === 'Collapse' && back.fold.title === 'Collapse', 'opened again, it is named Collapse again', back && back.fold);
    for (const th of [THEMES.dark, THEMES.light, THEMES.hc, THEMES.hcl]) {
      want = await inTheme(th);
      const hc = th[0].startsWith('hc');
      await c.f.evaluate(() => { const h = [...document.querySelectorAll('.question.cc-ask.docked:not(.settled) .q-tab')].pop(); if (h) h.focus(); });
      const onFold = await tabTo('q-card-fold');
      const f = await once((r) => r.fold.keys);
      check(onFold && !!f && ringShows(f.fold.ring, want.accent) && within(ringBox(f.fold, f.fold.ring), f.card.inner) && same(f.fold.fill, want.fill),
        `${th[1]}: with the keys' focus the fold button is ringed inside the card in ${hc ? 'the focus colour, with no fill' : 'the accent, on the faint fill'}`, f && { fold: f.fold, card: f.card.inner, want: { accent: want.accent, fill: want.fill } });
      const onTab = await tabTo('q-tab', true);
      const h = await once((r) => !!r.tab && r.tab.keys);
      /* The ring's outer edge: the header's box moved by its ::after's insets, then by the outline. */
      const tabRing = h && h.tab && (() => { const [t, r, b, l] = h.tab.after.inset; return ringBox({ x: h.tab.x + l, y: h.tab.y + t, right: h.tab.right - r, bottom: h.tab.bottom - b }, h.tab.after.ring); })();
      const roundWords = !!tabRing && !!h.tab.text && tabRing.x <= h.tab.text.x + tol(0.5) && tabRing.right >= h.tab.text.right - tol(0.5)
        && tabRing.y < h.tab.text.y + h.tab.text.h / 2 && tabRing.bottom > h.tab.text.y + h.tab.text.h / 2;
      check(onTab && !!h && h.tab.own.style === 'none' && h.tab.after.content === '""' && h.tab.after.position === 'absolute' && ringShows(h.tab.after.ring, want.accent)
        && roundWords && within(tabRing, h.card.inner) && h.tab.others.every((o) => !cross(tabRing, o)),
        `${th[1]}: with the keys' focus a header has no ring of its own, its ring drawn round its words, inside the card and clear of the other headers' words`, h && { tab: h.tab, ring: tabRing, card: h.card.inner, want: want.accent });
      if (th === THEMES.dark) {
        await shot('claude-ask-card-parts-02-dark-header-ring', { features: ['claude-ask-card-parts'], part: EDITOR,
          expect: 'A Claude Code tab in Dark Modern, the question card over the message box headed by "Drink" and "Color": the header the focus is on has a thin blue ring with rounded corners round it, a little wider than its words and short of the line under the headers. Not: a square ring hugging the header\'s words, a ring round the chevron or × button, or a ring round an answer.' });
      }
    }
    want = await inTheme(THEMES.dark);
    await c.f.evaluate(() => { const h = [...document.querySelectorAll('.question.cc-ask.docked:not(.settled) .q-tab')].pop(); if (h) h.focus(); });
    await tabTo('q-card-fold');
    await once((r) => r.fold.keys);
    await shot('claude-ask-card-parts-03-dark-fold-ring', { features: ['claude-ask-card-parts'], part: EDITOR,
      expect: 'The same card in Dark Modern with the focus on the chevron button at its top right: the button on a faint grey square with rounded corners and a thin blue ring just inside that square\'s edge. Not: a ring outside the square, or a ring round a header or the × button.' });

    // P3. Submit answers in each theme, once both are answered.
    await c.f.locator(`${CARD} .q-tab`, { hasText: COLOR.header }).first().click();
    await once((r) => r.shown === COLOR.question);
    await pick('Blue', (r) => r.main.words === 'Submit answers' && r.main.enabled);
    for (const th of [THEMES.dark, THEMES.hcl]) await mainIn(th, 'Submit answers', 'Blue');
    want = await inTheme(THEMES.dark);
    await c.f.locator(`${CARD} .perm-actions button.q-submit`).first().click();
    const ended = await c.ended(ASK.done);
    check(!!ended, 'the turn ends once both are answered', ended && ended.log.slice(-300));

    // P4. The question's words, in each theme: short, of middle length, in two paragraphs, long.
    await c.send('[turn:claude-ask-words] Ask about the words.');
    const [SHORT, MID, TWO, LONG] = WORDS.WORDS;
    const words = await once((r) => r.shown === SHORT.question);
    if (!check(!!words && words.shown === SHORT.question, 'the next turn asks four questions, the card open on the short one', words)) return;
    for (const th of [THEMES.dark, THEMES.light, THEMES.hc]) {
      want = await inTheme(th);
      const em = words.em;
      const read = async (q) => { await c.f.locator(`${CARD} .q-tab`, { hasText: q.header }).first().click(); return once((r) => r.shown === q.question.replace(/\s+/g, ' ').trim()); };
      /* A question's words at about the chat's size, on lines that neither crowd nor drift apart, whole and between the
         card's sides (its questions' box may scroll, so not its top and foot). */
      const readable = (r, p) => p.size >= em * 0.9 && p.size <= em * 1.4 && lineOk(p.size, p.line) && !r.legend.cut && p.x >= r.card.inner.x - tol(0.5) && p.right <= r.card.inner.right + tol(0.5);
      const s = await read(SHORT);
      check(!!s && s.parts.length === 1 && s.parts[0].kind === 'large' && Number(s.parts[0].weight) >= 500 && readable(s, s.parts[0]) && same(s.parts[0].color, want.strong),
        `${th[1]}: a short question at about the chat's size, bolder than plain, on even lines in the strong ink, whole and inside the card`, s && { parts: s.parts, em, want: want.strong });
      const m = await read(MID);
      check(!!m && m.parts.length === 1 && m.parts[0].kind === 'long' && Number(m.parts[0].weight) >= 500 && readable(m, m.parts[0]) && same(m.parts[0].color, want.strong),
        `${th[1]}: a question of 100 to 240 characters at about the chat's size, bolder than plain, on even lines in the strong ink`, m && { parts: m.parts, em, want: want.strong });
      const two = await read(TWO);
      const [p0, p1] = two ? two.parts : [];
      check(!!p0 && !!p1 && two.parts.length === 2 && p0.kind === 'text' && p0.weight === '400' && readable(two, p0) && same(p0.color, want.read)
        && p1.kind === 'large' && Number(p1.weight) > Number(p0.weight) && readable(two, p1) && p1.y - p0.bottom >= -tol(0.5) && p1.y - p0.bottom <= em * 1.5 && near(p0.x, p1.x),
        `${th[1]}: in two paragraphs, the one that does not ask in a regular weight on even lines in the read ink, over the question on its own line, clear of it and not far from it, the two starting at one edge`, two && { parts: two.parts, em, want: want.read });
      if (th === THEMES.dark) {
        await shot('claude-ask-card-parts-04-dark-two-paragraphs', { features: ['claude-ask-card-parts'], part: EDITOR,
          expect: 'A Claude Code tab in Dark Modern, the question card on its third question: a line in plain grey-white type, "The build writes its logs next to the package, and the old ones are kept until the next clean.", and under it on a line of its own a bolder, brighter and slightly larger "Should the logs go somewhere else?", then the answers "1 Yes", inside a thin grey ring as the focus is on it, and "2 No". Not: the two sentences run together on one line, or the first sentence in bold.' });
      }
      const l = await read(LONG);
      check(!!l && l.parts.length === 1 && l.parts[0].kind === 'text' && l.parts[0].weight === '400' && readable(l, l.parts[0]) && same(l.parts[0].color, want.read) && l.parts[0].h > l.parts[0].line * 1.5,
        `${th[1]}: a question over 240 characters in a regular weight on even lines in the read ink, over more than one line`, l && { parts: l.parts, em, want: want.read });
    }
    want = await inTheme(THEMES.dark);
    for (const q of [SHORT, MID, TWO, LONG]) {
      await c.f.locator(`${CARD} .q-tab`, { hasText: q.header }).first().click();
      await once((r) => r.shown === q.question.replace(/\s+/g, ' ').trim());
      await c.f.locator(`${CARD} .q-field:not([hidden]) label.q-option`).first().click();
      await once((r) => r.main.enabled || r.shown !== q.question.replace(/\s+/g, ' ').trim());
    }
    const all = await once((r) => r.main.words === 'Submit answers' && r.main.enabled);
    check(!!all && all.main.enabled, 'all four answered, Submit answers can be pressed', all && all.main);
    await c.f.locator(`${CARD} .perm-actions button.q-submit`).first().click();

    // P5. One short question: its header cut, the row of buttons over the card's top right corner, in each theme.
    const [CITY] = WORDS.ONE;
    for (const th of [THEMES.dark, THEMES.light, THEMES.hc]) {
      if (th !== THEMES.dark) want = await inTheme(th);
      const o = await once((r) => r.shown === CITY.question && r.card.cut);
      check(!!o && o.card.cut && o.head.position === 'absolute' && within(o.fold, o.card.inner) && within(o.close, o.card.inner)
        && near(o.fold.y, o.close.y) && o.close.x - o.fold.right >= -tol(0.5) && o.close.right >= o.legend.x + o.legend.w / 2,
        `${th[1]}: one short question: the fold and cancel buttons side by side at the card's top right, at one height, clear of each other and inside the card`, o && { card: o.card, head: o.head, fold: o.fold, close: o.close });
      check(!!o && !!o.one && near(o.one.w, 1) && o.one.h <= 2.5 && o.one.clip === 'inset(50%)' && o.one.tabIndex === -1,
        `${th[1]}: its header cut to 1px, out of the tab order`, o && o.one);
      const firstLine = o && o.legend.lines[0];
      check(!!o && !o.legend.cut && !!firstLine && firstLine.y < o.fold.bottom && firstLine.bottom > o.fold.y && o.legend.lines.every((b) => !cross(b, o.fold) && !cross(b, o.close)),
        `${th[1]}: the question starts on the buttons' line, at the card's top, its words whole and clear of the buttons`, o && { legend: o.legend, fold: o.fold, close: o.close });
      if (th === THEMES.dark) {
        await shot('claude-ask-card-parts-05-dark-one-question', { features: ['claude-ask-card-parts'], part: EDITOR,
          expect: 'A Claude Code tab in Dark Modern, the question card over the message box asking "Which city should the test cluster run in?" in bold on its first line, the chevron and × buttons on that same line at the card\'s top right, and the answers "1 Seattle", "2 Dublin" and "3 Other" under it. Not: a header "City" over the question, a blank row over the question, or the question\'s words running under the two buttons.' });
      }
    }
    want = await inTheme(THEMES.dark);
    await c.f.locator(`${CARD} .q-card-fold`).first().click();
    const oneShut = await once((r) => r.card.folded);
    check(!!oneShut && !oneShut.card.cut && oneShut.head.position !== 'absolute' && !!oneShut.one && oneShut.one.w > 10 && oneShut.one.tabIndex === 0,
      'folded, the header "City" is back in its row, in the tab order', oneShut && { card: oneShut.card, one: oneShut.one, head: oneShut.head });
    await c.f.locator(`${CARD} .q-card-fold`).first().click();
    const oneBack = await once((r) => !r.card.folded && r.card.cut);
    check(!!oneBack && oneBack.card.cut && near(oneBack.one.w, 1), 'opened again, its header is cut again', oneBack && { card: oneBack.card, one: oneBack.one });
    await pick('Seattle', (r) => r.main.enabled);
    await c.f.locator(`${CARD} .perm-actions button.q-submit`).first().click();

    // P6. One tall question: its questions' box scrolls, not the card, and it keeps its header in its row, in the quiet ink.
    const [TALL] = WORDS.TALL;
    const tall = await once((r) => r.shown.startsWith('Line 01:') && !!r.form && r.form.scrolls);
    check(!!tall && !!tall.form && tall.form.scrolls && !tall.card.scrolls && !tall.card.cut && tall.head.position !== 'absolute' && !!tall.one && tall.one.w > 10 && tall.one.clip === 'none' && same(tall.one.color, want.quiet)
      && !tall.legend.cut && tall.legend.right <= tall.card.inner.right + tol(0.5) && tall.legend.lines.every((b) => !cross(b, tall.fold) && !cross(b, tall.close)),
      'one question too tall to fit, its questions\' box scrolling and not the card: its header in its row in the quiet ink, the question\'s words whole, inside the card and clear of the buttons', tall && { card: tall.card, form: tall.form, one: tall.one, head: tall.head, legend: tall.legend, want: want.quiet });
    await shot('claude-ask-card-parts-06-dark-tall-question', { features: ['claude-ask-card-parts'], part: EDITOR,
      expect: 'A Claude Code tab in Dark Modern, the question card over the message box, the box of its questions with a scroll bar and the headers and main button of the card fixed: at its top left the header "Tall" in grey, the chevron and × at the top right of that row, and under the row the long question starting "Line 01: filler text for a layout check.", its answers under it, the one under the pointer on a faint fill. Not: the header missing, the chevron and × over the question\'s words, or a scroll bar down the whole card.' });
    await c.f.locator(`${CARD} .q-field:not([hidden]) label.q-option`, { hasText: TALL.options[0].label }).first().click();
    await once((r) => r.main.enabled);
    await c.f.locator(`${CARD} .perm-actions button.q-submit`).first().click();
    const done = await c.ended(WORDS.DONE);
    check(!!done, 'the turn ends once all three are answered', done && done.log.slice(-300));
    common.drewCleanly(check, done, 'the question card\'s parts');
  } finally {
    await theme(themeWas || 'Default Dark Modern').catch(() => {});
    await c.close();
  }
}

module.exports = { run, readParts };
