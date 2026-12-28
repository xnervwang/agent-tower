// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What a chat page says when its conversation takes no message, as Codex's own page says it for one started with no
 * folder open: a dialog in the page, "Unable to send message" with the reason under it and OK, the message staying in
 * the box, nothing sent. The page is told with its caps (chat-panel.js postCaps), so that it refuses before it empties
 * the box; a send() the engine refused all the same (src/engines/codex/no-folder.js) brings the dialog up too, with the
 * words put back in the box.
 *
 *   blockOf(conversation)   { title, message } when the conversation's sendBlocked() gives a reason, else null
 *   refusedOf(r)            the same for the turnEnd a send() resolved with, when the engine refused it for want of a
 *                           folder, because an OpenCode program outside this window writes the conversation
 *                           (`outside`, src/opencode/index.js send()), or as too large for OpenCode (`tooLarge`, the
 *                           same), or while Codex's Windows sandbox is not set up (`windowsSandbox`,
 *                           src/engines/codex/windows-sandbox.js), else null
 */
const TITLE = 'Unable to send message';

function blockOf(conversation) {
  let why = '';
  try { why = conversation && typeof conversation.sendBlocked === 'function' ? String(conversation.sendBlocked() || '') : ''; } catch (_) { why = ''; }
  return why ? { title: TITLE, message: why } : null;
}

function refusedOf(r) {
  const e = r && r.type === 'turnEnd' && r.error;
  return e && (e.noFolder === true || e.outside === true || e.tooLarge === true || e.windowsSandbox === true) && e.message ? { title: TITLE, message: String(e.message) } : null;
}

module.exports = { blockOf, refusedOf, TITLE };
