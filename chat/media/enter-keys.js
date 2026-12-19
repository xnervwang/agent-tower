// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The keys of a message box that start a new line where Enter would send, as each agent's own panel has them:
 *
 *   Alt+Enter (Option+Enter on a Mac)   a new line on every page, as in Claude Code's panel and Codex's composer
 *   Ctrl+J                              a new line on a Claude Code or an OpenCode page while
 *                                       agentTower.chat.ctrlJInsertsNewline is on, as in Claude Code's panel; Codex's
 *                                       composer has no Ctrl+J and leaves it to VS Code
 *
 * VS Code's webview hands every key a page lets through on to the window, where Ctrl+J is Toggle Panel on Windows and
 * Linux: a Ctrl+J the box took as a new line goes no further there, as Claude Code's panel stops it, unless it is the
 * second key of one of VS Code's two-key chords (a Ctrl+K, Ctrl+M or Ctrl+; less than CHORD_MS before), which VS Code
 * waits for. Alt+Enter does go on: VS Code binds nothing to it while a page has the keyboard, and an Alt let go with no
 * other key seen since it went down is VS Code's sign to put the keyboard in its menu bar.
 *
 * No DOM of its own, so the tests can require it. The chat page (chat.js) loads it as window.EnterKeys, and the side
 * bar's home page (src/host/chat-sidebar.js) embeds it.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.EnterKeys = api;
}(typeof self !== 'undefined' ? self : this, () => {
  /* How long after the first key of a chord VS Code waits for its second, as Claude Code's panel counts it. */
  const CHORD_MS = 5000;
  /* Keys that are only modifiers, which neither start nor end a chord. */
  const MODIFIERS = Object.freeze(['Shift', 'Control', 'Alt', 'Meta', 'AltGraph']);
  /* The key code of ";" on a US keyboard, which Ctrl+; is matched by where `key` says another character. */
  const SEMICOLON_CODE = 186;

  const composing = (e) => !!e && (e.isComposing === true || e.keyCode === 229);

  /* Whether keydown `e` is the letter `letter` with Ctrl and no other modifier (Control on a Mac too), by its key or,
     where a layout gives another character, its key code. */
  function ctrlOnly(e, letter) {
    if (!e || !e.ctrlKey || e.shiftKey || e.altKey || e.metaKey) return false;
    return String(e.key || '').toLowerCase() === letter || e.keyCode === letter.toUpperCase().charCodeAt(0);
  }

  /* Whether keydown `e` is Alt+Enter (Option+Enter on a Mac) and no other modifier, while no input method composes. */
  function altEnterKey(e) {
    return !!e && e.key === 'Enter' && e.altKey === true && !e.shiftKey && !e.ctrlKey && !e.metaKey && !composing(e);
  }

  /* Whether keydown `e` is Ctrl+J, while no input method composes. */
  function ctrlJKey(e) {
    return ctrlOnly(e, 'j') && !composing(e);
  }

  /* Whether the message box of agent `agent`'s page takes Ctrl+J as a new line: not on a Codex page; on the others
     while `on` (agentTower.chat.ctrlJInsertsNewline) is not false. */
  function takesCtrlJ(agent, on) {
    return agent !== 'Codex' && on !== false;
  }

  /* Whether keydown `e` is the first key of one of VS Code's chords this file lets through: Ctrl+K, Ctrl+M or Ctrl+;. */
  function startsChord(e) {
    return ctrlOnly(e, 'k') || ctrlOnly(e, 'm') || (!!e && e.ctrlKey === true && (e.key === ';' || e.keyCode === SEMICOLON_CODE));
  }

  /*
   * A watch over the page's keys: called with every keydown in turn, it says whether that key comes less than
   * CHORD_MS after a key that starts a chord, with no other key between them; a key that is only a modifier is left
   * out and says false. Keys are told apart by their timeStamp.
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
     Claude Code's panel lets it go, and as the second key of a chord (`second`, from chordWatch). */
  function ctrlJGoesOn(mac, second) {
    return !!mac || !!second;
  }

  /*
   * Starts a new line at the caret of `box` (a textarea), the selection replaced, as typing it would: through the
   * browser's editing, so that Undo takes it back, else (`doc` refusing the command) by putting the words in and
   * telling the box's input listeners. The box keeps its place on the line typed: it scrolls by as much as it grew.
   */
  function newLineIn(box, doc) {
    if (!box) return false;
    const before = Number(box.scrollHeight) || 0;
    let done = false;
    try { done = !!(doc && typeof doc.execCommand === 'function' && doc.execCommand('insertLineBreak')); } catch (_) { done = false; }
    if (!done) {
      const start = Number(box.selectionStart) || 0;
      const end = Number(box.selectionEnd) || start;
      const v = String(box.value || '');
      box.value = `${v.slice(0, start)}\n${v.slice(end)}`;
      if (typeof box.setSelectionRange === 'function') box.setSelectionRange(start + 1, start + 1);
      if (typeof box.dispatchEvent === 'function' && typeof Event === 'function') box.dispatchEvent(new Event('input', { bubbles: true }));
    }
    const grew = (Number(box.scrollHeight) || 0) - before;
    if (grew > 0) box.scrollTop = (Number(box.scrollTop) || 0) + grew;
    return true;
  }

  return { CHORD_MS, altEnterKey, ctrlJKey, takesCtrlJ, startsChord, chordWatch, ctrlJGoesOn, newLineIn };
}));
