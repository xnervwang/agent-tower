// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * AskUserQuestion's form and its answers: the questions as the form a page fills in (questionForm), and the answers
 * a transcript keeps of an answered call as that form's values again (answerOf), so that a conversation read again
 * (history.js) shows the form filled in as it was answered while it ran (conversation.js respondQuestion), and a
 * question the user declined as declined.
 */

const ASK_TOOL = 'AskUserQuestion';
/* What Claude Code's account of an answered call gives for a question the user only wrote notes on. */
const NOTES_ONLY = '(notes only)';
/* The answer a question gets when a stopped turn leaves it unanswered (conversation.js abort); the program gives the
   model these words as the call's result. A question the user declines or cancels gets the denial Claude Code's panel
   sends instead (conversation.js respondQuestion). */
const NOT_ANSWERED = 'The user declined to answer.';
/* How the result of a call the user rejected in Claude Code's own panel begins, with a reason given or not. */
const REJECTED = 'The user doesn\'t want to proceed with this tool use.';

/*
 * AskUserQuestion's questions as a JSON Schema form: per question an enum property q<i> whose options also come as
 * { const, title, description } (oneOf, or anyOf under items for one with several answers), and an optional string
 * q<i>_custom for an answer of the user's own (Other).
 */
function questionForm(input) {
  const qs = Array.isArray(input && input.questions) ? input.questions : [];
  const properties = {}, required = [];
  qs.forEach((q, i) => {
    /* An option's preview (the model's markdown of what it would look like), which the card shows for the option
       picked, as Claude Code's panel does. */
    const options = (Array.isArray(q && q.options) ? q.options : []).filter((o) => o && o.label)
      .map((o) => ({ const: String(o.label), title: String(o.label), description: String(o.description || ''),
        ...(typeof o.preview === 'string' && o.preview.trim() ? { preview: o.preview } : {}) }));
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

/* Whether the words of a failed call's result say the user declined its question: the conversation's own words or
   Claude Code's panel's rejection. Not, among others, the program refusing input the tool does not take. */
function declinedBy(words) {
  const w = typeof words === 'string' ? words.trim() : '';
  return w === NOT_ANSWERED || w.startsWith(REJECTED);
}

/*
 * The question event of AskUserQuestion call `toolId` with `input`, asked at `at`, settled as its result says, for a
 * page to draw the question in place of its call: answered, with the answers as answerOf() gives them from `account`
 * (the call's toolUseResult); or declined, when the result failed with words declinedBy() takes, with no answer.
 * `content` is the result's words, `isError` whether it failed. null for any other result.
 */
function settledQuestion(toolId, input, { isError = false, content = '', account = null } = {}, at) {
  const asked = input && Array.isArray(input.questions) && input.questions.length ? input
    : { questions: account && Array.isArray(account.questions) ? account.questions : [] };
  const answer = isError ? null : answerOf(asked.questions, account);
  if (isError ? !declinedBy(content) : !answer) return null;
  const form = questionForm(asked);
  return { type: 'question', requestId: `ask:${toolId}`, message: form.message, schema: form.schema, toolId,
    ...(answer ? { settled: 'accept', answer } : { settled: 'decline' }), at };
}

/* How Claude Code's panel words the answers to a question whose program had stopped while it waited, which it sends as
   the user's message (its card offered again for the question at the transcript's end): one answer, or a line each. */
const EARLIER_ONE = 'Answering your earlier question "';
const EARLIER_MANY = 'Answering your earlier questions:';

/* That message for `answers` ({ <question>: <answer> }) to `questions`, in their order; '' with none. */
function earlierMessage(questions, answers) {
  const given = answers && typeof answers === 'object' ? answers : {};
  const list = (Array.isArray(questions) ? questions : []).filter((q) => q && typeof q.question === 'string' && typeof given[q.question] === 'string' && given[q.question])
    .map((q) => ({ question: q.question, answer: given[q.question] }));
  if (!list.length) return '';
  if (list.length === 1) return `${EARLIER_ONE}${list[0].question}": ${list[0].answer}`;
  return [EARLIER_MANY, ...list.map((x) => `- "${x.question}": ${x.answer}`)].join('\n');
}

/* The answers ({ <question>: <answer> }) a message in those words gives to `questions`, as the panel reads it back;
   null for other words. */
function earlierAnswers(text, questions) {
  const t = typeof text === 'string' ? text : '';
  const asked = (Array.isArray(questions) ? questions : []).map((q) => (q && typeof q.question === 'string' ? q.question : '')).filter(Boolean);
  if (t.startsWith(EARLIER_ONE)) {
    const hit = asked.filter((q) => t.startsWith(`${EARLIER_ONE}${q}": `)).sort((a, b) => b.length - a.length)[0];
    return hit ? { [hit]: t.slice(`${EARLIER_ONE}${hit}": `.length) } : null;
  }
  if (!t.startsWith(`${EARLIER_MANY}\n`)) return null;
  const out = {};
  const lines = t.slice(EARLIER_MANY.length + 1).split('\n');
  for (const line of lines) {
    const hit = asked.filter((q) => line.startsWith(`- "${q}": `)).sort((a, b) => b.length - a.length)[0];
    if (hit) out[hit] = line.slice(`- "${hit}": `.length);
  }
  return Object.keys(out).length ? out : null;
}

module.exports = { ASK_TOOL, NOT_ANSWERED, questionForm, answerOf, declinedBy, settledQuestion, earlierMessage, earlierAnswers };
