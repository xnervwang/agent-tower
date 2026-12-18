// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Claude Code page's plan tab, drawn like the plan preview of the Claude Code panel's new look, for
 * test/vscode/chat/run.js on the stand-in claude program (lib/t6-asks-claude.js; chat/src/host/plan-preview.js,
 * media/plan-preview.css): the tab's body marked for the new look, on the editor's background, the plan in VS Code's
 * markdown font 1px over the chat's size on lines 1.6 high in a column 4% of the tab in from each side (16px to 28px)
 * with 72px under it; "Ready for review" a strip at the top with only a hairline under it, its hint on the same line in
 * the quiet ink at 12/13 of the chat's size; the headings at weight 600, the first 1.6 and the second 1.3 of the plan's
 * size; inline code at 0.9 of it with 1px over and under, 4px at the sides and 4px corners on the control fill, a high
 * contrast theme keeping its own pair of colours; lists 1.7em in with their items and a list inside an item 0.3em
 * apart; a code block on the page's well in the box edge with 8px corners, 10px by 12px of room, its code at the chat's
 * code size on lines 1.5 high; a table the column's width in the same box at the chat's size, its cells 6px by 7px of
 * room and 12px at a row's ends; a link underlined 1px, 2px under its words, at 75% of its colour, and its full colour
 * under the pointer; a quote 12px in after a 2px line in the quiet ink at 75% (the border colour in high contrast) on
 * no fill; and the whole of a plan taller than the plan card's 360px in the tab, its last step in view at the end of
 * the page. In Dark Modern, Light Modern and Default High Contrast. Each colour is compared with what the tab's own
 * variable resolves to, allowing one off in a channel; each length is within half a pixel, and the quote's line and
 * the strip's hairline lie on whole screen pixels where the window is zoomed out (screen-px.js). The step gives the
 * page a plan request as the plan preview step does (api.test.dispatchTo); the theme is put back, the tab and the
 * conversation closed.
 */
const { open } = require('./t6-asks-claude');
const SP = require('./screen-px');

/* The size of a screen pixel in page pixels. When the window is zoomed out, edges are drawn on whole screen pixels
   (screen-px.js). */
