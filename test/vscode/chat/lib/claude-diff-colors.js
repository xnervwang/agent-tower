// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The colours of a change's lines and marks, and a call row's counts, as the Claude Code panel's new look draws them,
 * for test/vscode/chat/run.js on the stand-in claude program (lib/t2-cards.js, the turns of
 * helper/stand-in-turns/claude-card-diff.js and claude-row-diff.js), in Dark Modern, Light Modern and High Contrast.
 * Every colour is compared with the one the panel's own formula gives from the theme's colours, worked out in the page
 * apart from the page's CSS (FORMULAS): a channel off by two at most, an alpha by .01.
 *
 *   a line's fill   added: the theme's inserted text fill turned towards green, at .6 of its alpha (a light theme's
 *                   inserted line fill at .7); removed: its removed text fill at .45 of its alpha or more (a light
 *                   theme's removed line fill); none in a high contrast theme
 *   a line's mark   + and the minus sign in the panel's green and red; a removed line's drawn at a lightness of at
 *                   least .78 in a dark theme; every mark drawn at most .48 in a light one; on a request card held at
 *                   least .76 (dark) or at most .47 (light); semibold in a high contrast theme
 *   not applied     on a card (Show Claude's version) the marks in the text colour, in a row (a declined call) in the
 *                   quiet ink, no line filled
 *   a row's counts  "+1 −1", in the same green and red, at 12/13 of the chat's text, figures of one width
 *
 * The theme is put back as it was.
 */
const fs = require('fs');
const path = require('path');
const C = require('./t2-cards');

const CARD_MESSAGE = '[turn:claude-card-diff] Raise the version and count the items in the total.';
const ROW_MESSAGE = '[turn:claude-row-diff] Raise the version, write the total and raise its limit.';

/* The panel's formulas, from the theme's colours: $P the text colour, $G the page's ground in a tab, $ADDED and
   $REMOVED the green and red of the marks. */
const TURN = 'calc(h + clamp(0, 152 - h, 60) * clamp(0, h - 95, 1))';
const ADD_FG = `oklch(from oklab(from var(--vscode-gitDecoration-addedResourceForeground) l calc(a * 128) calc(b * 128)) l calc(c / 128) ${TURN})`;
const FORMULAS = Object.freeze({
  dark: {
    P: 'oklab(from var(--vscode-foreground) max(l, clamp(0, (l - .45) * 1000, .79)) a b)',
    addBg: `oklch(from oklab(from var(--vscode-diffEditor-insertedTextBackground, #9ccc2c33) l calc(a * 128) calc(b * 128)) l calc(c / 128) ${TURN} / calc(alpha * .6))`,
    delBg: 'oklab(from var(--vscode-diffEditor-removedTextBackground, #ff000033) l a b / max(alpha * .45, min(alpha * 999, .4, .041 / hypot(l - .25, a, b))))',
    added: `color-mix(in srgb, ${ADD_FG} 75%, $P)`,
    removed: 'oklab(from color-mix(in srgb, oklch(from var(--vscode-gitDecoration-deletedResourceForeground) l c calc(h - clamp(0, h - 22, 25) * clamp(0, 46 - h, 1))) 60%, $P) max(l, .76) a b / 1)',
    removedFill: 'oklab(from $REMOVED max(l, .78) calc(a * min(1, .15 / hypot(a, b))) calc(b * min(1, .15 / hypot(a, b))) / alpha)',
    cardAdded: 'oklab(from $ADDED max(l, .76) a b)',
    cardRemoved: 'oklab(from $REMOVED max(l, .76) a b)',
    cardRemovedFill: 'oklab(from oklab(from $REMOVED max(l, .76) a b) max(l, .78) calc(a * min(1, .15 / hypot(a, b))) calc(b * min(1, .15 / hypot(a, b))) / alpha)',
    quiet: 'rgb(from color-mix(in srgb, oklab(from color-mix(in oklab, $P 80%, $G) min(l, .72) a b / 1) 67%, oklch(from $G 1 0 0 / calc(clamp(0, (l - .245) * 8, .3) * clamp(0, (.6 - l) * 20, 1)))) r g b / 1)',
  },
  light: {
    P: 'oklab(from var(--vscode-foreground) min(l, max(.5, (l - .73) * 1000)) a b)',
    addBg: `oklch(from oklab(from var(--vscode-diffEditor-insertedLineBackground, #9bb95533) l calc(a * 128) calc(b * 128)) l calc(c / 128) ${TURN} / calc(alpha * .7))`,
    delBg: 'oklab(from var(--vscode-diffEditor-removedLineBackground, #ff000033) l a b / max(alpha * .4, min(alpha * 999, .4, .034 / hypot(l - .98, a, b))))',
    added: `oklab(from ${ADD_FG} min(l, .48) a b / 1)`,
    removed: 'color-mix(in srgb, var(--vscode-gitDecoration-deletedResourceForeground) 85%, $P)',
    cardAdded: 'oklab(from $ADDED min(l, .47) a b)',
    cardRemoved: 'oklab(from $REMOVED min(l, .47) a b)',
    quiet: 'oklab(from color-mix(in oklab, $P 80%, $G) clamp(.49, l, .51) a b / 1)',
  },
  hc: {
    P: 'var(--vscode-foreground)',
    addBg: 'transparent',
    delBg: 'transparent',
    added: `oklch(from ${ADD_FG} min(l, .82) max(c, .15) h / 1)`,
  },
});

/* In the page: the colours of `formulas` worked out from the theme's colours, each [r, g, b, a] (0..255, a 0..1); in
   a light theme `fill` gives each mark's colour as drawn, at a lightness of at most .48. */
function inks(formulas) {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 1;
  const cx = cv.getContext('2d', { willReadFrequently: true });
  const rgba = (c) => { cx.clearRect(0, 0, 1, 1); cx.fillStyle = '#000'; cx.fillStyle = c; cx.fillRect(0, 0, 1, 1); const d = cx.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], Math.round(d[3] / 255 * 1000) / 1000]; };
  const probe = document.createElement('span');
  document.body.append(probe);
  const G = 'var(--vscode-editor-background)';
  const text = (f) => f.replace(/\$ADDED/g, formulas.added || '').replace(/\$REMOVED/g, formulas.removed || '').replace(/\$P/g, formulas.P).replace(/\$G/g, G);
  const resolve = (f) => { probe.style.color = ''; probe.style.color = f; return probe.style.color ? rgba(getComputedStyle(probe).color) : null; };
  const out = { light: {} };
  for (const [k, f] of Object.entries(formulas)) {
    out[k] = resolve(text(f));
    if (document.body.classList.contains('vscode-light')) out.light[k] = resolve(`oklab(from ${text(f)} min(l, .48) a b / alpha)`);
  }
  probe.remove();
  return out;
}

