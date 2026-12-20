// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Claude Code page's plan tab, drawn like the plan preview of the Claude Code panel's new look, for
 * test/vscode/chat/run.js on the stand-in claude program (lib/t6-asks-claude.js; chat/src/host/plan-preview.js,
 * media/plan-preview.css), checked for what would make it rough rather than for the panel's own lengths: the tab's
 * body marked for the new look, on the editor's background, the plan in VS Code's markdown font at the chat's size or
 * a little over, on lines with room between them, in a column as far in from each side with room under its end;
 * "Ready for review" a strip at the top, its left on the column's, with only a hairline under it, its hint after it
 * on its line in the quiet ink and no bigger; the headings bold, the first bigger than the second and the second than
 * the words; inline code no bigger than the words with room at its sides and round corners on the control fill, a high
 * contrast theme keeping its own pair of colours; both kinds of list as far in and their items all as far apart; a code
 * block on the page's well in a thin box edge with round corners, as much room over its code as under and at each
 * side, nothing cut short, at the chat's code size; a table the column's width in the same kind of box, its cells
 * with even room, at a row's ends at least as much as between cells, no cell cut short, its head no bigger than its
 * cells; a link underlined thinly a little under its words at 75% of its colour, and its full colour under the
 * pointer; a quote's words a little in from a thin line in the quiet ink at 75% (the border colour in high contrast)
 * on no fill; and the whole of a plan taller than the plan card's 360px in the tab, its last step in view at the end
 * of the page. In Dark Modern, Light Modern and Default High Contrast. Each colour is compared with what the tab's own
 * variable resolves to, allowing one off in a channel; lengths that should match are within half a pixel, and a
 * thin edge is one screen pixel to 2px where the window is zoomed out (screen-px.js). The step gives the page a plan
 * request as the plan preview step does (api.test.dispatchTo); the theme is put back, the tab and the conversation
 * closed.
 */
const { open } = require('./t6-asks-claude');
const SP = require('./screen-px');

/* The size of a screen pixel in page pixels. When the window is zoomed out, edges are drawn on whole screen pixels
   (screen-px.js). */
let PX = 1;
/* A tolerance of `d` pixels, or one screen pixel where the window is zoomed out and that is more (screen-px.js). */
const tol = (d) => (PX > 1 ? Math.max(d, PX) : d);
const STEPS = Array.from({ length: 14 }, (_, i) => `${i + 1}. Step ${i + 1} of the plan, which reads \`expenses/cli.py\` and writes a test for it.`).join('\n');
const PLAN = [
  '# Add a version flag', '', '## Context', '',
  'The `expenses` tool keeps its version in `pyproject.toml` and has no way to print it; the format is described on [the project page](https://example.com/expenses).', '',
  '> Keep the CSV columns as they are: other tools read them.', '',
  '## Steps', '',
  '1. Read the report code.', '   - Find where rows are sorted.', '   - Note the date format.', '2. Change the sort.', '',
  '- First loose item', '- Second loose item', '',
  '```python', 'def sort_rows(rows):', '    return sorted(rows, key=lambda r: r.date)', '```', '',
  '| Column | Type | Note |', '|---|---|---|', '| date | text | ISO 8601 |', '| amount | number | cents |', '',
  STEPS, '',
].join('\n');
const LAST = 'Step 14 of the plan';
const CHOICES = [{ id: 'acceptEdits', label: 'Yes, and auto-accept edits' }, { id: 'deny', label: 'No, keep planning' }];
const THEMES = Object.freeze([['dark', 'Default Dark Modern', 'vscode-dark'], ['light', 'Default Light Modern', 'vscode-light'],
  ['high contrast', 'Default High Contrast', 'vscode-high-contrast']]);

