// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A new Claude Code conversation that a window step of test/vscode/chat/run.js starts the way the user starts one opens
 * no tab while Agent Tower finds no Claude Code program: a modal dialog asks how to install Claude Code instead
 * (chat/src/host/agent-install.js), and stays up over the steps after it. The run's home has no Claude Code in it and a
 * test machine need not have a claude on PATH, so such a step names a program for Claude Code. Here, on a stand-in of
 * the window's user settings: withClaudeProgram() (test/vscode/chat/lib/claude-program.js) makes the stand-in claude
 * program Claude Code's one channel while the step runs, and puts the setting back as it found it however the step
 * ends. Then over the step files of test/vscode/chat/lib/: each one that starts a new Claude Code conversation that way
 * (New Claude Code Conversation, or New Conversation with Claude Code made the agent) names a program for Claude Code
 * itself, through withClaudeProgram(), a kit's standIn() or the setting, or is one of the listed files, whose steps run
 * in a window of their own that run.js gives a Claude Code channel; so does lib/official-move.js, whose move of a Claude
 * Code tab with no message yet starts a new Claude Code conversation.
 * The New bar also moves off an agent whose program is not found to one whose program is (src/session-list.js
 * newSourceOf), and the empty side bar shows a new conversation of the agent New Conversation would start
 * (chat/index.js sidebarStandby): with no Claude Code program, a step that makes Claude Code the agent gets the Chats
 * page there, not Claude Code's. So each step file that makes Claude Code the agent and waits for the empty side bar's
 * new conversation (api.test.sidebar()'s `standby`) names a program for Claude Code too, or is one of the listed files
 * that go on without that part when it does not come.
 */
const fs = require('fs');
const path = require('path');

const KEY = 'agentTower.chat.claude.channels';

/* The user settings of a window, as the steps' call() reads and changes them: `log` notes each change, the value set. */
function fakeWindow(initial) {
  const w = { settings: new Map(initial === undefined ? [] : [[KEY, initial]]), log: [] };
  const call = async (body, arg) => {
    if (/\.inspect\("agentTower\.chat\.claude\.channels"\)\.globalValue/.test(body)) {
      return w.settings.has(KEY) ? JSON.parse(JSON.stringify(w.settings.get(KEY))) : undefined;
    }
    if (/\.update\(/.test(body) && Array.isArray(arg)) {
      const [key, value] = JSON.parse(JSON.stringify(arg));
      if (value === null) w.settings.delete(key); else w.settings.set(key, value);
      w.log.push([key, value]);
      return true;
    }
    throw new Error(`the stand-in window does not know the call ${body.slice(0, 80)}`);
  };
  return { w, call };
}

module.exports = async ({ eq, root }) => {
  const chat = path.join(root, 'test', 'vscode', 'chat');
  const lib = path.join(chat, 'lib');

  // withClaudeProgram
  {
    const cp = require(path.join(lib, 'claude-program.js'));
    eq([cp.CHANNELS.length, cp.CHANNELS[0].program, cp.CHANNELS[0].args, fs.existsSync(cp.CHANNELS[0].args[0])],
      [1, process.execPath, [path.join(chat, 'helper', 'claude-stand-in.js')], true],
      'withClaudeProgram: its one channel starts the stand-in claude program with Node');
    {
      const { w, call } = fakeWindow(undefined);
      let during = null;
      const got = await cp.withClaudeProgram({ call }, async () => { during = w.settings.get(KEY); return 'ran'; });
      eq([got, during, w.settings.has(KEY)], ['ran', cp.CHANNELS, false],
        'withClaudeProgram: the step runs with the stand-in as Claude Code\'s channel, gives back what it gives, and a setting not set before is removed again');
    }
    {
      const mine = [{ name: 'Mine', program: '/opt/claude/bin/claude', args: [], env: { A: '1' } }];
      const { w, call } = fakeWindow(mine);
      await cp.withClaudeProgram({ call }, async () => {});
      eq([w.settings.get(KEY), w.log.length], [mine, 2], 'withClaudeProgram: channels set before the step are put back as they were');
    }
    {
      const { w, call } = fakeWindow(undefined);
      let err = '';
      try { await cp.withClaudeProgram({ call }, async () => { throw new Error('the step failed'); }); } catch (e) { err = e.message; }
      eq([err, w.settings.has(KEY), w.log.map((x) => x[1] === null ? null : 'set')], ['the step failed', false, ['set', null]],
        'withClaudeProgram: a step that fails on the way still has the setting put back, and the failure goes on');
    }
  }

  // The step files that start a new Claude Code conversation the way the user does.
  const runText = fs.readFileSync(path.join(chat, 'run.js'), 'utf8');
  const files = fs.readdirSync(lib).filter((n) => n.endsWith('.js')).map((n) => ({ name: n.slice(0, -3), text: fs.readFileSync(path.join(lib, n), 'utf8') }));
  const NEW_CLAUDE = /agentTower\.chat\.newClaudeConversation/;
  /* New Conversation while the step has made Claude Code the agent for new conversations. */
  const CLAUDE_AGENT = /setEngine\('claude'\)|update\("engine", "claude"|'agentTower\.chat\.engine', 'claude'|'agentTower\.chat\.engine': 'claude'/;
  const NEW_CONVERSATION = /agentTower\.chat\.newConversation(?![\w])/;
  const starts = (text) => NEW_CLAUDE.test(text) || (CLAUDE_AGENT.test(text) && NEW_CONVERSATION.test(text));
  const NAMES = /agentTower\.chat\.claude\.channels|claude\.channels"|\.standIn\(|\bwithClaudeProgram\(/;
  /* The files whose steps run in a window of their own, which run.js gives a Claude Code channel in its settings: the
     text from the step's step('<name>') to the next step( names one. */
  const OWN_WINDOW = ['claude-other-process', 'host-autostop', 'host-autostop-reload', 'new-entries', 'temp-mark'];
  const blockOf = (name) => {
    const at = runText.indexOf(`step('${name}')`);
    if (at < 0) return '';
    const next = runText.indexOf('step(', at + 6);
    return runText.slice(at, next < 0 ? undefined : next);
  };
  const windowNames = (name) => /'agentTower\.chat\.claude\.channels'|\blogos\.settings\(/.test(blockOf(name));
  /* Files that start one some other way: official-move moves a Claude Code tab with no message yet, which opens a new
     Claude Code conversation in its place. */
  const OTHER_WAY = ['official-move'];
  const starters = files.filter((f) => starts(f.text));
  eq([starters.length > 40, starters.some((f) => f.name === 'sidebar'), starters.some((f) => f.name === 'claude-find')], [true, true, true],
    'the step files that start a new Claude Code conversation are found, both by New Claude Code Conversation and by New Conversation with Claude Code the agent');
  eq(starters.filter((f) => !OWN_WINDOW.includes(f.name) && !NAMES.test(f.text)).map((f) => f.name), [],
    'each step file that starts a new Claude Code conversation the way the user does, other than the listed ones, names a program for Claude Code (lib/claude-program.js withClaudeProgram)');
  eq(OWN_WINDOW.filter((n) => !windowNames(n)), [],
    'each listed file runs in a window of its own whose settings in run.js give Claude Code a channel');
  eq(OWN_WINDOW.filter((n) => { const f = files.find((x) => x.name === n); return !f || !starts(f.text) || NAMES.test(f.text); }), [],
    'each listed file still starts a new Claude Code conversation and names no program for it itself');
  eq(OTHER_WAY.filter((n) => { const f = files.find((x) => x.name === n); return !f || !NAMES.test(f.text); }), [],
    'lib/official-move.js names a program for Claude Code for the move of a tab with no message, which starts a new Claude Code conversation');

  // The step files that wait for the empty side bar's new Claude Code conversation.
  const STANDBY = /\.standby\b/;
  const waitsForStandby = (text) => CLAUDE_AGENT.test(text) && STANDBY.test(text);
  /* Files that go on without their part over the empty side bar's Claude Code conversation when the view holds none,
     with a note that says so. */
  const SKIPS = { 'next-conversation': 'the empty view held no new conversation of Claude Code here' };
  const standers = files.filter((f) => waitsForStandby(f.text));
  eq(['narrow-sidebar', 'claude-cache-clock-room', 'sidebar'].filter((n) => !standers.some((f) => f.name === n)), [],
    'the step files that make Claude Code the agent and wait for the empty side bar\'s new conversation are found');
  eq(standers.filter((f) => !OWN_WINDOW.includes(f.name) && !Object.keys(SKIPS).includes(f.name) && !NAMES.test(f.text)).map((f) => f.name), [],
    'each step file that makes Claude Code the agent and waits for the empty side bar\'s new conversation, other than the listed ones, names a program for Claude Code, as the New bar leaves out an agent whose program is not found');
  eq(Object.entries(SKIPS).filter(([n, note]) => { const f = files.find((x) => x.name === n); return !f || !waitsForStandby(f.text) || NAMES.test(f.text) || !f.text.includes(note); }).map(([n]) => n), [],
    'each listed file still waits for that conversation without naming a program, and says it went on without that part');
};
