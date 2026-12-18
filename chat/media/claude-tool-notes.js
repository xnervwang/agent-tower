// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The line a Claude Code page draws over a failed call whose words are for the model rather than the person, as the
 * Claude Code panel's new look draws it: "Details for Claude" when the error tells the model what to do next (the
 * engine's `forClaude`), "The call had invalid parameters." when the call's input did not fit the tool
 * (`invalidInput`); for a call a file tool turned down because of the path or what the file holds, the panel's sentence
 * for that (claude-edit-failure.js refusalSentence). The words the model got are folded under the line; a click on it,
 * or Enter or Space, shows them there and folds them again. An edit's, a write's or a notebook edit's row says why it
 * failed in words of its own (claude-edit-failure.js sentenceOf); a REPL call keeps its own drawing, and so does a
 * question's, a plan's or a subagent's unless its words are advice. A call the user declined or stopped, or one auto
 * mode refused, says so in its own words instead.
 *
 * The page loads it as window.ClaudeToolNotes; chat.js calls paint(entry, item, { refill }) at the end of each draw of
 * a Claude Code tool row, `refill` drawing the row again.
 */
(function (root, factory) {
  const api = factory(typeof module === 'object' && module.exports ? require('./claude-edit-failure.js') : root.ClaudeEditFailure);
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ClaudeToolNotes = api;
}(typeof self !== 'undefined' ? self : this, (EF) => {
  const ADVICE = 'Details for Claude';
  const INVALID = 'The call had invalid parameters.';
  /* The tools whose failed call is drawn as a change of its own: the first three say why in words of their own. */
  const OWN_ROWS = new Set(['Edit', 'Write', 'NotebookEdit', 'REPL']);
  const FILE_ROWS = new Set(['Edit', 'Write', 'NotebookEdit']);
  /* The tools whose failed call gets the line only when its words are advice to the model. */
  const ADVICE_ONLY = new Set(['Agent', 'Task', 'AskUserQuestion', 'ExitPlanMode']);

  /* The line tool row `item` folds its words under, or '' for none. */
  function sentenceOf(item) {
    const it = item && typeof item === 'object' ? item : null;
    if (!it || it.kind !== 'tool' || it.state !== 'error' || it.outcome || it.autoBlock) return '';
    const name = String(it.name || '');
    if (FILE_ROWS.has(name)) return EF ? EF.sentenceOf(it) : '';
    if (OWN_ROWS.has(name) || (ADVICE_ONLY.has(name) && it.forClaude !== true)) return '';
    if (it.forClaude === true && it.invalidInput !== true) return ADVICE;
    if (it.invalidInput === true) return INVALID;
    return EF ? EF.refusalSentence(it) : '';
  }

  /* What a screen reader hears for the line's button, as the panel words it: the line, a full stop, and Full text. */
  const labelOf = (sentence) => `${sentence}${/[.?!]$/.test(sentence) ? '' : '.'} Full text`;

  /*
   * Draws the line on tool row `entry` (chat.js: el, bodyBox, inBox, outBox) for `item`: the line over the row's box,
   * which shows while the row is open, and in the box the folded words first, then the call's input, as the panel has
   * them. While folded, the words' box is hidden, and so is the row's box when nothing else is in sight in it; a click
   * on the line opens or folds the words and draws the row again (`refill`). A row the line no longer applies to gets
   * its boxes back in their order.
   */
  function paint(entry, item, { refill = null, doc = typeof document !== 'undefined' ? document : null } = {}) {
    if (!entry || !entry.bodyBox || !entry.outBox || !entry.el) return;
    const sentence = sentenceOf(item);
    if (!sentence && !entry.cnLine) return;
    if (!entry.cnLine) {
      if (!doc) return;
      const line = doc.createElement('div');
      line.className = 'cn-why';
      const btn = doc.createElement('button');
      btn.type = 'button';
      btn.className = 'cn-why-btn';
      const words = doc.createElement('span');
      words.className = 'cn-why-words';
      const chev = doc.createElement('span');
      chev.className = 'cn-why-chev';
      chev.setAttribute('aria-hidden', 'true');
      btn.append(words, chev);
      line.append(btn);
      btn.addEventListener('click', () => {
        entry.cnOpen = !entry.cnOpen;
        if (typeof refill === 'function') refill();
        else paint(entry, entry.item, { doc });
      });
      entry.cnLine = line;
      entry.cnWords = words;
      entry.cnBtn = btn;
      entry.cnOpen = false;
      entry.el.insertBefore(line, entry.bodyBox);
    }
    const line = entry.cnLine;
    const box = entry.bodyBox;
    entry.el.classList.toggle('cn-noted', !!sentence);
    entry.el.classList.toggle('cn-folded', !!sentence && !entry.cnOpen);
    line.hidden = !sentence;
    if (!sentence) {
      entry.el.classList.remove('cn-empty');
      /* A failed file row keeps its words above its change (claude-edit-failure.js paint). */
      const own = entry.el.classList.contains('ef-failed') && FILE_ROWS.has(String((item && item.name) || ''));
      if (!own && entry.inBox && entry.inBox.parentNode === box && entry.inBox.nextSibling !== entry.outBox) box.insertBefore(entry.outBox, entry.inBox.nextSibling);
      return;
    }
    if (entry.cnWords.textContent !== sentence) entry.cnWords.textContent = sentence;
    entry.cnBtn.setAttribute('aria-expanded', entry.cnOpen ? 'true' : 'false');
    entry.cnBtn.setAttribute('aria-label', labelOf(sentence));
    if (box.firstChild !== entry.outBox) box.insertBefore(entry.outBox, box.firstChild);
    if (!entry.cnOpen) entry.outBox.hidden = true;
    entry.el.classList.toggle('cn-empty', ![...box.children].some((c) => !c.hidden));
  }

  return { sentenceOf, labelOf, paint, ADVICE, INVALID, OWN_ROWS, ADVICE_ONLY };
}));
