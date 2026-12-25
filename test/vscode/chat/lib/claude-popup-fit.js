// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Menus and dialogs over a Claude Code page in the secondary side bar sized to fit as in the Claude Code panel's new
 * look (media/claude-popup-fit.css, media/claude-context-hues.css), for test/vscode/chat/run.js on the stand-in claude
 * program with the profile helper/stand-in-profiles/claude-popup-fit.js:
 *
 *   line       a new conversation's auto mode line docked on top of the message box, outside it: the / list and the
 *              model menu end a little over the box, less than a line of words, not over it, and over the line, which
 *              they hide while open, the box then with its own round top corners
 *   menus      the / list and the model menu stand over the box and under the top of the page's part below its
 *              header, with room in them for about five rows at least, filled while they scroll
 *   @ list     its rows all end at one place a little inside its right edge while nothing scrolls and run up to its
 *              bar while it scrolls
 *   colours    in Dark Modern, Light Modern and Default High Contrast each category of the Context usage dialog Claude
 *              Code names has the colour of its id, worked out from Claude's orange as the panel's are, the one it
 *              gives no known id the chart colour of its place, the buffer a dialog's quiet ink (in high contrast
 *              the text colour 55% into the page), free space the stronger hairline
 *   Status     240 pixels wide, Environment's labels take "Organization", wider than 40% of the rows, whole, wider
 *              than Session's, each section's values in one column
 *   MCP        262 pixels wide, Add server is its mark alone, a square about as high as the title's line, its words
 *              for a screen reader and its title, standing against the close button on its line, and the title stays
 *              on one line; at 400 pixels wide its words show whole, at weight 500 or more, a little before the close
 *              button; the link in the panel's link colour, underlined with the words of Add server in high contrast;
 *              with no server the panel's empty state, its words with room over and under, a thin hairline a little
 *              under them and the link under it, a run of its own words, inside the dialog
 *
 * Lengths that should match within half a pixel, the @ list's row ends within a screen pixel where that is more than a
 * page pixel (screen-px.js); colours a channel off by one at most. The side bar's width, the theme, the engine for
 * new conversations and the channel setting are put back as they were.
 */
const { NEW_IN_SIDEBAR } = require('./window');
const fs = require('fs');
const path = require('path');
const { kit, sentIn } = require('./t1-menu');
const { pointerAway } = require('./pointer-away');
const { clearKept, clearPage } = require('./claude-mode-line-cleared');
const { sideLeftAsFound } = require('./editor-room');
const SP = require('./screen-px');
const palette = require('../../../../chat/test/ui/palette');
/* Claude's orange, which the usage categories' hues are turned from (claude-context-hues.css). */
const ORANGE = palette.colour('claude-code', 'orange');
let PX = 1;
/* A tolerance of `d` pixels, or one screen pixel where the window is zoomed out and that is more (screen-px.js). */
const tol = (d) => (PX > 1 ? Math.max(d, PX) : d);

const SIDE = '#workbench\\.parts\\.auxiliarybar';
const VIEW = 'agentTower.chat.sidebarSecondary';
const MESSAGE = 'Reply with the single word ready.';
const WIDE = 400;
const NARROW = 265;
const NARROWEST = 240;
const FILES = Object.freeze(['pf-alpha.txt', 'pf-beta.txt', 'pf-gamma.txt', 'pf-delta.txt']);
const THEMES = Object.freeze([['dark', 'Default Dark Modern', 'vscode-dark'], ['light', 'Default Light Modern', 'vscode-light'], ['hc', 'Default High Contrast', 'vscode-high-contrast']]);
/* The panel's lightness for each of its three steps, by the theme's kind. */
const STEPS = Object.freeze({ dark: { deep: 0.62, mid: 0.72, pale: 0.83 }, light: { deep: 0.44, mid: 0.56, pale: 0.65 }, hc: { deep: 0.62, mid: 0.72, pale: 0.83 } });
/* Each id the panel names, its colour as [step, chroma, turn of the hue]. */
const HUES = Object.freeze({ prompt: ['pale', 0.12, 50], tools: ['deep', 0.15, 260], servers: ['deep', 0.1, 150], 'server-text': ['pale', 0.08, 135],
  agents: ['deep', 0.07, 25], memory: ['mid', 0.14, 95], skills: ['mid', 0.15, 315], messages: ['mid', 0.12, 210] });

/* In the page: the auto mode line docked on top of the message box, the box's top and corners, where the model menu
   stands on the inside of the box, and the bottom edges of the open / list and the model menu, and, for each, whether
   it lies over the line. */
