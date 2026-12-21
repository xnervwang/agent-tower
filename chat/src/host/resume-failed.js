// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What the tab of a Codex conversation that did not open says, as Codex's own page says it: a red block over an empty
 * page, "Failed to resume chat" with Codex's own words under it (such as "no rollout found for thread id …" for an
 * id Codex has no record of), and Retry. The chat editor (src/host/chat-editor.js) shows it through heldPage, with no
 * history to read.
 *
 * bannerOf(r, engine) is the banner for the manager's failed open `r` ({ ok: false, error, code?, pid? }) of a
 * conversation of `engine`: { text, retry, busy, error } for a Codex one, null for any other engine and for the
 * failures that have pages of their own: another window holding it (pid), another program having it open (code
 * 'elsewhere'), one Codex never kept (code 'notKept', whose tab is replaced) and no codex program (code 'notFound').
 *
 * The page stands for the conversation as Codex's page does, its message box in use though nothing it sends goes
 * anywhere (media/resume-failed.js): surfaceOf(engine) is what src/host/held-page.js gives such a page of a Codex
 * conversation, null for any other engine:
 *   conversation   what the page's stand-in for the conversation offers: the approval modes of a Codex conversation
 *                  (conversation.js MODES), Ask for approval picked, which a pick changes for this page alone; images
 *                  and the IDE context for the message box
 *   asOpen         true: the page has the window's IDE context, chime and information box, as an open conversation's
 *                  page has (chat/index.js)
 * dressTab(panel, engine, { known, icon }) titles such a tab of a Codex conversation "Codex", as Codex's page titles
 * it, when no title is `known` for it, and gives it the icon of a Codex tab whose conversation does not run, the framed
 * one (`icon()`, the window's iconFor).
 */
const TITLE = 'Failed to resume chat';
const TAB_TITLE = 'Codex';
const OWN_PAGES = new Set(['elsewhere', 'notKept', 'notFound']);

function bannerOf(r, engine) {
  if (!r || r.ok || r.pid || engine !== 'codex' || OWN_PAGES.has(r.code)) return null;
  const said = String(r.error || '').trim();
  return { text: said ? `${TITLE}\n${said}` : TITLE, retry: true, busy: false, error: true };
}

function surfaceOf(engine) {
  if (engine !== 'codex') return null;
  const { MODES } = require('../../../src/engines/codex/conversation');
  let mode = 'ask';
  return {
    conversation: {
      options: () => [{ id: 'mode', name: 'Mode', value: mode, values: MODES.map((m) => ({ ...m })) }],
      setOption: async (id, value) => { if (id === 'mode' && MODES.some((m) => m.value === value)) mode = value; },
      attachments: () => ({ images: true, ideContext: true }),
    },
    asOpen: true,
  };
}

function dressTab(panel, engine, { known = '', icon } = {}) {
  if (engine !== 'codex' || !panel) return;
  if (!known && panel.title !== TAB_TITLE) panel.title = TAB_TITLE;
  let next;
  try { next = typeof icon === 'function' ? icon() : undefined; } catch (_) { next = undefined; }
  if (next) panel.iconPath = next;
}

module.exports = { bannerOf, surfaceOf, dressTab, TITLE, TAB_TITLE };
