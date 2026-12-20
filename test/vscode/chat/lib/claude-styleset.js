// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The look of Claude Code's request cards and question card as the Claude Code panel's new look styles them, measured
 * part by part in the window (getComputedStyle and the parts' boxes), for test/vscode/chat/run.js on the stand-in
 * claude program (helper/stand-in-turns/claude-styleset.js), once in Dark Modern and once in Light Modern. Every colour
 * is compared with the colour the panel's own formula gives from the theme's colours, worked out in the page apart from
 * the page's CSS (EXPECT), a channel off by one at most. Lengths are not the panel's own: what is checked is that
 * nothing is rough, lengths that should match within half a pixel, sizes in ranges of the chat's text size.
 *
 *   a request card   round corners, its edge the strong hairline (Claude's edge while the focus is in it), a shadow
 *                    with the page's ground in the gap between it and the message box (claude-card-gap.css), not over
 *                    the box and less than a line of words above it, as much room over what is in it as under and at
 *                    each side as at the other, on the raised surface; the title at the chat's size or a little over,
 *                    semibold or more, on lines with room between them, in the strong ink, its words clear of the fold
 *                    button, a file it names in the editor's font in bold; the fold button square, round, inside the
 *                    card near its right edge and on the title's first line, in the quiet ink
 *   a file's card    the folder line just under the title, not over it, no bigger than the chat's text, in the quiet
 *                    ink, what a write does in the text colour; an Edit's +N and −N in the panel's green and red
 *   a command card   the command a little under the title, not over it, in the card's dark well with round corners and
 *                    as much room over it as under, in the strong ink; what it does in the quiet ink
 *   the answers      all as high and as far apart, a little under what is asked, their words all as far in, after
 *                    their numbers, at a medium weight or more, the lit one in the main button's colours inside a ring
 *                    of the page's accent, the others in the read ink; the box for other words as high as an answer, a
 *                    little under No, in the card's dark well, its placeholder in the quiet ink
 *   the places       the menu of the second answer's places on the raised surface inside a hairline, round corners, as
 *                    much room over its rows as under, its rows all as high, in one column inside it, their corners no
 *                    rounder than the menu's
 *   an MCP tool      the tool's name in the second answer, longer than 30 characters, running on from the words before it
 *   the sides        each card exactly as wide as the message box and over it, the box in the middle of the page
 *   the question     the same card; the fold and cancel buttons alike, square and round, in the quiet ink, side by side
 *                    on one line, apart and not far; a header's name a little in after its ring or its tick, as far in
 *                    either way, inside its header; the question a little under the row of headers; the main button a
 *                    little under the last answer and "Esc to cancel" a little under it, no bigger than the chat's text,
 *                    in the quiet ink; the answers' descriptions, numbers and rings' edges in the quiet ink
 *
 * The theme and the channel setting are put back as they were.
 */
const path = require('path');
const { kit, sentIn } = require('./t1-menu');
const { STYLE } = require('../helper/stand-in-turns/claude-styleset');
const SP = require('./screen-px');
const palette = require('../../../../chat/test/ui/palette');
const { pointerAway } = require('./pointer-away');

const EDITOR = '#workbench\\.parts\\.editor';
const MESSAGE = '[turn:claude-styleset] Write the plan, revise it, make the folder, read the problems and ask.';
const THEMES = Object.freeze([['dark', 'Default Dark Modern'], ['light', 'Default Light Modern']]);

/* The panel's formulas, from the theme's colours: the text colour (P), the page's ground in a tab (G). */
const EXPECT = Object.freeze({
  dark: {
    P: 'oklab(from var(--vscode-foreground) max(l, clamp(0, (l - .45) * 1000, .79)) a b)',
    quiet: 'rgb(from color-mix(in srgb, oklab(from color-mix(in oklab, $P 80%, $G) min(l, .72) a b / 1) 67%, oklch(from $G 1 0 0 / calc(clamp(0, (l - .245) * 8, .3) * clamp(0, (.6 - l) * 20, 1)))) r g b / 1)',
    strong: 'oklab(from $P max(l, min(l + .13, .95)) a b / 1)',
    read: 'oklab(from $P max(l, min(l + .07, .9)) a b / 1)',
    raised: 'oklab(from $G max(l + .05, .195) a b / 1)',
    well: 'rgba(0, 0, 0, .24)',
    hairline: 'color-mix(in srgb, $P 19%, transparent)',
    /* A main button's fill on a Claude Code page: its deeper orange, with white words at 4.57 to 1. */
    fill: palette.page('Claude Code', 'dark').mainFill,
    shadow: 'rgba(0, 0, 0, 0.16) 0px 1px 2px 0px, rgba(0, 0, 0, 0.2) 0px 6px 20px 0px',
    accent: 'oklab(from var(--vscode-focusBorder) clamp(.64, l, .8) a b / 1)',
    edge: palette.page('Claude Code', 'dark').mark,
    added: 'oklab(from color-mix(in srgb, oklch(from oklab(from var(--vscode-gitDecoration-addedResourceForeground, #5fb983) l calc(a * 128) calc(b * 128)) l calc(c / 128) calc(h + clamp(0, 152 - h, 60) * clamp(0, h - 95, 1))) 75%, $P) max(l, .76) a b)',
    removed: 'oklab(from color-mix(in srgb, oklch(from var(--vscode-gitDecoration-deletedResourceForeground) l c calc(h - clamp(0, h - 22, 25) * clamp(0, 46 - h, 1))) 60%, $P) max(l, .76) a b / 1)',
  },
  light: {
    P: 'oklab(from var(--vscode-foreground) min(l, max(.5, (l - .73) * 1000)) a b)',
    quiet: 'oklab(from color-mix(in oklab, $P 80%, $G) clamp(.49, l, .51) a b / 1)',
    strong: 'oklab(from $P min(l, max(l - .08, .17)) a b / 1)',
    read: 'oklab(from $P min(l, max(l - .04, .24)) a b / 1)',
    raised: 'color-mix(in srgb, white 40%, var(--vscode-editor-background))',
    well: 'rgba(0, 0, 0, .03)',
    hairline: 'color-mix(in srgb, $P 19%, transparent)',
    /* The same main button fill as in a dark theme. */
    fill: palette.page('Claude Code', 'light').mainFill,
    shadow: 'rgba(0, 0, 0, 0.05) 0px 1px 2px 0px, rgba(0, 0, 0, 0.06) 0px 4px 20px 0px',
    accent: 'oklab(from var(--vscode-focusBorder) clamp(.4, l, .56) a b / 1)',
    edge: palette.page('Claude Code', 'light').mark,
    added: 'oklab(from oklch(from oklab(from var(--vscode-gitDecoration-addedResourceForeground, #2b9459) l calc(a * 128) calc(b * 128)) l calc(c / 128) calc(h + clamp(0, 152 - h, 60) * clamp(0, h - 95, 1))) min(l, .48, .47) a b / 1)',
    removed: 'oklab(from color-mix(in srgb, var(--vscode-gitDecoration-deletedResourceForeground) 85%, $P) min(l, .47) a b)',
  },
});

/* In the page: the colours of `formulas` worked out from the theme's colours, each [r, g, b, a] (0..255, a 0..1),
   and a reader of any colour the same way. */
function inks(formulas) {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 1;
  const cx = cv.getContext('2d', { willReadFrequently: true });
  const rgba = (c) => { cx.clearRect(0, 0, 1, 1); cx.fillStyle = '#000'; cx.fillStyle = c; cx.fillRect(0, 0, 1, 1); const d = cx.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], Math.round(d[3] / 255 * 1000) / 1000]; };
  const probe = document.createElement('span');
  document.body.append(probe);
  const G = 'var(--vscode-editor-background)';
  const out = {};
  for (const [k, f] of Object.entries(formulas)) {
    if (k === 'shadow') { out[k] = f; continue; }
    probe.style.color = '';
    probe.style.color = f.replace(/\$QUIET/g, formulas.quiet || '').replace(/\$RAISED/g, formulas.raised || '').replace(/\$P/g, formulas.P).replace(/\$G/g, G);
    out[k] = probe.style.color ? rgba(getComputedStyle(probe).color) : null;
  }
  /* The page's ground as a shadow names its colour, for the ground a waiting request card stands on. */
  probe.style.color = 'var(--page-bg)';
  out.ground = getComputedStyle(probe).color;
  probe.remove();
  return out;
}

