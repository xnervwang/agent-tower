// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The line under the wordmark of a Claude Code page's empty page, as the Claude Code panel picks its own: "What to do
 * first? …" until the first message has been sent from a page of this kind, and after that one of the panel's tips,
 * picked at random each time an empty page is drawn. Keys a tip names are drawn as key caps (claude-empty-page.css
 * .empty-key). The page keeps whether a message has been sent in its local storage, which the pages of a kind share,
 * as the panel keeps its own. OpenCode and Codex pages keep the line their host writes.
 *
 *   sent(store)                    marks in `store` that a message has been sent
 *   hasSent(store)                 whether one has been
 *   pick(store, random)            the index in TIPS of the tip to show, or -1 for the first line; `random` returns a
 *                                  number in [0, 1), Math.random by default
 *   partsOf(index, mac)            the tip's parts with the key a platform names put in: words, KEYS for a row of key
 *                                  caps, BREAK for a new line
 *   draw(p, parts, doc)            writes `parts` into the element `p`
 *   paint({ doc, store, agent, random, mac })   draws the line of a Claude Code page's empty page, a tip or the host's
 *                                  first line; true if it drew a tip
 *
 * No DOM of its own, so the tests can require it. The pages load it as window.ClaudeEmptyTips.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ClaudeEmptyTips = api;
}(typeof self !== 'undefined' ? self : this, () => {
  const KEY = 'agentTower.claude.messageSent';
  const BREAK = Object.freeze({ break: true });
  const keys = (...names) => Object.freeze({ keys: Object.freeze(names) });
  /* The key that goes with K to chat about a selection: Option on a Mac, Alt elsewhere. */
  const MOD = Object.freeze({ mod: true });
  /* The panel's tips in its order; one of them comes twice, as it does in the panel's list. */
  const TIPS = Object.freeze([
    ['// TODO: Everything. Let’s start.'],
    ['Ready to code?', BREAK, 'Let\'s write something worth deploying.'],
    ['Type /model to pick the right tool for the job.'],
    ['Make a CLAUDE.md file for instructions Claude will read every single time.'],
    ['Tired of repeating yourself? Tell Claude to remember what you’ve told it using CLAUDE.md.'],
    ['Press ', keys('Shift', 'Tab'), ' to switch modes'],
    ['Highlight any text and press ', keys(MOD, 'K'), ' to chat about it'],
    ['Type /mcp to add and manage MCP servers.'],
    ['Use plan mode to talk through big changes before a commit. Press ', keys('Shift', 'Tab'), ' to switch modes.'],
    ['Type /model to pick the right tool for the job.'],
    ['You’ve come to the absolutely right place!'],
  ].map((t) => Object.freeze(t)));

  function sent(store) {
    try { if (store) store.setItem(KEY, 'true'); } catch (_) { /* no storage */ }
  }
  function hasSent(store) {
    try { return !!store && store.getItem(KEY) === 'true'; } catch (_) { return false; }
  }
  function pick(store, random = Math.random) {
    if (!hasSent(store)) return -1;
    const r = Number(random());
    const i = Number.isFinite(r) ? Math.floor(r * TIPS.length) : 0;
    return Math.min(TIPS.length - 1, Math.max(0, i));
  }
  function partsOf(index, mac) {
    const tip = TIPS[index];
    if (!tip) return [];
    return tip.map((p) => (p && p.keys ? { keys: p.keys.map((k) => (k === MOD ? (mac ? 'Option' : 'Alt') : k)) } : p));
  }
  function draw(p, parts, doc) {
    if (!p || !doc) return;
    p.textContent = '';
    for (const part of parts) {
      if (typeof part === 'string') p.append(doc.createTextNode(part));
      else if (part === BREAK) p.append(doc.createElement('br'));
      else if (part && part.keys) {
        const row = doc.createElement('span');
        row.className = 'empty-keys';
        for (const k of part.keys) {
          const cap = doc.createElement('span');
          cap.className = 'empty-key';
          cap.textContent = k;
          row.append(cap);
        }
        p.append(row);
      }
    }
  }
  /* The host's line is kept on the element, so that a page whose storage says no message has been sent shows it again. */
  function paint({ doc, store, agent, random, mac } = {}) {
    if (agent !== 'Claude Code' || !doc) return false;
    const p = doc.querySelector('#welcome .welcome-words > p');
    if (!p) return false;
    if (p.dataset.firstLine === undefined) p.dataset.firstLine = p.textContent;
    const i = pick(store, random);
    if (i < 0) {
      if (p.classList.contains('empty-tip')) { p.textContent = p.dataset.firstLine; p.classList.remove('empty-tip'); }
      return false;
    }
    draw(p, partsOf(i, mac), doc);
    p.classList.add('empty-tip');
    return true;
  }

  return { KEY, BREAK, TIPS, sent, hasSent, pick, partsOf, draw, paint };
}));