/* In the page: the lines, marks and counts of the change of the open request `request`, or of the call row whose change
   has `has`. Each colour [r, g, b, a]; null when there is no such change. */
function readMarks(where) {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 1;
  const cx = cv.getContext('2d', { willReadFrequently: true });
  const rgba = (c) => { cx.clearRect(0, 0, 1, 1); cx.fillStyle = '#000'; cx.fillStyle = c; cx.fillRect(0, 0, 1, 1); const d = cx.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], Math.round(d[3] / 255 * 1000) / 1000]; };
  let diff = null;
  if (where.request) {
    const yes = document.querySelector(`#log .permission:not(.settled) button[data-decision][data-request="${where.request}"]`);
    diff = yes && yes.closest('.permission').querySelector('.perm-diff');
  } else diff = [...document.querySelectorAll('#log .tool .tool-diff')].find((d) => !d.hidden && [...d.querySelectorAll('.diff-text')].some((t) => t.textContent.includes(where.has)));
  if (!diff || diff.hidden) return null;
  const lines = [...diff.querySelectorAll('.diff-row')].filter((r) => r.matches('.d-add, .d-del')).map((r) => {
    const s = r.querySelector('.diff-sign');
    const c = s ? getComputedStyle(s) : null;
    return { k: r.classList.contains('d-add') ? 'add' : 'del', t: (r.querySelector('.diff-text') || r).textContent, bg: rgba(getComputedStyle(r).backgroundColor),
      sign: s ? s.textContent : '', color: c ? rgba(c.color) : null, fill: c ? rgba(c.webkitTextFillColor) : null, weight: c ? c.fontWeight : '' };
  });
  const state = where.request ? null : diff.closest('.tool').querySelector('.tool-state');
  const part = (e) => { if (!e) return null; const c = getComputedStyle(e); return { text: e.textContent, color: rgba(c.color), size: parseFloat(c.fontSize), figures: c.fontVariantNumeric }; };
  const body = document.body;
  return { lines, plain: diff.classList.contains('not-applied'), theme: body.dataset.vscodeThemeId || '',
    kind: body.classList.contains('vscode-high-contrast') ? 'hc' : body.classList.contains('vscode-light') ? 'light' : 'dark',
    text: parseFloat(getComputedStyle(body).getPropertyValue('--vscode-chat-font-size')) || 13,
    counts: state && { ...part(state), add: part(state.querySelector('.n-add')), del: part(state.querySelector('.n-del')) },
    removedToken: (() => { const p = document.createElement('span'); p.style.color = 'var(--cc-removed-text)'; body.append(p); const v = rgba(getComputedStyle(p).color); p.remove(); return v; })() };
}

