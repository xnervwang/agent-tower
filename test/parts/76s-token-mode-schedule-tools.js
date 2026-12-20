// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The scheduled-task tools as the token mode has them (src/token-mode.js scheduleTools): on in All features and, in
 * Custom, while agentTower.chat.scheduleTools is; and offered to a conversation only while scheduled tasks are on too.
 * Codex's plugin gets it as config.json's scheduleTools (src/engines/codex/plugin.js settingsValues), which its MCP
 * server lists the tools by; Claude Code's staged copy keeps the schedules skill only for a window's choice that has
 * them on, the choice noted beside the copy as the resources skill's is.
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, tmp, root }) => {
  const tm = require(path.join(root, 'src', 'token-mode.js'));
  const { settingsValues } = require(path.join(root, 'src', 'engines', 'codex', 'plugin.js'));
  const cw = require(path.join(root, 'chat', 'src', 'claude-workplan'));

  eq(['interface', 'essential', 'all', 'custom'].map((m) => tm.onIn(m, 'scheduleTools')), [false, false, true, null],
    'the scheduled-task tools are on in All features alone, and Custom leaves them to their own setting');
  eq(tm.switchOf('agentTower.chat.scheduleTools'), { key: 'agentTower.chat.scheduleTools', feature: 'scheduleTools', extension: 'xnervwang.agent-tower', default: true },
    'whose setting is agentTower.chat.scheduleTools, on by default');

  /* ── Codex: config.json's scheduleTools ── */
  const codex = (o) => settingsValues(o).scheduleTools;
  eq([codex({ mode: 'all', scheduledTasks: true }), codex({ mode: 'all', scheduledTasks: false }), codex({ mode: 'all' }), codex({ mode: 'essential', scheduledTasks: true }),
    codex({ mode: 'interface', scheduledTasks: true }), codex({ mode: 'custom', scheduledTasks: true }), codex({ mode: 'custom', scheduledTasks: true, scheduleTools: false })],
  [true, false, false, false, false, true, false],
  'Codex\'s config.json switches the tools on only with scheduled tasks on and the mode, or in Custom the setting, running them');

  /* ── Claude Code: the staged copy ── */
  const py3 = { launcher: ['python3'], executable: '/usr/bin/python3', version: '3.7' };
  const skillsOf = (home) => { try { return fs.readdirSync(path.join(cw.marketDir(home), cw.PLUGIN, 'skills')).sort(); } catch (_) { return null; } };
  const stagedBy = (home) => { try { return JSON.parse(fs.readFileSync(path.join(cw.marketDir(home), cw.STAGED_BY), 'utf8')); } catch (_) { return null; } };
  const has = (home) => !!(skillsOf(home) || []).includes(cw.SCHEDULES_SKILL);
  {
    const home = fs.realpathSync(tmp('sched-claude-stage'));
    const plain = cw.stage({ home, python: py3, platform: 'linux' });
    const without = has(home);
    const on = cw.stage({ home, python: py3, platform: 'linux', schedules: true });
    const withIt = has(home);
    const off = cw.stage({ home, python: py3, platform: 'linux', schedules: false });
    eq([plain.changed, without, (skillsOf(home) || []).includes('resources'), on.changed, on.schedules, withIt, off.changed, off.schedules, has(home)],
      [true, false, true, true, true, true, true, false, false],
      'the copy leaves out skills/schedules unless a window\'s choice has the tools on, and keeps the other skills');
    const a = { on: true, at: 2000, writer: 'window-a' };
    const b = { on: false, at: 1000, writer: 'window-b' };
    cw.stage({ home, python: py3, platform: 'linux', schedules: a });
    const older = cw.stage({ home, python: py3, platform: 'linux', schedules: b });
    eq([has(home), older.schedules, stagedBy(home) && stagedBy(home).schedules], [true, true, a],
      'a window whose choice is older and the other way leaves the copy as the later choice has it, noted beside the copy');
    cw.stage({ home, python: py3, platform: 'linux', schedules: { on: false, at: 3000, writer: 'window-b' } });
    eq([has(home), stagedBy(home).schedules.on], [false, false], 'and a later choice stages it again');
    eq([cw.schedulesChoice(undefined).on, cw.schedulesChoice(true).on, cw.schedulesChoice({ on: true }).on, cw.resourcesChoice(undefined).on], [false, true, true, true],
      'a choice not given has the tools off, as it has resources on');
  }
  eq(fs.existsSync(path.join(root, 'chat', 'claude-plugin', 'agent-work-plan', 'skills', cw.SCHEDULES_SKILL, 'SKILL.md')), true, 'the plugin ships the skill, which staging leaves out');
};
