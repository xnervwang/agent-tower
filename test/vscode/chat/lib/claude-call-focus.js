// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The keyboard's focus on a Claude Code page's call rows, for test/vscode/chat/run.js on the stand-in claude program
 * (lib/t3-replies-common.js, helper/stand-in-turns/claude-call-focus.js; chat/media/claude-row-look.css,
 * claude-file-name-link.css), as the Claude Code panel's new look rings what takes it, in Dark 2026 and Light 2026,
 * each ring compared with the page's focus ring (--at-focus-outline) as the theme's variables give it:
 *   a row's head            the page's ring 1px outside it with 6px corners, not the browser's own ring
 *   No problems reported    the page's ring 4px past its words at either side, at least 24px high, 6px corners, the
 *                           words keeping their quiet ink; the browser's own ring gone
 *   a Read's file name      the link reaching 2px past its words at either side, the words where they were
 *   an open MCP row's Request
 *                           its words keeping their quiet ink, underlined
 *   an Edit's count that folds its box
 *                           the row's Open diff not shown, with the pointer away from the row
 * and an Edit row's Open diff drawn with the panel's own icon; in Default High Contrast, No problems reported underlined
 * in its colour at 75%, as the panel draws it there.
 * Lengths are allowed half a pixel. The theme is put back as it was.
 */
const common = require('./t3-replies-common');
const { FOCUS } = require('../helper/stand-in-turns/claude-call-focus');

const THEMES = [['Dark 2026', 'dark'], ['Light 2026', 'light']];
/* How far two lengths may be apart and still be the same. */
const NEAR = 0.5;

/* In the page: the row of the call named `tool`'s head, or one of its parts. */
const PARTS = Object.freeze({
  head: (tool) => `#log .tool[data-tool="${tool}"] > .tool-head`,
  state: (tool) => `#log .tool[data-tool="${tool}"] > .tool-head > .tool-state`,
  file: (tool) => `#log .tool[data-tool="${tool}"] > .tool-head .tool-summary.file-link`,
  request: (tool) => `#log .tool[data-tool="${tool}"] > .tool-head > .tool-request`,
});

/* Gives the focus to what `sel` finds, as the keyboard would (from the message box, which holds the keyboard's focus,
   so that the focus a script moves on from it is the keyboard's too), and reads it then: whether it shows the keyboard's focus,
   its outline, corners, colour and box, its ::after's, the box of its words, their decoration, and the row's Open diff;
   with what the page's focus ring is (--at-focus-outline) and the theme. `focus` false reads it without the focus,
   'keep' with the focus where it is. */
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
  return { theme, ring, visible: el.matches(':focus-visible'), active: active ? `${active.tagName.toLowerCase()}.${String(active.className || '').split(' ').join('.')}` : '', color: s.color, outline: { style: s.outlineStyle, width: parseFloat(s.outlineWidth), color: s.outlineColor, offset: parseFloat(s.outlineOffset) },
    radius: s.borderTopLeftRadius, box: { left: box.left, right: box.right, top: box.top, bottom: box.bottom, width: box.width, height: box.height },
    after: { content: a.content, style: a.outlineStyle, width: parseFloat(a.outlineWidth), color: a.outlineColor, radius: a.borderTopLeftRadius, left: parseFloat(a.left), right: parseFloat(a.right), height: parseFloat(a.height) },
    words: { left: words.left, right: words.right, width: words.width }, decoration: getComputedStyle(words2 || el).textDecorationLine, decorationColor: s.textDecorationColor,
    diff: diff ? { opacity: getComputedStyle(diff).opacity, mark: (() => { const i = diff.querySelector('.codicon'); return i ? getComputedStyle(i).maskImage || getComputedStyle(i).webkitMaskImage || '' : ''; })() } : null };
}

