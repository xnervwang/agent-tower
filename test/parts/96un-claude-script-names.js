// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What Agent Tower tells a supervisor's model to run names the script its own skill names: a Claude Code supervisor's
 * plugin runs on Node, so it is told steward-relay.js and steward-peek.js, and an Antigravity one, whose plugin runs
 * Python, steward-relay.py (src/supervisors/keys.js relayScript(), relay.js, service.js, table.js PEEK_SKILL). The chat
 * page still takes a notice that names steward-peek.py, as older transcripts hold, for one of Agent Tower's.
 * Agent Tower's own readers of the plugin's constants read them from claude_data.js: the window's claude-data.js, the
 * unit checks' harness, the injection statistics and the window tests' readme shots and supervisors step.
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, root }) => {
  const keys = require(path.join(root, 'src', 'supervisors', 'keys.js'));
  const table = require(path.join(root, 'src', 'supervisors', 'table.js'));
  const CLAUDE = '00000000-0000-4000-8000-0000000000c1';
  const AGY = 'antigravity:00000000-0000-4000-8000-0000000000c2';
  eq([keys.relayScript(CLAUDE), keys.relayScript(AGY)], ['steward-relay.js', 'steward-relay.py'], 'a Claude Code supervisor runs steward-relay.js, an Antigravity one steward-relay.py');
  eq([table.PEEK_SKILL.includes('steward-peek.js'), table.PEEK_SKILL.includes('.py')], [true, false], 'a Claude Code supervisor is told to peek with steward-peek.js');
  const relay = fs.readFileSync(path.join(root, 'src', 'supervisors', 'relay.js'), 'utf8');
  const service = fs.readFileSync(path.join(root, 'src', 'supervisors', 'service.js'), 'utf8');
  eq([/run \$\{SCRIPT\}|Run \$\{SCRIPT\}|with \$\{SCRIPT\}|that \$\{SCRIPT\} call/.test(relay), /'steward-relay\.py'/.test(service)], [false, false],
    'neither the relay\'s nor the service\'s words to a supervisor name one script for every agent');
  const chat = require(path.join(root, 'chat', 'test', 'ui', 'page-text.js')).script();
  const card = /const CARD_FOR_MODEL = \[(\/[^\n]*?\/),/.exec(chat);
  const re = card ? new Function(`return ${card[1]};`)() : /$^/;
  eq([re.test(table.PEEK_SKILL.trim()), re.test(table.PEEK_SKILL.trim().replace('steward-peek.js', 'steward-peek.py'))], [true, true],
    'the chat page takes the peek line of a notice as the model\'s, naming either form');

  /* The plugin's constants, read from claude_data.js. */
  const claudeData = require(path.join(root, 'chat', 'src', 'host', 'claude-data.js'));
  const rule = fs.readFileSync(path.join(root, 'shared', 'plugin', 'hooks', 'claude_data.js'), 'utf8');
  const NAME = /^const NAME = '([^']+)';$/m.exec(rule);
  eq([path.basename(claudeData.RULE), claudeData.names() && claudeData.names().name], ['claude_data.js', NAME && NAME[1]], 'the window reads the plans folder\'s name from claude_data.js');
  const readers = ['test/check.js', 'build/plan-injection-stats.js', 'test/vscode/readme-shots.js', 'test/vscode/steps/supervisors.js'];
  eq(readers.filter((f) => /claude_data\.py/.test(fs.readFileSync(path.join(root, f), 'utf8'))), [], 'no reader of the constants reads claude_data.py');
  eq(readers.filter((f) => !/claude_data\.js/.test(fs.readFileSync(path.join(root, f), 'utf8'))), [], 'each reads claude_data.js');
};