function readLine() {
  const line = document.querySelector('#dock > .cl-mode-line');
  const box = document.getElementById('composer');
  if (!line || !line.getClientRects().length) return { line: null, inBox: !!box.querySelector('.cl-mode-line') };
  const lr = line.getBoundingClientRect(), b = box.getBoundingClientRect(), cs = getComputedStyle(box), ls = getComputedStyle(line);
  const padded = b.height - parseFloat(cs.borderTopWidth) - parseFloat(cs.borderBottomWidth);
  const menuAt = (id) => {
    const m = document.getElementById(id);
    if (!m || m.hidden || !m.getClientRects().length) return null;
    const r = m.getBoundingClientRect();
    const hit = document.elementFromPoint((r.left + r.right) / 2, lr.top + lr.height / 2);
    return { top: r.top, bottom: r.bottom, over: !!hit && m.contains(hit) };
  };
  return { line: { top: lr.top, bottom: lr.bottom, shown: ls.visibility !== 'hidden', radius: ls.borderRadius,
    corners: [ls.borderTopLeftRadius, ls.borderTopRightRadius, ls.borderBottomRightRadius, ls.borderBottomLeftRadius].map(parseFloat), bottomEdge: ls.borderBottomStyle },
    box: { top: b.top, radius: [cs.borderTopLeftRadius, cs.borderTopRightRadius].join(' '), corners: [cs.borderTopLeftRadius, cs.borderTopRightRadius].map(parseFloat),
      modelFoot: b.bottom - parseFloat(cs.borderBottomWidth) - Math.max(padded, box.clientHeight) },
    em: parseFloat(getComputedStyle(document.body).fontSize), menu: menuAt('menu'), model: menuAt('modelMenu') };
}

/* In the page: the open / list or model menu, where it stands between the top of the page's part under its header and
   the message box, and how high its rows are. */
function readMenus() {
  const box = document.getElementById('composer');
  const mid = document.getElementById('middle');
  const b = box.getBoundingClientRect();
  const out = { boxTop: b.top, pageTop: mid ? mid.getBoundingClientRect().top : 0, said: getComputedStyle(document.getElementById('dock')).getPropertyValue('--menu-view').trim(), ih: innerHeight };
  for (const id of ['menu', 'modelMenu']) {
    const m = document.getElementById(id);
    if (!m || m.hidden || !m.getClientRects().length) continue;
    const r = m.getBoundingClientRect();
    const row = [...m.children].find((x) => x.getClientRects().length && x.getBoundingClientRect().height > 0);
    out[id] = { kind: m.dataset.kind || '', top: r.top, bottom: r.bottom, height: r.height, max: parseFloat(getComputedStyle(m).maxHeight), em: parseFloat(getComputedStyle(m).fontSize),
      row: row ? row.getBoundingClientRect().height : 0, scrolls: m.scrollHeight > m.clientHeight + 1 };
  }
  return out;
}

/* In the page: the @ list's rows, their right ends and the list's inner right edge, its bar's width. */
function readAt() {
  const m = document.getElementById('menu');
  if (!m || m.hidden || m.dataset.kind !== 'at') return { open: false };
  const r = m.getBoundingClientRect();
  const edge = r.left + m.clientLeft + m.clientWidth;
  const rows = [...m.querySelectorAll('.menu-item')].map((x) => ({ name: x.textContent.trim(), right: x.getBoundingClientRect().right }));
  return { open: true, rows, edge, em: parseFloat(getComputedStyle(m).fontSize), bar: m.offsetWidth - m.clientWidth - m.clientLeft * 2, scrolls: m.scrollHeight > m.clientHeight + 1 };
}

/* In the page: the Context usage dialog's rows, each swatch's classes and colour, and the colours the page's variables
   and the panel's formulas give, as [r, g, b, a] through a canvas. */
function readHues(arg) {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 1;
  const cx = cv.getContext('2d', { willReadFrequently: true });
  const rgba = (c) => { cx.clearRect(0, 0, 1, 1); cx.fillStyle = '#000'; cx.fillStyle = c; cx.fillRect(0, 0, 1, 1); const d = cx.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], Math.round(d[3] / 255 * 1000) / 1000]; };
  /* A colour as the page resolves it on the body, or inside `inside`. */
  const resolve = (value, inside = document.body) => {
    const probe = document.createElement('div');
    probe.style.backgroundColor = value;
    inside.append(probe);
    const v = getComputedStyle(probe).backgroundColor;
    probe.remove();
    return rgba(v);
  };
  const box = document.querySelector('.cl-cover > .cl-dialog-box.cu-box');
  if (!box || !box.getClientRects().length) return { open: false, rows: [] };
  const rows = [...box.querySelectorAll('.cu-table > .cu-row:not(.cu-head)')].map((r) => {
    const sw = r.querySelector('.cu-sw');
    return { name: (r.querySelector('.cu-name') || {}).textContent || '', cls: sw ? [...sw.classList].filter((c) => c !== 'cu-sw') : [], bg: sw ? rgba(getComputedStyle(sw).backgroundColor) : null };
  });
  const want = {};
  for (const [k, [step, c, turn]] of Object.entries(arg.hues)) want[k] = resolve(`oklch(from ${arg.orange} ${arg.steps[step]} ${c} calc(h + ${turn}))`);
  const vars = {};
  for (const k of [...Object.keys(arg.hues), 'buffer']) vars[k] = resolve(`var(--context-${k})`);
  const charts = ['rgb(from var(--vscode-charts-orange, #f97316) r g b / 1)', 'var(--vscode-charts-blue, #3b82f6)', 'var(--vscode-charts-green, #22c55e)',
    'var(--vscode-charts-yellow, #eab308)', 'var(--vscode-charts-purple, #a855f7)', 'var(--vscode-charts-red, #ef4444)', 'var(--vscode-terminal-ansiCyan)',
    'var(--vscode-charts-foreground, #888)'].map((v) => resolve(v));
  return { open: true, rows, want, vars, charts, quiet: resolve('var(--cc-dialog-quiet)'), hcBuffer: resolve('color-mix(in srgb, var(--cc-primary) 55%, var(--at-bg))'),
    hairline: resolve('var(--at-hairline-strong)', box) };
}