/* In the page: the parts of the open request card, or of the question card with `question`. */
function readCard(question) {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 1;
  const cx = cv.getContext('2d', { willReadFrequently: true });
  const rgba = (c) => { cx.clearRect(0, 0, 1, 1); cx.fillStyle = '#000'; cx.fillStyle = c; cx.fillRect(0, 0, 1, 1); const d = cx.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], Math.round(d[3] / 255 * 1000) / 1000]; };
  const card = question ? document.querySelector('.question.cc-ask.docked:not(.settled)') : document.querySelector('.permission:not(.settled)');
  if (!card || !card.getClientRects().length) return null;
  const shown = (e) => !!e && e.getClientRects().length > 0;
  const part = (e, pseudo) => {
    if (!e || (!pseudo && !shown(e))) return null;
    const c = getComputedStyle(e, pseudo || null), r = e.getBoundingClientRect();
    return { x: r.left, y: r.top, right: r.right, bottom: r.bottom, w: r.width, h: r.height, size: parseFloat(c.fontSize), weight: c.fontWeight, line: parseFloat(c.lineHeight) || 0,
      color: rgba(c.color), bg: rgba(c.backgroundColor), edge: rgba(c.borderTopColor), edgeW: parseFloat(c.borderTopWidth), radius: c.borderTopLeftRadius, shadow: c.boxShadow,
      ring: /inset/.test(c.boxShadow) ? rgba((c.boxShadow.match(/^(rgba?|oklab|oklch|color)\([^)]*\)/) || [''])[0]) : null,
      pad: [c.paddingTop, c.paddingRight, c.paddingBottom, c.paddingLeft].map(parseFloat), mono: /monospace/i.test(c.fontFamily), width: c.width, content: c.content, opacity: c.opacity };
  };
  /* Where the words of button `b` start: its first text after its number. */
  const wordsAt = (b) => {
    if (!b) return null;
    const w = document.createTreeWalker(b, NodeFilter.SHOW_TEXT);
    let n;
    while ((n = w.nextNode())) if (n.data.trim()) { const r = document.createRange(); r.selectNodeContents(n); return r.getBoundingClientRect().left; }
    return null;
  };
  const q = (s) => card.querySelector(s);
  const all = (s) => [...card.querySelectorAll(s)].filter(shown);
  const out = { innerWidth, em: parseFloat(getComputedStyle(document.body).getPropertyValue('--vscode-chat-font-size')) || 13, focused: card.matches(':focus-within'), card: part(card),
    vw: document.documentElement.clientWidth, composer: part(document.getElementById('composer')) };
  if (question) {
    const options = all('.q-field .q-option');
    Object.assign(out, { head: part(q('.q-card-head')), fold: part(q('.q-card-fold')), close: part(q('.q-card-close')), tab: part(all('.q-tab')[0]), tabName: part(all('.q-tab .q-tab-label')[0]),
      legend: part(all('.q-field legend')[0]), last: part(options[options.length - 1]), desc: part(all('.q-option .q-hint')[0]), num: part(all('.q-option > .q-num')[0]),
      radio: part(all('.q-option > input:not(.q-other)')[0]), submit: part(q('.perm-actions button.q-submit')), hint: part(q('.prompt-hint')) });
  } else {
    const answers = all('.perm-actions > button[data-decision]');
    /* The end of the question's words where the title names a file after them (an MCP tool's question holds its names). */
    const label = q('.perm-title > .tool-name .perm-file') ? q('.perm-title > .perm-label') : null;
    const labelEnd = (() => { if (!label || !label.firstChild || label.firstChild.nodeType !== 3) return null; const r = document.createRange(); r.selectNodeContents(label.firstChild); return r.getBoundingClientRect().right; })();
    Object.assign(out, { labelEnd, title: part(q('.perm-title')), file: part(q('.perm-title .perm-file, .perm-title .perm-mono')), fold: part(q('.perm-fold')),
      line: part(q('.cc-file-line')), dir: part(q('.cc-file-dir')), effect: part(q('.cc-file-effect')), add: part(q('.cc-file-effect .n-add')), del: part(q('.cc-file-effect .n-del')),
      command: part(q('.perm-what.mono')), desc: part(q('.perm-desc')), actions: part(q('.perm-actions')),
      answers: answers.map((b) => ({ ...part(b), words: wordsAt(b), lit: b.classList.contains('primary'), num: part(b, '::before') })),
      deny: part(q('.perm-deny-row')), denyWords: part(q('.perm-deny'), '::placeholder') });
  }
  return out;
}

