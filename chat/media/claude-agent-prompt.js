// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The row of a Claude Code Agent call on a Claude Code page, as the Claude Code panel's new look draws one: opened, it
 * shows one box, the prompt the subagent was given after the quiet word Prompt, and not the call's fields or the
 * result the program handed back (its agent id and usage), which shows only when the call failed. A caret after the
 * row's description says the row opens, in place of the arrow at the row's end, while the pointer or the focus is on
 * the row or the row is open.
 *
 * The page paints a row with it at the end of fill (media/chat.js); claude-sub-rows.css draws it. The tests require
 * this file; the page loads it as window.ClaudeAgentPrompt before chat.js.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ClaudeAgentPrompt = api;
}(typeof self !== 'undefined' ? self : this, () => {
  /* The class of such a row, and of the caret after its description. */
  const ROW = 'agent-prompt';
  const CARET = 'agent-caret';
  const SVG_NS = 'http://www.w3.org/2000/svg';

  /* The prompt of Agent call `item` on the page of agent `agent` that is drawn so: a Claude Code Agent call (Task in
     older versions) whose input has a prompt; '' for any other call. `field(input, name)` reads a field of a call's
     input, a JSON text or an object (chat.js P.inputField). */
  function promptOf(item, agent, field) {
    if (agent !== 'Claude Code' || !item || item.kind !== 'tool' || !/^(Agent|Task)$/.test(String(item.name || ''))) return '';
    const p = typeof field === 'function' ? field(item.input, 'prompt') : null;
    return typeof p === 'string' && p.trim() ? p : '';
  }

  function caret(doc) {
    const svg = doc.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('class', CARET);
    svg.setAttribute('viewBox', '0 0 16 16');
    svg.setAttribute('aria-hidden', 'true');
    const line = doc.createElementNS(SVG_NS, 'path');
    line.setAttribute('d', 'M4 6l4 4 4-4');
    svg.append(line);
    return svg;
  }

  /*
   * Paints row `entry` (chat.js: el, summary, inBox, inPre, outBox) for `prompt`, promptOf()'s answer, and whether the
   * call failed (`failed`). With a prompt the row is drawn so: its IN box holds the prompt alone, which `write(pre,
   * text)` puts in its text, and its OUT box shows only for a failed call. Without one the row is left as it is drawn
   * and anything this put on it taken off. Returns whether the row is drawn so.
   */
  function paint(entry, prompt, { failed = false, write, doc } = {}) {
    if (!entry || !entry.el) return false;
    const on = typeof prompt === 'string' && prompt !== '';
    entry.el.classList.toggle(ROW, on);
    const had = entry.summary && entry.summary.nextElementSibling && entry.summary.nextElementSibling.classList
      && entry.summary.nextElementSibling.classList.contains(CARET) ? entry.summary.nextElementSibling : null;
    if (!on) { if (had) had.remove(); return false; }
    if (!had && entry.summary && doc) entry.summary.after(caret(doc));
    if (entry.inBox) entry.inBox.hidden = false;
    if (entry.inPre && typeof write === 'function') write(entry.inPre, prompt);
    if (entry.outBox && !failed) entry.outBox.hidden = true;
    return true;
  }

  return { promptOf, paint, ROW, CARET };
}));
