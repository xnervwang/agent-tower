// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A subagent's parts on a Claude Code page once the subagent has ended, as in the Claude Code panel's new look, for
 * test/vscode/chat/run.js, on the stand-in claude program's turn claude-ended-subagents (helper/stand-in-turns/
 * claude-ended-subagents.js, on the background profile of lib/t7-bg-kit.js), in a dark and a light theme:
 *   - the subagent filter's button "Show: All" with no fill, between one and two and a half of its letters high, its
 *     words whole, its focus ring just outside it;
 *   - the Agent call's row, which a click opens into one box: the prompt the subagent was given after the quiet word
 *     Prompt, the box's IN label kept for a screen reader only, no box of the call's result (its agent id and usage),
 *     and a caret right after the row's description in place of the arrow at the row's end;
 *   - in the agent map this conversation's row, while only the command it left in the background runs, ringed in a
 *     thick ring, no more than half the dot, and the subagent's second line kept on one line, not broken inside a
 *     word; its title clear of its time, a little before it, the tokens clear of the second line's words.
 * The theme is put back as it was.
 */
const MAP_DIALOG = require('./map-dialog');
const kit = require('./t7-bg-kit');
const { pointerAway } = require('./pointer-away');
const { RUN } = require('../helper/stand-in-turns/claude-ended-subagents');
const SP = require('./screen-px');

const THEMES = [['dark', 'Default Dark Modern'], ['light', 'Default Light Modern']];
/* The size of a screen pixel in page pixels. When the window is zoomed out, the focus ring's offset is a whole number
   of screen pixels (screen-px.js). */
let PX = 1;
/* A tolerance of `d` pixels, or one screen pixel where the window is zoomed out and that is more (screen-px.js). */
const tol = (d) => (PX > 1 ? Math.max(d, PX) : d);

/* In the page: the filter's button, the Agent call's row and what the map shows. */
function read() {
  const text = (n) => (n ? n.textContent.replace(/\s+/g, ' ').trim() : '');
  const box = (n) => { if (!n) return null; const r = n.getBoundingClientRect(); return { w: r.width, h: r.height, x: r.left, shown: r.width > 0 && r.height > 0 }; };
  const btn = document.getElementById('subBtn');
  const bs = btn ? getComputedStyle(btn) : null;
  const row = document.querySelector('#log .tool.agent-prompt');
  const head = row ? row.querySelector(':scope > .tool-head') : null;
  const summary = head ? head.querySelector('.tool-summary') : null;
  /* The carets after the description that are drawn: the subagent's row has one in its title, the row's button
     (claude-running-rows.js), and the prompt's caret after the title is left out in that row (claude-sub-rows.css). */
  const carets = head ? [...head.querySelectorAll('.agent-caret')].filter((e) => getComputedStyle(e).display !== 'none') : [];
  const caret = carets[0] || null;
  const inSight = (e) => (e.tagName.toLowerCase() === 'svg' ? getComputedStyle(e).stroke : getComputedStyle(e).visibility === 'visible' ? 'visible' : 'rgba(0, 0, 0, 0)');
  const inBox = row ? row.querySelector(':scope > .tool-body > .tool-in') : null;
  const pre = inBox ? inBox.querySelector('pre') : null;
  const outBox = row ? row.querySelector(':scope > .tool-body > .tool-out') : null;
  const chev = head ? head.querySelector(':scope > .chev') : null;
  const bg = document.getElementById('background');
  const dlg = bg ? bg.querySelector('.map-dialog') : null;
  const main = dlg ? dlg.querySelector('.map-main .map-dot') : null;
  const ms = main ? getComputedStyle(main) : null;
  const subRow = dlg ? [...dlg.querySelectorAll('.map-tree .map-card.map-row')].find((c) => text(c.querySelector('.map-name')) === 'List expense files') : null;
  const meta = subRow ? subRow.querySelector(':scope > .map-meta:not(.map-nums)') : null;
  /* The row's two lines: the title and its time, then the second line and the tokens. */
  const rect = (n) => { if (!n) return null; const r = n.getBoundingClientRect(); return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, w: r.width }; };
  const parts = subRow ? [...subRow.querySelectorAll(':scope > .map-nums > .map-part')] : [];
  const lines = subRow ? { display: getComputedStyle(subRow).display, title: rect(subRow.querySelector(':scope > .map-line')), meta: rect(meta),
    time: rect(parts[0]), tokens: rect(parts[1]), timeText: text(parts[0]), tokensText: text(parts[1]) } : null;
  const t = (document.body.className.match(/vscode-(high-contrast|dark|light)/) || [])[1] || '';
  return {
    theme: t, status: document.body.dataset.status || '', log: text(document.getElementById('log')).slice(-300), pill: bg && !bg.hidden ? text(bg.querySelector('summary')) : null,
    button: btn && !btn.hidden ? { label: text(btn), runs: btn.classList.contains('runs'), fill: bs.backgroundColor, ...box(btn), focused: btn.matches(':focus-visible'),
      offset: bs.outlineOffset, outline: bs.outlineStyle, margin: bs.margin, size: parseFloat(bs.fontSize), cut: btn.scrollWidth > btn.clientWidth + 1 } : null,
    row: row ? { open: row.classList.contains('open'), caret: !!caret, carets: carets.length, caretStroke: caret ? inSight(caret) : '', chev: box(chev),
      inShown: !!box(inBox) && box(inBox).shown, prompt: pre ? pre.textContent : '', label: box(inBox && inBox.querySelector('.tool-row-label')),
      before: pre ? getComputedStyle(pre, '::before').content : '', font: pre ? getComputedStyle(pre).fontFamily : '', outShown: !!box(outBox) && box(outBox).shown,
      /* What the open row shows as drawn; a hidden box adds nothing. */
      words: (row.querySelector(':scope > .tool-body') || { innerText: '' }).innerText.replace(/\s+/g, ' ').trim() } : null,
    map: dlg && bg.open ? { mainCls: main ? main.className : '', ring: ms ? ms.boxShadow : '', scale: ms ? ms.scale : '', dotW: main ? main.getBoundingClientRect().width : 0,
      size: meta ? parseFloat(getComputedStyle(meta).fontSize) : 0,
      meta: meta ? { text: text(meta), h: meta.getBoundingClientRect().height, line: parseFloat(getComputedStyle(meta).lineHeight) || parseFloat(getComputedStyle(meta).fontSize) * 1.4,
        wrap: getComputedStyle(meta).whiteSpace, cut: getComputedStyle(meta).textOverflow } : null, lines } : null,
  };
}

