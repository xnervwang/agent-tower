// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The environment variables a user set for Claude Code's sessions in the official Claude Code extension,
 * claudeCode.environmentVariables ([{ name, value }]), such as the Amazon Bedrock ones (CLAUDE_CODE_USE_BEDROCK,
 * AWS_PROFILE, AWS_REGION). The chat pages' Claude Code channels start with them, each channel's own env over them
 * (agentTower.chat.claude.channels), so that conversations here reach the same account as in Claude Code's panel. The
 * setting is read whether or not that extension is installed; an entry whose name or value is not usable is left out.
 */
const SECTION = 'claudeCode';
const KEY = 'environmentVariables';
const NAME = /^[A-Za-z_][A-Za-z0-9_]*$/;

/** claudeCode.environmentVariables as { name: value }. */
function officialEnv(vscode) {
  let list = [];
  try { list = vscode.workspace.getConfiguration(SECTION).get(KEY, []); } catch (_) { list = []; }
  const env = {};
  for (const v of Array.isArray(list) ? list : []) {
    if (v && typeof v.name === 'string' && NAME.test(v.name) && typeof v.value === 'string') env[v.name] = v.value;
  }
  return env;
}

/** `channels` ({ name, program, args, env }) with `env` under each one's own. */
const withEnv = (channels, env) => (Array.isArray(channels) ? channels : []).map((c) => ({ ...c, env: { ...env, ...(c.env || {}) } }));

/** The channels of `ch` (src/engines/channels.js createChannels) over the official extension's variables, and their changes with it. */
function overOfficialEnv(vscode, ch) {
  return {
    channels: () => withEnv(ch.channels(), officialEnv(vscode)),
    onDidChangeChannels(fn) {
      const subs = [ch.onDidChangeChannels(fn), vscode.workspace.onDidChangeConfiguration((e) => { if (e.affectsConfiguration(`${SECTION}.${KEY}`)) fn(); })];
      return { dispose: () => { for (const s of subs) { try { s.dispose(); } catch (_) { /* gone */ } } } };
    },
  };
}

module.exports = { officialEnv, withEnv, overOfficialEnv, SECTION, KEY };
