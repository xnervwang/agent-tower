// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The underline of the characters a changed line changed, on a Claude Code page, as the Claude Code panel's new look
 * draws it, measured in the window (getComputedStyle) for test/vscode/chat/run.js on the stand-in claude program
 * (lib/t2-cards.js, the turn of helper/stand-in-turns/claude-word-underline.js), in Dark Modern, Light Modern, Default
 * High Contrast and High Contrast Light, on the request card and on the call's row:
 *
 *   dark, light       no underline
 *   high contrast     dark or light: a 2px line 3px under the text, through the letters' descenders, in the panel's
 *                     green on an added line, the theme's added files' colour turned towards green, and in its red on a
 *                     removed one, the theme's deleted files' colour; a declined edit's row in the text's own colour
 *
 * Colours are compared with those the panel's formulas give from the theme's colours, worked out in the page, a channel
 * off by two at most; lengths within half a pixel. The theme is put back.
 */
const C = require('./t2-cards');
const SP = require('./screen-px');

const MESSAGE = '[turn:claude-word-underline] Rename the plan and hand it to finance.';
/* The panel's green and red of a change, from the theme's colours; the green as the theme gives it, for the check that
   the panel's is turned from it. */
const GREEN = 'oklch(from oklab(from var(--vscode-gitDecoration-addedResourceForeground) l calc(a * 128) calc(b * 128)) l calc(c / 128) calc(h + clamp(0, 152 - h, 60) * clamp(0, h - 95, 1)))';
const RED = 'var(--vscode-gitDecoration-deletedResourceForeground)';
const RAW_GREEN = 'var(--vscode-gitDecoration-addedResourceForeground)';
const NEAR = 0.5;

/* In the page: the marked characters of the open request card's change (`where.card`) or of the call row whose change
   has a line with `where.has`: each { k ('+' or '-'), t, line, thickness, offset, skip, under (the underline's colour),
   ink (the text's) }; whether the change is drawn not applied; the theme it is read in; the panel's green and red, and
   the theme's own green, worked out from the theme's colours. Colours [r, g, b, a]. Null when there is no such change. */
function readWords(where) {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 1;
  const cx = cv.getContext('2d', { willReadFrequently: true });
  const rgba = (c) => { cx.clearRect(0, 0, 1, 1); cx.fillStyle = '#000'; cx.fillStyle = c; cx.fillRect(0, 0, 1, 1); const d = cx.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], Math.round(d[3] / 255 * 1000) / 1000]; };
  const resolve = (expr) => { const p = document.createElement('span'); p.style.color = expr; document.body.append(p); const v = rgba(getComputedStyle(p).color); p.remove(); return v; };
  const shown = (e) => !!e && !e.hidden && e.getClientRects().length > 0;
  let diff = null;
  if (where.card) { const c = document.querySelector('#log .permission:not(.settled)'); diff = c && c.querySelector('.perm-diff'); } else {
    diff = [...document.querySelectorAll('#log .tool .tool-diff')].find((d) => shown(d) && [...d.querySelectorAll('.diff-text')].some((t) => t.textContent.includes(where.has)));
  }
  if (!shown(diff)) return null;
  const words = [...diff.querySelectorAll('.cc-word')].filter(shown).map((w) => {
    const c = getComputedStyle(w);
    const row = w.closest('.diff-row');
    return {
      k: row && row.classList.contains('d-add') ? '+' : row && row.classList.contains('d-del') ? '-' : '', t: w.textContent,
      line: c.textDecorationLine, thickness: parseFloat(c.textDecorationThickness), offset: parseFloat(c.textUnderlineOffset), skip: c.textDecorationSkipInk,
      under: rgba(c.textDecorationColor), ink: rgba(c.color),
    };
  });
  const body = document.body;
  const kind = body.classList.contains('vscode-high-contrast-light') ? 'hcLight' : body.classList.contains('vscode-high-contrast') ? 'hc' : body.classList.contains('vscode-light') ? 'light' : 'dark';
  return { words, plain: diff.classList.contains('not-applied'), kind, theme: body.dataset.vscodeThemeId || '',
    green: resolve(where.green), red: resolve(where.red), raw: resolve(where.raw) };
}

