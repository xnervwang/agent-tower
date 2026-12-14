// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What a waiting conversation waits for, as a source reports it with the conversation (`waitingFor`, docs/protocol.md),
 * and how that is worded in the notices, in the hover of the status bar's count, and in the list of conversations that
 * need the user.
 *
 *   permission     approval of a tool call; `tool` names the tool when the source knows it, and `input` what the call
 *                  is about (its command, its file, its address or pattern) when the source knows that
 *   question       an answer to a question the agent asked in the conversation
 *   plan           a plan the agent made, for the user to review
 *   choice         a choice in a box the agent's interface shows, other than the above
 *   planQuestion   a question in the conversation's work plan, put after the user's last message
 *   heldMessage    a message another conversation sent this one, which the agent holds back for the user to review
 *
 * Anything else reads as no reason, and the conversation is then only said to be waiting for the user.
 *
 * No editor API here: the tests load this file directly.
 */
const KINDS = ['permission', 'question', 'plan', 'choice', 'planQuestion', 'heldMessage'];
const MAX_TOOL = 80;
const MAX_INPUT = 120;
const MAX_QUESTION = 300;

const clip = (s, n = MAX_TOOL) => (typeof s === 'string' ? s.replace(/\s+/g, ' ').trim().slice(0, n) : '');

/* `raw` as { kind } or { kind: 'permission', tool, input }, or null. With `full`, a planQuestion also keeps `asked` and
   `text`, which the core adds from the plan (src/conversations.js withPlan) and the windows pass to each other; a
   reason as a source gives it is read without `full`. Never throws: a source's object may. */
function reasonOf(raw, full = false) {
  try {
    if (!raw || typeof raw !== 'object') return null;
    const kind = raw.kind;
    if (!KINDS.includes(kind)) return null;
    if (kind === 'planQuestion' && full) {
      const out = { kind };
      if (Number.isFinite(raw.asked) && raw.asked > 0) out.asked = raw.asked;
      const text = clip(raw.text, MAX_QUESTION);
      if (text) out.text = text;
      return out;
    }
    if (kind !== 'permission') return { kind };
    const tool = clip(raw.tool);
    const input = tool ? clip(raw.input, MAX_INPUT) : '';
    return tool ? { kind, tool, ...(input ? { input } : {}) } : { kind };
  } catch (_) { return null; }
}

/* What the call a permission waits on is about, '' when the source did not say. */
const subject = (r) => (r && r.kind === 'permission' && r.tool && typeof r.input === 'string' ? r.input : '');

/* How much a reason says: a permission without its tool says less than any other, and one that names what its call is
   about more. Two windows can report one conversation, and the one whose panel shows the prompt knows more than one
   reading a machine-wide list; of two plan questions, the window that read the plan later knows the newer question. */
const detail = (r) => (!r ? 0 : r.kind === 'permission' && !r.tool ? 1 : subject(r) ? 3 : 2);
const newerQuestion = (a, b) => !!a && !!b && a.kind === 'planQuestion' && b.kind === 'planQuestion' && (b.asked || 0) > (a.asked || 0);
const better = (a, b) => (detail(b) > detail(a) || (detail(b) === detail(a) && newerQuestion(a, b)) ? b : a);

/* The rest of a sentence about a waiting conversation: `"<title>" ${predicate(reason)}.` */
function predicate(r) {
  if (!r) return 'is waiting for you';
  switch (r.kind) {
    case 'permission': return r.tool ? `is waiting for you to approve ${r.tool}` : 'is waiting for your approval';
    case 'question': return 'has a question for you';
    case 'plan': return 'has a plan for you to review';
    case 'choice': return 'is waiting for you to choose';
    case 'planQuestion': return 'has a question for you in its plan';
    case 'heldMessage': return 'has a message from another conversation for you to review';
    default: return 'is waiting for you';
  }
}

/* The same without its leading "is", for after a conversation's name in a list: "waiting for you to approve Bash", and
   what the call is about after it: "waiting for you to approve Bash: npm test". */
const description = (r) => `${predicate(r).replace(/^is /, '')}${subject(r) ? `: ${subject(r)}` : ''}`;

/* A few words for a list that names several conversations: "approve Bash", "a question"; '' without a reason. */
function brief(r) {
  if (!r) return '';
  switch (r.kind) {
    case 'permission': return r.tool ? `approve ${r.tool}${subject(r) ? `: ${subject(r)}` : ''}` : 'approval';
    case 'question': return 'a question';
    case 'plan': return 'a plan to review';
    case 'choice': return 'a choice';
    case 'planQuestion': return 'a question in its plan';
    case 'heldMessage': return 'a message to review';
    default: return '';
  }
}

module.exports = { KINDS, MAX_TOOL, MAX_INPUT, MAX_QUESTION, reasonOf, subject, detail, better, predicate, description, brief };
