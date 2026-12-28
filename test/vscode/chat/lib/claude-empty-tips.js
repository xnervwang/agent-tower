// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The line under the wordmark of a new Claude Code conversation's empty page once a message has been sent from a Claude
 * Code page, chosen the way the panel picks its own (chat/media/claude-empty-tips.js): before the first message "What
 * to do first? …", and a new conversation opened after one has been sent shows one of the panel's tips instead. The
 * keys a tip names are drawn as key caps: in the line's colour, a little smaller than the chat's text, framed in that
 * colour and thicker at the foot, as wide as their words at least, a little apart. In Dark Modern. Positions within NEAR.
 * A window zoomed out (screen-px.js), as the macOS runners' is, draws an edge on whole screen pixels, one at least, so a
 * foot thinner than two screen pixels is drawn as thin as the top; there the frame is right with both one screen pixel.
 */
const { openClaude, EDITOR } = require('./t4-context');
const TIPS = require('../../../../chat/media/claude-empty-tips.js');
const SP = require('./screen-px');

/* One screen pixel in page pixels (screen-px.js), read once a run starts. */
let PX = 1;
/* A tolerance of `d` pixels, or one screen pixel where the window is zoomed out and that is more (screen-px.js). */
const tol = (d, px = PX) => (px > 1 ? Math.max(d, px) : d);

const NEAR = 0.5;
const KEY = TIPS.KEY;
/* A tip's words as the page's textContent reads them: a line break and the gaps between caps add nothing. `mac` is
   whether the page is on a Mac, as readTip reads it the page's way (chat/media/chat.js tipMac), where the key combined
   with K is named Option rather than Alt. */
const words = (i, mac = false) => TIPS.partsOf(i, mac).map((p) => (typeof p === 'string' ? p : p.keys ? p.keys.join('') : '')).join('').replace(/\s+/g, ' ').trim();
/* The tip with Shift and Tab on its caps. */
const SHIFT_TAB = TIPS.TIPS.findIndex((t) => t[0] === 'Press ');

/* In the page: the line's words, whether it is a tip, its caps. `mode` 'first' forgets that a message was sent and
   draws the line again; `pick` draws the tip at that index. */
function readTip({ mode, key, pick, count }) {
  const p = document.querySelector('#welcome .welcome-words > p');
  if (!p) return null;
  /* A folder with conversations shows Recent sessions in place of the line, as the panel does; the step shows the line
     while it reads it, and `back` puts Recent sessions back. */
  const words = p.parentElement;
  if (mode === 'back') { if (words.dataset.testRecent) { delete words.dataset.testRecent; words.classList.add('has-recent'); } return true; }
  if (words.classList.contains('has-recent')) { words.dataset.testRecent = '1'; words.classList.remove('has-recent'); }
  /* Whether the page is on a Mac, read as the page reads it (chat/media/chat.js tipMac). */
  const mac = /^Mac/.test(navigator.platform || '');
  if (mode === 'first') { localStorage.removeItem(key); window.ClaudeEmptyTips.paint({ doc: document, store: localStorage, agent: 'Claude Code', mac }); }
  if (mode === 'pick') window.ClaudeEmptyTips.paint({ doc: document, store: localStorage, agent: 'Claude Code', random: () => (pick + 0.5) / count, mac });
  const ps = getComputedStyle(p);
  const caps = [...p.querySelectorAll('.empty-key')].map((k) => {
    const s = getComputedStyle(k), b = getComputedStyle(k, '::before'), r = k.getBoundingClientRect();
    const rg = document.createRange(); rg.selectNodeContents(k);
    return { text: k.textContent, left: r.left, right: r.right, width: r.width, textWidth: rg.getBoundingClientRect().width, size: parseFloat(s.fontSize), weight: s.fontWeight, colour: s.color,
      edge: b.borderTopColor, top: parseFloat(b.borderTopWidth), bottom: parseFloat(b.borderBottomWidth), radius: parseFloat(b.borderTopLeftRadius), inset: parseFloat(b.top) };
  });
  return { text: p.textContent.replace(/\s+/g, ' ').trim(), tip: p.classList.contains('empty-tip'), colour: ps.color, shown: p.getBoundingClientRect().width > 0, caps, mac,
    sent: localStorage.getItem(key), chat: parseFloat(getComputedStyle(document.body).getPropertyValue('--vscode-chat-font-size')) || 13 };
}

/* Whether a cap's frame is thicker at its foot than at its top, where the screen can draw it so. In a window zoomed out to
   level -2 a screen pixel is 1.44 page pixels, and the panel's 1px top and 2px foot are drawn one screen pixel each and
   read 1.44px each: a foot as thick as the top is right there while both are one screen pixel, the thinnest edge the
   screen draws. */
