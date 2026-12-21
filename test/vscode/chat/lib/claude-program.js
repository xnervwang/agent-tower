// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Claude Code program for a window step of test/vscode/chat/run.js that starts a new Claude Code conversation the way
 * the user starts one (New Claude Code Conversation, New Conversation with Claude Code as the agent, or moving a tab of
 * Claude Code's panel that has no message yet). While Agent Tower finds no Claude Code program, such a conversation
 * opens no tab: a modal dialog asks how to install Claude Code instead (chat/src/host/agent-install.js). The run's own
 * home has nothing of Claude Code's extension or installers in it, and a test machine need not have a claude on PATH.
 *
 *   withClaudeProgram({ call }, fn)   Promise of fn()'s result. While fn runs, agentTower.chat.claude.channels in the
 *                                     user settings is CHANNELS; however fn ends, the setting is put back as it was
 *                                     found, removed when it was not set
 *   CHANNELS                          one channel whose program is the stand-in claude program
 *                                     (helper/claude-stand-in.js), started with Node
 *
 * The stand-in calls no model, and a process of it starts only once a page needs one, as the program's would. Its
 * channel's program is not one named claude, so the channel decides how Claude Code signs in
 * (src/engines/claude/account.js wrapperOf): a page of it has no sign-in page over it.
 */
const path = require('path');
const { helpers } = require('./window');

const STAND_IN = path.join(__dirname, '..', 'helper', 'claude-stand-in.js');
const CHANNELS = [{ name: 'Stand-in', program: process.execPath, args: [STAND_IN], env: {} }];

async function withClaudeProgram({ call }, fn) {
  const { setting } = helpers(call);
  const was = await call('return vscode.workspace.getConfiguration().inspect("agentTower.chat.claude.channels").globalValue;');
  await setting('agentTower.chat.claude.channels', CHANNELS);
  try {
    return await fn();
  } finally {
    await setting('agentTower.chat.claude.channels', was).catch(() => {});
  }
}

module.exports = { withClaudeProgram, CHANNELS, STAND_IN };
