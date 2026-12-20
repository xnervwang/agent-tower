// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The keyboard's focus on a Claude Code page's call rows, for test/vscode/chat/run.js on the stand-in claude program
 * (lib/t3-replies-common.js, helper/stand-in-turns/claude-call-focus.js; chat/media/claude-row-look.css,
 * claude-file-name-link.css), with the ring the Claude Code panel's new look draws round whatever has the keyboard's
 * focus, in Dark 2026 and Light 2026, each ring compared with the page's focus ring (--at-focus-outline) as the theme's
 * variables give it:
 *   an MCP row's head       the page's ring outside it and inside the log, not the browser's own ring
 *   No problems reported the page's ring round its words, as high as them at least and inside the log, its words
 *   still in the quiet ink; the browser's own ring gone
 *   a Read's file name      the link reaching past its words at either side, the words where they were
 *   an open MCP row's Request
 *                           its words keeping their quiet ink, underlined
 *   an Edit's count that folds its box
 *                           the row's Open diff not shown, with the pointer away from the row
 * and an Edit row's Open diff drawn with the panel's own icon. Then, as the panel lays them out (claude-call-box.css),
 * the editor's problems' row that lists a problem, 200px wide, its head no higher than its wrapped words with the arrow
 * at the end of its first line, and its problem breaking before its source and code; and the MCP row's result in the
 * page's font at about the chat's size on even lines, on no fill, with its Request open; in Default High Contrast, No problems reported underlined
 * in its colour at 75%, as the panel draws it there. Lengths are allowed half a pixel. The theme is put back as it was.
 */
const common = require('./t3-replies-common');
const { pointerAway } = require('./pointer-away');
const { FOCUS } = require('../helper/stand-in-turns/claude-call-focus');
const SP = require('./screen-px');

/* One screen pixel in page pixels (screen-px.js), read once a run starts. */
let PX = 1;
/* A tolerance of `d` pixels, or one screen pixel where the window is zoomed out and that is more (screen-px.js). */
const tol = (d) => (PX > 1 ? Math.max(d, PX) : d);

const THEMES = [['Dark 2026', 'dark'], ['Light 2026', 'light']];
/* How far two lengths may be apart and still be the same. */
const NEAR = 0.5;

/* In the page: the head of the row of the call named `tool`, or one of its parts. */
const PARTS = Object.freeze({
  head: (tool) => `#log .tool[data-tool="${tool}"] > .tool-head`,
  state: (tool) => `#log .tool[data-tool="${tool}"] > .tool-head > .tool-state`,
  file: (tool) => `#log .tool[data-tool="${tool}"] > .tool-head .tool-summary.file-link`,
  request: (tool) => `#log .tool[data-tool="${tool}"] > .tool-head > .tool-request`,
});

/* Gives the focus to what `sel` finds, as the keyboard would (from the message box, which holds the keyboard's focus,
   so that the page treats the focus the script moves as the keyboard's), and reads it then: whether it shows the
   keyboard's focus; its outline, corners, colour and box, and those of its ::after; the box and decoration of its
   words; and the row's Open diff; with what the page's focus ring is (--at-focus-outline) and the theme. `focus` false
   reads it without the focus, 'keep' with the focus where it is. */
function readFocus({ sel, focus }) {
  const cls = document.body.classList;
  const theme = cls.contains('vscode-light') ? 'light' : 'dark';
  const probe = document.createElement('div');
  probe.style.outline = 'var(--at-focus-outline, 1px solid var(--vscode-focusBorder))';
  document.body.append(probe);
  const pr = getComputedStyle(probe);
  const ring = { color: pr.outlineColor, width: parseFloat(pr.outlineWidth), style: pr.outlineStyle };
  probe.remove();
  const el = document.querySelector(sel);
  if (!el) return { theme, ring, missing: sel };
  if (focus === 'keep') { /* as it is */ } else if (focus) {
    const box = document.getElementById('input');
    if (box) box.focus();
    el.focus();
  } else if (document.activeElement === el) el.blur();
  const s = getComputedStyle(el);
  const a = getComputedStyle(el, '::after');
  const box = el.getBoundingClientRect();
  const r = document.createRange();
  r.selectNodeContents(el.querySelector('.tool-request-words') || el);
  const words = r.getBoundingClientRect();
  const row = el.closest('.tool');
  const diff = row && row.querySelector(':scope > .tool-head > .tool-act.tool-open-diff:not([hidden])');
  const words2 = el.querySelector('.tool-request-words');
  const active = document.activeElement;
  /* The part of the log its rows are drawn in, inside its scroll bar's lane. */
  const lg = document.getElementById('log'), lb = lg ? lg.getBoundingClientRect() : null;
  const clip = lb ? { left: lb.left + lg.clientLeft, right: lb.left + lg.clientLeft + lg.clientWidth } : null;
  return { theme, ring, clip, visible: el.matches(':focus-visible'), active: active ? `${active.tagName.toLowerCase()}.${String(active.className || '').split(' ').join('.')}` : '', color: s.color, outline: { style: s.outlineStyle, width: parseFloat(s.outlineWidth), color: s.outlineColor, offset: parseFloat(s.outlineOffset) },
    radius: s.borderTopLeftRadius, box: { left: box.left, right: box.right, top: box.top, bottom: box.bottom, width: box.width, height: box.height },
    after: { content: a.content, style: a.outlineStyle, width: parseFloat(a.outlineWidth), color: a.outlineColor, radius: a.borderTopLeftRadius, left: parseFloat(a.left), right: parseFloat(a.right), height: parseFloat(a.height) },
    words: { left: words.left, right: words.right, width: words.width, height: words.height }, decoration: getComputedStyle(words2 || el).textDecorationLine, decorationColor: s.textDecorationColor,
    diff: diff ? { opacity: getComputedStyle(diff).opacity, mark: (() => { const i = diff.querySelector('.codicon'); return i ? getComputedStyle(i).maskImage || getComputedStyle(i).webkitMaskImage || '' : ''; })() } : null };
}