/* Whether colours `a` and `b` are the same within two of a channel and .01 of alpha; two clear colours are the same. */
function same(a, b) {
  if (!a || !b) return false;
  if (a[3] === 0 && b[3] === 0) return true;
  return a.slice(0, 3).every((x, i) => Math.abs(x - b[i]) <= 2) && Math.abs(a[3] - b[3]) <= 0.01;
}

/* t: { page, call, check, shot, until, sleep, frameWith, folder, root } */
async function run(t) {
  const { call } = t;
  const themeWas = await call('return vscode.workspace.getConfiguration("workbench").inspect("colorTheme").globalValue;');
  const setTheme = (id) => call('await vscode.workspace.getConfiguration("workbench").update("colorTheme", arg === null ? undefined : arg, vscode.ConfigurationTarget.Global); return true;',
    id === undefined ? null : id);
  try {
    await steps(t, setTheme);
  } finally {
    await setTheme(themeWas).catch(() => {});
  }
}

async function steps(t, setTheme) {
  const { page, call, check, shot, until, folder } = t;
  const { viaUi } = require('./window').helpers(call);
  const themes = await call(`const all = vscode.extensions.all.flatMap((x) => (x.packageJSON.contributes && x.packageJSON.contributes.themes) || []);
    const pick = (ui, re) => { const x = all.find((y) => y.uiTheme === ui && re.test(y.path || "")); return x ? (x.id || x.label) : null; };
    return { dark: pick("vs-dark", /dark_modern/), light: pick("vs", /light_modern/), hc: pick("hc-black", /hc_black/) };`);
  check(!!themes && !!themes.dark && !!themes.light && !!themes.hc, 'VS Code has its Dark Modern, Light Modern and High Contrast themes to pick', themes);
  if (!themes || !themes.dark || !themes.light || !themes.hc) return;
  const inTheme = async (f, kind, read) => {
    await setTheme(themes[kind]);
    return until(async () => { const x = await f.evaluate(readMarks, read); return x && x.kind === kind && x.theme === themes[kind] ? x : null; }, 20000, 300);
  };
  const expectIn = (f, kind) => f.evaluate(inks, FORMULAS[kind]);
  const lineOf = (x, k) => (x ? x.lines.find((l) => l.k === k) : null);

  /* The lines and marks of `x`, read in `kind`, against the formulas' colours `want`; `card` for a request card's. */
  const checkMarks = (x, want, kind, where, card) => {
    const del = lineOf(x, 'del'), add = lineOf(x, 'add');
    check(!!del && !!add && same(add.bg, want.addBg) && same(del.bg, want.delBg),
      `${where} in ${kind}: an added line on the panel's green fill, a removed one on its red fill${kind === 'hc' ? ', none in high contrast' : ''}`, { add: add && add.bg, del: del && del.bg, want: [want.addBg, want.delBg] });
    if (kind === 'hc') {
      check(!!del && !!add && same(add.color, want.added) && same(del.color, x.removedToken) && add.weight === '600' && del.weight === '600',
        `${where} in high contrast: the + in the panel's green, the minus sign in the page's red, both semibold`, { add, del, want: want.added, red: x.removedToken });
      return;
    }
    const green = card ? want.cardAdded : want.added;
    const red = card ? want.cardRemoved : want.removed;
    check(!!del && !!add && add.sign === '+' && del.sign === '−' && same(add.color, green) && same(del.color, red) && add.weight === '400',
      `${where} in ${kind}: the + and the minus sign in the panel's green and red${card ? ', held to the card\'s lightness' : ''}`, { add, del, want: [green, red] });
    const redFill = kind === 'dark' ? (card ? want.cardRemovedFill : want.removedFill) : (card ? want.light.cardRemoved : want.light.removed);
    const greenFill = kind === 'dark' ? green : (card ? want.light.cardAdded : want.light.added);
    check(!!del && !!add && same(del.fill, redFill) && same(add.fill, greenFill),
      `${where} in ${kind}: ${kind === 'dark' ? 'the minus sign drawn lighter, the + as it is' : 'each mark drawn at a lightness of at most .48'}`, { fills: [add && add.fill, del && del.fill], want: [greenFill, redFill] });
  };

  // DC1-DC4. A request card's lines and marks in the three themes; one change rejected, Show Claude's version not applied.
  const cardTurn = C.turnOf('claude-card-diff');
  C.putFiles(folder, { [cardTurn.EDIT.file]: cardTurn.EDIT.before, [cardTurn.WRITE.file]: cardTurn.WRITE.before });
  const conv = await C.open(t, { channel: 'Stand-in diff colours' });
  if (!conv) return;
  const { f } = conv;
  const cardWith = (pred) => until(async () => { const r = await f.evaluate(C.readCards); return r.cards.find(pred) || null; }, 30000, 300);
  const yes = (request) => C.tap(f, `#log .permission:not(.settled) button[data-decision="allowOnce"][data-request="${request}"]`);
  try {
    await setTheme(themes.dark);
    await C.send(f, CARD_MESSAGE);
    const e = await cardWith((c) => c.label === 'Make this edit to' && c.tool === 'pyproject.toml?');
    if (!check(!!e, 'the Edit of pyproject.toml asks with its card', await f.evaluate(C.readCards))) return;
    for (const kind of ['dark', 'light', 'hc']) {
      const x = await inTheme(f, kind, { request: e.request });
      const want = await expectIn(f, kind);
      checkMarks(x, want, kind, "the Edit's card", true);
      if (kind !== 'dark') continue;
      await shot('diff-colors-01-card-dark', { features: ['claude-diff-colors'], part: C.EDITOR,
        expect: 'The card "Make this edit to pyproject.toml?" in Dark Modern: its removed line "version = "0.4.0"" on a red fill with a pale red minus sign, its added line "version = "0.5.0"" on a green fill with a pale green +. Not: a yellow-green fill on the added line, or an orange minus sign.' });
    }
    await shot('diff-colors-02-card-high-contrast', { features: ['claude-diff-colors'], part: C.EDITOR,
      expect: 'The same card in High Contrast: no fill on either line, the + in a bright green and the minus sign in a bright red, both semibold. Not: a red or green fill behind a line.' });
    await setTheme(themes.dark);
    await yes(e.request);
    const w = await cardWith((c) => c.label === 'Allow write to' && c.tool === 'total.js?');
    if (!check(!!w, 'the Write of total.js asks with its card', await f.evaluate(C.readCards))) return;
    const reject = page.locator(`${C.EDITOR} [aria-label="Reject this change"]`).first();
    const barShown = await reject.waitFor({ state: 'visible', timeout: 15000 }).then(() => true, () => false);
    check(barShown, "the write's diff opens beside the conversation with a bar on its first change", barShown);
    if (barShown) await viaUi('agentTower.chat.rejectChange', () => reject.click());
    const noted = barShown ? await until(async () => { const c = (await f.evaluate(C.readCards)).cards.find((x) => x.request === w.request); return c && c.version === 'Show Claude’s version' ? c : null; }, 15000, 300) : null;
    check(!!noted, "one change rejected, the card offers Show Claude's version", noted);
    if (noted) {
      await C.tap(f, '#log .permission:not(.settled) .cc-file-version');
      for (const kind of ['dark', 'light', 'hc']) {
        const x = await inTheme(f, kind, { request: w.request });
        const want = await expectIn(f, kind);
        const marks = x ? x.lines : [];
        const text = kind === 'light' ? want.light.P : want.P;
        check(!!x && x.plain && marks.length > 0 && marks.every((l) => l.bg[3] === 0 && same(l.color, want.P) && same(l.fill, text)),
          `Show Claude's version in ${kind}: the change not applied, no line filled, every mark in the text colour`, { plain: x && x.plain, marks, want: want.P });
        if (kind === 'dark') {
          await shot('diff-colors-03-card-claudes-version', { features: ['claude-diff-colors'], part: C.EDITOR,
            expect: 'The card "Allow write to total.js?" with "Hide Claude\'s version": every line of Claude\'s change on the box\'s own background, its + and minus signs in the light grey of the text, as bright as the code. Not: a red or green line, a green + or a red minus sign, or signs fainter than the text.' });
        }
      }
      await setTheme(themes.dark);
    }
    await yes(w.request);
    const ended = await until(async () => { const r = await f.evaluate(C.readCards); return r.status === 'idle' && r.log.includes(cardTurn.DONE) ? r : null; }, 30000, 300);
    check(!!ended && !ended.errors.length, 'the turn ends, and the page logs no error', ended && { errors: ended.errors });

    // DC5. The Edit's row once it is answered: its lines and marks in the three themes, its counts "+1 −1".
    const has = cardTurn.EDIT.new;
    const bring = () => f.evaluate((h) => { const d = [...document.querySelectorAll('#log .tool .tool-diff')].find((x) => !x.hidden && x.textContent.includes(h)); if (d) d.closest('.tool').scrollIntoView({ block: 'center' }); return !!d; }, has);
    await bring();
    for (const kind of ['dark', 'light', 'hc']) {
      const x = await inTheme(f, kind, { has });
      const want = await expectIn(f, kind);
      checkMarks(x, want, kind, "the Edit's row", false);
      const c = x && x.counts;
      const size = x ? x.text * 12 / 13 : 0;
      check(!!c && c.text === '+1 −1' && !!c.add && !!c.del && c.add.text === '+1' && c.del.text === '−1',
        `the Edit's row in ${kind} counts "+1 −1", with a minus sign`, c);
      check(!!c && Math.abs(c.size - size) <= 0.5 && c.add && Math.abs(c.add.size - size) <= 0.5 && /tabular-nums/.test(c.figures),
        `its counts at 12/13 of the chat's text, ${size.toFixed(2)}px, their figures of one width`, c && { size: c.size, want: size, figures: c.figures });
      check(!!c && !!c.add && !!c.del && same(c.add.color, want.added) && same(c.del.color, kind === 'hc' ? x.removedToken : want.removed),
        `and in the panel's green and red, as its marks`, c && { add: c.add.color, del: c.del.color, want: [want.added, kind === 'hc' ? x.removedToken : want.removed] });
      if (kind === 'hc') continue;
      await bring();
      if (kind === 'dark') {
        await shot('diff-colors-04-row-dark', { features: ['claude-diff-colors'], part: C.EDITOR,
          expect: 'In Dark Modern the Edit row of pyproject.toml, open, "+1 −1" at its right end in green and red, its minus a long minus sign: the removed line "version = "0.4.0"" on a red fill with a pale red minus sign, the added "version = "0.5.0"" on a green fill with a pale green +. Not: "+1 -1" with a short hyphen, or a yellow-green fill.' });
      } else {
        await shot('diff-colors-05-row-light', { features: ['claude-diff-colors'], part: C.EDITOR,
          expect: 'In Light Modern the same Edit row: "+1 −1" in a dark green and a dark red, the removed line on a pale red fill with a dark red minus sign, the added one on a pale green fill with a dark green +. Not: fills as strong as in the dark theme, or light-coloured signs.' });
      }
    }
    await setTheme(themes.dark);
  } finally {
    await page.mouse.move(5, 5).catch(() => {});
    await conv.close();
  }

  // DC6. A declined Edit's row: its change not applied, its marks in the quiet ink.
  const rowTurn = C.turnOf('claude-row-diff');
  C.putFiles(folder, { [rowTurn.EDIT.file]: rowTurn.EDIT.before });
  fs.rmSync(path.join(folder, rowTurn.WRITE.file), { force: true });
  const conv2 = await C.open(t, { channel: 'Stand-in declined colours' });
  if (!conv2) return;
  const f2 = conv2.f;
  const cardIn = (pred) => until(async () => { const r = await f2.evaluate(C.readCards); return r.cards.find(pred) || null; }, 30000, 300);
  const answer = (request, decision) => C.tap(f2, `#log .permission:not(.settled) button[data-decision="${decision}"][data-request="${request}"]`);
  try {
    await C.send(f2, ROW_MESSAGE);
    for (const [label, tool, decision] of [['Make this edit to', 'pyproject.toml?', 'allowOnce'], ['Allow write to', 'total.js?', 'allowOnce'], ['Make this edit to', 'total.js?', 'deny']]) {
      const c = await cardIn((x) => x.label === label && x.tool === tool);
      if (!check(!!c, `the ${label} ${tool} card asks`, await f2.evaluate(C.readCards))) return;
      await answer(c.request, decision);
    }
    const ended = await until(async () => { const r = await f2.evaluate(C.readCards); return r.status === 'idle' && r.log.includes('the limit stays at 10') ? r : null; }, 30000, 300);
    check(!!ended, 'the turn with a declined edit ends', ended && { errors: ended.errors });
    await f2.evaluate((h) => { const d = [...document.querySelectorAll('#log .tool .tool-diff')].find((x) => !x.hidden && x.textContent.includes(h)); if (d) d.closest('.tool').scrollIntoView({ block: 'center' }); }, rowTurn.DENIED.new);
    for (const kind of ['dark', 'light']) {
      const x = await inTheme(f2, kind, { has: rowTurn.DENIED.new });
      const want = await expectIn(f2, kind);
      const marks = x ? x.lines : [];
      const quiet = kind === 'light' ? want.light.quiet : want.quiet;
      check(!!x && x.plain && marks.length === 2 && marks.every((l) => l.bg[3] === 0 && same(l.color, want.quiet) && same(l.fill, quiet)),
        `the declined Edit's row in ${kind}: no line filled, its marks in the quiet ink`, { plain: x && x.plain, marks, want: want.quiet });
      if (kind === 'dark') {
        await shot('diff-colors-06-declined-row', { features: ['claude-diff-colors'], part: C.EDITOR,
          expect: 'The declined Edit row of total.js, marked Declined: "const LIMIT = 10;" and "const LIMIT = 12;" on the box\'s own background, the + and minus signs grey, fainter than the code. Not: a red or green line, or a green + and a red minus sign.' });
      }
    }
  } finally {
    await page.mouse.move(5, 5).catch(() => {});
    await conv2.close();
  }
}

module.exports = { run, readMarks, inks, same, FORMULAS };
