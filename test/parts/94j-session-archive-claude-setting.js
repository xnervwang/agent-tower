// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The session list's rule for archiving on its own in a window (src/session-list-host.js) takes the Claude Code
 * extension's claudeCode.archiveInactiveSessions while agentTower.sessions.archiveAfterDays is not set, so that a user
 * who set Claude Code's to Never (0) keeps conversations unarchived after moving over: the list's own setting wins once
 * it is set, Claude Code's counts only as a user setting (its scope is application), and a change of Claude Code's
 * applies at once, as a change of the list's own does.
 */
const path = require('path');

module.exports = async ({ eq, tmp, root, wait }) => {
  const fake = require(path.join(root, 'test', 'fake-vscode.js'));
  const H = require(path.join(root, 'src', 'session-list-host.js'));
  const OURS = 'agentTower.sessions.archiveAfterDays';
  const THEIRS = 'claudeCode.archiveInactiveSessions';
  const DAY = 86400e3;

  /* A window whose list holds one conversation, read and stopped, inactive for `ago` days; { archived } after one pass. */
  const pass = async (config, ago = 20) => {
    const { vscode, control } = fake.create();
    const folder = tmp('ws');
    vscode.workspace.workspaceFolders = [{ uri: vscode.Uri.file(folder) }];
    Object.assign(control.state.config, { 'agentTower.sessions.deleteArchived': false }, config);
    const now = Date.now();
    const ev = new fake.EventEmitter();
    const old = { sessionId: 'old', title: 'Old', cwd: folder, running: false, activity: 'stopped', lastActiveAt: now - ago * DAY,
      lastReplyAt: now - ago * DAY, lastUserAt: now - (ago + 1) * DAY, viewedAt: now - ago * DAY };
    const src = { protocol: 1, id: 'claude', label: 'Claude Code', features: ['sessions'], onDidChangeSessions: ev.event,
      listSessions: async () => ({ sessions: [old], cursor: null }),
      sessionActions: { open: ['tab'], create: [], rename: false, delete: false, own: [] }, runSessionAction: async () => ({ results: [] }) };
    const entries = [{ id: 'claude', source: src }];
    const registry = { entries, get: (id) => (entries.find((e) => e.id === id) || {}).source || null };
    const context = { workspaceState: fake.memento(), globalState: fake.memento(), extensionUri: vscode.Uri.file('/ext') };
    const s = H.startSessionList({ vscode, context, registry, say: () => {}, trusted: () => true, shared: (n) => path.join(tmp('shared'), n),
      planOf: () => ({ plan: null }), openElsewhere: async () => 'nowhere' }, { tickMs: 3600e3 });
    try {
      await s.list.refresh();
      const r = await s.list.sweep({ now: true });
      return { archived: r.ran ? r.archived : `not run: ${r.why}`, s, control };
    } catch (err) { s.dispose(); throw err; }
  };
  const archivedWith = async (config, ago) => { const r = await pass(config, ago); r.s.dispose(); return r.archived; };

  eq(await archivedWith({}), 1, 'with neither setting, a conversation inactive for 20 days is archived after 14');
  eq(await archivedWith({ [THEIRS]: 0 }), 0, 'with agentTower.sessions.archiveAfterDays not set, Claude Code\'s claudeCode.archiveInactiveSessions set to Never (0) keeps it');
  eq(await archivedWith({}, 10), 0, 'and one inactive for 10 days is kept');
  eq(await archivedWith({ [THEIRS]: 7 }, 10), 1, 'Claude Code\'s 7 days archives the one inactive for 10');
  eq(await archivedWith({ [OURS]: 30, [THEIRS]: 7 }), 0, 'the list\'s own setting wins once it is set: 30 days keeps it though Claude Code\'s says 7');
  eq(await archivedWith({ [OURS]: 14, [THEIRS]: 0 }), 1, 'and the list\'s own 14 archives it though Claude Code\'s says Never');
  eq([await archivedWith({ [THEIRS]: 'soon' }), await archivedWith({ [THEIRS]: 'soon' }, 10)], [1, 0], 'a value of Claude Code\'s that is not a number leaves the default of 14 days');

  /* A change of Claude Code's setting applies at once, as one of the list's own does. */
  const r = await pass({ [THEIRS]: 0 });
  try {
    let swept = 0;
    const was = r.s.list.sweep;
    r.s.list.sweep = (o) => { swept += 1; return was(o); };
    r.control.changeConfig([THEIRS]);
    await wait(700);
    eq(swept, 1, 'changing claudeCode.archiveInactiveSessions runs a pass half a second later, as changing agentTower.sessions.archiveAfterDays does');
  } finally { r.s.dispose(); }

  const fs = require('fs');
  const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  const claudeDoc = fs.readFileSync(path.join(root, 'docs', 'claude.md'), 'utf8');
  const archiveDoc = fs.readFileSync(path.join(root, 'docs', 'archive-and-delete.md'), 'utf8');
  eq([claudeDoc.includes('| `claudeCode.archiveInactiveSessions` | Used while `agentTower.sessions.archiveAfterDays` is not set; Never is 0 |'),
    /reads four settings from the Claude Code extension/.test(claudeDoc)], [true, true],
    'the Claude Code handbook\'s table of the Claude Code extension\'s settings Agent Tower reads has it');
  eq([/claudeCode\.archiveInactiveSessions/.test(pkg.contributes.configuration.properties[OURS].markdownDescription),
    /If you leave it unset, the list uses the Claude Code extension's `claudeCode\.archiveInactiveSessions`/.test(archiveDoc)], [true, true],
    'and the setting\'s description and the page on archiving say so');
};
