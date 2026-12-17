// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * How wide the approval mode's menu on a Codex page is to be, for lib/cx-apprmenu.js: as wide as Codex's own menu for
 * the same words in the window's font. Codex's permissions dropdown has no width of its own and draws its words in the
 * editor window's font, so its width follows that font: 407.6 at 541 in Linux's, narrower in Windows's.
 */

/* The menu's words as Codex's permissions dropdown writes them, Ask for approval the mode in use. */
const CODEX_WORDS = Object.freeze({ title: 'How should Codex actions be approved?', learn: 'Learn more', rows: Object.freeze([
  Object.freeze({ name: 'Ask for approval', desc: 'Always ask to edit external files and use the internet', current: true }),
  Object.freeze({ name: 'Approve for me', desc: 'Only ask for actions detected as potentially unsafe', current: false }),
  Object.freeze({ name: 'Full access', desc: 'Unrestricted access to the internet and any file on your computer', current: false }),
]) });
/* In the page: how wide `words` (CODEX_WORDS) are on one line in the font Codex's page takes in an editor window, the
   window's own (--vscode-font-family), the question and Learn more and each mode's name at 12px, its description at
   11px. */
function readWords(words) {
  const probe = document.createElement('span');
  probe.style.cssText = 'position: fixed; left: 0; top: 0; visibility: hidden; white-space: nowrap; font-family: var(--vscode-font-family); font-weight: 400; letter-spacing: normal;';
  document.body.append(probe);
  const at = (text, px) => { probe.style.fontSize = `${px}px`; probe.textContent = text; return Math.round(probe.getBoundingClientRect().width * 10) / 10; };
  const out = { title: at(words.title, 12), learn: at(words.learn, 12), rows: words.rows.map((r) => ({ name: at(r.name, 12), desc: at(r.desc, 11), current: !!r.current })) };
  probe.remove();
  return out;
}
/* How wide Codex's approval menu is for words as wide as `n` (readWords) on a page `page` pixels wide: its dropdown has
   no width of its own, so it is as wide as its widest line, up to the page less 16px. The question's line is 12px in
   from each side with 16px before Learn more; a mode's words start 34px in (11px, the 18px icon, 5px) and end 12px from
   the right, the mode in use 6px before its 16px check. These are Codex's at 541 in Linux's font, where the widest line,
   Full access's description, is 361.6 of the menu's 407.6; in another font the menu is as much wider or narrower. */
function codexMenuWidth(n, page) {
  const title = 12 + n.title + 16 + n.learn + 12;
  const rows = n.rows.map((r) => 34 + Math.max(r.name, r.desc) + (r.current ? 6 + 16 : 0) + 12);
  return Math.round(Math.min(Math.max(title, ...rows), page - 16) * 10) / 10;
}
/* Whether a menu `w` pixels wide is about as wide as Codex's for those words on that page. */
const aboutCodexWidth = (w, n, page) => Math.abs(w - codexMenuWidth(n, page)) <= 12;

module.exports = { CODEX_WORDS, readWords, codexMenuWidth, aboutCodexWidth };
