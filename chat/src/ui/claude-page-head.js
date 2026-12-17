// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The header over a Claude Code or OpenCode conversation in a tab, as the Claude Code panel's new look draws its own:
 * the conversation's title as a button that renames it (media/claude-page-head.js), "Untitled" before it has one, with
 * a pencil after it under the pointer and with the keyboard's focus; then Bookmarks, Session history and New session.
 * The marks are drawn here in lines on a 16px square, as the panel's new look draws its own
 * (media/claude-page-head.css sizes and strokes them). The buttons keep the ids the page wires (media/chat.js).
 *
 * html(): the header's markup. With { sideBar: true } it is the header of a page in the sidebar, as the panel's new
 * look draws its own there: marked data-side-bar, with Bookmarks alone after the title, the view's title bar having the
 * folder's other conversations and a new one (media/claude-side-head.css draws it, and only once the conversation has a
 * title). A Codex conversation's header in a tab is also html(), and renaming it goes through Codex. heading(): the
 * same header with the conversation's title as a heading, which the page paints (media/chat.js), in place of the title
 * button, for a Codex sub-agent's conversation; codex-chrome.js puts Codex's own More and Settings before the buttons.
 */

/* Each svg carries its own size and each path its fill, as every svg the page draws before its style sheets apply. The
   marks are the Claude Code panel's own drawings from its new look: its header's bookmark is drawn on a 20px grid seen
   through the 16px square at 2,2, the others on the 16px grid. */
const svg = (cls, body, view = '0 0 16 16') => `<svg class="${cls}" viewBox="${view}" width="16" height="16" aria-hidden="true" focusable="false">${body.replace(/<path /g, '<path fill="none" ')}</svg>`;
const BOOKMARK_VIEW = '2 2 16 16';
const BOOKMARK = 'M12.175 3.625L7.825 3.625C6.705 3.625 6.145 3.625 5.717 3.843C5.341 4.035 5.035 4.341 4.843 4.717C4.625 5.145 4.625 5.705 4.625 6.825L4.625 14.27C4.625 15.23 4.625 15.709 4.825 15.976C5 16.209 5.267 16.354 5.557 16.373C5.89 16.396 6.293 16.134 7.097 15.611L9.128 14.291L9.128 14.291C9.443 14.085 9.601 13.983 9.771 13.943C9.922 13.907 10.078 13.907 10.229 13.943C10.399 13.983 10.557 14.085 10.872 14.291L12.903 15.611C13.707 16.134 14.11 16.396 14.443 16.373C14.733 16.354 15 16.209 15.175 15.976C15.375 15.709 15.375 15.23 15.375 14.27L15.375 6.825C15.375 5.705 15.375 5.145 15.157 4.717C14.965 4.341 14.659 4.035 14.283 3.843C13.855 3.625 13.295 3.625 12.175 3.625Z';
const BOOKMARK_FILLED = 'M4.625 6.825L4.625 14.27C4.625 15.23 4.625 15.709 4.825 15.976C5 16.209 5.267 16.354 5.557 16.373C5.89 16.396 6.293 16.134 7.097 15.611L9.128 14.291C9.443 14.085 9.601 13.983 9.771 13.943C9.922 13.907 10.078 13.907 10.229 13.943C10.399 13.983 10.557 14.085 10.872 14.291L12.903 15.611C13.707 16.134 14.11 16.396 14.443 16.373C14.733 16.354 15 16.209 15.175 15.976C15.375 15.709 15.375 15.23 15.375 14.27L15.375 6.825C15.375 5.705 15.375 5.145 15.157 4.717C14.965 4.341 14.659 4.035 14.283 3.843C13.855 3.625 13.295 3.625 12.175 3.625L7.825 3.625C6.705 3.625 6.145 3.625 5.717 3.843C5.341 4.035 5.035 4.341 4.843 4.717C4.625 5.145 4.625 5.705 4.625 6.825Z';
/* A bookmark, filled while the Bookmarks panel is open. */
const MARKS = {
  bookmark: `<path class="mark-line" d="${BOOKMARK}"/><path class="mark-fill" d="${BOOKMARK_FILLED}"/>`,
  /* A clock with an arrow turning back from its left side. */
  history: '<path d="M1.836 6.38C2.587 3.526 5.193 1.563 8.139 1.627C11.085 1.691 13.603 3.766 14.229 6.65C14.855 9.53 13.426 12.46 10.773 13.74C8.12 15.02 4.933 14.32 3.067 12.04"/><path d="M1.625 3.375L1.625 6.38L4.625 6.38"/><path d="M8 4.625L8 8L10 9.25"/>',
  add: '<path d="M8 2.625L8 13.375M2.625 8L13.375 8"/>',
};
const VIEWS = { bookmark: BOOKMARK_VIEW };
const PENCIL = '<path d="M5.915 12.52L3.825 13.18C3.352 13.33 3.115 13.4 2.956 13.35C2.817 13.3 2.708 13.19 2.657 13.05C2.599 12.89 2.673 12.65 2.821 12.18L3.476 10.09C3.541 9.88 3.574 9.77 3.621 9.68C3.663 9.59 3.713 9.51 3.771 9.43C3.836 9.34 3.914 9.26 4.07 9.11L4.07 9.11L9.768 3.41L9.768 3.41C10.094 3.09 10.256 2.93 10.425 2.83C10.891 2.56 11.466 2.56 11.931 2.83C12.1 2.93 12.263 3.09 12.588 3.41L12.588 3.41C12.914 3.74 13.077 3.9 13.175 4.07C13.446 4.54 13.446 5.11 13.175 5.58C13.077 5.75 12.914 5.91 12.588 6.24L12.588 6.24L6.889 11.93L6.889 11.93C6.735 12.08 6.657 12.16 6.571 12.23C6.494 12.28 6.412 12.33 6.325 12.38C6.228 12.42 6.124 12.46 5.915 12.52Z"/>';

const button = (id, mark, words) => `<button id="${id}" class="head-btn" type="button" title="${words}" aria-label="${words}">${svg('head-mark', MARKS[mark], VIEWS[mark])}</button>`;

const acts = (sideBar) => button('headMarks', 'bookmark', 'Bookmarks')
  + (sideBar ? '' : button('headHistory', 'history', 'Session history') + button('headNew', 'add', 'New session'));

const open = (sideBar) => `<header id="pageHead" class="cc-head"${sideBar ? ' data-side-bar' : ''}>`;

function html({ sideBar = false } = {}) {
  const title = '<div class="title-group"><button class="title-text" type="button" title="Untitled" aria-description="Rename session">'
    + `<span class="title-inner">Untitled</span>${svg('title-edit', PENCIL)}</button></div>`;
  return `${open(sideBar)}${title}<div class="page-acts">${acts(sideBar)}</div></header>\n`;
}

function heading() {
  return `${open(false)}<h1 class="page-title"></h1><div class="page-acts">${acts(false)}</div></header>\n`;
}

module.exports = { html, heading, MARKS, VIEWS };
