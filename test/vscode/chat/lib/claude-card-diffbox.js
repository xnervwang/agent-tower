// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The box Claude Code's request card for a file draws its change in, as the Claude Code panel's new look draws it,
 * measured in the window (getComputedStyle and the parts' boxes) for test/vscode/chat/run.js on the stand-in claude
 * program (helper/stand-in-turns/claude-card-diffbox.js), in Dark Modern, Light Modern and Default High Contrast.
 *
 * The box is the card's dark well (#0000003d in a dark theme, #00000008 in a light one, nothing in a high contrast
 * one), with its corners rounded alike and an edge as wide all round drawn in nothing, the well under it, or in the
 * theme's contrast border in a high contrast theme; clear under the folder line over it and close to it, the answers
 * clear under it and not far from it. The text of its first line is as far under its top as that of its last is over
 * its bottom; a line added or removed that comes first or last has its fill reach the edge, an unchanged one leaves some
 * of the well. Colours are compared with the theme's own, worked out in the page, a channel off by one at most;
 * positions within half a pixel.
 *
 * A Write of a new file shows a box whose lines are all added; an Edit of it one whose first line is unchanged and whose
 * last is added. The theme and the channel setting are put back as they were.
 */
const path = require('path');
const { kit, sentIn } = require('./t1-menu');
const { BOX } = require('../helper/stand-in-turns/claude-card-diffbox');
const SP = require('./screen-px');

const EDITOR = '#workbench\\.parts\\.editor';
const MESSAGE = '[turn:claude-card-diffbox] Write the notes and revise them.';
const THEMES = Object.freeze([
  ['dark', 'Default Dark Modern', 'vscode-dark', { well: '#0000003d', edge: 'transparent' }],
  ['light', 'Default Light Modern', 'vscode-light', { well: '#00000008', edge: 'transparent' }],
  ['hc', 'Default High Contrast', 'vscode-high-contrast', { well: 'transparent', edge: 'var(--vscode-contrastBorder)' }],
]);

/* In the page: the open request card's change box, what is over and under it, and its lines; colours as
   [r, g, b, a] (0..255, a 0..1), and `want`'s colours worked out the same way. */
function readBox(want) {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 1;
  const cx = cv.getContext('2d', { willReadFrequently: true });
  const rgba = (c) => { cx.clearRect(0, 0, 1, 1); cx.fillStyle = '#000'; cx.fillStyle = c; cx.fillRect(0, 0, 1, 1); const d = cx.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], Math.round(d[3] / 255 * 1000) / 1000]; };
  const resolve = (expr) => { const p = document.createElement('span'); p.style.color = expr; document.body.append(p); const v = getComputedStyle(p).color; p.remove(); return rgba(v); };
  const shown = (e) => !!e && e.getClientRects().length > 0;
  const card = document.querySelector('#log .permission:not(.settled)');
  const box = card && card.querySelector('.perm-diff');
  if (!shown(box)) return null;
  const c = getComputedStyle(box), b = box.getBoundingClientRect();
  const sibling = (dir) => { let e = box[dir]; while (e && !shown(e)) e = e[dir]; return e; };
  const prev = sibling('previousElementSibling'), next = sibling('nextElementSibling');
  const rows = [...box.querySelectorAll('.diff-row')].filter(shown).map((r) => {
    const q = r.getBoundingClientRect(), t = (r.querySelector('.diff-text') || r).getBoundingClientRect();
    return { k: r.classList.contains('d-add') ? 'add' : r.classList.contains('d-del') ? 'del' : 'ctx', top: q.top, bottom: q.bottom, textTop: t.top, textBottom: t.bottom,
      bg: rgba(getComputedStyle(r).backgroundColor) };
  });
  const four = (k) => ['Top', 'Right', 'Bottom', 'Left'].map((s) => c[k.replace('*', s)]);
  return {
    file: (card.querySelector('.perm-title') || {}).textContent || '',
    top: b.top, bottom: b.bottom, bg: rgba(c.backgroundColor), clip: c.backgroundClip,
    edges: four('border*Width').map(parseFloat), edgeStyles: four('border*Style'), edgeColors: four('border*Color').map(rgba),
    radii: ['TopLeft', 'TopRight', 'BottomRight', 'BottomLeft'].map((s) => c[`border${s}Radius`]),
    margin: [parseFloat(c.marginTop), parseFloat(c.marginBottom)], pad: [parseFloat(c.paddingTop), parseFloat(c.paddingBottom)],
    prev: prev ? { cls: prev.className, bottom: prev.getBoundingClientRect().bottom } : null,
    next: next ? { cls: next.className, top: next.getBoundingClientRect().top, margin: parseFloat(getComputedStyle(next).marginTop) } : null,
    rows, want: { well: resolve(want.well), edge: resolve(want.edge) }, em: parseFloat(getComputedStyle(document.body).getPropertyValue('--vscode-chat-font-size')) || 13,
  };
}

