// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What the tab of a Codex conversation that did not open says, as Codex's own page says it: a red row over an empty
 * page, "Failed to resume chat" with Codex's own words under it (such as "no rollout found for thread id …" for an
 * id Codex has no record of), and Retry. The chat editor (src/host/chat-editor.js) shows it through heldPage, with no
 * history to read.
 *
 * bannerOf(r, engine) is the banner for the manager's failed open `r` ({ ok: false, error, code?, pid? }) of a
 * conversation of `engine`: { text, retry, busy, error } for a Codex one, null for any other engine and for the
 * failures that have pages of their own: another window holding it (pid), another program having it open (code
 * 'elsewhere'), one Codex never kept (code 'notKept', whose tab is replaced) and no codex program (code 'notFound').
 */
const TITLE = 'Failed to resume chat';
const OWN_PAGES = new Set(['elsewhere', 'notKept', 'notFound']);

function bannerOf(r, engine) {
  if (!r || r.ok || r.pid || engine !== 'codex' || OWN_PAGES.has(r.code)) return null;
  const said = String(r.error || '').trim();
  return { text: said ? `${TITLE}\n${said}` : TITLE, retry: true, busy: false, error: true };
}

module.exports = { bannerOf, TITLE };
