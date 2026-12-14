// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The approval policy and sandbox a Codex conversation's next turn runs with, as the user reads them: the conversation's
 * policy() (src/engines/codex/conversation.js) gives them as Codex writes them: what Codex reported for the
 * conversation's mode (Ask for approval, Approve for me, Full access, or Custom for settings of config.toml's that are
 * none of them), or null when Codex reported nothing. Codex's own names are kept, as its settings and documentation use them. An engine without policy()
 * gets nothing.
 */

/* What each of Codex's approval policies does. */
const APPROVAL_HINTS = Object.freeze({
  untrusted: 'asks before any command it does not know to be safe',
  'on-failure': 'asks when a command fails in the sandbox',
  'on-request': 'the model asks when it needs to',
  never: 'never asks',
});
const SANDBOX_WORDS = Object.freeze({ readOnly: 'read only', workspaceWrite: 'workspace write', dangerFullAccess: 'full access, no sandbox',
  externalSandbox: 'external sandbox' });
const NOT_REPORTED = 'not reported by Codex yet';

/* Whether `conversation` has policy(). */
const hasPolicy = (conversation) => !!conversation && typeof conversation.policy === 'function';

/* `policy` ({ approvalPolicy, sandbox }) as { approval, hint, sandbox }: the policy's name, what it does ('' when this
   does not know it), and the sandbox with whether it lets the network in; null for none. */
function policyWords(policy) {
  if (!policy || typeof policy !== 'object' || !policy.approvalPolicy) return null;
  const named = typeof policy.approvalPolicy === 'string';
  const approval = named ? policy.approvalPolicy.slice(0, 40) : 'granular';
  const hint = named ? APPROVAL_HINTS[approval] || '' : 'set for each kind of request';
  const s = policy.sandbox && typeof policy.sandbox === 'object' ? policy.sandbox : null;
  let sandbox = '';
  if (s) {
    const type = String(s.type || '');
    sandbox = SANDBOX_WORDS[type] || type.slice(0, 40) || 'sandbox';
    if (type !== 'dangerFullAccess') sandbox += s.networkAccess === true || s.networkAccess === 'enabled' ? ', network on' : ', network off';
  }
  return { approval, hint, sandbox };
}

/* The conversation's policy as policyWords() gives it, null when Codex reported none, undefined without policy(). */
function policyOf(conversation) {
  if (!hasPolicy(conversation)) return undefined;
  try { return policyWords(conversation.policy()); } catch (_) { return null; }
}

/* The info box's Approval and Sandbox rows for `conversation`; none for an engine without policy(). */
function policyRows(conversation) {
  const w = policyOf(conversation);
  if (w === undefined) return [];
  if (!w) return [{ label: 'Approval', value: NOT_REPORTED }, { label: 'Sandbox', value: NOT_REPORTED }];
  return [{ label: 'Approval', value: w.hint ? `${w.approval} (${w.hint})` : w.approval }, { label: 'Sandbox', value: w.sandbox || NOT_REPORTED }];
}

module.exports = { policyWords, policyOf, policyRows, hasPolicy, NOT_REPORTED };
