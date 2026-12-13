// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * How the chat page draws the ways an agent asks beyond an ordinary question (src/ui/view-model.js items). Logic only,
 * no DOM: the tests require it, and the page loads it as window.ChatAsks before chat.js.
 *
 * - A question that asks to approve a tool's call (`approval: { tool? }`, Codex asking about an MCP tool through an
 *   elicitation) is drawn as a permission request: its title names the server and the tool, and its answers are
 *   buttons that keys 1 to 9 press. With no fields the answers are Allow and Deny; with one choice field (an input
 *   request that asks the same thing) they are that field's options.
 * - A question the agent answers by itself when nobody does (`blocking: false`) says so on its card, with the time
 *   left when the agent gives it (`autoResolveMs`, counted from the item's `at`).
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ChatAsks = api;
}(typeof self !== 'undefined' ? self : this, () => {
  /* Keys 1 to 9 answer a request, so it offers at most nine answers. */
  const MAX_CHOICES = 9;
  const str = (v) => (typeof v === 'string' ? v : '');
  const line = (s) => str(s).split('\n').map((l) => l.trim()).find(Boolean) || '';

  /* { server, tool } of a tool named as Codex's hooks name an MCP tool, mcp__<server>__<tool>; null otherwise. */
  function mcpTool(name) {
    const m = /^mcp__(.+?)__(.+)$/.exec(str(name));
    return m ? { server: m[1], tool: m[2] } : null;
  }

  const isApproval = (item) => !!item && item.kind === 'question' && !!item.approval && typeof item.approval === 'object';

  /* The answers an approval card offers, [{ decision, label, title?, action, values }] in order, or null when the
     question is not one to draw as a permission request: it asks no approval, or its form has fields other than one
     choice. `decision` names the answer on its button; `action` and `values` are what the page sends for it. */
  function approvalChoices(item) {
    if (!isApproval(item)) return null;
    const fields = Array.isArray(item.fields) ? item.fields : [];
    if (!fields.length) {
      return [
        { decision: 'accept', label: 'Allow', action: 'accept', values: {} },
        { decision: 'decline', label: 'Deny', title: 'The tool is not run, and the agent carries on', action: 'decline', values: {} },
      ];
    }
    const f = fields[0];
    if (fields.length !== 1 || f.type !== 'choice' || !Array.isArray(f.options) || !f.options.length || f.otherKey) return null;
    return f.options.slice(0, MAX_CHOICES).map((o, i) => ({
      decision: `pick:${i}`, label: line(o.label) || str(o.value), ...(o.description && o.description !== o.label ? { title: line(o.description) } : {}),
      action: 'accept', values: { [f.key]: o.value },
    }));
  }

  /* The server's own words on an approval card: its message without the "<server>: " the agent puts in front, or ''
     when that only repeats the title. */
  function approvalMessage(item) {
    const named = mcpTool(item && item.approval && item.approval.tool);
    let text = str(item && item.message).trim();
    if (named && text.startsWith(`${named.server}: `)) text = text.slice(named.server.length + 2).trim();
    const title = approvalTitle(item, false);
    return text && text.toLowerCase() !== `${title.label} ${title.tool} ${title.summary}`.toLowerCase().trim() ? text : '';
  }

  /* The parts of an approval card's title, as a permission request's: { label, tool, summary }. Open, "Allow docs to
     run search?"; answered, "Permission docs run search". */
  function approvalTitle(item, decided) {
    const named = mcpTool(item && item.approval && item.approval.tool);
    if (!named) return decided ? { label: 'Permission', tool: 'MCP tool', summary: '' } : { label: 'Allow', tool: 'this MCP tool call?', summary: '' };
    return decided ? { label: 'Permission', tool: named.server, summary: `run ${named.tool}` } : { label: 'Allow', tool: named.server, summary: `to run ${named.tool}?` };
  }

  /* How an approval card's question ended, in words: the answer picked, or what dismissing it meant. */
  function approvalResult(item, picked) {
    if (!item || !item.decision) return '';
    if (item.decision === 'answered') return picked || 'Allowed';
    if (item.decision === 'dismissed') return 'Denied';
    return '';
  }

  /* The line on a question the agent answers by itself, '' for any other or once it is settled. `now` is the
     extension host's time; `agent` the agent's name. */
  function selfAnswerLine(item, now, agent = 'Codex') {
    if (!item || item.blocking !== false || item.decision) return '';
    const ms = Number(item.autoResolveMs);
    if (!(ms > 0) || typeof item.at !== 'number') return `${agent} answers this itself if you do not.`;
    const left = Math.ceil((item.at + ms - now) / 1000);
    return left > 0 ? `${agent} answers this itself in ${left}s if you do not.` : `${agent} is answering this itself.`;
  }

  /* The words for a question the agent answered by itself or was let go of, in place of "Dismissed". */
  const selfAnswered = (item, agent = 'Codex') => (item && item.blocking === false && item.decision === 'dismissed' ? `${agent} went on without your answer` : '');

  return { mcpTool, isApproval, approvalChoices, approvalMessage, approvalTitle, approvalResult, selfAnswerLine, selfAnswered, MAX_CHOICES };
}));