/* In the tab: what the step checks, with the colours the tab's variables resolve to. */
function readTab(last) {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 1;
  const cx = cv.getContext('2d', { willReadFrequently: true });
  const rgba = (c) => { cx.clearRect(0, 0, 1, 1); cx.fillStyle = '#000'; cx.fillStyle = c; cx.fillRect(0, 0, 1, 1); const d = cx.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], Math.round(d[3] / 255 * 1000) / 1000]; };
  const resolve = (prop, value, inside = document.body) => {
    const p = document.createElement('span');
    p.style.setProperty(prop, value);
    inside.append(p);
    const c = rgba(getComputedStyle(p)[prop === 'color' ? 'color' : 'backgroundColor']);
    p.remove();
    return c;
  };
  const body = document.body, bs = getComputedStyle(body);
  const banner = document.getElementById('banner'), ns = getComputedStyle(banner), nb = banner.getBoundingClientRect();
  const strong = banner.querySelector('strong'), hint = banner.querySelector('.banner-hint');
  const content = document.getElementById('content');
  const h1 = content.querySelector('h1'), h2 = content.querySelector('h2');
  const code = content.querySelector('p > code'), cs = getComputedStyle(code);
  const lastLi = [...content.querySelectorAll('li')].find((li) => li.textContent.includes(last));
  const fs = parseFloat(bs.fontSize);
  const fontOf = (value) => { const p = document.createElement('span'); p.style.fontFamily = value; body.append(p); const f = getComputedStyle(p).fontFamily; p.remove(); return f; };
  return {
    lists: (() => {
      const ol = content.querySelector(':scope > ol'), ul = content.querySelector(':scope > ul');
      const nested = ol && ol.querySelector('li > ul');
      const top = (e) => (e ? parseFloat(getComputedStyle(e).marginTop) : NaN);
      return { olPad: ol ? parseFloat(getComputedStyle(ol).paddingLeft) : NaN, ulPad: ul ? parseFloat(getComputedStyle(ul).paddingLeft) : NaN,
        first: top(ol && ol.children[0]), second: top(ol && ol.children[1]), nested: top(nested), nestedSecond: top(nested && nested.children[1]), looseSecond: top(ul && ul.children[1]) };
    })(),
    block: (() => {
      const pre = content.querySelector('pre'), ps = pre && getComputedStyle(pre), cd = pre && getComputedStyle(pre.querySelector('code'));
      return pre ? { pad: [ps.paddingTop, ps.paddingRight, ps.paddingBottom, ps.paddingLeft].map(parseFloat), margin: [parseFloat(ps.marginTop), parseFloat(ps.marginBottom)],
        cut: pre.scrollWidth > pre.clientWidth + 1,
        border: [ps.borderTopWidth, ps.borderRightWidth, ps.borderBottomWidth, ps.borderLeftWidth].map(parseFloat), edge: rgba(ps.borderTopColor), radius: parseFloat(ps.borderTopLeftRadius),
        bg: rgba(ps.backgroundColor), codeSize: parseFloat(cd.fontSize), codeLine: parseFloat(cd.lineHeight),
        codeWant: parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--vscode-editor-font-size')) || 13 } : null;
    })(),
    table: (() => {
      const t = content.querySelector('table');
      if (!t) return null;
      const ts = getComputedStyle(t), th = t.querySelectorAll('th'), td = t.querySelector('tbody td'), tr2 = t.querySelector('tbody tr + tr td');
      const pad = (e) => { const c = getComputedStyle(e); return [c.paddingTop, c.paddingRight, c.paddingBottom, c.paddingLeft].map(parseFloat); };
      return { width: t.getBoundingClientRect().width, column: content.clientWidth, border: [ts.borderTopWidth, ts.borderLeftWidth].map(parseFloat), edge: rgba(ts.borderTopColor),
        radius: parseFloat(ts.borderTopLeftRadius), bg: rgba(ts.backgroundColor), size: parseFloat(ts.fontSize), margin: [parseFloat(ts.marginTop), parseFloat(ts.marginBottom)],
        headFirst: pad(th[0]), headMid: pad(th[1]), headLast: pad(th[th.length - 1]), cell: pad(td), cellSize: parseFloat(getComputedStyle(td).fontSize), headSize: parseFloat(getComputedStyle(th[0]).fontSize),
        cellsCut: [...t.querySelectorAll('th, td')].filter((c) => c.scrollWidth > c.clientWidth + 1).map((c) => c.textContent),
        headWeight: getComputedStyle(th[0]).fontWeight, headInk: rgba(getComputedStyle(th[0]).color), line: rgba(getComputedStyle(td).borderTopColor), line2: rgba(getComputedStyle(tr2).borderTopColor) };
    })(),
    link: (() => {
      const a = content.querySelector('a[data-href]');
      if (!a) return null;
      const ls = getComputedStyle(a), r = a.getClientRects()[0];
      return { line: ls.textDecorationLine, thick: ls.textDecorationThickness, offset: parseFloat(ls.textUnderlineOffset), color: rgba(ls.color), deco: rgba(ls.textDecorationColor),
        at: r ? { x: r.left + Math.min(20, r.width / 2), y: r.top + r.height / 2 } : null, hover: a.matches(':hover') };
    })(),
    quote: (() => {
      const q = content.querySelector('blockquote');
      if (!q) return null;
      const qs = getComputedStyle(q), first = q.firstElementChild;
      return { pad: [qs.paddingTop, qs.paddingRight, qs.paddingBottom, qs.paddingLeft].map(parseFloat), width: parseFloat(qs.borderLeftWidth), line: rgba(qs.borderLeftColor),
        bg: rgba(qs.backgroundColor), ink: rgba(qs.color), firstTop: first ? parseFloat(getComputedStyle(first).marginTop) : NaN };
    })(),
    ground: rgba(bs.backgroundColor),
    font: bs.fontFamily, wantFont: fontOf('var(--vscode-markdown-font-family, var(--vscode-font-family))'),
    look: body.dataset.planLook || '', pageLook: body.dataset.look || '', vw: document.documentElement.clientWidth, size: fs, line: parseFloat(bs.lineHeight),
    chat: parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--vscode-chat-font-size')) || 13,
    pad: [parseFloat(bs.paddingLeft), parseFloat(bs.paddingRight), parseFloat(bs.paddingBottom)],
    bannerText: banner.innerText.replace(/\s+/g, ' ').trim(),
    banner: { top: nb.top, left: nb.left, bodyLeft: body.getBoundingClientRect().left + parseFloat(bs.paddingLeft), borders: [ns.borderTopWidth, ns.borderRightWidth, ns.borderBottomWidth, ns.borderLeftWidth].map(parseFloat),
      line: rgba(ns.borderBottomColor), bg: rgba(ns.backgroundColor), size: parseFloat(ns.fontSize) },
    strong: { weight: strong && getComputedStyle(strong).fontWeight, top: strong && strong.getBoundingClientRect().top, bottom: strong && strong.getBoundingClientRect().bottom, right: strong && strong.getBoundingClientRect().right },
    hint: { top: hint.getBoundingClientRect().top, bottom: hint.getBoundingClientRect().bottom, left: hint.getBoundingClientRect().left, size: parseFloat(getComputedStyle(hint).fontSize), color: rgba(getComputedStyle(hint).color), display: getComputedStyle(hint).display },
    h1: { size: parseFloat(getComputedStyle(h1).fontSize), weight: getComputedStyle(h1).fontWeight }, h2: { size: parseFloat(getComputedStyle(h2).fontSize), weight: getComputedStyle(h2).fontWeight },
    code: { size: parseFloat(cs.fontSize), pad: [cs.paddingTop, cs.paddingRight, cs.paddingBottom, cs.paddingLeft].map(parseFloat), radius: parseFloat(cs.borderTopLeftRadius), height: code.getBoundingClientRect().height, bg: rgba(cs.backgroundColor), color: rgba(cs.color) },
    cut: content.scrollHeight > content.clientHeight + 0.5, contentHeight: content.getBoundingClientRect().height, lastShown: !!lastLi && lastLi.getClientRects().length > 0,
    want: { hairline: resolve('background-color', 'var(--at-hairline)'), editor: resolve('background-color', 'var(--vscode-editor-background)'), fg: resolve('color', 'var(--at-fg)'), border: resolve('background-color', 'var(--vscode-contrastBorder)'),
      quoteLine: resolve('background-color', 'color-mix(in srgb, var(--at-ink-quiet) 75%, transparent)'), strongLine: resolve('background-color', 'var(--at-hairline-strong)'), strong: resolve('color', 'var(--at-ink-strong)'), edge: resolve('background-color', 'var(--at-box-border)'), well: resolve('background-color', 'var(--cc-well)'), quiet: resolve('color', 'var(--at-ink-quiet)'), fill: resolve('background-color', 'var(--at-fill)'),
      text: rgba(getComputedStyle(content.querySelector('p')).color),
      hcFill: resolve('background-color', 'var(--vscode-textPreformat-background, rgba(127, 127, 127, 0.15))'),
      hcInk: resolve('color', 'var(--vscode-textPreformat-foreground, var(--vscode-editor-foreground))') },
  };
}

