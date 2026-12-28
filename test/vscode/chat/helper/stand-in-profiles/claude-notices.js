// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A profile of the stand-in claude program (../claude-stand-in.js) for the warnings over a Claude Code page's message
   box (used by test/vscode/chat/lib/claude-caching-off.js and lib/claude-sign-in-expiry.js). Its answer to initialize
   reports a claude.ai account, ACCOUNT. As Claude Code 2.1.358 does, it says a variable turns prompt caching off only to
   a process with the panel's entry point (CLAUDE_CODE_ENTRYPOINT claude-vscode), which the engine's programs do not
   have: then, right after that answer, an informational message tagged prompt_caching_off with CACHING_OFF when
   DISABLE_PROMPT_CACHING is set, else one tagged prompt_caching_partly_off with CACHING_SOME when a model family's
   variable is (DISABLE_PROMPT_CACHING_OPUS and the like). `claude auth status --json` (authStatus()) reports that
   account signed in with claude.ai, its loginExpiresAt CLAUDE_NOTICES_EXPIRES_HOURS hours from now, or none when that is
   not set. */
const ACCOUNT = Object.freeze({ email: 'notices@example.invalid', organization: 'Example Notices Org' });
const CACHING_OFF = 'Prompt caching is off, so requests can be slower and cost more. If that isn\'t intended, remove DISABLE_PROMPT_CACHING from your settings or environment, then restart your editor.';
const CACHING_SOME = 'Prompt caching is off for some models, so their requests can be slower and cost more. If that isn\'t intended, remove DISABLE_PROMPT_CACHING_OPUS from your settings or environment, then restart your editor.';
const FAMILIES = Object.freeze(['OPUS', 'SONNET', 'HAIKU', 'FABLE', 'MYTHOS']);

const on = (v) => typeof v === 'string' && v !== '' && v !== '0' && v.toLowerCase() !== 'false';
/* The message the environment calls for, or null. */
function cachingNotice(env = process.env) {
  const all = on(env.DISABLE_PROMPT_CACHING);
  const some = FAMILIES.some((f) => on(env[`DISABLE_PROMPT_CACHING_${f}`]));
  if (!all && !some) return null;
  return { type: 'system', subtype: 'informational', level: 'warning', tag: all ? 'prompt_caching_off' : 'prompt_caching_partly_off', content: all ? CACHING_OFF : CACHING_SOME,
    uuid: '00000000-0000-4000-8000-00000000ca0f', timestamp: new Date().toISOString() };
}

/* What `claude auth status --json` prints for this profile. */
function authStatus(env = process.env) {
  const hours = Number(env.CLAUDE_NOTICES_EXPIRES_HOURS);
  return { loggedIn: true, authMethod: 'claude.ai', apiProvider: 'firstParty', email: ACCOUNT.email, orgName: ACCOUNT.organization, subscriptionType: 'pro',
    loginExpiresAt: env.CLAUDE_NOTICES_EXPIRES_HOURS && Number.isFinite(hours) ? new Date(Date.now() + hours * 3600000).toISOString() : null };
}

function control(request, defaults) {
  if (request.subtype === 'initialize') {
    const notice = process.env.CLAUDE_CODE_ENTRYPOINT === 'claude-vscode' ? cachingNotice() : null;
    /* After the answer, which the stand-in writes once this returns. */
    if (notice) setTimeout(() => process.stdout.write(`${JSON.stringify(notice)}\n`), 0);
    return { ...defaults(request), account: { ...ACCOUNT, subscriptionType: 'pro', tokenSource: 'claude.ai', apiProvider: 'firstParty' } };
  }
  return undefined;
}

module.exports = { control, cachingNotice, authStatus, ACCOUNT, CACHING_OFF, CACHING_SOME };
