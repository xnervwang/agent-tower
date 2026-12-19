// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * allConversations() and the conversations the other VS Code windows report (src/views.js publishEveryone): a source
 * that gives no machine-wide list, as Claude Code's and Codex's chat pages give none, still has in the list the
 * conversations another window reports in its attention file (src/attention.js), whatever project they are in, so that
 * a chat page's reply naming one by its title in corner brackets links it (chat/src/host/conversation-links.js,
 * chat/media/kit.js). A conversation turns up in the list, and leaves it, as the other window's report changes, without
 * waiting for the next list pass; one of an agent this window has no source of is left out, and one taken from such a
 * report has no `supervises`, which only its own window can tell. A click on the link asks the window that shows it to
 * bring it forward (src/window-open.js).
 */
const fs = require('fs');
const path = require('path');
const fake = require('../fake-vscode');
const { boot } = require('../boot');

module.exports = async ({ eq, tmp, root, wait }) => {
  const viewOptions = { listWaitMs: 40, slowMs: 300, refreshMs: 1e9, openWaitMs: 3000, attentionMs: 20, attentionWarmupMs: 0, attentionBatchMs: 10,
    supervisors: false };
  const HERE = 'a1b2c3d4-0000-4000-8000-0000000000e1', THERE = 'e5f6a7b8-0000-4000-8000-0000000000e2';
  const LATER = 'c9d0e1f2-0000-4000-8000-0000000000e3', ODD = 'f3a4b5c6-0000-4000-8000-0000000000e4';
  const until = async (fn, n = 150) => { for (let i = 0; i < n && !fn(); i++) await wait(20); };
  const b = boot(root, tmp, { viewOptions, config: { 'agentTower.notifications.enabled': false } });
  b.vscode.workspace.workspaceFolders = [{ uri: b.vscode.Uri.file('/w/tools'), name: 'tools', index: 0 }];
  const attentionDir = path.join(b.home, 'attention');
  const other = path.join(attentionDir, 'zz0other-0123abcd.json');
  /* Another window of the project /w/reports, as its attention file reports what it shows. */
  const item = (sessionId, title, extra = {}) => Object.assign({ sourceId: 'claude-code', source: 'Claude Code', sessionId, state: 'working',
    activity: 'working', unseen: false, steward: false, lastActiveAt: 4000, title, cwd: '/w/reports', here: true }, extra);
  const report = (items) => {
    fs.mkdirSync(attentionDir, { recursive: true });
    fs.writeFileSync(other, JSON.stringify({ format: 1, at: Date.now(), items, front: [], settled: [], project: 'reports', needs: [], quiet: [] }) + '\n');
  };
  const changed = new fake.EventEmitter();
  let listed = 0;
  try {
    b.api.registerSource({ protocol: 1, id: 'claude-code', label: 'Claude Code', features: ['supervise'], onDidChangeConversations: changed.event,
      listConversations: async () => { listed++; return [{ sessionId: HERE, title: 'Tidy the release notes', cwd: '/w/tools', lastActiveAt: 1000, running: true, state: 'working' }]; } });
    report([item(THERE, 'QA \u5468\u4F1A'), item(ODD, 'Of an agent not here', { sourceId: 'not-registered', source: 'Elsewhere' })]);
    const told = [];
    const sub = b.api.onDidChangeAllConversations(() => told.push(b.api.allConversations().map((c) => c.sessionId.slice(0, 4))));
    await until(() => b.api.allConversations().some((c) => c.sessionId === THERE));
    const rows = () => b.api.allConversations().map((c) => [c.sourceId, c.label, c.sessionId, c.title, c.cwd, c.lastActiveAt, c.supervises === true]);
    eq(rows(), [['claude-code', 'Claude Code', HERE, 'Tidy the release notes', '/w/tools', 1000, true], ['claude-code', 'Claude Code', THERE, 'QA \u5468\u4F1A', '/w/reports', 4000, false]],
      "a conversation another window reports, of another project, is in the list after this window's own, under the source registered here and "
        + "without supervises; one of an agent this window has no source of is not");

    /* The chat pages' links read that list (chat/src/host/conversation-links.js), and a reply naming the conversation by
       its title in corner brackets links it (chat/media/kit.js). */
    const { createConversationLinks } = require(path.join(root, 'chat', 'src', 'host', 'conversation-links.js'));
    const kit = require(path.join(root, 'chat', 'media', 'kit.js'));
    const opens = [];
    const links = createConversationLinks({ on: () => true, active: () => true, own: async () => [],
      openCore: (target) => { opens.push(target); return b.control.state.handlers['agentTower.openConversation'](target); }, openOwn: async () => false });
    links.attach(b.api);
    await until(() => links.current().list.some((c) => c.sessionId === THERE));
    const ix = kit.mentionIndex(links.current().list, { sessionId: HERE, title: 'Tidy the release notes' });
    const found = kit.mentions('The weekly one is \u300CQA \u5468\u4F1A\u300D, still running.', ix).map((r) => [r.kind, r.sourceId, r.sessionId, r.title, r.cwd]);
    eq(found, [['quoted', 'claude-code', THERE, 'QA \u5468\u4F1A', '/w/reports']],
      "a chat page's list of conversations has it, and a reply naming its title in corner brackets links it");

    /* A click on the link: Agent Tower asks the window that shows it to bring it forward. That window is played here: it
       takes the request and says it is done. */
    const openDir = path.join(b.home, 'open');
    let asked = null;
    const taking = (async () => {
      for (let i = 0; i < 200 && !asked; i++) {
        await wait(15);
        let names = [];
        try { names = fs.readdirSync(openDir).filter((n) => n.endsWith('.json')); } catch (_) { continue; }
        for (const n of names) {
          let d = null;
          try { d = JSON.parse(fs.readFileSync(path.join(openDir, n), 'utf8')); } catch (_) { continue; }
          const id = n.replace(/\.json$/, '');
          try { fs.renameSync(path.join(openDir, n), path.join(openDir, id + '.taken')); } catch (_) { continue; }
          fs.writeFileSync(path.join(openDir, id + '.done'), '{}\n');
          asked = d;
          break;
        }
      }
    })();
    const went = await links.open('claude-code', THERE);
    await taking;
    eq([went, opens.map((t) => [t.sourceId, t.sessionId, t.title, t.cwd]), asked && [asked.sourceId, asked.sessionId, asked.title, asked.cwd]],
      ['agentTower', [['claude-code', THERE, 'QA \u5468\u4F1A', '/w/reports']], ['claude-code', THERE, 'QA \u5468\u4F1A', '/w/reports']],
      'a click on the link has Agent Tower ask the other windows to bring that conversation forward, and the window that shows it takes the request');

    const before = listed, toldBefore = told.length;
    report([item(THERE, 'QA \u5468\u4F1A'), item(LATER, 'Draft the migration guide', { activity: 'waiting', state: 'prompt', waitingFor: { kind: 'permission' } })]);
    await until(() => b.api.allConversations().some((c) => c.sessionId === LATER));
    eq([b.api.allConversations().map((c) => c.sessionId.slice(0, 4)), told.length > toldBefore, listed === before],
      [['a1b2', 'e5f6', 'c9d0'], true, true],
      "a conversation that turns up in the other window's report is in the list, and listeners told, without a list pass");
    fs.unlinkSync(other);
    await until(() => b.api.allConversations().length === 1);
    eq(b.api.allConversations().map((c) => c.sessionId.slice(0, 4)), ['a1b2'], 'once that window has gone, its conversations leave the list');
    links.dispose();
    sub.dispose();
  } finally { b.close(); }
};
