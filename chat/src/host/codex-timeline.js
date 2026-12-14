// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The host's side of a Codex page's log drawn as Codex's own page draws it (chat/media/codex-timeline.js): Open on a
 * plan Codex proposed, which shows the plan's Markdown in an editor tab of its own, as Codex's page opens a plan beside
 * the conversation.
 */

const PLAN_MAX = 200000;

/* Opens `text`, a proposed plan, as an untitled Markdown document in the editor; false when there is nothing to open
   or the editor cannot. */
async function openPlan(vscode, text) {
  const body = typeof text === 'string' ? text.slice(0, PLAN_MAX) : '';
  const ws = vscode && vscode.workspace;
  const w = vscode && vscode.window;
  if (!body.trim() || !ws || !w || typeof ws.openTextDocument !== 'function' || typeof w.showTextDocument !== 'function') return false;
  const doc = await ws.openTextDocument({ language: 'markdown', content: body });
  await w.showTextDocument(doc, { preview: true });
  return true;
}

module.exports = { openPlan, PLAN_MAX };