/* In the page: the open menu of places. */
function readPlaces() {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 1;
  const cx = cv.getContext('2d', { willReadFrequently: true });
  const rgba = (c) => { cx.clearRect(0, 0, 1, 1); cx.fillStyle = '#000'; cx.fillStyle = c; cx.fillRect(0, 0, 1, 1); const d = cx.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], Math.round(d[3] / 255 * 1000) / 1000]; };
  const menu = document.querySelector('.cc-place-menu');
  if (!menu || !menu.getClientRects().length) return null;
  const c = getComputedStyle(menu), r = menu.getBoundingClientRect();
  const items = [...menu.querySelectorAll('.cc-place-item')].map((i) => { const b = i.getBoundingClientRect(), s = getComputedStyle(i); return { x: b.left, h: b.height, radius: s.borderTopLeftRadius, color: rgba(s.color) }; });
  return { x: r.left, radius: c.borderTopLeftRadius, pad: [c.paddingTop, c.paddingBottom].map(parseFloat), bg: rgba(c.backgroundColor), edge: rgba(c.borderTopColor), items };
}

/* Whether colours `a` and `b` ([r, g, b, a]) are the same, a channel off by one at most. */
const same = (a, b) => !!a && !!b && a.slice(0, 3).every((v, i) => Math.abs(v - b[i]) <= 1) && Math.abs(a[3] - b[3]) <= 0.01;
/* A length as the screen draws it: within one screen pixel too where the window is zoomed out (screen-px.js). */
let PX = 1;
/* A tolerance of `d` pixels, or one screen pixel where the window is zoomed out and that is more (screen-px.js). */
const tol = (d) => (PX > 1 ? Math.max(d, PX) : d);
const near = (a, b, d = 0.5) => SP.near(a, b, PX, d);
/* Whether card `x.card` is as wide as the message box and over it, the box inside the page and in its middle. */
const onBox = (x) => !!x.composer && near(x.card.x, x.composer.x) && near(x.card.right, x.composer.right) && x.composer.x > 0 && x.composer.right < x.vw
  && Math.abs(x.composer.x - (x.vw - x.composer.right)) <= tol(1);