/* Whether colours `a` and `b` are the same within two of a channel and .01 of alpha. */
const same = (a, b) => !!a && !!b && a.slice(0, 3).every((x, i) => Math.abs(x - b[i]) <= 2) && Math.abs(a[3] - b[3]) <= 0.01;
/* A length as the screen draws it: within one screen pixel too where the window is zoomed out (screen-px.js). */
let PX = 1;
const near = (a, b, d = 0.5) => SP.near(a, b, PX, d);
const HIGH = ['hc', 'hcLight'];
const NAMES = { dark: 'Dark Modern', light: 'Light Modern', hc: 'Default High Contrast', hcLight: 'High Contrast Light' };

/* t: { page, call, check, shot, until, sleep, frameWith, folder, root } */
async function run(t) {
  PX = await SP.screenPx(t.page);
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
  const { page, call, check, shot, until, frameWith, folder } = t;
  const themes = await call(`const all = vscode.extensions.all.flatMap((x) => (x.packageJSON.contributes && x.packageJSON.contributes.themes) || []);
    const pick = (ui, re) => { const x = all.find((y) => y.uiTheme === ui && re.test(y.path || "")); return x ? (x.id || x.label) : null; };
    return { dark: pick("vs-dark", /dark_modern/), light: pick("vs", /light_modern/), hc: pick("hc-black", /hc_black/), hcLight: pick("hc-light", /hc_light/) };`);
  if (!check(!!themes && !!themes.dark && !!themes.light && !!themes.hc && !!themes.hcLight, 'VS Code has its Dark Modern, Light Modern, Default High Contrast and High Contrast Light themes to pick', themes)) return;
  const { PLAN, RENAME, OWNER, DONE } = C.turnOf('claude-word-underline');
  C.putFiles(folder, { [PLAN.file]: PLAN.before });
  const conv = await C.open(t, { channel: 'Stand-in word underline' });
  if (!conv) return;
  let { f } = conv;
  const read = (where) => f.evaluate(readWords, { green: GREEN, red: RED, raw: RAW_GREEN, ...where });
  /* The marked characters of `where` once the page is drawn in theme `kind`, a mark on each of its two lines, and `ready`
     holds of them. */
  const inTheme = async (kind, where, ready = () => true) => {
    await setTheme(themes[kind]);
    return until(async () => {
      const x = await read(where);
      return x && x.kind === kind && x.theme === themes[kind] && x.words.some((w) => w.k === '+') && x.words.some((w) => w.k === '-') && ready(x) ? x : null;
    }, 20000, 300);
  };
  const cardWith = (pred) => until(async () => { const r = await f.evaluate(C.readCards); return r.cards.find(pred) || null; }, 30000, 300);
  const answer = (request, decision) => C.tap(f, `#log .permission:not(.settled) button[data-decision="${decision}"][data-request="${request}"]`);
  const bring = (has) => f.evaluate((h) => { const x = [...document.querySelectorAll('#log .tool .tool-diff')].find((y) => !y.hidden && y.textContent.includes(h)); if (x) x.closest('.tool').scrollIntoView({ block: 'center' }); return !!x; }, has);
  const show = (w) => ({ k: w.k, t: w.t, line: w.line, thickness: w.thickness, offset: w.offset, skip: w.skip, under: w.under, ink: w.ink });

  /* The marked characters of `x`, `what` read in theme `kind`: none underlined in a dark or light theme; in a high
     contrast one each 2px, 3px down, through the descenders, in the panel's green or red, or, `plain`, in the text's
     colour. */
  const checkWords = (x, kind, what, plain = false) => {
    const all = x ? x.words : [];
    const name = `${what} in ${NAMES[kind]}`;
    if (!HIGH.includes(kind)) {
      check(all.length >= 2 && all.every((w) => w.line === 'none'), `${name}: no changed character is underlined`, all.map(show));
      return;
    }
    check(all.length >= 2 && all.every((w) => w.line === 'underline' && near(w.thickness, 2) && near(w.offset, 3) && w.skip === 'none'),
      `${name}: each changed character is underlined 2px, 3px under the text, through its descenders`, all.map(show));
    if (plain) {
      check(all.every((w) => same(w.under, w.ink)), `${name}: each underline in the text's own colour`, all.map(show));
      return;
    }
    const add = all.filter((w) => w.k === '+'), del = all.filter((w) => w.k === '-');
    check(add.length > 0 && add.every((w) => same(w.under, x.green)), `${name}: an added line's in the panel's green, the theme's added files' colour turned towards green`, { add: add.map(show), green: x.green });
    check(del.length > 0 && del.every((w) => same(w.under, x.red)), `${name}: a removed line's in the panel's red, the theme's deleted files' colour`, { del: del.map(show), red: x.red });
    /* High Contrast Light's added files' colour is an olive the turn moves well towards green. */
    if (kind === 'hcLight') check(!same(x.green, x.raw) && add.every((w) => !same(w.under, x.raw)), `${name}: and that green is not the theme's olive as it is`, { green: x.green, raw: x.raw });
  };

  try {
    await setTheme(themes.dark);
    await C.send(f, MESSAGE);

    // WU1. The first Edit's card: "budget" removed and "planner" added.
    const e = await cardWith((c) => c.label === 'Make this edit to' && c.tool === 'plan.py?');
    if (!check(!!e, 'the Edit of plan.py asks with its card', await f.evaluate(C.readCards))) return;
    for (const kind of ['dark', 'light', 'hc', 'hcLight']) {
      const x = await inTheme(kind, { card: true });
      checkWords(x, kind, "the Edit's card");
      if (x && kind === 'hc') check(x.words.some((w) => w.t === RENAME.removed) && x.words.some((w) => w.t === RENAME.added), `the card marks "${RENAME.removed}" and "${RENAME.added}"`, x.words.map(show));
      if (kind === 'hc') {
        await shot('word-underline-01-card-hc', { features: ['claude-word-underline'], part: C.EDITOR,
          expect: 'The card "Make this edit to plan.py?" in Default High Contrast: in the removed line NAME = "budget" the word budget underlined with a thick red line, in the added line NAME = "planner" the word planner underlined with a thick light green line, each a little below the letters; the card shows those two lines only. Not: a fill behind either word, the quotes or NAME underlined.' });
      }
      if (kind === 'hcLight') {
        await shot('word-underline-02-card-hc-light', { features: ['claude-word-underline'], part: C.EDITOR,
          expect: 'The same card in High Contrast Light, on white: budget underlined with a thick dark red line, planner with a thick dark green line, not an olive or yellowish one. Not: a fill behind either word, the quotes or NAME underlined.' });
      }
    }
    await setTheme(themes.dark);
    await answer(e.request, 'allowOnce');

    // WU2. The second Edit, declined.
    const d = await cardWith((c) => c.label === 'Make this edit to' && c.tool === 'plan.py?' && c.request !== e.request);
    if (!check(!!d, 'the second Edit of plan.py asks with its card', await f.evaluate(C.readCards))) return;
    await answer(d.request, 'deny');
    const ended = await until(async () => { const r = await f.evaluate(C.readCards); return r.status === 'idle' && r.log.includes(DONE) ? r : null; }, 30000, 300);
    check(!!ended && !ended.errors.length, 'the turn ends, and the page logs no error', ended && { errors: ended.errors });
    f = await frameWith(page, '#input', 20000, conv.id) || f;

    // WU3. The first Edit's row, and the declined one's, drawn not applied.
    for (const kind of ['dark', 'light', 'hc', 'hcLight']) {
      await bring(RENAME.added);
      checkWords(await inTheme(kind, { has: RENAME.added }, (x) => !x.plain), kind, "the Edit's row");
      await bring(OWNER.added);
      const declined = await inTheme(kind, { has: OWNER.added }, (x) => x.plain);
      check(!!declined && declined.plain, `the declined Edit's row in ${NAMES[kind]} draws its change not applied`, declined && declined.plain);
      checkWords(declined, kind, "the declined Edit's row", true);
      if (kind === 'hcLight') {
        await bring(RENAME.added);
        await shot('word-underline-03-rows-hc-light', { features: ['claude-word-underline'], part: C.EDITOR,
          expect: 'In High Contrast Light the Edit row of plan.py: budget underlined with a thick dark red line, planner with a thick dark green line, as on its card. Further down the declined Edit row: ops and finance underlined in the same black as their letters, no red or green on that row. Not: a fill behind a word, an olive underline.' });
      }
    }
  } finally {
    await setTheme(themes.dark).catch(() => {});
    await page.mouse.move(5, 5).catch(() => {});
    await conv.close();
  }
}

module.exports = { run, readWords, GREEN, RED };