/* The ring's width in the page, from a computed box-shadow "rgb(…) 0px 0px 0px 1.75px inset" and the dot's scale. */
const ringWidth = (m) => { const n = /(\d+(?:\.\d+)?)px inset/.exec(m.ring || ''); return n ? Number(n[1]) * (Number(m.scale) || 1) : 0; };

/* t: { page, call, check, shot, until, sleep, folder, root } */
async function run(t) {
  PX = await SP.screenPx(t.page);
  const { page, call, check, shot, until } = t;
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (name) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', name);
  await theme(THEMES[0][1]);
  const c = await kit.conversation(t, 'sub-rows');
  if (!c) { await theme(themeWas === undefined ? null : themeWas).catch(() => {}); return; }
  const now = () => c.f.evaluate(read);
  const when = (ok, ms = 20000) => until(async () => { const r = await now().catch(() => null); return r && ok(r) ? r : null; }, ms, 200);
  try {
    check(await c.send('[turn:claude-ended-subagents] List the expense files, then wait in the background.'), 'the message goes to the stand-in program', await now());
    const left = await when((r) => r.status === 'idle' && r.log.includes(RUN.closing) && r.pill === '1 task' && !!r.button && !!r.row, 60000);
    check(!!left, 'the turn ends with its subagent finished and a command left in the background, its Agent call drawn as on the panel', left || await now());
    if (!left) return;
    for (const [tag, name] of THEMES) {
      await theme(name);
      await pointerAway(page, c.f, until);
      const r = await when((x) => x.theme === tag && !!x.button, 20000);
      const b = r && r.button;
      check(!!b && b.label === 'Show: All' && !b.runs && b.fill === 'rgba(0, 0, 0, 0)' && b.h >= b.size && b.h <= b.size * 2.5 && !b.cut,
        `${tag}: with no subagent running the filter's button "Show: All" has no fill, between one and two and a half of its letters high, its words whole`, b);
      check(!!b && b.margin === '0px', `${tag}: it has no margin of its own`, b);
      await c.f.evaluate(() => document.getElementById('subBtn').focus({ focusVisible: true }));
      const f = await when((x) => !!x.button && x.button.focused, 5000);
      check(!!f && parseFloat(f.button.offset) >= 0 && parseFloat(f.button.offset) <= 2 && f.button.outline !== 'none', `${tag}: its focus ring is just outside it`, f ? f.button : await now());
      await c.f.evaluate(() => document.getElementById('subBtn').blur());
    }
    await theme(THEMES[0][1]);
    await when((x) => x.theme === 'dark', 20000);

    // The Agent call's row, opened.
    await c.f.click('#log .tool.agent-prompt > .tool-head');
    const o = await when((x) => !!x.row && x.row.open && x.row.inShown, 10000);
    const row = o && o.row;
    check(!!row && row.prompt === RUN.agent.prompt && !/description:|subagent_type:/.test(row.words),
      `a click on the Agent call's row opens one box, the prompt alone: "${RUN.agent.prompt}"`, row || await now());
    check(!!row && /Prompt/.test(row.before) && !!row.label && row.label.w <= 1 && row.label.h <= 1 && !/monospace/i.test(row.font.split(',')[0]),
      'after the quiet word Prompt, in the chat\'s words, the box\'s IN label kept for a screen reader only', row);
    check(!!row && !row.outShown && !/agentId:|<usage>|subagent_tokens/.test(row.words), 'and no box of the call\'s result: no agent id, no usage', row);
    check(!!row && row.caret && row.carets === 1 && row.caretStroke !== 'rgba(0, 0, 0, 0)' && !(row.chev && row.chev.shown),
      'one caret right after the row\'s description, in sight while it is open, and no arrow at the row\'s end', row);
    await shot('claude-sub-rows-01-prompt', { features: ['claude-agent-prompt-box'], part: kit.EDITOR,
      expect: `A Claude Code chat tab in a dark theme: the row "Agent List expense files" with one small down-pointing caret right after "List expense files", and under it one rounded box that reads "Prompt" in a quieter colour followed by "${RUN.agent.prompt}" in the chat's normal font. Under the message box, the button "Show: All" with no grey fill. Not: a box with "IN" and the lines "description:", "subagent_type:", "prompt:"; a box with "OUT", "This agent's report", "agentId:" or "<usage>"; an arrow at the right end of the Agent row.` });

    // The agent map: this conversation's ring and the subagent's second line.
    await MAP_DIALOG.open(c.f);
    /* The dialog's shade covers the whole page, the rail's buttons at its right edge too: what is under the middle of
       each of them is the shade, not the button. */
    const shaded = await c.f.evaluate(() => {
      const shade = document.querySelector('#background[open] > .bg-list');
      const buttons = [...document.querySelectorAll('#rail button')].filter((b) => b.getClientRects().length && getComputedStyle(b).visibility === 'visible');
      return { shade: !!shade, buttons: buttons.length, over: buttons.filter((b) => { const r = b.getBoundingClientRect(); const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
        return !top || !shade || !shade.contains(top); }).map((b) => b.title || b.getAttribute('aria-label') || b.id || b.className) };
    }).catch(() => null);
    check(!!shaded && shaded.shade && shaded.buttons > 0 && !shaded.over.length,
      "with the agent map's dialog open, the rail's buttons at the page's right edge are under its shade, as the rest of the page is", shaded);
    const m = await when((x) => !!x.map && !!x.map.meta, 15000);
    const map = m && m.map;
    check(!!map && /\bdot-background\b/.test(map.mainCls) && ringWidth(map) >= 2 && ringWidth(map) <= map.dotW / 2,
      'in the agent map this conversation\'s row is ringed while only its background command runs, a thick ring, no more than half the dot', map);
    check(!!map && map.meta.wrap === 'nowrap' && map.meta.cut === 'ellipsis' && map.meta.h <= map.meta.line * 1.5 && /^Finished\b/.test(map.meta.text),
      'the subagent\'s second line, "Finished", on one line cut with an ellipsis rather than broken inside a word', map && map.meta);
    const L = map && map.lines;
    const em = map ? map.size : 0;
    check(!!L && L.display === 'flex' && !!L.title && !!L.time && !!L.meta && L.time.left - L.title.right >= -tol(0.5) && L.time.left - L.title.right <= em * 1.5 && L.time.bottom <= L.meta.top + tol(1),
      'the subagent\'s row is two lines, as the panel\'s child row: its title takes the room its time leaves on the first line, a little before the time and not over it', L);
    check(!!L && !!L.tokens && /tokens/.test(L.tokensText) && Math.abs(L.tokens.top - L.meta.top) <= 3 && Math.abs(L.tokens.right - L.time.right) <= tol(0.5) && L.tokens.left >= L.meta.right - tol(0.5),
      'and the tokens on the second line after it, at the right under the time', L);
    await shot('claude-sub-rows-02-map', { features: ['claude-agent-prompt-box', 'claude-map-child-rows'], part: kit.EDITOR,
      expect: 'The Agent map open near the top of the chat tab in a dark theme: this conversation\'s row with a thick green ring as its dot, about a quarter of the ring\'s width, and a row "List expense files" whose second line reads "Finished" and a time on one line. The page behind the dialog is dimmed, the column of scroll buttons at its right edge with it. Not: a thin hairline ring, the word "Finished" split over two lines, or the scroll buttons at full brightness over the dimmed page.' });
    await c.f.click('#background .map-close').catch(() => {});
    c.open(RUN.end, 'completed');
  } finally {
    await theme(themeWas === undefined ? null : themeWas).catch(() => {});
    await c.close();
  }
}

module.exports = { run, read };
