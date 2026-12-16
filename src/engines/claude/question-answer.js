// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * AskUserQuestion's form and its answers: the questions as the form a page fills in (questionForm), and the answers
 * a transcript keeps of an answered call as that form's values again (answerOf), so that a conversation read again
 * (history.js) shows the form filled in as it was answered while it ran (conversation.js respondQuestion).
 */

const ASK_TOOL = 'AskUserQuestion';
/* What Claude Code's account of an answered call gives for a question the user only wrote notes on. */
const NOTES_ONLY = '(notes only)';

/*
 * AskUserQuestion's questions as a JSON Schema form: per question an enum property q<i> whose options also come as
 * { const, title, description } (oneOf, or anyOf under items for one with several answers), and an optional string
 * q<i>_custom for an answer of the user's own (Other).
 */
function questionForm(input) {
  const qs = Array.isArray(input && input.questions) ? input.questions : [];
  const properties = {}, required = [];
  qs.forEach((q, i) => {
    const options = (Array.isArray(q && q.options) ? q.options : []).filter((o) => o && o.label)
      .map((o) => ({ const: String(o.label), title: String(o.label), description: String(o.description || '') }));
    const labels = options.map((o) => o.const);
    const base = { title: String((q && q.question) || ''), description: String((q && q.header) || '') };
    properties[`q${i}`] = q && q.multiSelect ? { ...base, type: 'array', items: { type: 'string', enum: labels, anyOf: options } }
      : { ...base, type: 'string', enum: labels, oneOf: options };
    properties[`q${i}_custom`] = { type: 'string', title: 'Other', description: String((q && q.question) || '') };
    required.push(`q${i}`);
  });
  return { schema: { type: 'object', properties, required }, message: qs.map((q) => String((q && q.question) || '')).filter(Boolean).join('\n') };
}

/* The option of `labels` that `said` starts with, followed by ", " or the end, the longest when several do. */
const leadingOption = (said, labels) => labels.filter((l) => said === l || said.startsWith(`${l}, `)).sort((a, b) => b.length - a.length)[0];

/*
 * The form's values (questionForm()'s q<i> and q<i>_custom) of the answers that `account`, the call's toolUseResult,
 * keeps for `questions`: { answers: { <question>: <answer> } }, several answers joined with ", " as respondQuestion()
 * joins them. An answer that is one of a question's options is that option, any other the user's own. For a question
 * with several answers, the options the answer starts with are the chosen ones, and what is left is the user's own.
 * null when it keeps none, or says the user replied in words of their own instead (`response`).
 */
function answerOf(questions, account) {
  const given = account && typeof account === 'object' && account.answers && typeof account.answers === 'object' && !Array.isArray(account.answers) ? account.answers : null;
  if (!given || (typeof account.response === 'string' && account.response.trim())) return null;
  const out = {};
  (Array.isArray(questions) ? questions : []).forEach((q, i) => {
    const said = q && typeof q.question === 'string' ? given[q.question] : undefined;
    if (typeof said !== 'string' || !said || said === NOTES_ONLY) return;
    const labels = (Array.isArray(q.options) ? q.options : []).map((o) => (o && o.label ? String(o.label) : '')).filter(Boolean);
    if (!q.multiSelect) {
      if (labels.includes(said)) out[`q${i}`] = said; else out[`q${i}_custom`] = said;
      return;
    }
    const chosen = [];
    let rest = said;
    for (let hit = leadingOption(rest, labels); hit !== undefined && rest; hit = leadingOption(rest, labels)) {
      chosen.push(hit);
      rest = rest.slice(hit.length + 2);
    }
    out[`q${i}`] = chosen;
    if (rest) out[`q${i}_custom`] = rest;
  });
  return Object.keys(out).length ? out : null;
}

/*
 * The question event of AskUserQuestion call `toolId` with `input`, asked at `at`, that was answered as `account` (its
 * toolUseResult) keeps: settled, with the answers as answerOf() gives them, as a page draws the question in place of
 * its call. null when the answers are not there to give.
 */
function answeredQuestion(toolId, input, account, at) {
  const asked = input && Array.isArray(input.questions) && input.questions.length ? input
    : { questions: account && Array.isArray(account.questions) ? account.questions : [] };
  const answer = answerOf(asked.questions, account);
  if (!answer) return null;
  const form = questionForm(asked);
  return { type: 'question', requestId: `ask:${toolId}`, message: form.message, schema: form.schema, toolId, settled: 'accept', answer, at };
}

module.exports = { ASK_TOOL, questionForm, answerOf, answeredQuestion };
