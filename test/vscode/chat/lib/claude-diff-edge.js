// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The left edge of a change's lines on a Claude Code page, as the Claude Code panel's new look draws it, measured in the
 * window (getComputedStyle and the lines' boxes) for test/vscode/chat/run.js on the stand-in claude program
 * (lib/t2-cards.js, the turn of helper/stand-in-turns/claude-diff-edge.js), in Dark Modern, Light Modern and High
 * Contrast, on the request card and on the call's row:
 *
 *   every theme       each line's text 10px in from its left side
 *   dark, light       a line added or removed with a clear 2px edge and 8px after it
 *   high contrast     a 3px bar and 7px after it: the green of an added line, the theme's added files' colour turned
 *                     towards green; the red of a removed one, the theme's deleted files' colour; in one column a 1px
 *                     red line over the first of the two removed lines and under the last, and that last line 2px
 *                     higher than in a dark theme; side by side the bars and no red lines
 *   no edge           a whole file's text (a new file's Write) and a declined edit's row
 *
 * Colours are compared with those the panel's formulas give from the theme's colours, worked out in the page, a channel
 * off by two at most; lengths within half a pixel. The theme, the side bars and the editor's groups are put back.
 */
const fs = require('fs');
const path = require('path');
const C = require('./t2-cards');
const { roomFor } = require('./claude-two-sides');
const SP = require('./screen-px');

const MESSAGE = '[turn:claude-diff-edge] Fold the monthly helper, write the total and rename the plan.';
/* The panel's green and red of a change's lines, from the theme's colours. */
const GREEN = 'oklch(from oklab(from var(--vscode-gitDecoration-addedResourceForeground) l calc(a * 128) calc(b * 128)) l calc(c / 128) calc(h + clamp(0, 152 - h, 60) * clamp(0, h - 95, 1)))';
const RED = 'var(--vscode-gitDecoration-deletedResourceForeground)';
const NEAR = 0.5;

/* In the page: the lines of the open request card's change (`where.card`) or of the call row whose change has a line
   with `where.has`: each { k, t, side, at (its text's distance from its left side), edge { width, style, color },
   pad { left, bottom }, height, over, under, ink (the colour of the lines its shadow rules) }; the theme it is read
   in; the panel's green and red worked out from the theme's colours. Colours [r, g, b, a]. Null when there is no such
   change. */
function readEdges(where) {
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
  /* The parts of a computed box-shadow between its commas outside brackets, each { y, color }. */
  const shadows = (s) => {
    if (!s || s === 'none') return [];
    const parts = [];
    let depth = 0, cur = '';
    for (const ch of s) { if (ch === '(') depth++; if (ch === ')') depth--; if (ch === ',' && depth === 0) { parts.push(cur.trim()); cur = ''; } else cur += ch; }
    parts.push(cur.trim());
    return parts.map((p) => { const m = /^(.*?)\s+(-?[\d.]+)px\s+(-?[\d.]+)px\s+(-?[\d.]+)px\s+(-?[\d.]+)px\s+inset$/.exec(p); return m ? { y: parseFloat(m[3]), color: rgba(m[1]) } : { y: NaN, color: null, raw: p }; });
  };
  const lines = [...diff.querySelectorAll('.diff-row')].filter((r) => shown(r) && r.matches('.d-add, .d-del, .d-ctx')).map((r) => {
    const c = getComputedStyle(r), b = r.getBoundingClientRect();
    const first = r.firstElementChild;
    const pair = r.closest('.diff-split');
    const sh = shadows(c.boxShadow);
    const over = sh.filter((x) => x.y > 0), under = sh.filter((x) => x.y < 0);
    return {
      k: r.classList.contains('d-add') ? 'add' : r.classList.contains('d-del') ? 'del' : 'ctx',
      t: (r.querySelector('.diff-text') || r).textContent, side: pair ? (pair.firstElementChild === r ? 'left' : 'right') : '',
      at: first ? first.getBoundingClientRect().left - b.left : null,
      edge: { width: parseFloat(c.borderLeftWidth), style: c.borderLeftStyle, color: rgba(c.borderLeftColor) },
      pad: { left: parseFloat(c.paddingLeft), bottom: parseFloat(c.paddingBottom) }, height: b.height,
      over: over.length ? Math.max(...over.map((x) => x.y)) : 0, under: under.length ? Math.max(...under.map((x) => -x.y)) : 0,
      ink: (over[0] || under[0] || {}).color || null, odd: sh.filter((x) => Number.isNaN(x.y)).map((x) => x.raw),
    };
  });
  const body = document.body;
  return { lines, split: !!diff.querySelector('.diff-split'), whole: !!diff.querySelector('.diff-rows.whole-file'), plain: diff.classList.contains('not-applied'),
    kind: body.classList.contains('vscode-high-contrast') ? 'hc' : body.classList.contains('vscode-light') ? 'light' : 'dark', theme: body.dataset.vscodeThemeId || '',
    green: resolve(where.green), red: resolve(where.red) };
}

