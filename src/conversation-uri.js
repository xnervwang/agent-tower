// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The link a supervisor gives for a conversation it names, as Claude Code Plus's: vscode://<extension id>/open?session=
 * <session id>, with &source=<source id> for a conversation of another agent than Claude Code. Agent Tower takes it under
 * its own extension id (src/views.js registers the handler), and its chat pages also take one under Claude Code Plus's id,
 * which older replies hold, without leaving the page (chat/src/ui/chat-panel.js openLink). The pages send the host every
 * click on an address of either form (chat/media/chat.js conversationHref, which takes the same addresses as
 * targetOfHref), so VS Code, which would ask to install Claude Code Plus for one under its id, opens none of them.
 *
 *   targetOf(path, query)  { sourceId, sessionId } of an /open link, or null
 *   targetOfHref(href)     the same for a whole vscode:// address under either extension id, or null
 *
 * No editor API here.
 */
const OWN = 'xnervwang.agent-tower';
const TAKEN = Object.freeze([OWN, 'xnervwang.claude-code-plus']);
/* The source a link without one names: Claude Code's, as Claude Code Plus's links do. */
const DEFAULT_SOURCE = 'claude-code';
const SESSION = /^[A-Za-z0-9][A-Za-z0-9_-]{0,199}$/;
const SOURCE = /^[a-z0-9][a-z0-9.-]{0,63}$/;

function targetOf(path, query) {
  if (path !== '/open') return null;
  let q;
  try { q = new URLSearchParams(String(query || '')); } catch (_) { return null; }
  const sessionId = q.get('session') || '', sourceId = q.get('source') || DEFAULT_SOURCE;
  return SESSION.test(sessionId) && SOURCE.test(sourceId) ? { sourceId, sessionId } : null;
}

function targetOfHref(href) {
  const m = /^vscode(?:-insiders)?:\/\/([^/?#]+)(\/[^?#]*)?(?:\?([^#]*))?/i.exec(String(href || ''));
  if (!m || !TAKEN.includes(m[1].toLowerCase())) return null;
  return targetOf(m[2] || '', m[3] || '');
}

module.exports = { targetOf, targetOfHref, OWN, DEFAULT_SOURCE };