/* In the page: Status's sections, each one's first column and the widest label word in it. */
function readStatus() {
  const box = document.querySelector('.cl-cover > .cl-dialog-box.cl-status-box:not(.cl-mcp-box)');
  if (!box || !box.getClientRects().length) return { open: false, sections: [] };
  const sections = [...box.querySelectorAll('.cl-section')].map((s) => {
    const rows = s.querySelector('.cl-rows');
    if (!rows) return null;
    const labels = [...rows.querySelectorAll('.cl-label')];
    const first = labels.length ? labels[0].getBoundingClientRect().width : 0;
    /* The widest word of its labels, in their font. */
    const probe = document.createElement('span');
    probe.style.cssText = 'position: absolute; visibility: hidden; white-space: nowrap';
    if (labels.length) probe.style.font = getComputedStyle(labels[0]).font;
    document.body.append(probe);
    let word = 0;
    for (const w of labels.flatMap((l) => l.textContent.split(/\s+/))) { probe.textContent = w; word = Math.max(word, probe.getBoundingClientRect().width); }
    probe.remove();
    return { title: (s.querySelector('.cl-section-title') || {}).textContent || '', width: rows.clientWidth, first, word,
      over: labels.filter((l) => l.scrollWidth > l.clientWidth + 1).map((l) => l.textContent), values: labels.map((l) => l.nextElementSibling.getBoundingClientRect().left) };
  }).filter(Boolean);
  return { open: true, sections };
}

/* In the page: the MCP servers dialog's title, its add button and its link. */
function readMcp() {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 1;
  const cx = cv.getContext('2d', { willReadFrequently: true });
  const rgba = (c) => { cx.clearRect(0, 0, 1, 1); cx.fillStyle = '#000'; cx.fillStyle = c; cx.fillRect(0, 0, 1, 1); const d = cx.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], Math.round(d[3] / 255 * 1000) / 1000]; };
  /* A colour as the page resolves it on the body, or inside `inside`. */
  const resolve = (value, inside = document.body) => {
    const probe = document.createElement('div');
    probe.style.backgroundColor = value;
    inside.append(probe);
    const v = getComputedStyle(probe).backgroundColor;
    probe.remove();
    return rgba(v);
  };
  const box = document.querySelector('.cl-cover > .cl-dialog-box.cl-mcp-box');
  if (!box || !box.getClientRects().length) return { open: false };
  const add = box.querySelector('.cl-dialog-head-slot > .cl-hook-add');
  const title = box.querySelector('.cl-dialog-title');
  const link = box.querySelector('.cl-link');
  const words = add && add.querySelector('span');
  const rect = (e) => { if (!e) return null; const r = e.getBoundingClientRect(); return { width: r.width, height: r.height, top: r.top, right: r.right, left: r.left }; };
  const close = box.querySelector('.cl-dialog-head [aria-label="Close"]');
  const dark = document.body.classList.contains('vscode-dark');
  const light = document.body.classList.contains('vscode-light');
  const linkWant = dark ? resolve('oklab(from rgb(from color-mix(in srgb, var(--vscode-textLink-foreground), var(--cc-lift)) r g b / calc(alpha * 2)) max(l, .76) a b / 1)')
    : light ? resolve('oklab(from var(--vscode-textLink-foreground) min(l, .52) a b / 1)') : resolve('var(--vscode-textLink-foreground)');
  const none = box.querySelector('.cl-mcp-none');
  const foot = box.querySelector('.cl-mcp-none ~ .cl-hook-foot');
  const lineOf = (e) => parseFloat(getComputedStyle(e).lineHeight);
  const empty = none && foot && link ? { none: rect(none), noneLine: lineOf(none), noneCut: none.scrollWidth > none.clientWidth + 1, foot: rect(foot), footEdge: parseFloat(getComputedStyle(foot).borderTopWidth),
    footEdgeColour: rgba(getComputedStyle(foot).borderTopColor), hairline: resolve('var(--at-hairline)', box), footPad: parseFloat(getComputedStyle(foot).paddingTop),
    link: rect(link), linkDisplay: getComputedStyle(link).display, box: rect(box), boxWidth: box.clientWidth, content: (() => { const c = box.querySelector('.cl-dialog-content'); return c ? { outer: c.offsetWidth, inner: c.clientWidth } : null; })() } : null;
  return { open: true, add: rect(add), close: rect(close), empty, addTitle: add ? add.title : '', addWeight: add ? getComputedStyle(add).fontWeight : '', words: rect(words),
    wordsCut: add ? add.scrollWidth > add.clientWidth + 1 : false,
    wordsLine: words ? getComputedStyle(words).textDecorationLine : '', titleHeight: title ? title.getBoundingClientRect().height : 0,
    titleLine: title ? parseFloat(getComputedStyle(title).lineHeight) || parseFloat(getComputedStyle(title).fontSize) * 1.2 : 0, link: link ? rgba(getComputedStyle(link).color) : null, linkWant,
    linkLine: link ? getComputedStyle(link).textDecorationLine : '' };
}

const same = (a, b) => !!a && !!b && a.every((v, i) => Math.abs(v - b[i]) <= (i === 3 ? 0.01 : 1));
const near = (a, b) => SP.near(a, b, PX);