/* In the page: the result of the MCP call named `tool` once its Request is open (null before), its font, size, line and
   fill, with the page's font and the chat's size as the page's variables give them. */
function readResult(tool) {
  const row = document.querySelector(`#log .tool[data-tool="${tool}"]`);
  if (!row || !row.classList.contains('req-open')) return null;
  const pre = row.querySelector(':scope > .tool-body > .tool-out pre');
  if (!pre || !pre.getClientRects().length) return null;
  const probe = document.createElement('div');
  probe.style.fontFamily = 'var(--at-page-font)';
  probe.style.fontSize = 'var(--vscode-chat-font-size, 13px)';
  row.append(probe);
  const want = getComputedStyle(probe);
  const out = { pageFont: want.fontFamily, chatSize: parseFloat(want.fontSize) };
  probe.remove();
  const s = getComputedStyle(pre);
  return { ...out, font: s.fontFamily, size: parseFloat(s.fontSize), line: parseFloat(s.lineHeight), fill: s.backgroundColor };
}

/* In the page: the editor's problems' row that lists a problem, laid out `width` px wide: its head's height and its
   lead's, the arrow's box and the head's; then its problem's line cut to the room of all of it up to the end of its
   message and the gap before its source: how many lines the message takes and whether the source's words start below
   it. The row's and the problem's widths are put back. */
function readProblems({ tool, width }) {
  const row = [...document.querySelectorAll(`#log .tool[data-tool="${tool}"]`)].find((r) => r.querySelector('.tool-out .problem'));
  if (!row) return null;
  const head = row.querySelector(':scope > .tool-head');
  const lead = head && head.querySelector(':scope > .tool-lead');
  const chev = head && head.querySelector(':scope > .chev');
  const p = row.querySelector('.tool-out .problem');
  if (!lead || !chev || !p || !p.getClientRects().length) return { open: row.classList.contains('open'), parts: !!lead && !!chev };
  const was = row.style.width;
  row.style.width = `${width}px`;
  const h = head.getBoundingClientRect(), l = lead.getBoundingClientRect(), c = chev.getBoundingClientRect();
  const narrow = { head: h.height, lead: l.height, top: h.top, right: h.right, chevTop: c.top, chevRight: c.right, line: parseFloat(getComputedStyle(head).lineHeight) };
  row.style.width = was;
  const msg = p.querySelector('.problem-msg'), src = p.querySelector('.problem-src');
  const lines = (node) => { const r = document.createRange(); r.selectNodeContents(node); return [...r.getClientRects()].filter((x) => x.width > 0); };
  const wide = lines(msg);
  const left = p.getBoundingClientRect().left;
  const gap = parseFloat(getComputedStyle(src).marginLeft);
  const pw = [p.style.width, p.style.boxSizing];
  p.style.boxSizing = 'border-box';
  p.style.width = `${wide[wide.length - 1].right - left + gap + 2}px`;
  const m = lines(msg), s = lines(src);
  const cut = { wideLines: new Set(wide.map((x) => Math.round(x.top))).size, msgLines: new Set(m.map((x) => Math.round(x.top))).size,
    msgTop: m[0].top, srcTop: s.length ? s[0].top : null, srcWords: src.textContent };
  [p.style.width, p.style.boxSizing] = pw;
  return { open: true, narrow, cut };
}

