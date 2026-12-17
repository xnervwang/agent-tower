// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The line showing what a command run by the program itself printed, on a Claude Code or OpenCode page, as the Claude
 * Code panel's new look draws it (chat.js fillOther, claude-command-note.css):
 *
 *   kindOf(item)           'note' for an answer the program gives as a note (`noteForm`), 'answer' for one in no form of
 *                          a note (`commandAnswer`), drawn as a reply of its own, 'cleared' for the line under a /clear
 *                          whose words were not sent (`cleared`), '' for any other line (one that failed, a warning, a
 *                          line of the program's that is no command's answer)
 *   paint(entry, item, kind, d)
 *                          marks the line's row (entry.el) for `kind`: its classes and form; for a note or an answer
 *                          its time (entry.lineTime) as the panel stamps a reply, the full one in its title, with no
 *                          delay after it, and under its words a row with its Copy button (entry.noteActs), both shown
 *                          while the pointer or the focus is on it, or under the conversation's last reply; for the
 *                          line under a /clear no time and no row. `d`: { el, actButton, stamp } of chat.js. A line of no
 *                          kind loses what an earlier paint gave it. The Copy button keeps its own words in data-words
 *                          and data-name, which chat.js gives back to it once it has shown that it copied.
 *
 *   shown(kind, said)      the words a line of `kind` shows of what the command said: an answer's lines without the
 *                          spaces they start with, as the panel's Markdown draws a paragraph
 *   words(kind, item, said, spans, el)
 *                          those words as nodes, the rest of a note_and_more note in a span of its own (`note-more`)
 *
 * The tests require this file; the page loads it as window.ClaudeCommandNote before chat.js.
 */
(function (root, factory) {
  const api = factory(root.ChatExtras || (typeof require === 'function' ? require('./page-extras.js') : null));
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ClaudeCommandNote = api;
}(typeof self !== 'undefined' ? self : this, (X) => {
  /* The Copy button's label under a command's answer, as on the panel: its hover text and its name for a screen reader.
     */
  const COPY = 'Copy message';
  const COPY_NAME = 'Copy message to clipboard';

  function kindOf(item) {
    if (!item || item.otherKind !== 'localCommand' || item.state === 'error' || item.level === 'warning') return '';
    if (item.noteForm) return item.cleared === true ? 'cleared' : 'note';
    if (item.commandAnswer === true) return 'answer';
    return '';
  }

  function paint(entry, item, kind, d) {
    const row = entry.el;
    const noted = kind === 'note' || kind === 'cleared';
    const kept = kind === 'note' || kind === 'answer';
    row.classList.toggle('note-form', noted);
    row.classList.toggle('cleared-note', kind === 'cleared');
    row.classList.toggle('command-answer', kind === 'answer');
    row.classList.toggle('said-note', kept);
    if (noted) row.dataset.noteForm = item.noteForm; else delete row.dataset.noteForm;
    const time = entry.lineTime;
    if (kind) {
      const after = time.nextElementSibling;
      if (after && after.classList.contains('elapsed')) after.remove();
    }
    if (kept) {
      time.hidden = false;
      time.textContent = X ? X.noteTime(item.at) : '';
      time.title = d.stamp(item.at);
    } else if (kind) {
      time.hidden = true;
      time.removeAttribute('title');
    }
    if (kept) {
      if (!entry.noteActs) {
        entry.noteActs = d.el('div', 'reply-acts note-acts');
        const copy = d.actButton('reply-copy', 'copy', COPY);
        copy.setAttribute('aria-label', COPY_NAME);
        copy.dataset.words = COPY;
        copy.dataset.name = COPY_NAME;
        entry.noteActs.append(copy);
      }
      if (entry.noteActs.parentElement !== row || row.lastElementChild !== entry.noteActs) row.append(entry.noteActs);
    } else if (entry.noteActs) {
      entry.noteActs.remove();
      entry.noteActs = null;
    }
  }

  /* The text a line of `kind` shows for `said`, what the command said: an answer's as the panel's Markdown shows a
     paragraph, each line without the spaces it starts with, the spaces between its words kept; any other's as it said
     them. */
  function shown(kind, said) {
    const s = String(said == null ? '' : said);
    return kind === 'answer' ? s.replace(/^[ \t]+/gm, '') : s;
  }

  /* The nodes a line of `kind` draws for `said`, what the command said: those of shown() as `spans(text)` of chat.js
     gives them, inline code and all; a note the program gives in the form note_and_more with the rest of its first
     paragraph (page-extras.js noteMoreParts) in a span of its own, as the panel draws it. */
  function words(kind, item, said, spans, el) {
    const text = shown(kind, said);
    const parts = kind === 'note' && item && item.noteForm === 'note_and_more' && X ? X.noteMoreParts(text) : null;
    if (!parts) return spans(text);
    const more = el('span', 'note-more');
    more.append(...spans(parts.more));
    return [...spans(parts.head), more, ...(parts.rest ? spans(parts.rest) : [])];
  }

  return { kindOf, paint, shown, words, COPY, COPY_NAME };
}));
