// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Claude Code's SendToProject, the call by which the program's /send-to-project posts one message as the user in a
 * Claude Project on claude.ai, as Claude Code's panel asks about it. The call's can_use_tool request carries the message
 * and the project in its input:
 *
 *   message_from                         'typed', the words the user wrote after /send-to-project, or 'drafted', a
 *                                        message Claude wrote for them
 *   proposal                             { summary }: the message, and nothing else
 *   project_name                         the project's name
 *   project_id                           the project's id; without one the project is created first
 *   attach_git_remote, detected_origin   a project created here gets the folder's GitHub origin as its repository
 *
 * sendToProjectOf(input) reads them as the panel does: { words, from, projectName, creates, attachedOrigin }, or null
 * for an input of any other shape, which the panel asks about as it asks about any call.
 *
 * The program posts a drafted message only when the allow says that the person read all of it where it was shown
 * (approvalSurface 'host_dialog'); without that it posts nothing and says to run /send-to-project again with the words
 * typed. approvalOf(toolName, input, { readToEnd, edited }) is what an allow of the call adds for that, as the panel
 * adds it: { approvalSurface } for a SendToProject input of the shape above whose message was read to its end and is
 * sent unchanged, {} otherwise.
 */
const TOOL = 'SendToProject';
const SURFACE = 'host_dialog';
const FROM = Object.freeze(['typed', 'drafted']);

const plain = (v) => !!v && typeof v === 'object' && !Array.isArray(v);

function sendToProjectOf(input) {
  if (!plain(input)) return null;
  const { message_from: from, proposal, project_name: projectName } = input;
  if (!FROM.includes(from) || !plain(proposal) || Object.keys(proposal).join() !== 'summary' || typeof projectName !== 'string') return null;
  const words = proposal.summary;
  if (typeof words !== 'string' || !words.trim()) return null;
  const creates = typeof input.project_id !== 'string';
  const origin = input.detected_origin;
  const attachedOrigin = creates && input.attach_git_remote === true && typeof origin === 'string' && origin !== '' ? origin : '';
  return { words, from, projectName, creates, attachedOrigin };
}

function approvalOf(toolName, input, { readToEnd = false, edited = false } = {}) {
  if (toolName !== TOOL || readToEnd !== true || edited === true || !sendToProjectOf(input)) return {};
  return { approvalSurface: SURFACE };
}

module.exports = { TOOL, SURFACE, sendToProjectOf, approvalOf };
