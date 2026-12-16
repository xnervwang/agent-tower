// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Claude Code engine follow-ups:
 *   - the process wrapper's messages (a wrapper that cannot be run, Show Status, the Sign-in hover) name the setting the
 *     wrapper comes from, agentTower.chat.claude.processWrapper or Claude Code's claudeCode.claudeProcessWrapper
 *     (src/engines/claude/launch.js, index.js, account.js);
 * The ids and paths are made up.
 */
const fs = require('fs');
const path = require('path');

const OWN = 'agentTower.chat.claude.processWrapper';
const THEIRS = 'claudeCode.claudeProcessWrapper';

async function wrapperPart({ eq, tmp, root }) {
  const L = require(path.join(root, 'src', 'engines', 'claude', 'launch.js'));
  const A = require(path.join(root, 'src', 'engines', 'claude', 'account.js'));
  const { createEngine } = require(path.join(root, 'src', 'engines', 'claude', 'index.js'));

  const ctx = (o) => ({ claudeSettings: () => o });
  eq([L.processWrapperSettingOf(ctx({ processWrapper: '/w/wrap', processWrapperSetting: OWN })), L.processWrapperSettingOf(ctx({ processWrapper: '/w/wrap', processWrapperSetting: THEIRS })),
    L.processWrapperSettingOf(ctx({ processWrapper: '/w/wrap' })), L.processWrapperSettingOf(ctx({ processWrapper: '', processWrapperSetting: OWN })),
    L.processWrapperSettingOf({ claudeSettings: () => { throw new Error('gone'); } }), L.processWrapperSettingOf(null)],
  [OWN, THEIRS, THEIRS, '', '', ''], 'the wrapper\'s setting is the one the window reports, Claude Code\'s own when a window reports a wrapper without it, and none without a wrapper');

  const chans = [{ name: 'Claude Code', program: '', args: [], env: {} }, { name: 'Own', program: '/opt/own/claude', args: [], env: {} }];
  const wrapped = L.withProcessWrapper(chans, '/w/wrap', '/e/claude', OWN);
  eq([wrapped[0].wrapper, wrapped[0].wrapperSetting, wrapped[1]], [true, OWN, chans[1]], 'a channel started through the wrapper carries the setting it comes from');
  eq('wrapperSetting' in L.withProcessWrapper(chans, '/w/wrap', '/e/claude')[0], false, 'and none when no setting is given');
  eq([L.wrapperSettingOf(wrapped[0]), L.wrapperSettingOf({ wrapper: true }), L.wrapperSettingOf(null)], [OWN, THEIRS, THEIRS], 'a wrapped channel names its setting, Claude Code\'s own by default');

  const said = L.wrapperMissing('/w/wrap', OWN);
  eq([said.includes(`Set ${OWN} to a program`), said.includes(THEIRS), said.endsWith('It is now set to /w/wrap.')], [true, false, true],
    'a wrapper that cannot be run is said with Agent Tower\'s setting when it comes from there');
  eq(L.wrapperMissing('/w/wrap').includes(`Set ${THEIRS} to a program`), true, 'and with Claude Code\'s setting by default');

  const home = tmp('followups-wrap-home');
  const read = (channel) => A.signInFromFiles({ env: { PATH: '/bin' }, channel, home, platform: 'linux', managed: '', documents: [] });
  eq(read({ name: 'Claude Code', program: '/w/wrap', args: ['/e/claude'], env: {}, wrapper: true, wrapperSetting: OWN }).tooltip,
    `Claude Code starts through its process wrapper /w/wrap (${OWN}), which decides how it signs in.`, 'the Sign-in hover names Agent Tower\'s setting when the wrapper comes from it');
  eq(read({ name: 'Claude Code', program: '/w/wrap', args: ['/e/claude'], env: {}, wrapper: true }).tooltip,
    `Claude Code starts through its process wrapper /w/wrap (${THEIRS}), which decides how it signs in.`, 'and Claude Code\'s setting otherwise');
  const b = read({ name: 'Claude Code', program: '/w/wrap', args: [], env: { CLAUDE_CODE_USE_BEDROCK: '1' }, wrapper: true, wrapperSetting: OWN });
  eq(b.tooltip.endsWith(`process wrapper /w/wrap (${OWN}), which can change this.`), true, 'a sign-in found is said with the wrapper\'s own setting too');

  /* The engine: the window says the wrapper comes from Agent Tower's setting. */
  let wrapper = path.join(tmp('followups-wrap-none'), 'no-such-wrapper');
  let setting = OWN;
  const engine = createEngine({ env: { PATH: tmp('followups-wrap-path'), CLAUDE_CONFIG_DIR: tmp('followups-wrap-config') }, storageDir: tmp('followups-wrap-store'), log: () => {},
    channels: () => [{ name: 'Claude Code', program: '', args: [], env: {} }],
    claudeSettings: () => ({ processWrapper: wrapper, processWrapperSetting: setting }) });
  try {
    const gone = await engine.createSession(tmp('followups-wrap-cwd'), {});
    let failed = null;
    try { await gone.start(); } catch (e) { failed = e; }
    eq([failed && failed.code, !!failed && failed.message === L.wrapperMissing(wrapper, OWN)], ['notFound', true], 'a wrapper that is not there is said with the setting the window read it from');
    wrapper = process.execPath;
    let rows = await engine.statusRows();
    eq([rows.filter((r) => r.includes(`the process wrapper of ${OWN},`)).length, rows.some((r) => r.includes(THEIRS))], [1, false], 'Show Status names Agent Tower\'s setting');
    setting = THEIRS;
    rows = await engine.statusRows();
    eq(rows.filter((r) => r.includes(`the process wrapper of ${THEIRS},`)).length, 1, 'and Claude Code\'s when the wrapper comes from there');
  } finally {
    await engine.dispose();
  }
}

module.exports = async (h) => {
  await wrapperPart(h);
};
