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
 * - Questions an agent puts in its reply and that the user's next message answers (an `other` item of kind
 *   agentMessage, Codex's asynchronous questions) are drawn as a question card whose picks are sent as that message.
 *   The card reads the questions from the item's detail, the JSON of { questions: [{ id?, title, options }] } where an
 *   option is a string or { label }, and else from its text: each question a block, its title on the first line and
 *   each option on a line of its own after "- ", the blocks one blank line apart. The view model marks the item
 *   `answered`, with the message as `answerText`, once the user's next message comes.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ChatAsks = api;
}(typeof self !== 'undefined' ? self : this, () => {
  /* Keys 1 to 9 answer a request, so it offers at most nine answers. */
  const MAX_CHOICES = 9;
  /* A card for questions in a reply shows at most this many questions, and each at most this many options. */
  const MAX_ASKS = 8;
  const MAX_OPTIONS = 20;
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

  /* What one box of an answered question's form shows, filled with the question's `answer` (its values by field key):
     { checked } for a choice, a tick box and Claude Code's Other row, which is picked when the answer has words of the
     user's own; { value } for a box to type in. `input` is the box as the page builds it ({ name, type, value,
     dataset }), named `<requestId>:<field key>`. */
  function answeredInput(input, answer, requestId) {
    const a = answer && typeof answer === 'object' ? answer : {};
    const i = input || {};
    const d = i.dataset || {};
    const v = a[str(i.name).slice(`${requestId}:`.length)];
    if (d.other) { const own = a[d.other]; return { checked: typeof own === 'string' && !!own.trim() }; }
    if (i.type === 'radio' || i.type === 'checkbox') {
      return { checked: d.bool ? v === true : d.yesNo ? String(v) === i.value && typeof v === 'boolean' : Array.isArray(v) ? v.includes(i.value) : v === i.value };
    }
    return { value: v == null ? '' : String(v) };
  }

  /* ---------- questions in a reply, answered by the next message ---------- */

  const optionText = (o) => line(typeof o === 'string' ? o : o && typeof o === 'object' ? o.label || o.title || o.value : '');

  function asksOfList(list) {
    const out = [];
    for (const q of Array.isArray(list) ? list : []) {
      const title = line(q && q.title);
      if (!title) continue;
      const options = (Array.isArray(q.options) ? q.options : []).map(optionText).filter(Boolean).slice(0, MAX_OPTIONS);
      out.push({ ...(typeof q.id === 'string' && q.id ? { id: q.id } : {}), title, options });
      if (out.length === MAX_ASKS) break;
    }
    return out;
  }

  /* The text's questions, as the agent writes them (see the top of this file). */
  function asksOfText(text) {
    const out = [];
    for (const block of str(text).replace(/\r\n/g, '\n').split(/\n[ \t]*\n/)) {
      const lines = block.split('\n').map((l) => l.trim()).filter(Boolean);
      const title = lines.filter((l) => !l.startsWith('- ')).join(' ');
      if (!title) continue;
      const options = lines.filter((l) => l.startsWith('- ')).map((l) => l.slice(2).trim()).filter(Boolean).slice(0, MAX_OPTIONS);
      out.push({ title, options });
      if (out.length === MAX_ASKS) break;
    }
    return out;
  }

  /* Whether `item` is an agent's questions in its reply. */
  const isAsk = (item) => !!item && item.kind === 'other' && item.otherKind === 'agentMessage';

  /* The questions of such an item, [{ id?, title, options }]: from its detail when that holds them, else from its
     text. An empty list for any other item. */
  function asksOf(item) {
    if (!isAsk(item)) return [];
    let detail = item.detail;
    if (typeof detail === 'string' && detail.trim().startsWith('{')) {
      try { detail = JSON.parse(detail); } catch (_) { detail = null; }
    }
    if (detail && typeof detail === 'object' && Array.isArray(detail.questions)) {
      const listed = asksOfList(detail.questions);
      if (listed.length) return listed;
    }
    return asksOfText(item.text);
  }

  /* Whether the questions still wait for the user's next message. */
  const askOpen = (item) => isAsk(item) && item.answered !== true && asksOf(item).length > 0;

  /* The questions as a question card's fields (view-model formFields' shape): one choice per question, keys q0, q1… */
  function askFields(asks) {
    return asks.map((q, i) => ({ key: `q${i}`, title: q.title, description: '', required: false, type: q.options.length ? 'choice' : 'text',
      ...(q.options.length ? { options: q.options.map((o) => ({ value: o, label: o })) } : {}) }));
  }

  /* The message that answers the questions with `values` (by askFields' keys): the option alone for one question; for
     several, a line "<title>: <answer>" for each one answered, in the order asked, so that the agent reads which answer
     goes with which question. '' when nothing is answered. */
  function askAnswer(asks, values) {
    const v = values && typeof values === 'object' ? values : {};
    const picked = asks.map((q, i) => ({ q, a: str(v[`q${i}`]).trim() })).filter((x) => x.a);
    if (!picked.length) return '';
    if (asks.length === 1) return picked[0].a;
    return picked.map((x) => `${x.q.title}: ${x.a}`).join('\n');
  }

  /* The picks a message made, by askFields' keys, read back from the text askAnswer writes; {} for a message the user
     wrote, which the card then shows as answered in that message. */
  function askPicks(asks, text) {
    const t = str(text).trim();
    const out = {};
    if (!t || !asks.length) return out;
    if (asks.length === 1) {
      if (asks[0].options.includes(t)) out.q0 = t;
      return out;
    }
    for (const row of t.split('\n')) {
      asks.forEach((q, i) => {
        const head = `${q.title}: `;
        if (row.startsWith(head) && out[`q${i}`] === undefined) out[`q${i}`] = row.slice(head.length).trim();
      });
    }
    return out;
  }

  return { mcpTool, isApproval, approvalChoices, approvalMessage, approvalTitle, approvalResult, selfAnswerLine, selfAnswered, answeredInput, isAsk, asksOf,
    asksOfText, askOpen, askFields, askAnswer, askPicks, MAX_CHOICES, MAX_ASKS };
}));