/* Whether part `b` has round corners: some, and no rounder than half its height. */
const round = (b) => !!b && parseFloat(b.radius) > 0 && parseFloat(b.radius) <= b.h / 2 + 0.01;
/* Whether part `b` is square and between one and two and a half times `em` high. */
const squareOf = (b, em) => !!b && Math.abs(b.w - b.h) <= tol(0.5) && b.h >= em && b.h <= em * 2.5;
/* Whether `gap` lies between 0 (or within half a pixel over) and `most`. */
const gapIn = (gap, most) => gap >= -tol(0.5) && gap <= most;
const mid = (b) => b.y + b.h / 2;

/* t: { page, call, check, shot, until, sleep, folder, root } */
async function run(t) {
  PX = await SP.screenPx(t.page);
  const { page, call, check, shot, until, sleep, folder, root } = t;
  const k = kit(t);
  const was = await k.channels();
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (id) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', id);
  const log = path.join(root, 'claude-styleset.jsonl');
  let id = '';
  try {
    await k.standIn('Stand-in styleset', '', log);
    const trust = await k.trust(folder);
    check(!!trust && trust.trusted, 'the workspace folder is trusted for Claude Code, as Claude Code records it', trust);
    const c = await k.open();
    id = c.id;
    const f = c.f;
    if (!check(!!f && (await f.evaluate(() => document.body.dataset.agent)) === 'Claude Code', 'New Claude Code Conversation opens a Claude Code chat page in a tab of its own', c.id)) return;
    const went = await k.send(f, log, MESSAGE);
    check(went && !!(await k.readIn(log, (w) => w.startsWith('[turn:claude-styleset]'))), 'the message goes to the stand-in program', sentIn(log));

    /* Each theme in turn, the card as it is drawn then: `measure(name)` checks it; the theme is changed with the card
       open, as a user changes it. */
    const inThemes = async (what, measure) => {
      for (const [name, idOf] of THEMES) {
        await theme(idOf);
        const kind = name === 'dark' ? 'vscode-dark' : 'vscode-light';
        await until(async () => (await f.evaluate((x) => document.body.classList.contains(x), kind)) || null, 15000, 200);
        await sleep(400);
        const want = await f.evaluate(inks, EXPECT[name]);
        await measure(name, want);
      }
      await theme('Default Dark Modern');
      await sleep(300);
    };
    const cardOf = async (words, question = false) => until(async () => {
      const x = await f.evaluate(readCard, question);
      return x && (question || (x.title && x.title.w > 0 && (await f.evaluate((w) => (document.querySelector('.permission:not(.settled) .perm-title') || {}).textContent || '', words)).includes(words))) ? x : null;
    }, 30000, 300);
    const answerFirst = async () => {
      await f.locator('.permission:not(.settled) .perm-actions > button[data-decision]').first().click();
      /* The pointer leaves the answer it pressed: the next card's lit answer can come up under it and be measured
         under the pointer rather than as it is lit. */
      await pointerAway(page, f, until);
      await until(async () => !(await f.evaluate(readCard, false)) || null, 15000, 200);
      await sleep(300);
    };

    /* The frame and the title of a request card, in theme `name`. */
    const frame = (x, name, want, what) => {
      const above = x.composer ? x.composer.y - x.card.bottom : NaN;
      check(round(x.card) && x.card.shadow !== 'none' && x.card.shadow.includes(want.ground) && gapIn(above, x.em) && same(x.card.bg, want.raised) && same(x.card.edge, x.focused ? want.edge : want.hairline),
      `${what} (${name}): round corners, a shadow with the page's ground in the gap under it, not over the message box and less than a line above it, the raised surface, its edge the strong hairline or, with the focus in it, Claude's edge`, { card: x.card, above, focused: x.focused, want });
      check(onBox(x), `${what} (${name}): as wide as the message box and over it, the box in the middle of a page ${x.vw}px wide`,
        { card: { x: x.card.x, right: x.card.right }, composer: x.composer && { x: x.composer.x, right: x.composer.right }, vw: x.vw });
      const cp = x.card.pad;
      check(near(cp[0], cp[2]) && near(cp[1], cp[3]) && cp.every((v) => v > 0 && v <= x.em * 1.5),
        `${what} (${name}): as much room over what is in it as under, as much at one side as at the other, in a page ${x.innerWidth}px wide`, cp);
      check(x.title.size >= x.em - 0.05 && x.title.size <= x.em * 1.3 && Number(x.title.weight) >= 600 && x.title.line >= x.title.size * 1.2 && x.title.line <= x.title.size * 1.8 && same(x.title.color, want.strong)
        && !!x.fold && x.title.right - x.title.pad[1] <= x.fold.x + tol(0.5),
        `${what} (${name}): the title at the chat's size or a little over, semibold, on lines with room between them, in the strong ink, its words clear of the fold button`, { title: x.title, fold: x.fold, want: want.strong });
      check(!!x.file && x.file.mono && x.file.weight === '700', `${what} (${name}): what the title names in the editor's font in bold`, x.file);
      if (x.labelEnd !== null && x.file) check(x.file.x - x.labelEnd >= 2, `${what} (${name}): a space between the question and the name of the file`, { labelEnd: x.labelEnd, file: x.file.x });
      check(!!x.fold && squareOf(x.fold, x.em) && round(x.fold) && x.fold.right <= x.card.right - x.card.edgeW + tol(0.5) && x.card.right - x.fold.right <= x.em * 1.5
        && Math.abs(mid(x.fold) - (x.title.y + x.title.pad[0] + x.title.line / 2)) <= tol(2) && same(x.fold.color, want.quiet),
      `${what} (${name}): the fold button square with round corners, inside the card near its right edge, on the title's first line, in the quiet ink`, { fold: x.fold, card: x.card, title: x.title, want: want.quiet });
    };
    /* The answers and the box for other words, in theme `name`. */
    const answers = (x, name, want, what) => {
      const a = x.answers;
      const gaps = a.slice(1).map((b, i) => b.y - a[i].bottom);
      const inAt = a.length ? a[0].words - a[0].x : NaN;
      check(a.length >= 3 && a.every((b) => near(b.h, a[0].h) && b.h >= b.line - tol(0.5) && b.h <= x.em * 2.5 && Number(b.weight) >= 500 && b.words !== null && near(b.words - b.x, inAt))
        && inAt >= x.em * 0.5 && inAt <= x.em * 4 && gaps.every((g) => near(g, gaps[0]) && gapIn(g, x.em)),
        `${what} (${name}): the answers all as high and as far apart, their words all as far in, after their numbers, at a medium weight or more`, { answers: a.map((b) => ({ h: b.h, words: b.words - b.x, weight: b.weight })), gaps });
      const lit = a.find((b) => b.lit) || a[0];
      check(same(lit.bg, want.fill) && same(lit.ring, want.accent), `${what} (${name}): the lit answer in the main button's fill inside a 1px ring of the page's accent`, { lit: { bg: lit.bg, ring: lit.ring, shadow: lit.shadow }, want: { fill: want.fill, accent: want.accent } });
      check(a.filter((b) => !b.lit).every((b) => same(b.color, want.read)), `${what} (${name}): the other answers in the read ink`, { colors: a.map((b) => b.color), want: want.read });
      const no = a[a.length - 1];
      check(!!x.deny && near(x.deny.h, no.h) && gapIn(x.deny.y - no.bottom, x.em) && same(x.deny.bg, want.well) && (!x.denyWords || same(x.denyWords.color, want.quiet)),
        `${what} (${name}): the box for other words as high as an answer, a little under No and not over it, in the card's dark well, its placeholder in the quiet ink`, { deny: x.deny, noBottom: no.bottom, placeholder: x.denyWords && x.denyWords.color, want });
    };

    // SS1. The Write card.
    const write = await cardOf(path.basename(STYLE.write));
    if (check(!!write, `the turn asks to write ${STYLE.write}`, write || await f.evaluate(readCard, false))) {
      await inThemes('the Write card', async (name, want) => {
        const x = await f.evaluate(readCard, false);
        frame(x, name, want, 'the Write card');
        check(!!x.line && gapIn(x.line.y - x.title.bottom, x.em * 0.6) && x.line.size <= x.em + 0.05 && x.line.size >= x.em * 0.75 && same(x.dir.color, want.quiet) && same(x.effect.color, want.P),
          `the Write card (${name}): the folder line just under the title, not over it, no bigger than the chat's text, the folder in the quiet ink, "Creates the file." in the text colour`, { line: x.line, dir: x.dir && x.dir.color, effect: x.effect && x.effect.color, want });
        answers(x, name, want, 'the Write card');
        const look = { features: ['claude-card-styleset'], part: EDITOR,
          expect: `A Claude Code chat tab in ${name === 'dark' ? 'Dark Modern' : 'Light Modern'} with a request card over the message box: a card with clearly rounded corners and a soft shadow, the title "Allow write to plan.txt?" in a bold, slightly larger type, "plan.txt" in monospace, a small grey chevron button at the card's top right on the title's line; under the title the grey folder "look" and "Creates the file." at the right; the change; then the answers "1 Yes" (filled in the button colour, a thin brighter ring round it), "2 Yes, allow all edits and deletes this session", "3 No" with a small grey "Esc" at its right, and a dark box "4 Tell Claude what to do instead" in grey. No answer has a frame of its own, the title does not wrap, nothing overlaps the chevron.` };
        if (name === 'dark') await shot('claude-styleset-01-write-dark', look);
        else await shot('claude-styleset-01-write-light', look);
      });
      await answerFirst();
    }

    // SS2. The Edit card: its counts in the panel's green and red.
    const edit = await cardOf(path.basename(STYLE.edit));
    if (check(!!edit, `the turn asks to edit ${STYLE.edit}`, edit || await f.evaluate(readCard, false))) {
      await inThemes('the Edit card', async (name, want) => {
        const x = await f.evaluate(readCard, false);
        frame(x, name, want, 'the Edit card');
        check(!!x.add && !!x.del && same(x.add.color, want.added) && same(x.del.color, want.removed),
          `the Edit card (${name}): +1 in the panel's green and −1 in its red, each the theme's colour of an added or deleted file worked into the text colour`, { add: x.add && x.add.color, del: x.del && x.del.color, want });
      });
      await answerFirst();
    }

    // SS3. The command card, and its menu of places.
    const command = await cardOf('bash command');
    if (check(!!command, 'the turn asks to run a bash command', command || await f.evaluate(readCard, false))) {
      await inThemes('the command card', async (name, want) => {
        const x = await f.evaluate(readCard, false);
        check(!!x.command && gapIn(x.command.y - x.title.bottom, x.em) && round(x.command) && same(x.command.bg, want.well) && same(x.command.color, want.strong)
          && near(x.command.pad[0], x.command.pad[2]) && x.command.pad[0] > 0 && x.command.pad[0] <= x.em,
          `the command card (${name}): the command a little under the title, not over it, in the card's dark well with round corners, as much room over it as under, in the strong ink`, { command: x.command, title: x.title.bottom, want });
        check(!!x.desc && same(x.desc.color, want.quiet), `the command card (${name}): what the command does in the quiet ink`, { desc: x.desc && x.desc.color, want: want.quiet });
        answers(x, name, want, 'the command card');
      });
      await f.locator('.permission:not(.settled) .perm-actions .perm-more').first().click();
      const places = await until(() => f.evaluate(readPlaces), 5000, 200);
      if (check(!!places, 'the arrow at the end of the second answer opens the menu of places', places)) {
        const em = await f.evaluate(() => parseFloat(getComputedStyle(document.querySelector('.cc-place-menu')).fontSize));
        const it = places.items;
        check(parseFloat(places.radius) > 0 && near(places.pad[0], places.pad[1]) && places.pad[0] > 0 && places.pad[0] <= em && it.length > 0
          && it.every((i) => near(i.h, it[0].h) && i.h >= em && i.h <= em * 2.5 && near(i.x, it[0].x) && i.x > places.x && parseFloat(i.radius) > 0 && parseFloat(i.radius) <= parseFloat(places.radius) && parseFloat(i.radius) <= i.h / 2),
          'the menu of places: round corners, as much room over its rows as under, its rows all as high, in one column inside it, their corners no rounder than the menu\'s', { places, em });
        await shot('claude-styleset-02-places', { features: ['claude-card-styleset'], part: EDITOR,
          expect: 'The command card "Allow this bash command?" with its command in a dark box after a grey "$", and over it a small menu with rounded corners listing "This session", "This project (just you)" (checked, with a faint fill and a thin ring), "This project (shared)" and "All projects", each row the same height. The menu does not touch the card\'s edges.' });
        await f.locator('.cc-place-cover').click({ position: { x: 3, y: 3 } }).catch(() => {});
        await until(async () => !(await f.evaluate(readPlaces)) || null, 5000, 200);
      }
      await answerFirst();
    }

    // SS4. The MCP tool's card: one run of words, the fold button on its first line.
    const mcp = await cardOf('Allow MCP tool');
    if (check(!!mcp, 'the turn asks to call getDiagnostics', mcp || await f.evaluate(readCard, false))) {
      const x = await f.evaluate(readCard, false);
      const want = await f.evaluate(inks, EXPECT.dark);
      frame(x, 'dark', want, 'the MCP tool card');
      /* The tool's name in the second answer is longer than 30 characters: it runs on from the words before it. */
      const name = await f.evaluate(() => {
        const b = document.querySelector('.permission:not(.settled) .perm-actions > button[data-decision] .perm-words b');
        if (!b) return null;
        const w = document.createTreeWalker(b.parentElement, NodeFilter.SHOW_TEXT);
        let n;
        while ((n = w.nextNode()) && !n.data.trim());
        const r = document.createRange();
        r.selectNodeContents(n);
        return { text: b.textContent, long: b.hasAttribute('data-long'), display: getComputedStyle(b).display, top: b.getClientRects()[0].top, wordsTop: r.getClientRects()[0].top };
      });
      check(!!name && name.long && name.display === 'inline' && near(name.top, name.wordsTop),
        'the MCP tool card: the tool\'s long name in the second answer runs on from the words before it, on their line', name);
      await answerFirst();
    }

    // SS5. The question card.
    const ask = await until(() => f.evaluate(readCard, true), 30000, 300);
    if (check(!!ask, 'the turn asks two questions', ask)) {
      await f.evaluate(() => { const b = document.activeElement; if (b && b.blur) b.blur(); });
      await pointerAway(page, f, until);
      /* How far in a header's name is after its ring, which an answered header's is after its tick too. */
      let tabIn = NaN;
      await inThemes('the question card', async (name, want) => {
        const x = await f.evaluate(readCard, true);
        check(round(x.card) && x.card.shadow !== 'none' && same(x.card.bg, want.raised),
          `the question card (${name}): round corners, a shadow and the raised surface`, { card: x.card, want });
        check(onBox(x), `the question card (${name}): as wide as the message box and over it, the box in the middle of a page ${x.vw}px wide`,
          { card: { x: x.card.x, right: x.card.right }, composer: x.composer && { x: x.composer.x, right: x.composer.right }, vw: x.vw });
        check([x.fold, x.close].every((b) => !!b && squareOf(b, x.em) && near(b.w, x.fold.w) && round(b) && same(b.color, want.quiet)) && gapIn(x.close.x - x.fold.right, x.em) && x.close.x - x.fold.right > 0.5
          && Math.abs(mid(x.fold) - mid(x.close)) <= tol(1),
          `the question card (${name}): its fold and cancel buttons alike, square and round, in the quiet ink, side by side on one line, apart and not far`, { fold: x.fold, close: x.close, want: want.quiet });
        tabIn = x.tabName && x.tab ? x.tabName.x - x.tab.x : NaN;
        check(!!x.tab && !!x.tabName && tabIn >= x.tab.size * 0.8 && tabIn <= x.tab.size * 2 && x.tabName.right <= x.tab.right + tol(0.5),
          `the question card (${name}): a header not answered yet has its name a little in, after its ring, inside the header`, { tab: x.tab, name: x.tabName });
        check(!!x.legend && gapIn(x.legend.y - x.head.bottom, x.em * 1.5), `the question card (${name}): the question a little under the row of headers, not over it`, { legend: x.legend, head: x.head });
        check(!!x.last && !!x.submit && gapIn(x.submit.y - x.last.bottom, x.em * 2) && !!x.hint && gapIn(x.hint.y - x.submit.bottom, x.em),
          `the question card (${name}): the main button a little under the last answer, "Esc to cancel" a little under it, nothing over anything`, { last: x.last && x.last.bottom, submit: x.submit, hint: x.hint });
        check(x.hint.size <= x.em + 0.05 && x.hint.size >= x.em * 0.75 && x.hint.line >= x.hint.size * 1.2 && x.hint.line <= x.hint.size * 1.8 && same(x.hint.color, want.quiet),
          `the question card (${name}): "Esc to cancel" no bigger than the chat's text, on lines with room between them, in the quiet ink`, { hint: x.hint, want: want.quiet });
        check(same(x.desc.color, want.quiet) && same(x.num.color, want.quiet) && same(x.radio.edge, want.quiet),
          `the question card (${name}): an answer's description, number and ring's edge in the quiet ink`, { desc: x.desc.color, num: x.num.color, radio: x.radio.edge, want: want.quiet });
        const look = { features: ['claude-card-styleset'], part: EDITOR,
          expect: `A question card in ${name === 'dark' ? 'Dark Modern' : 'Light Modern'} over the message box, with clearly rounded corners and a soft shadow: the headers "Drink" and "Color" at its top left, the chevron and × buttons at its top right; "Which drink?" in bold, the answers "1 Tea" with "Hot leaf tea" under it in grey, "2 Coffee" with "Brewed coffee", "3 Other", each number and ring the same grey as the descriptions; a faint "Next question" bar a clear gap under Other, its words starting near its left end, and "Esc to cancel" in small grey type under it. Nothing is cut at the card's edges.` };
        if (name === 'dark') await shot('claude-styleset-03-question-dark', look);
        else await shot('claude-styleset-03-question-light', look);
      });
      /* The card goes on to the next question only some time after an answer is picked (a timer of the page's own), so
         each answer is picked once the card shows its question, and the next once the pick has marked its header. */
      const pages = (n) => f.evaluate(({ n, words }) => {
        const card = document.querySelector('.question.cc-ask.docked:not(.settled)');
        const tab = card && card.querySelectorAll('.q-tabs .q-tab')[n];
        const field = card && card.querySelector('.q-field:not([hidden])');
        const legend = field && field.querySelector('legend');
        return { active: !!tab && tab.classList.contains('active'), answered: !!tab && tab.classList.contains('answered'), legend: legend ? legend.textContent : null, words };
      }, { n, words: STYLE.questions[n].question });
      let all = true;
      for (let i = 0; i < STYLE.questions.length && all; i++) {
        const asked = STYLE.questions[i];
        const shown = await until(async () => { const p = await pages(i); return p.active && !!p.legend && p.legend.includes(p.words) ? p : null; }, 15000, 100);
        if (!check(!!shown, `the question card shows "${asked.question}" under its header ${asked.header}`, shown || await pages(i))) { all = false; break; }
        await f.locator('.question.cc-ask:not(.settled) .q-field:not([hidden]) .q-option').first().click();
        const marked = await until(async () => { const p = await pages(i); return p.answered ? p : null; }, 15000, 100);
        if (!check(!!marked, `picking an answer of "${asked.question}" marks its header ${asked.header} answered`, marked || await pages(i))) { all = false; break; }
        if (i === 0) {
          const t = await f.evaluate(() => {
            const e = document.querySelector('.question.cc-ask.docked:not(.settled) .q-tab.answered');
            const l = e && e.querySelector('.q-tab-label');
            return e && l ? { at: l.getBoundingClientRect().left - e.getBoundingClientRect().left, size: parseFloat(getComputedStyle(e).fontSize) } : null;
          });
          check(!!t && near(t.at, tabIn), 'the question card: an answered header has its name as far in after its tick as one not answered after its ring', { answered: t, unanswered: tabIn });
        }
      }
      const submit = () => f.evaluate(() => {
        const b = document.querySelector('.question.cc-ask:not(.settled) .perm-actions button.q-submit');
        return b ? { disabled: b.disabled, words: b.textContent } : null;
      });
      const ready = all && await until(async () => { const b = await submit(); return b && !b.disabled && b.words.includes('Submit answers') ? b : null; }, 15000, 100);
      if (all && check(!!ready, 'with both questions answered the main button says Submit answers and can be pressed', ready || await submit())) {
        await f.locator('.question.cc-ask:not(.settled) .perm-actions button.q-submit').first().click();
      }
    }
    /* The turn is over once the page's head says the conversation is idle, which the host sets from the program's
       result. */
    const done = await until(async () => (await f.evaluate(() => document.body.dataset.status || '')) === 'idle' || null, 30000, 300);
    check(!!done, 'the turn ends once the questions are answered', await f.evaluate(() => document.body.innerText.slice(-300)));
  } finally {
    await theme(themeWas || 'Default Dark Modern').catch(() => {});
    if (id) await k.close(id);
    await k.putBack(was).catch(() => {});
    await sleep(500);
  }
}

module.exports = { run, readCard, readPlaces, inks, EXPECT };
