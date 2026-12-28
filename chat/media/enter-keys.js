// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The keys that start a new line in a message box where Enter would send, following each agent's own panel:
 *
 *   Alt+Enter (Option+Enter on a Mac)   a new line on every page
 *   Ctrl+J                              a new line on a Claude Code or an OpenCode page while
 *                                       agentTower.chat.ctrlJInsertsNewline is on; Codex's composer has no Ctrl+J and
 *                                       leaves it to VS Code
 *
 * The page's other boxes of several lines (a textarea, or a box whose text is edited in place, contenteditable
 * plaintext-only) take Alt+Enter as a new line too, as every such box of Claude Code's panel does, whatever the box does
 * with Enter: altEnterIn() at the start of the box's keydown.
 *
 * VS Code's webview hands every key a page lets through on to the window, where Ctrl+J is Toggle Panel on Windows and
 * Linux, so a Ctrl+J the box took as a new line is stopped before it gets there, as Claude Code's panel stops it,
 * unless it is the second key of one of VS Code's two-key chords, which VS Code waits for: Ctrl+K, Ctrl+M or Ctrl+;
 * pressed less than CHORD_MS before. Alt+Enter does go on: VS Code binds nothing to it while a page has the keyboard,
 * and an Alt released with no other key pressed since it went down tells VS Code to move the focus to its menu bar.
 *
 * Two more keys the panel keeps from VS Code, which the pages keep from it in the same way:
 *
 *   Ctrl+O off a Mac   once the page has taken it (it opens or closes the thinking rows), as Ctrl+J: VS Code's would
 *                      be Open File (takenStaysHere)
 *   Ctrl+F, Ctrl+P     on a Mac, Control alone, with the focus in a field that takes typing: the field's own keys, a
 *                      character on and a line up, which VS Code's webview would take as its Find and Print keys and
 *                      do nothing with (macFieldKey); a Codex page leaves them to VS Code, as Codex's own page does
 *
 * No DOM of its own, so the tests can require it. The chat page (chat.js) loads it as window.EnterKeys, the side bar's
 * home page (src/host/chat-sidebar.js) embeds it, the plan's tab (src/host/plan-preview.js) loads it for its box, and
 * Agent Tower's Answer view (src/answer-view.js) embeds it for its box.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.EnterKeys = api;
}(typeof self !== 'undefined' ? self : this, () => {
  /* How long VS Code waits for a chord's second key after its first, the value Claude Code's panel uses. */
  const CHORD_MS = 5000;
  /* Keys that are only modifiers, which neither start nor end a chord. */
  const MODIFIERS = Object.freeze(['Shift', 'Control', 'Alt', 'Meta', 'AltGraph']);
  /* The key code of ";" on a US keyboard: Ctrl+; is matched by it when `key` gives another character, as on other
     layouts. */
  const SEMICOLON_CODE = 186;
  /* The key codes of F and P, by which Claude Code's panel tells a Mac's Ctrl+F and Ctrl+P whatever the layout. */
  const F_CODE = 70;
  const P_CODE = 80;

  const composing = (e) => !!e && (e.isComposing === true || e.keyCode === 229);

  /* True for the letter `letter` with Ctrl and no other modifier (Control on a Mac too), matched by its key or, where a
     layout gives another character, by its key code. */
  function ctrlOnly(e, letter) {
    if (!e || !e.ctrlKey || e.shiftKey || e.altKey || e.metaKey) return false;
    return String(e.key || '').toLowerCase() === letter || e.keyCode === letter.toUpperCase().charCodeAt(0);
  }

  /* Whether keydown `e` is Alt+Enter with no other modifier, outside input method composition. */
  function altEnterKey(e) {
    return !!e && e.key === 'Enter' && e.altKey === true && !e.shiftKey && !e.ctrlKey && !e.metaKey && !composing(e);
  }

  /* True for Ctrl+J, unless an input method is composing. */
  function ctrlJKey(e) {
    return ctrlOnly(e, 'j') && !composing(e);
  }

  /* Whether a message box takes Ctrl+J as a new line on a page in look `look`: never in Codex's look; in the panel look
     unless `on` (agentTower.chat.ctrlJInsertsNewline) is false. */
  function takesCtrlJ(look, on) {
    return look !== 'codex' && on !== false;
  }

  /* True for the first key of the VS Code chords this file lets through: Ctrl+K, Ctrl+M or Ctrl+;. */
  function startsChord(e) {
    return ctrlOnly(e, 'k') || ctrlOnly(e, 'm') || (!!e && e.ctrlKey === true && (e.key === ';' || e.keyCode === SEMICOLON_CODE));
  }

  /*
   * Returns a function to call with every keydown in turn. It returns true when the key comes less than CHORD_MS after
   * a key that starts a chord, with no other key between them, and false for a key that is only a modifier, which is
   * left out. Keys are told apart by their timeStamp.
   */
  function chordWatch() {
    let at = -Infinity;
    return (e) => {
      if (!e || MODIFIERS.includes(e.key)) return false;
      const second = Number(e.timeStamp) - at < CHORD_MS;
      at = startsChord(e) ? Number(e.timeStamp) : -Infinity;
      return second;
    };
  }

  /* Whether a Ctrl+J the box took as a new line goes on to VS Code: on a Mac (`mac`), where VS Code binds no Ctrl+J and
     Claude Code's panel lets it go, and when it is the second key of a chord (`second`, which chordWatch gives). */
  function ctrlJGoesOn(mac, second) {
    return !!mac || !!second;
  }

  /* Whether keydown `e`, which the page has taken (its default prevented), goes no further, off a Mac (`mac` false):
     Ctrl+J or Ctrl+O, but as the second key of a chord (`second`, from chordWatch), as Claude Code's panel keeps them
     from VS Code, whose Toggle Panel and Open File they are there. */
  function takenStaysHere(e, mac, second) {
    return !mac && !second && !!e && e.defaultPrevented === true && (ctrlOnly(e, 'j') || ctrlOnly(e, 'o'));
  }

  /* Whether `el` takes typing: an input, a textarea or an element whose text is edited in place. */
  function takesTyping(el) {
    if (!el) return false;
    if (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA') return true;
    return el.isContentEditable === true;
  }

  /* Whether keydown `e` is a Mac's Ctrl+F or Ctrl+P, Control and no other modifier, with the focus `active` in a field
     that takes typing, which keeps it from VS Code (on a Mac, `mac`): there the field moves the caret a character on or
     a line up, as Claude Code's panel lets it. Ctrl+Y goes on, as the panel lets it. */
  function macFieldKey(e, mac, active) {
    if (!mac || !e || !e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return false;
    return (e.keyCode === F_CODE || e.keyCode === P_CODE) && takesTyping(active);
  }

  /*
   * Starts a new line at the caret of `box` (a textarea, or a box whose text is edited in place), replacing the
   * selection, as typing would: through the browser's editing, so that Undo takes it back, or, where `doc` refuses that
   * command, by setting the value (in a box edited in place, putting the line break in at the selection) and telling
   * the box's input listeners. The box scrolls by as much as it grew, so that the line being typed stays where it was.
   */
  function newLineIn(box, doc) {
    if (!box) return false;
    const before = Number(box.scrollHeight) || 0;
    let done = false;
    try { done = !!(doc && typeof doc.execCommand === 'function' && doc.execCommand('insertLineBreak')); } catch (_) { done = false; }
    if (!done && typeof box.value === 'string') {
      const start = Number(box.selectionStart) || 0;
      const end = Number(box.selectionEnd) || start;
      const v = box.value;
      box.value = `${v.slice(0, start)}\n${v.slice(end)}`;
      if (typeof box.setSelectionRange === 'function') box.setSelectionRange(start + 1, start + 1);
      if (typeof box.dispatchEvent === 'function' && typeof Event === 'function') box.dispatchEvent(new Event('input', { bubbles: true }));
    } else if (!done) {
      const sel = doc && typeof doc.getSelection === 'function' ? doc.getSelection() : null;
      if (!sel || !sel.rangeCount) return false;
      const range = sel.getRangeAt(0);
      if (typeof box.contains === 'function' && !box.contains(range.commonAncestorContainer)) return false;
      range.deleteContents();
      const line = doc.createTextNode('\n');
      range.insertNode(line);
      range.setStartAfter(line);
      range.collapse(true);
      sel.removeAllRanges();
      sel.addRange(range);
      if (typeof box.dispatchEvent === 'function' && typeof Event === 'function') box.dispatchEvent(new Event('input', { bubbles: true }));
    }
    const grew = (Number(box.scrollHeight) || 0) - before;
    if (grew > 0) box.scrollTop = (Number(box.scrollTop) || 0) + grew;
    return true;
  }

  /* For the keydown of one of the page's other boxes of several lines, `box`: Alt+Enter (Option+Enter on a Mac) starts
     a new line there, as in Claude Code's panel, and the box does nothing else with the key; it goes on to VS Code, as
     the message box's does. Whether it was that key. */
  function altEnterIn(e, box, doc) {
    if (!box || !altEnterKey(e)) return false;
    e.preventDefault();
    newLineIn(box, doc);
    return true;
  }

  return { CHORD_MS, altEnterKey, ctrlJKey, takesCtrlJ, startsChord, chordWatch, ctrlJGoesOn, takenStaysHere, takesTyping, macFieldKey, newLineIn, altEnterIn };
}));