/* Whether colours `a` and `b` ([r, g, b, a]) are the same, a channel off by one at most. */
const same = (a, b) => !!a && !!b && a.slice(0, 3).every((v, i) => Math.abs(v - b[i]) <= 1) && Math.abs(a[3] - b[3]) <= 0.01;
const near = (a, b) => SP.near(a, b, PX);

/* t: { page, call, ext, check, shot, until, sleep, folder, root } */
async function run(t) {
  const { page, call, ext, check, shot, until } = t;
  PX = await SP.screenPx(page);
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (id) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', id);
  const closeTabs = () => call('const t = vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputWebview && /planPreview/.test(x.input.viewType)); await vscode.window.tabGroups.close(t); return t.length;').catch(() => 0);
  const conv = await open(t, 'claude-plan-tab-look');
  if (!conv) return;
  const { id } = conv;
  try {
    await ext('return api.test.dispatchTo(arg.id, arg.ev);', { id, ev: { type: 'turnStart', turnId: 'plan-tab-look', at: Date.now() } });
    await ext('return api.test.dispatchTo(arg.id, arg.ev);', { id, ev: { type: 'permission', requestId: 'plan-tab-look-1',
      request: { kind: 'other', tool: 'ExitPlanMode', summary: 'Accept this plan?', plan: PLAN, choices: CHOICES } } });
    const tab = async () => {
      for (const f of page.frames()) {
        try { if (await f.evaluate(() => document.body.classList.contains('plan-preview') && !!document.querySelector('#content h1'))) return f; } catch (_) { /* detached */ }
      }
      return null;
    };
    const f = await until(tab, 15000);
    if (!check(!!f, 'the plan request opens its plan in a tab of its own')) return;
    for (const [name, themeId, cls] of THEMES) {
      await theme(themeId);
      const on = await until(async () => (await f.evaluate((c2) => document.body.classList.contains(c2), cls)) || null, 15000, 100);
      if (!check(!!on, `the tab takes ${themeId}`, await f.evaluate(() => document.body.className))) continue;
      const x = await f.evaluate(readTab, LAST);
      const hc = name === 'high contrast';
      check(x.look === 'new', `the tab of a Claude Code page is marked for the new look (${name})`, x.look);
      check(x.pageLook === 'panel', `and the chat page's style sheet draws it in the panel look (${name})`, x.pageLook);
      check(same(x.ground, x.want.editor), `the tab is on the editor's background, not the side bar's (${name})`, { ground: x.ground, want: x.want.editor });
      check(!!x.font && x.font === x.wantFont, `the plan is in VS Code's markdown font, not the chat's (${name})`, { font: x.font, want: x.wantFont });
      const L = x.lists;
      const gaps = [L.second, L.nested, L.nestedSecond, L.looseSecond];
      check(near(L.olPad, L.ulPad) && L.olPad >= x.size && L.olPad <= x.size * 3, `both kinds of list are as far in, room for their marks and not far out (${name})`, L);
      check(gaps.every((g) => near(g, gaps[0])) && gaps[0] >= 0 && gaps[0] <= x.line && L.first <= gaps[0] + tol(0.5),
        `list items and a list inside an item all as far apart, no more than a line (${name})`, L);
      const K = x.block;
      /* A thin edge: one screen pixel at least, 2px at most, the same on every side. */
      const thin = (w) => w.every((b) => near(b, w[0])) && w[0] >= Math.min(1, PX) - 0.02 && w[0] <= 2;
      check(!!K && thin(K.border) && same(K.edge, x.want.edge) && K.radius > 0 && K.radius <= K.codeSize && same(K.bg, x.want.well)
        && (hc ? K.bg[3] === 0 : K.bg[3] > 0), `a code block is on the page's well in a thin box edge with round corners (${name})`, { block: K, want: x.want });
      check(!!K && near(K.pad[0], K.pad[2]) && near(K.pad[1], K.pad[3]) && K.pad.every((v) => v >= K.codeSize * 0.4 && v <= K.codeSize * 1.5) && !K.cut
        && near(K.margin[0], K.margin[1]) && K.margin[0] >= x.size * 0.3 && K.margin[0] <= x.size * 1.5
        && near(K.codeSize, K.codeWant) && K.codeLine >= K.codeSize * 1.2 && K.codeLine <= K.codeSize * 1.8,
        `its code with as much room over as under and at each side, none cut short, as much room over the block as under it, at the chat's code size on lines with room between them (${name})`, K);
      const T = x.table;
      check(!!T && near(T.width, T.column) && thin(T.border) && same(T.edge, x.want.edge) && T.radius > 0 && T.radius <= T.size && same(T.bg, x.want.well)
        && T.size >= x.size * 0.8 && T.size <= x.size + tol(0.5) && near(T.margin[0], T.margin[1]) && T.margin[0] >= x.size * 0.3 && T.margin[0] <= x.size * 1.5,
        `a table is the column's width in a thin box edge with round corners on the well, its words no bigger than the plan's, as much room over it as under (${name})`, { table: T, want: x.want });
      const inner = T ? T.headMid[1] : NaN;
      check(!!T && [T.headFirst, T.headMid, T.headLast, T.cell].every((p) => p.every((v) => v > 0) && near(p[0], T.cell[0]) && near(p[2], T.cell[2]))
        && near(T.headMid[1], T.headMid[3]) && near(T.headFirst[1], inner) && near(T.headLast[3], inner) && near(T.headFirst[3], T.headLast[1]) && T.headFirst[3] >= inner - tol(0.5)
        && near(T.cell[3], T.headFirst[3]) && T.cellsCut.length === 0,
        `its cells all have as much room over and under, as much between them, and at a row's ends at least that much; no cell's words cut short (${name})`, T);
      check(!!T && T.headSize <= T.cellSize + tol(0.5) && T.headSize >= T.cellSize * 0.8 && Number(T.headWeight) >= 600 && same(T.headInk, x.want.strong) && same(T.line, x.want.strongLine) && same(T.line2, x.want.edge),
        `its head no bigger than its cells, in the strong ink and bold, a stronger line under it and the box edge's over each next row (${name})`, { table: T, want: x.want });
      const A = x.link;
      const thick = A ? parseFloat(A.thick) : NaN;
      check(!!A && A.line === 'underline' && thick > 0 && thick <= 2 && A.offset > 0 && A.offset <= x.size * 0.4 && same(A.deco, [...A.color.slice(0, 3), 0.75]),
        `a link is underlined thinly a little under its words, in three quarters of its colour (${name})`, A);
      if (A && A.at && name === 'dark') {
        const frameBox = await (await f.frameElement()).boundingBox();
        await page.mouse.move(frameBox.x + A.at.x, frameBox.y + A.at.y);
        const on = await until(async () => { const y = await f.evaluate(readTab, LAST); return y.link.hover ? y.link : null; }, 5000, 100);
        check(!!on && same(on.deco, on.color), 'under the pointer the link\'s underline is in its full colour', on);
        await page.mouse.move(frameBox.x + 2, frameBox.y + 2);
      }
      const Q = x.quote;
      check(!!Q && Q.pad[3] >= x.size * 0.3 &&Q.pad[3] <= x.size * 2 && Q.width >= Math.min(1, PX) - 0.02 && Q.width <= 4 && same(Q.line, hc ? x.want.border : x.want.quoteLine) && Q.bg[3] === 0 && same(Q.ink, x.want.fg) && Q.firstTop <= Q.pad[0] + tol(0.5),
        `a quote's words a little in from a thin line at its left in ${hc ? "the theme's border colour" : 'the quiet ink at 75%'}, on no fill in the theme's text colour (${name})`, { quote: Q, want: x.want });
      check(x.size >= x.chat - tol(0.5) && x.size <= x.chat * 1.3 && x.line >= x.size * 1.3 && x.line <= x.size * 1.9, `the plan at the chat's size or a little over, on lines with room between them (${name})`, { size: x.size, line: x.line, chat: x.chat });
      check(near(x.pad[0], x.pad[1]) && x.pad[0] >= x.size * 0.8 && x.pad[0] <= x.size * 3 && x.pad[2] >= x.line, `the column as far in from each side of the tab, not hard against its edges, with room under its end (${name})`, { pad: x.pad, vw: x.vw });
      const [bt, br, bb, bl] = x.banner.borders;
      check(x.banner.top >= -tol(0.5) && x.banner.top <= x.line && near(x.banner.left, x.banner.bodyLeft) && bt === 0 && br === 0 && bb >= Math.min(1, PX) - 0.02 && bb <= 2 && bl === 0 && same(x.banner.line, x.want.hairline) && x.banner.bg[3] === 0,
        `Ready for review is a strip at the top of the column, its left on the column's, with only a hairline under it (${name})`, { banner: x.banner, want: x.want.hairline });
      check(x.banner.size >= x.size * 0.85 && x.banner.size <= x.size + tol(0.5) && Number(x.strong.weight) >= 600 && x.hint.display === 'inline-block' && x.hint.top < x.strong.bottom && x.hint.bottom > x.strong.top && x.hint.left > x.strong.right
        && x.hint.size <= x.banner.size + tol(0.5) && x.hint.size >= x.banner.size * 0.75 && same(x.hint.color, x.want.quiet), `its words bold, the hint after them on their line, not over them, no bigger, in the quiet ink (${name})`, { strong: x.strong, hint: x.hint, want: x.want.quiet });
      check(x.bannerText === 'Ready for review Select text to add comments on the plan', `the strip has a space between its two sentences, as the panel's page does (${name})`, x.bannerText);
      check(x.h1.size > x.h2.size + 0.5 && x.h2.size > x.size + 0.5 && x.h1.size <= x.size * 2.2 && Number(x.h1.weight) >= 600 && Number(x.h2.weight) >= 600, `the headings bold, the first bigger than the second, the second bigger than the plan's words (${name})`, { h1: x.h1, h2: x.h2, size: x.size });
      check(x.code.size >= x.size * 0.8 && x.code.size <= x.size + tol(0.5) && near(x.code.pad[0], x.code.pad[2]) && near(x.code.pad[1], x.code.pad[3]) && x.code.pad[1] > 0 && x.code.pad[1] <= x.size * 0.6
        && x.code.radius > 0 && x.code.radius <= x.code.height / 2, `inline code no bigger than the plan's words, with room at its sides, round corners (${name})`, x.code);
      check(hc ? same(x.code.bg, x.want.hcFill) && same(x.code.color, x.want.hcInk) : same(x.code.bg, x.want.fill) && same(x.code.color, x.want.text),
        hc ? 'in a high contrast theme the code keeps the theme\'s own pair of colours' : `the code is on the control fill in the text's colour (${name})`, { code: x.code, want: x.want });
      check(!x.cut && x.contentHeight > 360 && x.lastShown, `the whole plan is in the tab, not cut to the plan card's 360px (${name})`, { cut: x.cut, height: x.contentHeight, last: x.lastShown });
      if (name === 'dark') {
        await shot('claude-plan-tab-look-01-dark', { features: ['claude-plan-tab-look'], part: '#workbench\\.parts\\.editor', frame: f,
          expect: 'Two editor groups. Right: a tab titled "Add a version flag" whose top line reads "Ready for review" in bold-ish strong ink then "Select text to add comments on the plan" in smaller grey on the same line, with only a thin line under them across the column and no box, no rounded frame and no gap above it. Under it the heading "Add a version flag" in large semi-bold type, "Context" and "Steps" smaller semi-bold headings, and the paragraph with "expenses" and "pyproject.toml" as code on a faint grey fill with small rounded corners and "the project page" underlined in the link colour. Under it the quote with a thin grey line at its left and no grey fill; the steps list 1. and 2. with two hollow-bullet items under 1.; two bulleted items; the Python code block in a thin rounded frame on a faint fill; and the table the full width of the column in the same kind of rounded frame, its head in small bold type and lines between its rows only. The text starts a little in from the tab\'s left edge, with as much room at its right, and nothing is cut short or drawn over anything else.' });
      } else if (name === 'light') {
        await shot('claude-plan-tab-look-02-light', { features: ['claude-plan-tab-look'], part: '#workbench\\.parts\\.editor', frame: f,
          expect: 'The same plan tab in Light Modern: "Ready for review" and its grey hint on one line with a thin grey line under them and no framed box; the semi-bold headings and the code chips on a faint grey fill in the text\'s colour; the link underlined; the quote with a thin grey line and no fill; the code block and the full-width table each in a thin rounded frame on a very faint grey.' });
      }
    }
    /* The end of the page: the plan's last step in view. */
    await f.evaluate(() => document.scrollingElement.scrollTo(0, document.scrollingElement.scrollHeight));
    const end = await f.evaluate((last) => { const li = [...document.querySelectorAll('#content li')].find((x) => x.textContent.includes(last)); const r = li && li.getBoundingClientRect(); return r ? { top: r.top, bottom: r.bottom, view: innerHeight } : null; }, LAST);
    check(!!end && end.bottom <= end.view + 0.5 && end.top >= 0, 'at the end of the page the plan\'s last step is in view', end);
  } finally {
    await theme(themeWas || 'Default Dark Modern').catch(() => {});
    await closeTabs();
    await ext('return api.test.dispatchTo(arg.id, arg.ev);', { id, ev: { type: 'turnEnd', turnId: 'plan-tab-look', reason: 'endTurn', at: Date.now() } }).catch(() => {});
    await conv.close();
  }
}

module.exports = { run, readTab };