let PX = 1;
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
        headFirst: pad(th[0]), headMid: pad(th[1]), headLast: pad(th[th.length - 1]), cell: pad(td), headSize: parseFloat(getComputedStyle(th[0]).fontSize),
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
    look: body.dataset.look || '', vw: document.documentElement.clientWidth, size: fs, line: parseFloat(bs.lineHeight),
    chat: parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--vscode-chat-font-size')) || 13,
    pad: [parseFloat(bs.paddingLeft), parseFloat(bs.paddingRight), parseFloat(bs.paddingBottom)],
    bannerText: banner.innerText.replace(/\s+/g, ' ').trim(),
    banner: { top: nb.top, left: nb.left, bodyLeft: body.getBoundingClientRect().left + parseFloat(bs.paddingLeft), borders: [ns.borderTopWidth, ns.borderRightWidth, ns.borderBottomWidth, ns.borderLeftWidth].map(parseFloat),
      line: rgba(ns.borderBottomColor), bg: rgba(ns.backgroundColor), size: parseFloat(ns.fontSize) },
    strong: { weight: strong && getComputedStyle(strong).fontWeight, top: strong && strong.getBoundingClientRect().top, bottom: strong && strong.getBoundingClientRect().bottom, right: strong && strong.getBoundingClientRect().right },
    hint: { top: hint.getBoundingClientRect().top, bottom: hint.getBoundingClientRect().bottom, left: hint.getBoundingClientRect().left, size: parseFloat(getComputedStyle(hint).fontSize), color: rgba(getComputedStyle(hint).color), display: getComputedStyle(hint).display },
    h1: { size: parseFloat(getComputedStyle(h1).fontSize), weight: getComputedStyle(h1).fontWeight }, h2: { size: parseFloat(getComputedStyle(h2).fontSize), weight: getComputedStyle(h2).fontWeight },
    code: { size: parseFloat(cs.fontSize), pad: [cs.paddingTop, cs.paddingRight, cs.paddingBottom, cs.paddingLeft].map(parseFloat), radius: parseFloat(cs.borderTopLeftRadius), bg: rgba(cs.backgroundColor), color: rgba(cs.color) },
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
const near = (a, b) => Math.abs(a - b) <= 0.5;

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
      check(same(x.ground, x.want.editor), `the tab is on the editor's background, not the side bar's (${name})`, { ground: x.ground, want: x.want.editor });
      check(!!x.font && x.font === x.wantFont, `the plan is in VS Code's markdown font, not the chat's (${name})`, { font: x.font, want: x.wantFont });
      const L = x.lists;
      check(near(L.olPad, x.size * 1.7) && near(L.ulPad, x.size * 1.7), `lists are 1.7em in (${name})`, L);
      check(near(L.first, 0) && near(L.second, x.size * 0.3) && near(L.nested, x.size * 0.3) && near(L.nestedSecond, x.size * 0.3) && near(L.looseSecond, x.size * 0.3),
        `list items are 0.3em apart and a list inside an item 0.3em under its words (${name})`, L);
      const K = x.block;
      check(!!K && K.border.every((b) => near(b, 1)) && same(K.edge, x.want.edge) && near(K.radius, 8) && same(K.bg, x.want.well)
        && (hc ? K.bg[3] === 0 : K.bg[3] > 0), `a code block is on the page's well in the box edge with 8px corners (${name})`, { block: K, want: x.want });
      check(!!K && K.pad.every((v, i) => near(v, [10, 12, 10, 12][i])) && near(K.margin[0], x.size * 0.9) && near(K.margin[1], x.size * 0.9)
        && near(K.codeSize, K.codeWant) && near(K.codeLine, K.codeSize * 1.5), `its 10px by 12px of room, 0.9em over and under, the code at the chat's code size on lines 1.5 high (${name})`, K);
      const T = x.table;
      check(!!T && near(T.width, T.column) && T.border.every((b) => near(b, 1)) && same(T.edge, x.want.edge) && near(T.radius, 8) && same(T.bg, x.want.well)
        && near(T.size, x.chat) && near(T.margin[0], x.chat * 0.9) && near(T.margin[1], x.chat * 0.9), `a table is the column's width in the box edge with 8px corners on the well, at the chat's size (${name})`, { table: T, want: x.want });
      check(!!T && T.headFirst.every((v, i) => near(v, [6, 7, 6, 12][i])) && T.headMid.every((v, i) => near(v, [6, 7, 6, 7][i])) && T.headLast.every((v, i) => near(v, [6, 12, 6, 7][i]))
        && T.cell.every((v, i) => near(v, [6, 7, 6, 12][i])), `its cells have 6px by 7px of room and 12px at a row's ends (${name})`, T);
      check(!!T && near(T.headSize, x.chat * 12 / 13) && T.headWeight === '600' && same(T.headInk, x.want.strong) && same(T.line, x.want.strongLine) && same(T.line2, x.want.edge),
        `its head at 12/13 of the chat's size in the strong ink at 600, a stronger line under it and the box edge's over each next row (${name})`, { table: T, want: x.want });
      const A = x.link;
      check(!!A && A.line === 'underline' && A.thick === '1px' && near(A.offset, 2) && same(A.deco, [...A.color.slice(0, 3), 0.75]),
        `a link is underlined 1px, 2px under its words, in three quarters of its colour (${name})`, A);
      if (A && A.at && name === 'dark') {
        const frameBox = await (await f.frameElement()).boundingBox();
        await page.mouse.move(frameBox.x + A.at.x, frameBox.y + A.at.y);
        const on = await until(async () => { const y = await f.evaluate(readTab, LAST); return y.link.hover ? y.link : null; }, 5000, 100);
        check(!!on && same(on.deco, on.color), 'under the pointer the link\'s underline is in its full colour', on);
        await page.mouse.move(frameBox.x + 2, frameBox.y + 2);
      }
      const Q = x.quote;
      check(!!Q && Q.pad.every((v, i) => near(v, [0, 0, 0, 12][i])) && SP.isEdge(Q.width, 2, PX) && same(Q.line, hc ? x.want.border : x.want.quoteLine) && Q.bg[3] === 0 && same(Q.ink, x.want.fg) && near(Q.firstTop, 0),
        `a quote is 12px in after a 2px line in ${hc ? "the theme's border colour" : 'the quiet ink at 75%'}, on no fill in the theme's text colour (${name})`, { quote: Q, want: x.want });
      check(near(x.size, x.chat + 1) && near(x.line, x.size * 1.6), `the plan is 1px over the chat's size on lines 1.6 high (${name})`, { size: x.size, line: x.line, chat: x.chat });
      const side = Math.min(28, Math.max(16, x.vw * 0.04));
      check(near(x.pad[0], side) && near(x.pad[1], side) && near(x.pad[2], 72), `the column is 4% of the tab in from each side, 72px over its end (${name})`, { pad: x.pad, side, vw: x.vw });
      const [bt, br, bb, bl] = x.banner.borders;
      check(near(x.banner.top, 0) && near(x.banner.left, x.banner.bodyLeft) && bt === 0 && br === 0 && SP.isEdge(bb, 1, PX) && bl === 0 && same(x.banner.line, x.want.hairline) && x.banner.bg[3] === 0,
        `Ready for review is a strip at the top of the column with only a hairline under it (${name})`, { banner: x.banner, want: x.want.hairline });
      check(near(x.banner.size, x.chat) && x.strong.weight === '600' && x.hint.display === 'inline-block' && x.hint.top < x.strong.bottom && x.hint.bottom > x.strong.top && x.hint.left > x.strong.right
        && near(x.hint.size, x.chat * 12 / 13) && same(x.hint.color, x.want.quiet), `its words at the chat's size, the hint after them on their line in the quiet ink at 12/13 of it (${name})`, { strong: x.strong, hint: x.hint, want: x.want.quiet });
      check(x.bannerText === 'Ready for review Select text to add comments on the plan', `the strip has a space between its two sentences, as the panel's page does (${name})`, x.bannerText);
      check(near(x.h1.size, x.size * 1.6) && x.h1.weight === '600' && near(x.h2.size, x.size * 1.3) && x.h2.weight === '600', `the headings at weight 600, 1.6 and 1.3 of the plan's size (${name})`, { h1: x.h1, h2: x.h2 });
      check(near(x.code.size, x.size * 0.9) && x.code.pad.every((v, i) => near(v, [1, 4, 1, 4][i])) && near(x.code.radius, 4), `inline code at 0.9 of the plan's size, 1px by 4px of room, 4px corners (${name})`, x.code);
      check(hc ? same(x.code.bg, x.want.hcFill) && same(x.code.color, x.want.hcInk) : same(x.code.bg, x.want.fill) && same(x.code.color, x.want.text),
        hc ? 'in a high contrast theme the code keeps the theme\'s own pair of colours' : `the code is on the control fill in the text's colour (${name})`, { code: x.code, want: x.want });
      check(!x.cut && x.contentHeight > 360 && x.lastShown, `the whole plan is in the tab, not cut to the plan card's 360px (${name})`, { cut: x.cut, height: x.contentHeight, last: x.lastShown });
      if (name === 'dark') {
        await shot('claude-plan-tab-look-01-dark', { features: ['claude-plan-tab-look'], part: '#workbench\\.parts\\.editor', frame: f,
          expect: 'Two editor groups. Right: a tab titled "Add a version flag" whose top line reads "Ready for review" in bold-ish strong ink then "Select text to add comments on the plan" in smaller grey on the same line, with only a thin line under them across the column and no box, no rounded frame and no gap above it. Under it the heading "Add a version flag" in large semi-bold type, "Context" and "Steps" smaller semi-bold headings, and the paragraph with "expenses" and "pyproject.toml" as code on a faint grey fill with small rounded corners and "the project page" underlined in the link colour. Under it the quote with a thin grey line at its left and no grey fill; the steps list 1. and 2. with two hollow-bullet items under 1.; two bulleted items; the Python code block in a thin rounded frame on a faint fill; and the table the full width of the column in the same kind of rounded frame, its head in small bold type and lines between its rows only. The text starts about 16-28px from the tab\'s left edge, not 40px.' });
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
