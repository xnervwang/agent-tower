// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A failed edit's or write's row on a Claude Code or OpenCode page, as the Claude Code panel's new look draws it
 * (media/chat.js fill, media/claude-tool-notes.js):
 *
 * - Failed at the right of the row's head (failedWord), in a pill of the error colour (claude-edit-failure.css), for
 *   an edit, a write, a notebook edit or a Claude Code read that ended in an error of its own: not one the user
 *   declined or stopped, nor one auto mode refused, nor one whose error says nothing.
 * - Under the head, a sentence saying what went wrong (sentenceOf), when the engine says why the file tool turned the
 *   call down (`fileRefusal`): for an edit's or a write's own refusals (the file changed since it was read, it was not
 *   read, the text to replace is not there or is there more than once, the old and new text are the same) only while
 *   the result says nothing but the program's own words for that reason, word for word; for a path that is not there,
 *   a file too large, a folder or a file that is not text, whatever the result says. A read or any other call turned
 *   down for one of those last reasons says it the same way (refusalSentence). claude-tool-notes.js draws the line and
 *   folds the result's words under it.
 * - The result's words in a box above the change's lines and joined to them, its OUT label read only by a screen
 *   reader (paint); and no lines at all for an edit whose old and new text are the same, while a notebook cell's
 *   source stays under them. A failed read's box of the
 *   result's words has that label read only by a screen reader too, and the same edge.
 *
 * The page loads it as window.ClaudeEditFailure before claude-tool-notes.js and chat.js; the tests require it.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ClaudeEditFailure = api;
}(typeof self !== 'undefined' ? self : this, () => {
  /* The calls drawn as a change of their own: Claude Code's, and OpenCode's edit and write. */
  const FILE_TOOLS = new Set(['Edit', 'Write', 'NotebookEdit', 'edit', 'write']);
  const FAILED = 'Failed';
  /* The calls whose row says Failed: those, and Claude Code's Read. */
  const FAILED_ROWS = new Set([...FILE_TOOLS, 'Read']);

  /* What the program tells the model when a file tool turns a call down, which the row puts in a sentence only when
     the result says just that. */
  const MODIFIED = 'File has been modified since read, either by the user or by a linter. Read it again before attempting to write it.';
  const REWRITTEN = 'File content has changed since it was last read. This commonly happens when a linter or formatter run via Bash rewrites the file. Call Read on this file to refresh, then retry the edit.';
  const NOT_READ = 'File has not been read yet. Read it first before writing to it.';
  const NOT_FOUND = 'String to replace not found in file.';
  const ESCAPES_TRIED = '\n(note: Edit also tried swapping \\uXXXX escapes and their characters; neither form matched, so the mismatch is likely elsewhere in old_string. Re-read the file and copy the exact surrounding text.)';
  const NOT_APPLIED = 'String not found in file. Failed to apply edit.';
  const SAME = 'No changes to make: old_string and new_string are exactly the same.';
  const STRING = '\nString: ';
  const repeatedWords = (n) => `Found ${n} matches of the string to replace, but replace_all is false. To replace all occurrences, set replace_all to true. To replace only one occurrence, please provide more context to uniquely identify the instance.`;

  /* The sentence for each of those reasons and the program's words for it, `before` the text the edit replaces
     (null when the page does not have it whole). */
  function ownWords(refusal, before) {
    const n = refusal.matches;
    switch (refusal.reason) {
      case 'changed_since_read': return ['The file changed since it was read.', [MODIFIED, REWRITTEN]];
      case 'not_read': return ['The file wasn’t read first.', [NOT_READ]];
      case 'text_not_found': return ['The text to replace isn’t in the file.', [[NOT_FOUND + STRING, before], [NOT_FOUND + STRING, before, ESCAPES_TRIED], NOT_APPLIED]];
      case 'text_repeated': return Number.isSafeInteger(n) && n > 1 ? [`The text to replace is in the file ${n.toLocaleString('en-US')} times.`, [[repeatedWords(n) + STRING, before]]] : null;
      case 'no_change': return ['The old and new text are the same.', [SAME]];
      default: return null;
    }
  }

  /* How the page has a result longer than this: cut there, with a count of the rest (src/ui/view-model.js clip). */
  const SHOWN = 20000;
  const CUT = /\n… \((\d+) more characters\)$/;

  /*
   * Whether result `text`, as the page has it, is `words`: a text, or [head, middle, tail] where `middle` is the text
   * the edit replaces, any text where that is null. A result cut short is that text cut at the same place.
   */
  function says(text, words) {
    const t = String(text || '');
    const cut = CUT.exec(t);
    const kept = cut ? t.slice(0, cut.index) : t;
    const fits = (w) => (cut ? kept.length === SHOWN && w.length === SHOWN + Number(cut[1]) && w.startsWith(kept) : w === t || w.trim() === t);
    if (typeof words === 'string') return fits(words);
    const [head, middle, tail = ''] = words;
    if (middle !== null) return fits(head + middle + tail);
    return kept.startsWith(head) && (cut || kept.endsWith(tail));
  }

  /* The text edit call `item` replaces, from its input as the page has it, cut short when long (view-model.js
     inputText); null when that input is cut or is not an edit's. */
  function replacedText(item) {
    let v = item.input && typeof item.input === 'object' ? item.input : null;
    if (!v && typeof item.input === 'string') { try { v = JSON.parse(item.input); } catch (_) { v = null; } }
    return v && typeof v.old_string === 'string' ? v.old_string : null;
  }

  /* What the panel calls a path the program could not find, and what it makes of a size in bytes. */
  const MISSING = Object.freeze({ file_not_found: 'The file doesn’t exist.', folder_not_found: 'The folder doesn’t exist.', path_not_found: 'The path doesn’t exist.' });
  function sizeWords(bytes) {
    const tenth = (v) => v.toFixed(1).replace(/\.0$/, '');
    let v = bytes / 1024;
    if (v < 1) return `${bytes} bytes`;
    for (const unit of ['KB', 'MB']) {
      if (Number(v.toFixed(1)) < 1024) return `${tenth(v)}${unit}`;
      v /= 1024;
    }
    return `${tenth(v)}GB`;
  }

  /* Whether path `p` the program says it may have meant reads as it is: short, with no space but a plain one, no
     character that does not show or marks a run of three, and no part between slashes with four spaces. */
  const SUGGESTION_MAX = 200;
  const HIDDEN_CHARS = /[\p{C}\p{Default_Ignorable_Code_Point}\u2800\uFFFC]|\p{M}{3}/u;
  function readsAsIs(p) {
    if (p.length > SUGGESTION_MAX || HIDDEN_CHARS.test(p)) return false;
    if ([...p].some((c) => c !== ' ' && /\p{Z}/u.test(c))) return false;
    return !p.split(/[\\/]/).some((part) => (part.match(/ /g) || []).length >= 4);
  }

  /* The sentence of a call `it` turned down for a reason of a path or of what the file holds; '' for none, and for a
     call that ran with input other than its own. */
  function reasonSentence(it) {
    const r = it.fileRefusal && typeof it.fileRefusal === 'object' ? it.fileRefusal : null;
    if (!r || it.inputChanged === true) return '';
    switch (r.reason) {
      case 'too_large': return Number.isSafeInteger(r.bytes) && r.bytes >= 0 ? `The file is too large to read at once (${sizeWords(r.bytes)}).` : '';
      case 'part_too_large': return 'This part of the file is too large to read at once.';
      case 'is_folder': return 'This is a folder, not a file.';
      case 'not_text': return 'This type of file can’t be read as text.';
      case 'file_not_found': case 'folder_not_found': case 'path_not_found':
        if (typeof r.suggestion !== 'string') return MISSING[r.reason];
        return readsAsIs(r.suggestion) ? `${MISSING[r.reason]} Did you mean ${r.suggestion}?` : '';
      default: return '';
    }
  }

  const isTool = (item) => !!item && typeof item === 'object' && item.kind === 'tool';
  const resultOf = (it) => String(it.result || '');

  /* Whether `item` is drawn as a change of its own. */
  const isFileRow = (item) => isTool(item) && FILE_TOOLS.has(String(item.name || ''));

  /* Failed for a file row or a read `item` on a page of agent `agent` that ended in an error of its own; '' for any
     other. */
  function failedWord(item, agent = 'Claude Code') {
    if (agent === 'Codex' || !isTool(item) || !FAILED_ROWS.has(String(item.name || ''))) return '';
    const it = item;
    if (it.state !== 'error' || it.outcome || it.autoBlock) return '';
    const t = resultOf(it).trim();
    if (!t || /^\[Request interrupted by user/.test(t) || /^The user doesn't want to (?:proceed with this tool use|take this action right now)\b/.test(t)) return '';
    return FAILED;
  }

  /* The sentence a failed call `item` that is not a file row says why it failed in, for a reason of a path or of
     what the file holds; '' for none. */
  function refusalSentence(item) {
    if (!isTool(item) || isFileRow(item) || item.state !== 'error' || item.outcome || item.autoBlock) return '';
    return reasonSentence(item);
  }

  /*
   * The sentence file row `item` says under its head: a refusal of its own (ownWords) while the result says only
   * the program's words for it, the edit's text read from its input; else the panel's line for words that are for the
   * model ("Details for Claude"), for input that did not fit the tool, or for a reason of a path or of what the file
   * holds. '' for none, and for a row that did not fail of its own (failedWord).
   */
  function sentenceOf(item, agent = 'Claude Code') {
    if (!isFileRow(item) || !failedWord(item, agent)) return '';
    const it = item;
    const r = it.fileRefusal && typeof it.fileRefusal === 'object' ? it.fileRefusal : null;
    const own = r ? ownWords(r, it.name === 'Edit' ? replacedText(it) : '') : null;
    if (own && own[1].some((w) => says(resultOf(it), w))) return own[0];
    if (it.forClaude === true && it.invalidInput !== true) return 'Details for Claude';
    if (it.inputChanged === true) return '';
    if (it.invalidInput === true) return 'The call had invalid parameters.';
    return reasonSentence(it);
  }

  /* Whether change `change` adds or removes a line, or is a whole text shown as it is: a notebook cell's source
     (src/ui/view-model.js cellChange), which the panel's row keeps under a failure's words. */
  const changes = (change) => !!change && Array.isArray(change.rows)
    && (change.rows.some((r) => r && (r.k === '+' || r.k === '-')) || (change.whole === true && change.rows.length > 0));

  /*
   * A file row's boxes (chat.js entry: el, bodyBox, diffBox, outBox, inBox) for `item` on a page of agent `agent`: on a
   * row that failed of its own, its result's box above the change's lines, the two drawn as one box
   * (claude-edit-failure.css, row class `ef-failed`), and no lines for a change that adds and removes none. Before
   * claude-tool-notes.js paints the row, whose line may fold that box.
   */
  function paint(entry, item, agent = 'Claude Code') {
    if (!entry || !entry.el || !entry.bodyBox || !entry.diffBox || !entry.outBox) return;
    const failed = !!failedWord(item, agent);
    entry.el.classList.toggle('ef-failed', failed);
    if (!failed || !isFileRow(item)) return;
    if (!changes(item.change)) entry.diffBox.hidden = true;
    const box = entry.bodyBox;
    const at = (n) => Array.prototype.indexOf.call(box.children, n);
    if (entry.diffBox.parentNode === box && !(entry.outBox.parentNode === box && at(entry.outBox) < at(entry.diffBox))) box.insertBefore(entry.outBox, entry.diffBox);
  }

  return { failedWord, sentenceOf, refusalSentence, paint, says, sizeWords, readsAsIs, isFileRow, FILE_TOOLS, FAILED_ROWS, FAILED, SHOWN };
}));
