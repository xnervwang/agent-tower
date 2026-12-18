// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The line under the wordmark of a new Claude Code conversation's empty page once a message has been sent from a Claude
 * Code page, chosen the way the panel picks its own (chat/media/claude-empty-tips.js): before the first message "What
 * to do first? …", and a new conversation opened after one has been sent shows one of the panel's tips instead. The
 * keys a tip names are drawn as key caps: in the line's colour, 2px smaller than the chat's text, framed 1px of that colour
 * and 2px at the foot, 6px apart. In Dark Modern. Lengths within NEAR, the frames' edges on whole screen pixels when the
 * window is zoomed out.
 */
const { openClaude, EDITOR } = require('./t4-context');
const TIPS = require('../../../../chat/media/claude-empty-tips.js');
const SP = require('./screen-px');

const NEAR = 0.5;
const KEY = TIPS.KEY;
/* A tip's words as the page's textContent reads them: a line break and the gaps between caps add nothing. */
const words = (i) => TIPS.partsOf(i, false).map((p) => (typeof p === 'string' ? p : p.keys ? p.keys.join('') : '')).join('').replace(/\s+/g, ' ').trim();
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
  if (mode === 'first') { localStorage.removeItem(key); window.ClaudeEmptyTips.paint({ doc: document, store: localStorage, agent: 'Claude Code' }); }
  if (mode === 'pick') window.ClaudeEmptyTips.paint({ doc: document, store: localStorage, agent: 'Claude Code', random: () => (pick + 0.5) / count });
  const ps = getComputedStyle(p);
  const caps = [...p.querySelectorAll('.empty-key')].map((k) => {
    const s = getComputedStyle(k), b = getComputedStyle(k, '::before'), r = k.getBoundingClientRect();
    return { text: k.textContent, left: r.left, right: r.right, width: r.width, size: parseFloat(s.fontSize), weight: s.fontWeight, colour: s.color,
      edge: b.borderTopColor, top: parseFloat(b.borderTopWidth), bottom: parseFloat(b.borderBottomWidth), radius: parseFloat(b.borderTopLeftRadius), inset: parseFloat(b.top) };
  });
  return { text: p.textContent.replace(/\s+/g, ' ').trim(), tip: p.classList.contains('empty-tip'), colour: ps.color, shown: p.getBoundingClientRect().width > 0, caps,
    sent: localStorage.getItem(key), chat: parseFloat(getComputedStyle(document.body).getPropertyValue('--vscode-chat-font-size')) || 13 };
}

async function run(t) {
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
    const texts = TIPS.TIPS.map((_, i) => words(i));
    check(!!b && b.shown && b.tip && texts.includes(b.text),
      'claude-empty-tips: a new conversation\'s empty page then shows one of the panel\'s eleven tips under the wordmark', { line: b, tips: texts });
    const c = await second.f.evaluate(readTip, { key: KEY, mode: 'pick', pick: SHIFT_TAB, count: TIPS.TIPS.length });
    check(!!c && c.text === words(SHIFT_TAB) && c.caps.length === 2 && c.caps[0].text === 'Shift' && c.caps[1].text === 'Tab',
      'claude-empty-tips: the tip "Press Shift Tab to switch modes" draws Shift and Tab as two key caps', c);
    if (c && c.caps.length === 2) {
      const [s, k] = c.caps;
      check(c.caps.every((x) => x.colour === c.colour && x.edge === c.colour),
        'claude-empty-tips: the caps\' words and frames are in the line\'s colour', c);
      check(c.caps.every((x) => Math.abs(x.size - (c.chat - 2)) <= NEAR && x.weight === '500'),
        `claude-empty-tips: the caps' words are ${c.chat - 2}px, 2px under the chat's text size, weight 500`, c.caps);
      /* Each frame's edges on whole screen pixels when the window is zoomed out (screen-px.js). */
      const px = await SP.screenPx(second.f);
      check(c.caps.every((x) => SP.isEdge(x.top, 1, px) && SP.isEdge(x.bottom, 2, px) && x.radius === 2 && x.inset === 1 && x.width >= 16 - NEAR),
        'claude-empty-tips: each cap is framed 1px and 2px at its foot, its corners 2px, 1px under its top, at least 16px wide', c.caps);
      check(Math.abs(k.left - s.right - 6) <= NEAR, 'claude-empty-tips: the two caps are 6px apart', { shift: s, tab: k });
    }
    await shot('claude-empty-tips-01-dark', { features: ['claude-empty-tips'], part: EDITOR,
      expect: 'A new Claude Code chat tab in Dark Modern with no messages. Under the "Claude Code" wordmark with its orange starburst, a grey centred line "Press Shift Tab to switch modes", where Shift and Tab are each in a small box with a thin grey frame that is a little thicker at its foot, like two keys of a keyboard side by side. Not: "What to do first?", the words Shift and Tab without frames, a list of Recent sessions.' });
    await second.f.evaluate(readTip, { mode: 'first', key: KEY });
    await second.f.evaluate(readTip, { mode: 'back', key: KEY });
  } finally {
    if (second) await second.close();
    else await first.close();
    await call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', themeWas).catch(() => {});
  }
}

module.exports = { run, readTip };