/* Whether colours `a` and `b` are the same within two of a channel and .01 of alpha. */
const same = (a, b) => !!a && !!b && a.slice(0, 3).every((x, i) => Math.abs(x - b[i]) <= 2) && Math.abs(a[3] - b[3]) <= 0.01;
/* A length as the screen draws it: within one screen pixel too where the window is zoomed out (screen-px.js). */
let PX = 1;
const near = (a, b, d = 0.5) => SP.near(a, b, PX, d);
const clear = (c) => !!c && c[3] === 0;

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
    return { dark: pick("vs-dark", /dark_modern/), light: pick("vs", /light_modern/), hc: pick("hc-black", /hc_black/) };`);
  if (!check(!!themes && !!themes.dark && !!themes.light && !!themes.hc, 'VS Code has its Dark Modern, Light Modern and High Contrast themes to pick', themes)) return;
  const { PLAN, TOTAL, DENIED, DONE } = C.turnOf('claude-diff-edge');
  C.putFiles(folder, { [PLAN.file]: PLAN.before });
  fs.rmSync(path.join(folder, TOTAL.file), { force: true });
  const note = path.join(folder, 'edge', 'beside.txt');
  fs.writeFileSync(note, 'A file beside the conversation.\n');
  const conv = await C.open(t, { channel: 'Stand-in diff edge' });
  if (!conv) return;
  let { f } = conv;
  const read = (where) => f.evaluate(readEdges, { green: GREEN, red: RED, ...where });
  /* The lines of `where` once the page is drawn in theme `kind` and `ready` holds of them. */
  const inTheme = async (kind, where, ready = () => true) => {
    await setTheme(themes[kind]);
    return until(async () => { const x = await read(where); return x && x.kind === kind && x.theme === themes[kind] && x.lines.length && ready(x) ? x : null; }, 20000, 300);
  };
  const cardWith = (pred) => until(async () => { const r = await f.evaluate(C.readCards); return r.cards.find(pred) || null; }, 30000, 300);
  const answer = (request, decision) => C.tap(f, `#log .permission:not(.settled) button[data-decision="${decision}"][data-request="${request}"]`);
  const lineOf = (x, t0, side = '') => (x ? x.lines.find((l) => l.t === t0 && l.side === side) || null : null);
  const [FIRST, LAST] = PLAN.removed;

  /* The lines of `x`, read in `kind`, with the edges the panel draws for an applied change of one column (`card` for
     the request card's); `dark` the same lines read in Dark Modern. */
  const checkEdges = (x, kind, where, dark) => {
    const all = x ? x.lines : [];
    check(all.length >= 5 && all.every((l) => near(l.at, 10)), `${where} in ${kind}: every line's text 10px in from its left side`, all.map((l) => [l.k, l.t, l.at]));
    const marked = all.filter((l) => l.k !== 'ctx');
    const ctx = all.filter((l) => l.k === 'ctx');
    check(ctx.length >= 2 && ctx.every((l) => near(l.edge.width, 0) || l.edge.style === 'none'), `${where} in ${kind}: an unchanged line has no edge`, ctx.map((l) => l.edge));
    if (kind !== 'hc') {
      check(marked.length === 3 && marked.every((l) => near(l.edge.width, 2) && l.edge.style === 'solid' && clear(l.edge.color) && near(l.pad.left, 8)),
        `${where} in ${kind}: a line added or removed has a clear 2px edge and 8px after it`, marked.map((l) => ({ t: l.t, edge: l.edge, pad: l.pad })));
      check(all.every((l) => l.over === 0 && l.under === 0), `${where} in ${kind}: no line has a red line over or under it`, all.map((l) => [l.t, l.over, l.under, l.odd]));
      return;
    }
    const add = lineOf(x, PLAN.added), first = lineOf(x, FIRST), last = lineOf(x, LAST);
    check(!!add && near(add.edge.width, 3) && add.edge.style === 'solid' && same(add.edge.color, x.green) && near(add.pad.left, 7),
      `${where} in high contrast: the added line has a 3px bar in the panel's green and 7px after it`, { add: add && { edge: add.edge, pad: add.pad }, green: x.green });
    check(!!first && !!last && [first, last].every((l) => near(l.edge.width, 3) && l.edge.style === 'solid' && same(l.edge.color, x.red) && near(l.pad.left, 7)),
      `${where} in high contrast: each removed line has a 3px bar in the theme's red and 7px after it`, { first: first && first.edge, last: last && last.edge, red: x.red });
    check(!!first && !!last && first.over === 1 && first.under === 0 && last.over === 0 && last.under === 1 && same(first.ink, x.red) && same(last.ink, x.red),
      `${where} in high contrast: a 1px red line over the first removed line and under the last, none between them`, { first: first && [first.over, first.under, first.ink], last: last && [last.over, last.under, last.ink] });
    const darkLast = lineOf(dark, LAST), darkFirst = lineOf(dark, FIRST);
    check(!!last && !!darkLast && near(last.pad.bottom - darkLast.pad.bottom, 2) && near(last.height - darkLast.height, 2) && !!first && !!darkFirst && near(first.height, darkFirst.height),
      `${where} in high contrast: the last removed line 2px higher than in Dark Modern, the first as high`, { last: last && [last.height, last.pad.bottom], dark: darkLast && [darkLast.height, darkLast.pad.bottom], first: first && first.height, darkFirst: darkFirst && darkFirst.height });
    check(!!add && add.over === 0 && add.under === 0, `${where} in high contrast: the added line has no red line`, add && [add.over, add.under]);
  };
  /* No edge on any line of `x`, which is `what` in `kind`, each line's text 10px in. */
  /* `at`: where each line's text starts, or null where the line keeps the room of its number and sign columns
     (claude-diff-columns checks that). */
  const checkNone = (x, kind, what, at = 10) => {
    const all = x ? x.lines : [];
    check(all.length > 0 && all.every((l) => (near(l.edge.width, 0) || l.edge.style === 'none') && l.over === 0 && l.under === 0 && (at === null || near(l.at, at))),
      `${what} in ${kind}: no line has an edge or a red line${at === null ? '' : `, each line's text ${at}px in`}`, all.map((l) => ({ k: l.k, t: l.t, edge: l.edge, at: l.at, over: l.over, under: l.under })));
  };

  /* The chat's group half the editor area, a file beside it: a row's box narrower than the 1200px the panel draws a
     change side by side from. Resolves to the undoing of it. */
  const narrow = async () => {
    await call(`const doc = await vscode.workspace.openTextDocument(vscode.Uri.file(arg));
      await vscode.window.showTextDocument(doc, { viewColumn: vscode.ViewColumn.Beside, preview: false, preserveFocus: true }); return true;`, note);
    await call('await vscode.commands.executeCommand("vscode.setEditorLayout", { orientation: 0, groups: [{ size: 0.5 }, { size: 0.5 }] }); return true;');
    return () => call(`const tabs = vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputText && x.input.uri.fsPath === vscode.Uri.file(arg).fsPath);
      await vscode.window.tabGroups.close(tabs); await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return true;`, note).catch(() => false);
  };

  let reopen = null;
  let unnarrow = null;
  try {
    await setTheme(themes.dark);
    await C.send(f, MESSAGE);

    // DE1. The Edit's card: two lines removed and one added between unchanged ones.
    const e = await cardWith((c) => c.label === 'Make this edit to' && c.tool === 'plan.py?');
    if (!check(!!e, 'the Edit of plan.py asks with its card', await f.evaluate(C.readCards))) return;
    const darkCard = await inTheme('dark', { card: true });
    checkEdges(darkCard, 'dark', "the Edit's card", null);
    checkEdges(await inTheme('light', { card: true }), 'light', "the Edit's card", null);
    checkEdges(await inTheme('hc', { card: true }), 'hc', "the Edit's card", darkCard);
    await shot('diff-edge-01-card-hc', { features: ['claude-diff-edge'], part: C.EDITOR,
      expect: 'The card "Make this edit to plan.py?" in High Contrast: "RATE = 0.05" plain; "def monthly(total):" and "    return total / 12" each with a red bar at its left end, a thin red line over the first and under the second, none between them; "monthly = lambda total: total / 12" with a green bar at its left end; "LIMIT = 100" plain; the text of every line starting at the same place. Not: a fill behind a line, a bar on an unchanged line, or a red line between the two removed lines.' });
    await setTheme(themes.dark);
    await answer(e.request, 'allowOnce');

    // DE2. The Write's card: a new file's whole text.
    const w = await cardWith((c) => c.label === 'Allow write to' && c.tool === 'total.js?');
    if (!check(!!w, 'the Write of total.js asks with its card', await f.evaluate(C.readCards))) return;
    const whole = await inTheme('hc', { card: true }, (x) => x.whole);
    checkNone(whole, 'hc', "the new file's card");
    await setTheme(themes.dark);
    await answer(w.request, 'allowOnce');

    // DE3. The second Edit, declined.
    const d = await cardWith((c) => c.label === 'Make this edit to' && c.tool === 'plan.py?' && c.request !== e.request);
    if (!check(!!d, 'the second Edit of plan.py asks with its card', await f.evaluate(C.readCards))) return;
    await answer(d.request, 'deny');
    const ended = await until(async () => { const r = await f.evaluate(C.readCards); return r.status === 'idle' && r.log.includes(DONE) ? r : null; }, 30000, 300);
    check(!!ended && !ended.errors.length, 'the turn ends, and the page logs no error', ended && { errors: ended.errors });

    // DE4. The Edit's row in one column, a file beside the chat.
    unnarrow = await narrow();
    f = await frameWith(page, '#input', 20000, conv.id) || f;
    const bring = (has) => f.evaluate((h) => { const x = [...document.querySelectorAll('#log .tool .tool-diff')].find((y) => !y.hidden && y.textContent.includes(h)); if (x) x.closest('.tool').scrollIntoView({ block: 'center' }); return !!x; }, has);
    await bring(PLAN.added);
    const darkRow = await inTheme('dark', { has: PLAN.added }, (x) => !x.split);
    check(!!darkRow && !darkRow.split, "with a file beside the chat the Edit's row is drawn in one column", darkRow && darkRow.split);
    checkEdges(darkRow, 'dark', "the Edit's row", null);
    await shot('diff-edge-02-row-dark', { features: ['claude-diff-edge'], part: C.EDITOR,
      expect: 'In Dark Modern the Edit row of plan.py in one column: the two removed lines on a red fill and the added line on a green fill, each fill running to the left end of the row, the text of every line starting at the same place as "RATE = 0.05" and "LIMIT = 100". Not: a coloured bar at a line\'s left end, a strip of the box\'s colour between a fill and the row\'s left end, or text out of line.' });
    checkEdges(await inTheme('light', { has: PLAN.added }, (x) => !x.split), 'light', "the Edit's row", null);
    checkEdges(await inTheme('hc', { has: PLAN.added }, (x) => !x.split), 'hc', "the Edit's row", darkRow);
    await bring(PLAN.added);
    await shot('diff-edge-03-row-hc', { features: ['claude-diff-edge'], part: C.EDITOR,
      expect: 'The same Edit row in High Contrast: the two removed lines each with a red bar at the left end, a thin red line over the first and under the second; the added line with a green bar at the left end; no fill on any line; the unchanged lines plain. Not: a fill, a bar on an unchanged line, a red line between the two removed lines.' });

    // DE5. The new file's row and the declined Edit's row, in high contrast.
    await bring('function total(items) {');
    checkNone(await inTheme('hc', { has: 'function total(items) {' }, (x) => x.whole), 'hc', "the new file's row");
    await bring(DENIED.new);
    const declined = await inTheme('hc', { has: DENIED.new }, (x) => x.plain);
    check(!!declined && declined.plain, "the declined Edit's row draws its change not applied", declined && declined.plain);
    checkNone(declined, 'hc', "the declined Edit's row", null);
    await unnarrow();
    unnarrow = null;

    // DE6. The Edit's row side by side, the chat alone in the window with its side bars closed.
    reopen = await roomFor(page, call);
    f = await frameWith(page, '#input', 20000, conv.id) || f;
    await bring(PLAN.added);
    const sides = await inTheme('hc', { has: PLAN.added }, (x) => x.split);
    if (check(!!sides && sides.split, "with the chat alone in the window the Edit's row is drawn side by side", sides && sides.split)) {
      const left = [FIRST, LAST].map((t0) => lineOf(sides, t0, 'left'));
      const right = lineOf(sides, PLAN.added, 'right');
      check(left.every((l) => !!l && near(l.edge.width, 3) && l.edge.style === 'solid' && same(l.edge.color, sides.red) && near(l.at, 10)),
        'side by side in high contrast: each removed line on the left has its 3px red bar, its text 10px in', left.map((l) => l && { edge: l.edge, at: l.at }));
      check(!!right && near(right.edge.width, 3) && right.edge.style === 'solid' && same(right.edge.color, sides.green) && near(right.at, 10),
        'and the added line on the right its 3px green bar, its text 10px in', right && { edge: right.edge, at: right.at });
      check(sides.lines.every((l) => l.over === 0 && l.under === 0), 'side by side no line has a red line over or under it', sides.lines.map((l) => [l.side, l.t, l.over, l.under]));
      await bring(PLAN.added);
      await shot('diff-edge-04-sides-hc', { features: ['claude-diff-edge'], part: C.EDITOR,
        expect: 'The Edit row of plan.py side by side in High Contrast: on the left "def monthly(total):" and "    return total / 12" each with a red bar at its left end, on the right "monthly = lambda total: total / 12" with a green bar at its left end, the unchanged lines plain in both columns. Not: a thin red line over or under a removed line, or a fill behind a line.' });
    }
  } finally {
    await setTheme(themes.dark).catch(() => {});
    if (unnarrow) await unnarrow();
    if (reopen) await reopen();
    await page.mouse.move(5, 5).catch(() => {});
    await conv.close();
  }
}

module.exports = { run, readEdges, GREEN, RED };