/* t: { page, call, check, shot, until, sleep, folder, root } */
async function run(t) {
  const { page, call, check, shot, until } = t;
  const get = (key) => call('return vscode.workspace.getConfiguration().inspect(arg).globalValue;', key);
  const setting = (key, value) => call('await vscode.workspace.getConfiguration().update(arg.key, arg.value, vscode.ConfigurationTarget.Global); return true;', { key, value });
  const themeWas = await get('workbench.colorTheme');
  const c = await common.open(t, 'call-focus');
  if (!c) return;
  const near = (a, b) => typeof a === 'number' && typeof b === 'number' && Math.abs(a - b) <= NEAR;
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
      await page.mouse.move(2, 450);

      /* The head from its file name by Shift+Tab, the keyboard's own move. */
      await read(PARTS.file('Read'));
      await page.keyboard.press('Shift+Tab');
      const head = await read(PARTS.head('Read'), 'keep');
      check(head.visible && ringed(head.outline, head.ring) && near(head.outline.offset, 1) && head.radius === '6px',
        `${name}: a Read row's head held by the keyboard has the page's focus ring 1px outside it with 6px corners`, head);

      const restState = await read(PARTS.state(FOCUS.diag), false);
      const state = await read(PARTS.state(FOCUS.diag));
      check(!!state.visible && state.outline.style === 'none' && ringed(state.after, state.ring) && state.after.radius === '6px'
        && near(state.after.left, -4) && near(state.after.right, -4) && state.after.height >= 24 - NEAR,
        `${name}: "No problems reported" held by the keyboard has the page's focus ring 4px past its words at either side, at least 24px high, with 6px corners, not the browser's own`, state);
      check(!!restState.color && state.color === restState.color, `${name}: "No problems reported" keeps its quiet ink while it holds the focus`, { rest: restState.color, focused: state.color });
      if (tag === 'dark') {
        await shot('claude-call-focus-01-no-problems-dark', { features: ['claude-call-focus'], part: common.EDITOR,
          expect: `A Claude Code conversation in ${name}: a Read row, an MCP row opened to its box with "Request" at the end of its head, the editor's diagnostics row with "No problems reported" at its end, an Edit row, and "${FOCUS.done}". "No problems reported" is framed by a thin blue line with rounded corners, a little wider than its words and about 24px high, the words still grey. Not: an orange ring, a ring tight round the words with square corners, or the words turned white.` });
      }

      const restFile = await read(PARTS.file('Read'), false);
      const file = await read(PARTS.file('Read'));
      check(file.visible && near(file.box.width, file.words.width + 4) && near(file.box.left, file.words.left - 2) && near(file.words.left, restFile.words.left),
        `${name}: a Read row's file name held by the keyboard reaches 2px past its words at either side, its words where they were`, { rest: restFile, focused: file });

      const restRequest = await read(PARTS.request(FOCUS.mcp), false);
      const request = await read(PARTS.request(FOCUS.mcp));
      check(!request.missing && request.visible && request.color === restRequest.color && /underline/.test(request.decoration),
        `${name}: an open MCP row's Request held by the keyboard keeps its quiet ink and is underlined`, { rest: restRequest, focused: request });

      const fold = await read(PARTS.state('Edit'));
      check(!fold.missing && fold.visible && !!fold.diff && fold.diff.opacity === '0',
        `${name}: with the focus on an Edit row's count that folds its box and the pointer away, the row shows no Open diff`, fold);
      /* The panel's own ChangesPlusMinus icon: its square's first stroke and its plus over its minus. */
      check(!!fold.diff && fold.diff.mark.includes('M11.475 2.125L4.525 2.125') && fold.diff.mark.includes('M6.625 6.625L9.375 6.625M8 5.25L8 8M6.625 10.375L9.375 10.375'),
        `${name}: an Edit row's Open diff is drawn with the panel's own icon`, fold.diff && fold.diff.mark.slice(0, 160));
      await c.f.evaluate(() => document.activeElement && document.activeElement.blur());
    }
    /* A high contrast theme: No problems reported's underline lets a quarter through. */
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

module.exports = { run, readFocus };
