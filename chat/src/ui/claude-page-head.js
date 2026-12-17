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
 * folder's other conversations and a new one (media/claude-side-head.css draws it, and only once the conversation has
 * a title). A Codex conversation's in a tab is html() too, renaming it through Codex. heading(): the same header with
 * the conversation's title as a heading, which the page paints (media/chat.js), in place of the title button: a Codex
 * sub-agent's; codex-chrome.js puts Codex's own More and Settings before the buttons.
 */

/* Each svg carries its own size and each path its fill, as every svg the page draws before its style sheets apply. */
const svg = (cls, body) => `<svg class="${cls}" viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" focusable="false">${body.replace(/<path /g, '<path fill="none" ')}</svg>`;
const BOOKMARK = 'M4.5 1.75h7a1.75 1.75 0 0 1 1.75 1.75v9.85a.75.75 0 0 1-1.16.63L8 11.3l-4.09 2.68a.75.75 0 0 1-1.16-.63V3.5A1.75 1.75 0 0 1 4.5 1.75z';
/* A bookmark, filled while the Bookmarks panel is open. */
const MARKS = {
  bookmark: `<path class="mark-line" d="${BOOKMARK}"/><path class="mark-fill" d="${BOOKMARK}"/>`,
  /* A clock with an arrow turning back from its left side. */
  history: '<path d="M2.25 6.5A6 6 0 1 1 3.4 11.85"/><path d="M1.75 3.25V6.5H5"/><path d="M8 4.75V8l2.25 1.5"/>',
  add: '<path d="M8 3v10M3 8h10"/>',
};
const PENCIL = '<path d="M3.25 12.75l.75-3 6.9-6.9a1.4 1.4 0 0 1 2 0l.25.25a1.4 1.4 0 0 1 0 2L6.25 12z"/><path d="M9.75 4l2.25 2.25"/>';

const button = (id, mark, words) => `<button id="${id}" class="head-btn" type="button" title="${words}" aria-label="${words}">${svg('head-mark', MARKS[mark])}</button>`;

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

module.exports = { html, heading, MARKS };
