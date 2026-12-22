// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The alarm clock in the Conversations view of the bottom panel (src/conversations-view.js): a conversation a scheduled
 * task will send to (src/scheduled-tasks/alarms.js, the same judgement as the session list's rows and the chat tabs')
 * has the clock as a file decoration badge at the end of its row, as the bell of a reply not read is, the clock first
 * when it has both; the badge is at most two characters, as VS Code takes a badge; each combination has an address of
 * its own, a row with the bell alone keeping the one it had; the badge's and the row's tooltips say what the clock
 * means, in the view's language; the row's title never carries it. Through the views (src/views.js), a task paused,
 * resumed or deleted changes the row at once.
 */
const path = require('path');
const fake = require('../fake-vscode');
const { boot } = require('../boot');

const BELL = '\u{1F514}';
const ALARM = '\u23F0';
const WORDS = 'A scheduled task sends its prompt to this conversation';

module.exports = async ({ eq, tmp, root, wait }) => {
  const graphemes = (s) => [...new Intl.Segmenter('en', { granularity: 'grapheme' }).segment(String(s || ''))].length;

  /* ── The view ── */
  {
    const { vscode } = fake.create();
    const undo = fake.install(vscode);
    fake.fresh(root);
    const cv = require(path.join(root, 'src', 'conversations-view.js'));
    const zh = require(path.join(root, 'src', 'l10n', 'conversations.zh-cn.js'));
    const row = (id, extra = {}) => Object.assign({ sourceId: 'claude-code', sessionId: id, title: 'T ' + id, cwd: '/w', running: true, state: 'idle',
      activity: 'stopped', unseen: false, questions: [], doing: [], open: 0, unknown: 0, hasPlan: false, since: 0, top: [], dot: '' }, extra);
    const data = { running: [row('n'), row('u', { unseen: true }), row('a', { alarm: true, title: `${ALARM} T a` }), row('au', { unseen: true, alarm: true })], stopped: [] };
    const tree = new cv.ConversationsProvider();
    tree.set(data, '', 'en');
    const items = tree.getChildren().filter((e) => e.kind === 'conversation').map((e) => tree.getTreeItem(e));
    const deco = tree.decorations;
    const of = (it) => (it.resourceUri ? deco.provideFileDecoration(it.resourceUri) : undefined);
    const badges = items.map((it) => (of(it) ? of(it).badge : ''));
    eq(badges, ['', BELL, ALARM, ALARM + BELL], 'a conversation a scheduled task will send to has the alarm clock as its badge at the row end, before the bell when it has both');
    eq(badges.map(graphemes), [0, 1, 1, 2], 'each badge is at most two characters, as VS Code takes a badge');
    eq([String(items[1].resourceUri), new Set(items.filter((it) => it.resourceUri).map((it) => String(it.resourceUri))).size],
      [String(vscode.Uri.from({ scheme: cv.UNSEEN_SCHEME, path: '/claude-code/u' })), 3],
      'a row with the bell alone keeps the address it had, and each combination has an address of its own');
    eq([of(items[2]).tooltip, of(items[3]).tooltip.split('\n'), of(items[1]).tooltip], [WORDS, [WORDS, 'Has a reply you have not read'], 'Has a reply you have not read'],
      'the badge\'s tooltip says what the clock means, and what the bell means beside it');
    eq([items.map((it) => it.tooltip.includes(WORDS)), items[2].label], [[false, false, true, true], 'T a'],
      'so does the row\'s tooltip, and the title never carries the clock');
    tree.set(data, '', 'zh-cn');
    const zhItems = tree.getChildren().filter((e) => e.kind === 'conversation').map((e) => tree.getTreeItem(e));
    eq([typeof zh.alarm, of(zhItems[2]).tooltip, zhItems[2].tooltip.includes(zh.alarm)], ['string', zh.alarm, true], 'in Chinese with the view\'s language');
    eq(tree.set({ running: [row('n'), row('u', { unseen: true }), row('a', { alarm: false }), row('au', { unseen: true, alarm: true })], stopped: [] }, '', 'en'), true,
      'a row losing its clock redraws the view');
    undo();
    fake.fresh(root);
  }

  /* ── Through the views ── */
  {
    const NOW = Date.UTC(2026, 11, 22, 18, 0);
    const item = (id, sessionId, status = 'active') => ({
      task: { format: 1, id, revision: 1, name: `Task ${id}`, machine: 'm-here', tz: 'UTC', schedule: { type: 'cron', cron: '3 9 * * 1-5' }, expiresAt: null, prompt: 'p',
        target: { kind: 'conversation', key: `codex:${sessionId}`, engine: 'codex', sessionId, cwd: '/w' }, approval: { state: 'approved', revision: 1, at: 0 } },
      state: { status, pausedReason: status === 'paused' ? 'user' : null }, lastRuns: [], unseen: 0, readOnly: null, next: [] });
    const notes = new Set();
    const tasks = [item('d00000000001', 'x1')];
    const link = () => ({
      running: async () => true,
      module: async (name) => (name === 'schedules.list' ? { tasks: JSON.parse(JSON.stringify(tasks)), on: true, newConversations: true, machine: 'm-here' } : {}),
      onConnect: () => ({ dispose() {} }),
      onModuleEvent: (fn) => { notes.add(fn); return { dispose: () => notes.delete(fn) }; },
      dispose() {},
    });
    const note = (id) => { for (const fn of [...notes]) fn('schedules.changed', { id }); };
    const b = boot(root, tmp, { config: { 'agentTower.chat.scheduledTasks': true },
      viewOptions: { listWaitMs: 40, slowMs: 300, refreshMs: 1e9, openWaitMs: 100, attentionMs: 100000,
        scheduledTasks: { link, machine: 'm-here', autostart: null, pollMs: 3600e3, now: () => NOW } } });
    const { vscode, control } = b;
    const ws = tmp('alarm-ws');
    vscode.workspace.workspaceFolders = [{ uri: vscode.Uri.file(ws) }];
    b.api.registerSource({ protocol: 1, id: 'codex', label: 'Codex', listConversations: async () => [
      { sessionId: 'x1', title: 'Nightly build', cwd: ws, state: 'idle', activity: 'stopped' }, { sessionId: 'x2', title: 'Release notes', cwd: ws, state: 'idle', activity: 'stopped', unseen: true }] });
    const until = async (test, ms = 3000) => { const end = Date.now() + ms; for (;;) { const v = test(); if (v || Date.now() > end) return v; await wait(20); } };
    const badgeOf = (id) => {
      const conv = control.state.views['agentTower.conversations'] && control.state.views['agentTower.conversations'].provider;
      if (!conv) return null;
      const e = conv.getChildren().find((x) => x.kind === 'conversation' && x.c.sessionId === id);
      if (!e) return null;
      const it = conv.getTreeItem(e);
      const d = it.resourceUri ? control.state.decorations[0].provideFileDecoration(it.resourceUri) : undefined;
      return d ? d.badge : '';
    };
    const both = () => [badgeOf('x1'), badgeOf('x2')];
    const reach = async (want) => (await until(() => (JSON.stringify(both()) === JSON.stringify(want) ? both() : null))) || both();
    eq(await reach([ALARM, BELL]), [ALARM, BELL], 'in a running window the row of the task\'s conversation has the clock, and the other keeps its bell alone');
    tasks[0].state.status = 'paused';
    note('d00000000001');
    eq(await reach(['', BELL]), ['', BELL], 'the task paused, the clock goes from the row at once');
    tasks[0].state.status = 'active';
    tasks.push(item('d00000000002', 'x2'));
    note('d00000000001');
    eq(await reach([ALARM, ALARM + BELL]), [ALARM, ALARM + BELL], 'resumed, it comes back, and a new task of the other conversation puts the clock before its bell');
    tasks.splice(0, tasks.length);
    note('d00000000001');
    eq(await reach(['', BELL]), ['', BELL], 'the tasks deleted, both go');
    b.close();
  }
};