const footed = (x, px) => x.bottom > x.top || (px > 1 && SP.isEdge(x.top, 1, px) && SP.isEdge(x.bottom, 1, px));

/* Whether each of the caps read by readTip is framed, thicker at its foot where the screen can draw it so, and as wide as
   its words at least, in a window whose screen pixel is `px` page pixels. */
function capsFramed(caps, px = 1) {
  return caps.every((x) => x.top > 0 && footed(x, px) && x.width >= x.textWidth - tol(NEAR, px));
}

async function run(t) {
  PX = await SP.screenPx(t.page);
  const { check, shot, call } = t;
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  await call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', 'Default Dark Modern');
  const first = await openClaude(t, { CLAUDE_STAND_IN_PROFILE: 't4-context-models' }, 'claude-empty-tips');
  if (!first) { await call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', themeWas); return; }
  let second = null;
  try {
    const a = await first.f.evaluate(readTip, { mode: 'first', key: KEY });
    check(!!a && a.shown && !a.tip && /^What to do first\? /.test(a.text) && a.sent === null,
      'claude-empty-tips: before any message is sent the line under the wordmark is "What to do first? …"', a);
    const r = await first.send('hello from claude-empty-tips');
    check(!!r, 'claude-empty-tips: a message sent from the page gets its reply', r);
    const sent = await first.f.evaluate((k) => localStorage.getItem(k), KEY).catch(() => null);
    check(sent === 'true', 'claude-empty-tips: sending it records in the page\'s storage that a message was sent', sent);
    await first.f.evaluate(readTip, { mode: 'back', key: KEY }).catch(() => {});
    await first.close();
    second = await openClaude(t, { CLAUDE_STAND_IN_PROFILE: 't4-context-models' }, 'claude-empty-tips');
    if (!second) return;
    const b = await second.f.evaluate(readTip, { key: KEY });
    const texts = TIPS.TIPS.map((_, i) => words(i, !!b && b.mac));
    check(!!b && b.shown && b.tip && texts.includes(b.text),
      'claude-empty-tips: a new conversation\'s empty page then shows one of the panel\'s eleven tips under the wordmark', { line: b, tips: texts });
    const c = await second.f.evaluate(readTip, { key: KEY, mode: 'pick', pick: SHIFT_TAB, count: TIPS.TIPS.length });
    check(!!c && c.text === words(SHIFT_TAB, c.mac) && c.caps.length === 2 && c.caps[0].text === 'Shift' && c.caps[1].text === 'Tab',
      'claude-empty-tips: the tip "Press Shift Tab to switch modes" draws Shift and Tab as two key caps', c);
    if (c && c.caps.length === 2) {
      const [s, k] = c.caps;
      check(c.caps.every((x) => x.colour === c.colour && x.edge === c.colour),
        'claude-empty-tips: the caps\' words and frames are in the line\'s colour', c);
      check(c.caps.every((x) => x.size < c.chat && x.size >= c.chat * 0.7 && Number(x.weight) >= 400 && Number(x.weight) <= 600),
        "claude-empty-tips: the caps' words are a little smaller than the chat's text, not bold", { caps: c.caps, chat: c.chat });
      check(capsFramed(c.caps, PX),
        'claude-empty-tips: each cap is framed, the frame thicker at its foot where the screen can draw it thicker, the cap as wide as its words at least', c.caps);
      check(k.left - s.right > NEAR && k.left - s.right <= c.chat, 'claude-empty-tips: the two caps are a little apart, clear of each other', { shift: s, tab: k, chat: c.chat });
    }
    await shot('claude-empty-tips-01-dark', { features: ['claude-empty-tips'], part: EDITOR,
      expect: 'A new Claude Code chat tab in Dark Modern with no messages. Under the "Claude Code" wordmark with its orange starburst, a grey centred line "Press Shift Tab to switch modes", where Shift and Tab are each in a small box with a thin grey frame that is a little thicker at its foot, like two keys of a keyboard side by side. Under the line there may be a "Recent sessions" heading over up to three rows of the folder\'s latest conversations from earlier steps, as the Claude Code panel\'s new look lists them. Not: "What to do first?", the words Shift and Tab without frames.' });
    await second.f.evaluate(readTip, { mode: 'first', key: KEY });
    await second.f.evaluate(readTip, { mode: 'back', key: KEY });
  } finally {
    if (second) await second.close();
    else await first.close();
    await call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', themeWas).catch(() => {});
  }
}

module.exports = { run, readTip, capsFramed };