/* Whether colours `a` and `b` ([r, g, b, a]) are the same, a channel off by one at most; two clear ones are the same. */
const same = (a, b) => !!a && !!b && ((a[3] === 0 && b[3] === 0) || (a.slice(0, 3).every((v, i) => Math.abs(v - b[i]) <= 1) && Math.abs(a[3] - b[3]) <= 0.01));
/* A length as the screen draws it: within one screen pixel too where the window is zoomed out (screen-px.js). */
let PX = 1;
/* A tolerance of `d` pixels, or one screen pixel where the window is zoomed out and that is more (screen-px.js). */
const tol = (d) => (PX > 1 ? Math.max(d, PX) : d);
const near = (a, b, d = 0.5) => SP.near(a, b, PX, d);

/* t: { page, call, check, shot, until, sleep, folder, root } */
async function run(t) {
  PX = await SP.screenPx(t.page);
  const { page, call, check, shot, until, sleep, folder, root } = t;
  const k = kit(t);
  const was = await k.channels();
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (id) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', id);
  const log = path.join(root, 'claude-card-diffbox.jsonl');
  let id = '';
  try {
    await k.standIn('Stand-in diff box', '', log);
    const trust = await k.trust(folder);
    check(!!trust && trust.trusted, 'the workspace folder is trusted for Claude Code, as Claude Code records it', trust);
    const c = await k.open();
    id = c.id;
    const f = c.f;
    if (!check(!!f && (await f.evaluate(() => document.body.dataset.agent)) === 'Claude Code', 'New Claude Code Conversation opens a Claude Code chat page in a tab of its own', c.id)) return;
    const went = await k.send(f, log, MESSAGE);
    check(went && !!(await k.readIn(log, (w) => w.startsWith('[turn:claude-card-diffbox]'))), 'the message goes to the stand-in program', sentIn(log));

    /* The card's box whose title names `tool`, once it is drawn. */
    const boxOf = (tool) => until(async () => {
      const x = await f.evaluate(readBox, THEMES[0][3]);
      return x && x.rows.length && new RegExp(tool).test(x.file) ? x : null;
    }, 30000, 300);
    const answerFirst = async () => {
      await f.locator('.permission:not(.settled) .perm-actions > button[data-decision="allowOnce"]').first().click();
      await until(async () => !(await f.evaluate(readBox, THEMES[0][3])) || null, 15000, 200);
      await sleep(300);
    };
    /* The box `x` in theme `name`, its lines first `first` and last `last` of their kind. */
    const measure = (x, name, what) => {
      check(same(x.bg, x.want.well) && x.clip === 'border-box', `${what} (${name}): the box in the card's dark well, under its edge too`, { bg: x.bg, clip: x.clip, want: x.want.well });
      check(x.edges[0] > 0 && x.edges.every((w) => near(w, x.edges[0])) && x.edgeStyles.every((s) => s === 'solid') && x.edgeColors.every((e) => same(e, x.want.edge)),
        `${what} (${name}): an edge as wide all round, ${name === 'hc' ? 'in the theme\'s contrast border' : 'drawn in nothing'}`, { edges: x.edges, styles: x.edgeStyles, colors: x.edgeColors, want: x.want.edge });
      check(parseFloat(x.radii[0]) > 0 && x.radii.every((r) => r === x.radii[0]), `${what} (${name}): its corners rounded, all four alike`, x.radii);
      const over = x.prev ? x.top - x.prev.bottom : null, under = x.next ? x.next.top - x.bottom : null;
      check(!!x.prev && !!x.next && over >= -tol(0.5) && over <= x.em && under >= -tol(0.5) && under <= 2 * x.em,
        `${what} (${name}): clear under the folder line and close to it, the answers clear under it and not far from it`, { over, under, em: x.em, top: x.top, bottom: x.bottom, prev: x.prev, next: x.next });
      const r0 = x.rows[0], rn = x.rows[x.rows.length - 1];
      const roomOver = r0.textTop - x.top, roomUnder = x.bottom - rn.textBottom;
      check(roomOver > x.edges[0] && roomUnder > x.edges[0] && near(roomOver, roomUnder, 1),
        `${what} (${name}): the first line's text as far under the box's top as the last line's is over its bottom, both clear of the edge`, { pad: x.pad, first: roomOver, last: roomUnder });
      const reach = (r, at) => (r.k === 'ctx' ? at > x.edges[0] + 0.5 : near(at, x.edges[0]));
      check(reach(r0, r0.top - x.top) && reach(rn, x.bottom - rn.bottom),
        `${what} (${name}): a first or last line added or removed has its fill reach the box's edge, an unchanged one leaves some of the well`,
        { first: { k: r0.k, at: r0.top - x.top }, last: { k: rn.k, at: x.bottom - rn.bottom } });
    };
    const inThemes = async (what, after) => {
      for (const [name, idOf, kind, want] of THEMES) {
        await theme(idOf);
        await until(async () => (await f.evaluate((x) => document.body.classList.contains(x), kind)) || null, 15000, 200);
        await sleep(400);
        const x = await f.evaluate(readBox, want);
        if (check(!!x, `${what} (${name}): the card shows its change`, x)) measure(x, name, what);
        if (after) await after(name);
      }
      await theme('Default Dark Modern');
      await sleep(300);
    };

    // DB1. The Write card: every line of its change added.
    const write = await boxOf('write');
    if (check(!!write, `the turn asks to write ${BOX.file}, its card showing the new lines`, write)) {
      await inThemes('the Write card', null);
      await answerFirst();
    }

    // DB2. The Edit card: its first line unchanged, its last added.
    const edit = await boxOf('edit');
    if (check(!!edit && edit.rows[0].k === 'ctx' && edit.rows[edit.rows.length - 1].k === 'add', `the turn asks to edit ${BOX.file}, its change from an unchanged line to an added one`, edit)) {
      await inThemes('the Edit card', async (name) => {
        const words = { dark: 'Dark Modern', light: 'Light Modern', hc: 'Default High Contrast' }[name];
        const box = name === 'hc' ? 'a box with a thin light-blue edge and rounded corners, nothing filled in it'
          : `a ${name === 'dark' ? 'darker' : 'slightly greyer'} box than the card, with rounded corners and no line drawn round it`;
        const lines = name === 'hc' ? '"second line" after a red minus sign and "second line, revised" after a green plus sign, neither line filled'
          : '"second line" on a red fill and "second line, revised" on a green one, the green running to the box\'s bottom edge';
        const not = name === 'hc' ? 'a box with no edge, a box that touches the folder line' : 'a box that touches the folder line, a frame round the box, a strip of the box\'s colour between the green line and its bottom edge';
        const look = { features: ['claude-card-diffbox'], part: EDITOR,
          expect: `A Claude Code chat tab in ${words} with the request card "Make this edit to notes.txt?": under the title the grey folder "box" and the counts; then the change in ${box}, its corners clearly rounded: "first line" unchanged with a little room over it inside the box, then ${lines}; then a small gap and the answers "1 Yes", a second Yes and "3 No". Not: ${not}.` };
        if (name === 'dark') await shot('card-diffbox-01-edit-dark', look);
        else if (name === 'light') await shot('card-diffbox-02-edit-light', look);
        else await shot('card-diffbox-03-edit-hc', look);
      });
      await answerFirst();
    }
    const done = await until(async () => (await f.evaluate(() => document.body.dataset.status || '')) === 'idle' || null, 30000, 300);
    check(!!done, 'the turn ends once both are answered', await f.evaluate(() => document.body.innerText.slice(-300)));
  } finally {
    await theme(themeWas || 'Default Dark Modern').catch(() => {});
    if (id) await k.close(id);
    await k.putBack(was).catch(() => {});
    await sleep(500);
  }
}

module.exports = { run, readBox, THEMES };