/* t: { page, call, check, shot, until, sleep, folder, root } */
async function run(t) {
  PX = await SP.screenPx(t.page);
  const { page, call, check, shot, until } = t;
  const get = (key) => call('return vscode.workspace.getConfiguration().inspect(arg).globalValue;', key);
  const setting = (key, value) => call('await vscode.workspace.getConfiguration().update(arg.key, arg.value, vscode.ConfigurationTarget.Global); return true;', { key, value });
  const themeWas = await get('workbench.colorTheme');
  const c = await common.open(t, 'call-focus');
  if (!c) return;
  const near = (a, b) => SP.near(a, b, PX, NEAR);
  const read = (sel, focus = true) => c.f.evaluate(readFocus, { sel, focus });
  const ringed = (o, ring) => o.style === ring.style && near(o.width, ring.width) && o.color === ring.color;
  try {
    await c.send('[turn:claude-call-focus] Read, look up, check and edit.');
    const ended = await c.ended(FOCUS.done);
    check(!!ended, `the turn ends with "${FOCUS.done}"`, ended || await c.state().catch(() => null));
    /* The MCP row open, so that its Request shows. */
    const mcpOpen = () => c.f.evaluate((tool) => { const r = document.querySelector(`#log .tool[data-tool="${tool}"]`); return !!r && r.classList.contains('open'); }, FOCUS.mcp);
    if (!(await mcpOpen())) await c.f.locator(PARTS.head(FOCUS.mcp)).first().click({ timeout: 10000 }).catch(() => {});
    const shown = await until(() => c.f.evaluate((s) => { const e = document.querySelector(s); return (!!e && e.getClientRects().length > 0) || null; }, PARTS.request(FOCUS.mcp)), 10000, 200);
    check(!!shown, 'the MCP row is open, its Request shown at the end of its head', { open: await mcpOpen() });
    for (const [name, tag] of THEMES) {
      await setting('workbench.colorTheme', name);
      await c.again();
      await until(() => c.f.evaluate((x) => (document.body.classList.contains('vscode-light') ? 'light' : 'dark') === x || null, tag), 20000, 200);
      await pointerAway(page, c.f, until);

      /* An MCP row's head, which the keyboard stops on (a Read row's head is not a stop; its file name is). */
      const head = await read(PARTS.head(FOCUS.mcp));
      const out = head.outline.offset + head.outline.width;
      check(head.visible && ringed(head.outline, head.ring) && head.outline.offset >= 0 && !!head.clip && head.box.left - out >= head.clip.left - tol(NEAR) && head.box.right + out <= head.clip.right + tol(NEAR),
        `${name}: an MCP row's head with the keyboard's focus has the page's focus ring outside it, clear of its words, and inside the log`, head);

      const restState = await read(PARTS.state(FOCUS.diag), false);
      const state = await read(PARTS.state(FOCUS.diag));
      check(!!state.visible && state.outline.style === 'none' && ringed(state.after, state.ring)
        && state.after.left <= NEAR && state.after.right <= NEAR && state.after.height >= state.words.height - tol(NEAR) && !!state.clip && state.box.right - state.after.right <= state.clip.right + tol(NEAR),
        `${name}: "No problems reported" with the keyboard's focus has the page's focus ring round its words, as high as them at least and inside the log, not the browser's own`, state);
      check(!!restState.color && state.color === restState.color, `${name}: "No problems reported" stays in the quiet ink while it has the focus`, { rest: restState.color, focused: state.color });
      if (tag === 'dark') {
        await shot('claude-call-focus-01-no-problems-dark', { features: ['claude-call-focus'], part: common.EDITOR,
          expect: `A Claude Code conversation in ${name}: a Read row, an MCP row opened to its box with "Request" at the end of its head, the editor's diagnostics row with "No problems reported" at its end, an Edit row, and "${FOCUS.done}". "No problems reported" is framed by a thin blue line with rounded corners, a little wider and taller than its words, the words still grey. Not: an orange ring, a ring tight round the words with square corners, or the words turned white.` });
      }

      const restFile = await read(PARTS.file('Read'), false);
      const file = await read(PARTS.file('Read'));
      check(file.visible && file.box.left <= file.words.left + tol(NEAR) && file.box.right >= file.words.right - tol(NEAR) && near(file.words.left, restFile.words.left),
        `${name}: a Read row's file name with the keyboard's focus reaches past its words at either side, its words where they were`, { rest: restFile, focused: file });

      const restRequest = await read(PARTS.request(FOCUS.mcp), false);
      const request = await read(PARTS.request(FOCUS.mcp));
      check(!request.missing && request.visible && request.color === restRequest.color && /underline/.test(request.decoration),
        `${name}: an open MCP row's Request with the keyboard's focus keeps its quiet ink and is underlined`, { rest: restRequest, focused: request });

      const fold = await read(PARTS.state('Edit'));
      check(!fold.missing && fold.visible && !!fold.diff && fold.diff.opacity === '0',
        `${name}: with the focus on an Edit row's count that folds its box and the pointer away, the row shows no Open diff`, fold);
      /* The panel's own ChangesPlusMinus icon: the first stroke of its square, and its plus above its minus. */
      check(!!fold.diff && fold.diff.mark.includes('M11.475 2.125L4.525 2.125') && fold.diff.mark.includes('M6.625 6.625L9.375 6.625M8 5.25L8 8M6.625 10.375L9.375 10.375'),
        `${name}: an Edit row's Open diff is drawn with the panel's own icon`, fold.diff && fold.diff.mark.slice(0, 160));
      await c.f.evaluate(() => document.activeElement && document.activeElement.blur());
    }
    /* The editor's problems' row that lists one: 200px wide, where its words wrap and fill its head, the arrow takes no
       line of its own, drawn at the end of the head's first line; a problem cut short just after its message breaks
       before its source and code, the message on one line. */
    const problemsOpen = () => c.f.evaluate((tool) => [...document.querySelectorAll(`#log .tool[data-tool="${tool}"]`)].some((r) => r.classList.contains('open') && !!r.querySelector('.tool-out .problem')), FOCUS.diag);
    if (!(await problemsOpen())) await c.f.locator(`${PARTS.head(FOCUS.diag)}:has(~ .tool-body .problem)`).first().click({ timeout: 10000 }).catch(() => {});
    const probs = await until(() => c.f.evaluate(readProblems, { tool: FOCUS.diag, width: 200 }).then((v) => (v && v.narrow ? v : null)), 10000, 200);
    const n = probs && probs.narrow;
    check(!!n && n.lead > n.line * 1.5 && near(n.head, n.lead) && n.chevTop < n.top + n.line && n.chevRight <= n.right + tol(NEAR) && n.chevRight >= n.right - n.line,
      `at 200px, the head of the problems' row whose words wrap is as high as its words, the arrow at the end of its first line rather than on a line of its own (head ${n ? n.head : '?'}px, words ${n ? n.lead : '?'}px)`, probs);
    const cut = probs && probs.cut;
    check(!!cut && cut.wideLines === 1 && cut.msgLines === 1 && cut.srcTop !== null && cut.srcTop > cut.msgTop + 1 && cut.srcWords === `${FOCUS.problem.source} ${FOCUS.problem.code}`,
      `a problem with no room for "${FOCUS.problem.source} ${FOCUS.problem.code}" after its message breaks before it, the message whole on its line`, cut);
    /* With the MCP row's Request open, the call's input is in the page's font at the chat's size, with a line height of
       1.5 and no fill. */
    await c.f.locator(PARTS.request(FOCUS.mcp)).first().click({ timeout: 10000 }).catch(() => {});
    const result = await until(() => c.f.evaluate(readResult, FOCUS.mcp), 10000, 200);
    check(!!result && result.font === result.pageFont && result.size >= result.chatSize * 0.85 && result.size <= result.chatSize * 1.15 && result.line >= result.size * 1.15 && result.line <= result.size * 2
      && result.fill === 'rgba(0, 0, 0, 0)',
      `with an MCP row's Request open, its result is in the page's font at about the chat's size, on even lines, with no fill of its own (${result ? `${result.size}px, line ${result.line}px, fill ${result.fill}` : '?'})`, result);
    await pointerAway(page, c.f, until);
    await shot('claude-call-focus-02-request-open-light', { features: ['claude-call-focus'], part: common.EDITOR,
      expect: `The same conversation in Light 2026, the MCP row's Request opened: its box shows IN with "category: groceries" and OUT with "category: groceries" and "rate: 0.07" in the same proportional type as the replies, on the box's own background. Below it two diagnostics rows; the second lists one problem, "Type 'string' is not assignable to type 'number'." then "ts 2322" in grey. Not: the result in a monospaced type or on a darker band of its own.` });
    /* A high contrast theme: the underline of "No problems reported" lets a quarter through. */
    await setting('workbench.colorTheme', 'Default High Contrast');
    await c.again();
    await until(() => c.f.evaluate(() => document.body.classList.contains('vscode-high-contrast') || null), 20000, 200);
    const hc = await read(PARTS.state(FOCUS.diag), false);
    const alpha = (v) => { const m = /\/\s*([\d.]+)\s*\)$/.exec(String(v)) || /^rgba\((?:[^,]+,){3}\s*([\d.]+)\)$/.exec(String(v)); return m ? parseFloat(m[1]) : 1; };
    check(Math.abs(alpha(hc.decorationColor) - 0.75) <= 0.01, 'Default High Contrast: "No problems reported" is underlined in its colour at 75%', { color: hc.color, underline: hc.decorationColor });
    common.drewCleanly(check, await c.state().catch(() => null), 'the rows and their focus');
  } finally {
    await setting('workbench.colorTheme', themeWas === undefined ? null : themeWas).catch(() => {});
    await c.close();
  }
}

module.exports = { run, readFocus, readResult, readProblems };