/* t: { page, call, ext, check, shot, until, sleep, folder, root } */
async function run(t) {
  const { page, call, ext, check, shot, until, sleep, folder, root } = t;
  const k = kit(t);
  PX = await SP.screenPx(page);
  const was = await k.channels();
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const engineWas = await call('return vscode.workspace.getConfiguration("agentTower.chat").inspect("engine").globalValue;');
  const theme = (id) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', id);
  const engine = (v) => call('await vscode.workspace.getConfiguration("agentTower.chat").update("engine", arg === null ? undefined : arg, vscode.ConfigurationTarget.Global); return true;', v);
  const log = path.join(root, 'claude-popup-fit.jsonl');
  const dir = path.join(folder, 'popup-fit');
  /* The frame of the page of conversation `id`, whose webview lies over the side bar. */
  const inSide = (id, ms) => until(async () => {
    const area = await page.locator(SIDE).first().boundingBox().catch(() => null);
    if (!area) return null;
    for (const fr of page.frames()) {
      try {
        if (!(await fr.$('#input')) || (await fr.evaluate(() => document.body.dataset.conversation || '')) !== id) continue;
        let top = fr;
        while (top.parentFrame() && top.parentFrame().parentFrame()) top = top.parentFrame();
        const el = top.parentFrame() ? await top.frameElement() : null;
        const b = el && (await el.isVisible()) ? await el.boundingBox() : null;
        if (b && b.x + b.width / 2 >= area.x && b.x + b.width / 2 <= area.x + area.width) return fr;
      } catch (_) { /* detached */ }
    }
    return null;
  }, ms);
  /* Drags the side bar by its left edge until it is `want` pixels wide. */
  const widthTo = async (want) => {
    for (let i = 0; i < 4; i++) {
      const edge = await page.evaluate(() => {
        const b = document.getElementById('workbench.parts.auxiliarybar').getBoundingClientRect();
        const s = [...document.querySelectorAll('.monaco-sash.vertical')].map((e) => e.getBoundingClientRect())
          .find((r) => r.height > 100 && Math.abs((r.left + r.right) / 2 - b.left) < 4);
        return s && { x: (s.left + s.right) / 2, y: b.top + b.height / 2, width: b.width };
      });
      if (!edge) return 0;
      if (Math.abs(edge.width - want) < 1) break;
      await page.mouse.move(edge.x, edge.y);
      await page.mouse.down();
      await page.mouse.move(edge.x - (want - edge.width), edge.y, { steps: 10 });
      await page.mouse.up();
      await until(async () => (await page.evaluate((w) => Math.abs(document.getElementById('workbench.parts.auxiliarybar').getBoundingClientRect().width - w) < 1, want)) || null, 3000, 100);
    }
    return page.evaluate(() => Math.round(document.getElementById('workbench.parts.auxiliarybar').getBoundingClientRect().width));
  };
  const widthWas = await page.evaluate(() => Math.round((document.getElementById('workbench.parts.auxiliarybar') || { getBoundingClientRect: () => ({ width: 0 }) }).getBoundingClientRect().width));
  const kindOf = (f, kind) => until(() => f.evaluate((c) => document.body.classList.contains(c) || null, kind), 15000, 200);
  const closeDialog = async (f, read) => {
    await page.keyboard.press('Escape');
    return !!await until(async () => !(await f.evaluate(read)).open || null, 5000, 100);
  };
  /* `words` typed into the box and sent with Enter, for a command that opens a dialog in the page. */
  const command = async (f, words) => { await f.fill('#input', words); await f.press('#input', 'Enter'); };

  let side = null;
  let putBack = async () => {};
  /* New Claude Code conversations start in the mode picked last (api.test.claudeLastMode).
     The first page below picks Auto, so the mode saved before the step is restored at the end and a later step starts
     as it would have. */
  const lastWas = await ext('return typeof api.test.claudeLastMode === "function" ? api.test.claudeLastMode() : null;').catch(() => null);
  try {
    fs.mkdirSync(dir, { recursive: true });
    for (const n of FILES) fs.writeFileSync(path.join(dir, n), `${n}\n`);
    await k.standIn('Stand-in popup fit', 'claude-popup-fit', log);
    const trust = await k.trust(folder);
    check(!!trust && trust.trusted, 'the workspace folder is trusted for Claude Code, as Claude Code records it', trust);
    await call('await vscode.commands.executeCommand("workbench.action.closeAllEditors"); return vscode.commands.executeCommand("agentTower.chat.closeSidebarConversation");').catch(() => {});
    await engine('claude');
    await theme('Default Dark Modern');
    await call(`await vscode.commands.executeCommand("${VIEW}.focus"); return true;`).catch(() => {});
    /* A new conversation in the side bar: its id and the frame of its page. */
    const newInSide = async () => {
      const before = ((await ext('return api.test.sidebar();')) || {}).current || '';
      await call(NEW_IN_SIDEBAR);
      const id = await until(async () => { const s = (await ext('return api.test.sidebar();')) || {}; return s.current && s.current !== before ? s.current : null; }, 30000);
      return { id, f: id ? await inSide(id, 30000) : null };
    };
    /* An auto mode line an earlier step closed is cleared in the extension's record and on a first page, the line is
       looked at on a second page, and the record is put back afterwards. */
    putBack = await clearKept(call);
    const first = await newInSide();
    if (first.f) {
      await clearPage(first.f);
      /* A new conversation starts in the mode used last (chat/src/host/claude-settings.js), which an earlier step may have
         left other than Auto, and has no auto mode line then: the first page picks Auto, as the user would, so that the
         next conversation starts in it. */
      await first.f.selectOption('#mode', 'auto').catch(() => {});
      check(!!(await until(() => first.f.evaluate(() => document.getElementById('mode').value === 'auto' || null), 15000, 100)),
        'Auto picked on the first page, for the conversation the step looks at to start in it', await first.f.evaluate(() => document.getElementById('mode').value));
    }
    const fresh = await newInSide();
    side = fresh.id;
    const f = fresh.f;
    if (!check(!!f && (await f.evaluate(() => document.body.dataset.agent)) === 'Claude Code',
      'New Conversation in Side Bar shows a new Claude Code conversation in the secondary side bar', await ext('return api.test.sidebar();'))) return;
    check(Math.abs((await widthTo(WIDE)) - WIDE) <= 1, `the secondary side bar is ${WIDE} pixels wide`, null);

    // PF0. A new conversation's auto mode line, docked on top of the message box outside it: the / list and the model
    // menu stand on the box, over the line, which they hide while they are open.
    const lined = await until(async () => { const x = await f.evaluate(readLine); return x.line ? x : null; }, 20000, 200);
    if (check(!!lined && lined.line.shown, 'the new conversation shows the auto mode line over the message box', lined || await f.evaluate(readLine))) {
      const lc = lined.line.corners;
      check(near(lined.line.bottom, lined.box.top) && lc[0] > 0 && near(lc[0], lc[1]) && lc[2] === 0 && lc[3] === 0 && lined.line.bottomEdge === 'none' && lined.box.radius === '0px 0px',
        "the line is outside the box, right on its top: its corners round at its top, no edge at its bottom, the box's top corners square under it", lined);
      /* Close over the box: not over it, and less than a line of the page's words above it. */
      const standsOn = (bottom, top, em) => typeof bottom === 'number' && bottom <= top + tol(0.5) && top - bottom <= em;
      await f.fill('#input', '/');
      const s = await until(async () => { const x = await f.evaluate(readLine); return x.menu ? x : null; }, 15000, 200);
      check(!!s && standsOn(s.menu.bottom, s.box.top, s.em) && s.menu.over, "the / list ends a little over the box's top, not over the box, and over the line", s);
      check(!!s && !s.line.shown && s.box.corners.every((c) => c > 0) && near(s.box.corners[0], s.box.corners[1]) && near(s.line.bottom, s.box.top),
        'while it is open the line is hidden and keeps its room, and the box has its own round top corners', s);
      await pointerAway(page, f, until);
      await shot('claude-popup-fit-08-line-slash', { features: ['claude-popup-fit'], part: SIDE,
        expect: 'The secondary side bar in Dark Modern with a new Claude Code conversation: the command list open over the lower part of the side bar, its bottom edge a few pixels above the message box, which has round corners at its top and an orange edge all round; no "Auto mode is on" notice shows between the list and the box.' });
      await f.fill('#input', '');
      const back = await until(async () => { const x = await f.evaluate(readLine); return !x.menu && x.line && x.line.shown ? x : null; }, 5000, 100);
      check(!!back && back.box.radius === '0px 0px', 'closed, the line shows again over the box with its square top corners', back || await f.evaluate(readLine));
      await f.click('#model');
      const m = await until(async () => { const x = await f.evaluate(readLine); return x.model ? x : null; }, 15000, 200);
      check(!!m && standsOn(m.model.bottom, m.box.modelFoot, m.em) && m.model.over && !m.line.shown,
        'the model menu stands a little over the inside of the box, not over the box, over the line, which it hides', m);
      await page.keyboard.press('Escape');
      await until(async () => !(await f.evaluate(readLine)).model || null, 5000, 100);
      /* The box over the ring stands over the line too, a little over the box's top. */
      if (await f.evaluate(() => { const r = document.getElementById('ring'); return !!r && r.getClientRects().length > 0; })) {
        await f.hover('#ring');
        const b = await until(async () => {
          const x = await f.evaluate(readLine);
          const box = await f.evaluate(() => { const e = document.getElementById('ctxBox'); return e && !e.hidden && e.getClientRects().length ? { bottom: e.getBoundingClientRect().bottom, view: innerWidth } : null; });
          return box === null || !x.line ? null : { ...x, ctx: box.bottom, view: box.view };
        }, 5000, 100);
        check(!!b && standsOn(b.ctx, b.box.top, b.em), "the box over the ring ends a little over the box's top, not over the box, over the line", b);
        await pointerAway(page, f, until);
      }
    }

    const went = await k.send(f, log, MESSAGE);
    check(went && !!(await k.readIn(log, (w) => w === MESSAGE)), 'the message goes to the stand-in program', sentIn(log));
    const idle = await until(async () => (await f.evaluate(() => document.body.dataset.status === 'idle' && !!document.getElementById('ring') && document.getElementById('ring').getClientRects().length > 0)) || null, 30000, 300);
    if (!check(!!idle, 'the stand-in answers, the turn ends and the context ring is shown', await f.evaluate(() => document.body.innerText.slice(-300)))) return;

    // PF1. The / list and the model menu fit over the box, under the page's header, with room for a good many rows.
    /* What would make an open menu `x[id]` rough here: reaching over the box or up past the top of the page's part,
       or held lower than ten of its letters' heights, about five rows, where the room over the box is more. */
    const menuRough = (x, id) => {
      const m = x[id], room = x.boxTop - x.pageTop, rough = [];
      if (m.bottom > x.boxTop + tol(0.5)) rough.push({ what: 'over the box', by: m.bottom - x.boxTop });
      if (m.top < x.pageTop - tol(0.5)) rough.push({ what: "up past the page's top", by: x.pageTop - m.top });
      if (!(m.max >= Math.min(10 * m.em, room - m.em))) rough.push({ what: 'too low', max: m.max, em: m.em, room });
      return rough;
    };
    await kindOf(f, 'vscode-dark');
    await f.fill('#input', '/');
    const slash = await until(async () => { const x = await f.evaluate(readMenus); return x.menu && x.menu.kind === 'slash' ? x : null; }, 15000, 200);
    if (check(!!slash, 'typing / opens the command list', await f.evaluate(readMenus))) {
      const rough = menuRough(slash, 'menu');
      check(rough.length === 0, `the / list stands over the box under the top of the page's part, room in it for about five rows at least (${Math.round(slash.menu.max)}px at most)`, { rough, ...slash });
      check(!slash.menu.scrolls || near(slash.menu.height, slash.menu.max), 'the commands fill it, scrolling inside it', slash.menu);
      await pointerAway(page, f, until);
      await shot('claude-popup-fit-01-slash', { features: ['claude-popup-fit'], part: SIDE,
        expect: 'The secondary side bar in Dark Modern with a Claude Code page, the command list open over the message box, as wide as the box and reaching about half way up the side bar, the rows of commands under grey section headings, the last row cut by the list\'s bottom edge. The list does not reach the side bar\'s header.' });
    }
    await f.fill('#input', '');
    await until(async () => !(await f.evaluate(readMenus)).menu || null, 5000, 100);
    await f.click('#model');
    const model = await until(async () => { const x = await f.evaluate(readMenus); return x.modelMenu ? x : null; }, 15000, 200);
    if (check(!!model, 'the model button opens the model menu', await f.evaluate(readMenus))) {
      const rough = menuRough(model, 'modelMenu');
      check(rough.length === 0, `the model menu stands over the box under the top of the page's part, room in it for about five rows at least (${Math.round(model.modelMenu.max)}px at most)`, { rough, ...model });
    }
    await page.keyboard.press('Escape');
    await until(async () => !(await f.evaluate(readMenus)).modelMenu || null, 5000, 100);

    // PF2. The @ list's rows: all ending at one place a little inside its edge while it does not scroll, up to its bar
    // while it does. The list's edge comes from its whole-pixel client box, so it is good to a screen pixel where that
    // is more than a page pixel.
    const edgeNear = (a, b) => SP.near(a, b, PX);
    await f.fill('#input', '@pf-');
    /* Each file the step made is among the rows; a file another step left in the folder may match "pf-" too, so the
       rows are not counted. */
    const ours = (x) => FILES.every((n) => x.rows.some((r) => r.name.includes(n)));
    const at = await until(async () => { const x = await f.evaluate(readAt); return x.open && ours(x) ? x : null; }, 20000, 200);
    if (check(!!at, `"@pf-" lists the ${FILES.length} files made for the step`, await f.evaluate(readAt))) {
      check(!at.scrolls && at.rows.every((r) => edgeNear(r.right, at.rows[0].right) && at.edge - r.right >= -tol(0.5) && at.edge - r.right <= at.em / 2),
        "while the list does not scroll, the rows all end at one place, a little inside the list's right edge", at);
      /* The list held shorter than its rows, as in a short view. */
      await f.evaluate(() => { document.getElementById('menu').style.maxHeight = '60px'; });
      const low = await until(async () => { const x = await f.evaluate(readAt); return x.scrolls ? x : null; }, 5000, 100);
      if (check(!!low && low.bar > 0, 'held lower than its rows, the list scrolls and shows its bar', low || await f.evaluate(readAt))) {
        /* The list's rows take its scrolling a frame after its layout, as a scroll-state query is answered. */
        const ran = await until(async () => { const x = await f.evaluate(readAt); return x.rows.every((r) => edgeNear(x.edge - r.right, 0)) ? x : null; }, 3000, 100);
        check(!!ran, 'while it scrolls, each row runs up to its bar', ran || await f.evaluate(readAt));
        await pointerAway(page, f, until);
        await shot('claude-popup-fit-02-at-scrolls', { features: ['claude-popup-fit'], part: SIDE,
          expect: 'The secondary side bar in Dark Modern with a Claude Code page, a short list of files over the message box, two rows or so high with a scroll bar at its right, the first row "pf-alpha.txt" (or another pf- file) lit inside a thin blue frame whose right side touches the scroll bar, with no gap between them.' });
      }
      await f.evaluate(() => { document.getElementById('menu').style.maxHeight = ''; });
    }
    await f.fill('#input', '');
    await until(async () => !(await f.evaluate(readAt)).open || null, 5000, 100);

    // PF3. The categories' colours in three themes.
    for (const [name, id, kind] of THEMES) {
      await theme(id);
      await kindOf(f, kind);
      await pointerAway(page, f, until);
      await f.click('#ring');
      const u = await until(async () => { const y = await f.evaluate(readHues, { hues: HUES, steps: STEPS[name], orange: ORANGE }); return y.open && y.rows.length >= 11 ? y : null; }, 15000, 200);
      if (!check(!!u, `a click on the ring opens Context usage with the program's categories (${name})`, await f.evaluate(readHues, { hues: HUES, steps: STEPS[name], orange: ORANGE }))) continue;
      const byId = { 'System prompt': 'prompt', 'System tools': 'tools', 'MCP tools': 'servers', 'MCP server instructions': 'server-text', 'Custom agents': 'agents',
        'Memory files': 'memory', Skills: 'skills', Messages: 'messages' };
      for (const [row, key] of Object.entries(byId)) {
        const r = u.rows.find((x) => x.name === row);
        check(!!r && r.cls.includes(`cu-c-${key}`) && same(r.bg, u.vars[key]) && same(r.bg, u.want[key]),
          `${row} has the colour of its id, Claude's orange turned by ${HUES[key][2]} at a lightness of ${STEPS[name][HUES[key][0]]} (${name})`, { row: r, want: u.want[key], variable: u.vars[key] });
      }
      const plugins = u.rows.find((x) => x.name === 'Plugins');
      const at9 = u.rows.indexOf(plugins);
      check(!!plugins && plugins.cls.includes(`cu-chart-${(at9 % 8) + 1}`) && same(plugins.bg, u.charts[at9 % 8]),
        `Plugins, whose id the panel does not name, has the chart colour of its place in the table, the ${at9 + 1}th (${name})`, { row: plugins, want: u.charts[at9 % 8] });
      const buffer = u.rows.find((x) => x.name === 'Autocompact buffer');
      const bufferWant = name === 'hc' ? u.hcBuffer : u.quiet;
      check(!!buffer && same(buffer.bg, bufferWant) && same(buffer.bg, u.vars.buffer),
        `the buffer kept for compacting is ${name === 'hc' ? "the text colour 55% into the page" : "a dialog's quiet ink"} (${name})`, { row: buffer, want: bufferWant });
      const free = u.rows.find((x) => x.name === 'Free space');
      check(!!free && (name === 'hc' ? free.bg[3] === 0 : same(free.bg, u.hairline)), `free space ${name === 'hc' ? 'has no fill' : 'is the stronger hairline'} (${name})`, { row: free, hairline: u.hairline });
      const hues = (ink, free) => `The secondary side bar in ${ink} with the Context usage dialog over a Claude Code page: a table of categories, each with a small square: System prompt a pale yellow, System tools a purple, MCP tools a teal, MCP server instructions a pale green, Custom agents a muted brown, Memory files a green, Skills a pink, Messages a blue, Plugins a colour of the theme's charts, Free space ${free} and Autocompact buffer grey last. The bar under the model's name shows the same colours in that order.`;
      if (name === 'dark') await shot('claude-popup-fit-03-context-dark', { features: ['claude-popup-fit'], part: SIDE, expect: hues('Dark Modern', 'a faint grey') });
      else if (name === 'hc') await shot('claude-popup-fit-04-context-hc', { features: ['claude-popup-fit'], part: SIDE, expect: hues('Default High Contrast', 'an empty square with a thin edge') });
      check(await closeDialog(f, () => ({ open: !!document.querySelector('.cl-cover > .cl-dialog-box.cu-box') })), `Esc closes Context usage (${name})`, null);
    }
    await theme('Default Dark Modern');
    await kindOf(f, 'vscode-dark');

    // PF4. Status in a narrow side bar: Environment's labels are wide enough for their widest word.
    check(Math.abs((await widthTo(NARROWEST)) - NARROWEST) <= 1, `the secondary side bar is ${NARROWEST} pixels wide`, null);
    await command(f, '/status');
    const st = await until(async () => { const x = await f.evaluate(readStatus); return x.open && x.sections.length >= 2 ? x : null; }, 20000, 200);
    if (check(!!st, '/status opens the Status dialog with its two sections', await f.evaluate(readStatus))) {
      const env = st.sections.find((s) => s.title === 'Environment');
      const ses = st.sections.find((s) => s.title === 'Session');
      check(!!env && env.over.length === 0, 'no label of Environment runs out of its column', env);
      check(!!env && env.word > env.width * 0.4, '"Organization" is wider than 40% of the rows here', env);
      check(!!env && !!ses && [env, ses].every((x) => x.first >= x.word - tol(0.5) && x.values.every((v) => Math.abs(v - x.values[0]) <= tol(1))) && env.first > ses.first + 0.5,
        "each section's labels are no narrower than their widest word and its values start in one column: Environment's labels wider than Session's", { env, ses });
      await pointerAway(page, f, until);
      await shot('claude-popup-fit-05-status-narrow', { features: ['claude-popup-fit'], part: SIDE,
        expect: 'The narrow secondary side bar in Dark Modern with the Status dialog: the section "Session" with its labels in a grey column on the left and the values beside them, and the section "Environment", whose labels "Setting sources" and "Organization policy" wrap between their words with "Organization" whole on its line; Environment\'s values start a few pixels further right than Session\'s.' });
      check(await closeDialog(f, readStatus), 'Esc closes Status', null);
    }

    // PF5. MCP servers 262 pixels wide, then 400, then in high contrast.
    for (const [w, themeId, kind, name] of [[NARROW, 'Default Dark Modern', 'vscode-dark', 'narrow'], [WIDE, 'Default Dark Modern', 'vscode-dark', 'wide'], [WIDE, 'Default High Contrast', 'vscode-high-contrast', 'hc']]) {
      await theme(themeId);
      await kindOf(f, kind);
      check(Math.abs((await widthTo(w)) - w) <= 1, `the secondary side bar is ${w} pixels wide (${name})`, null);
      await command(f, '/mcp');
      const m = await until(async () => { const x = await f.evaluate(readMcp); return x.open && x.add ? x : null; }, 20000, 200);
      if (!check(!!m, `/mcp opens MCP servers with Add server in its title bar (${name})`, await f.evaluate(readMcp))) continue;
      check(m.addTitle === 'Add server', `Add server has its words as its title (${name})`, m.addTitle);
      if (name === 'narrow') {
        check(Math.abs(m.add.width - m.add.height) <= tol(1) && m.add.height >= m.titleLine * 0.8 && m.add.height <= m.titleLine * 2.5 && !!m.words && m.words.width <= 1 && m.words.height <= 1,
          'on a page at most 22em wide Add server is its mark alone in a square about as high as the title\'s line, its words left for a screen reader', m);
        check(m.titleHeight <= m.titleLine * 1.5, 'the title "MCP servers" stays on one line', m);
        check(!!m.close && near(m.close.left - m.add.right, 0) && near(m.add.top + m.add.height / 2, m.close.top + m.close.height / 2),
          'the square stands against the close button, centred on its line', { add: m.add, close: m.close });
        await pointerAway(page, f, until);
        await shot('claude-popup-fit-06-mcp-narrow', { features: ['claude-popup-fit'], part: SIDE,
          expect: 'The narrow secondary side bar in Dark Modern with the MCP servers dialog: the title "MCP servers" on one line, at its right a "+" mark alone with no words, then the close "×"; under them "No MCP servers configured" and "Learn more about MCP" in a light blue.' });
      } else {
        check(!!m.words && m.words.width > 20 && !m.wordsCut && Number(m.addWeight) >= 500, `wider, Add server shows its words whole, at weight 500 or more (${name})`, m);
        const gap = m.close ? m.close.left - m.add.right : NaN;
        check(gap >= -tol(0.5) && gap <= m.titleLine / 2 && Math.abs(m.add.top + m.add.height / 2 - (m.close.top + m.close.height / 2)) <= tol(1),
          `Add server ends a little before the close button, not over it, centred on its line (${name})`, { add: m.add, close: m.close });
      }
      check(same(m.link, m.linkWant), `the link is in the panel's link colour (${name})`, { link: m.link, want: m.linkWant });
      /* No server: the panel's empty state, its words with room over and under their line, a thin hairline a little under
         that and the link under the hairline, a run of its own words, all inside the dialog. */
      const e = m.empty;
      const gapDown = e ? e.foot.top - (e.none.top + e.none.height) : NaN;
      check(!!e && e.none.height >= e.noneLine * 1.5 && !e.noneCut && gapDown >= -tol(0.5) && gapDown <= e.noneLine * 2 && e.footEdge >= Math.min(1, PX) - 0.02 && e.footEdge <= 2 && same(e.footEdgeColour, e.hairline)
        && e.linkDisplay === 'inline' && e.link.top >= e.foot.top + e.footEdge - tol(0.5) && e.link.left >= e.box.left - tol(0.5) && e.link.right <= e.box.right + tol(0.5) && e.link.width < e.foot.width * 0.9
        && !!e.content && e.content.inner === e.content.outer && near(e.none.width, e.foot.width) && e.none.width <= e.boxWidth + tol(0.5),
        `with no server the dialog lays out the panel's empty state: its words with room over and under, a thin hairline a little under them and the link under it, a run of its own words, all inside the dialog with no scroll bar (${name})`, e);

      check(name === 'hc' ? m.linkLine === 'underline' && m.wordsLine === 'underline' : m.linkLine === 'none',
        name === 'hc' ? 'in high contrast the link and the words of Add server are underlined' : `the link is not underlined at rest (${name})`, m);
      if (name === 'hc') {
        await pointerAway(page, f, until);
        await shot('claude-popup-fit-07-mcp-hc', { features: ['claude-popup-fit'], part: SIDE,
          expect: 'The secondary side bar in Default High Contrast with the MCP servers dialog: at the right of the title "+ Add server" with its words underlined, then the close "×"; at the bottom "Learn more about MCP" in blue, underlined.' });
      }
      check(await closeDialog(f, readMcp), `Esc closes MCP servers (${name})`, null);
    }
  } finally {
    await page.mouse.move(2, 2).catch(() => {});
    await theme(themeWas || 'Default Dark Modern').catch(() => {});
    if (widthWas) await widthTo(widthWas).catch(() => {});
    await call('return vscode.commands.executeCommand("agentTower.chat.closeSidebarConversation");').catch(() => {});
    await engine(engineWas === undefined ? null : engineWas).catch(() => {});
    await k.putBack(was).catch(() => {});
    await putBack();
    if (typeof lastWas === 'string') {
      await ext('return api.test.claudeLastMode(arg);', lastWas).catch(() => {});
      const now = await ext('return api.test.claudeLastMode();').catch(() => null);
      check(now === lastWas, `the last picked mode is restored (${lastWas || 'none'})`, now);
    }
    try { fs.rmSync(dir, { recursive: true, force: true }); } catch (_) { /* gone */ }
    await sleep(500);
  }
}

module.exports = { run: sideLeftAsFound(run), readMenus, readAt, readHues, readStatus, readMcp };
