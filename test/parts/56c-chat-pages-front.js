// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Agent Tower's chat pages show a Claude Code conversation in this window while Claude Code Plus keeps the claude-code
 * source, whose own members know nothing of those tabs. The core reads the source together with the part the pages
 * offered under its id (src/chat-pages.js): a chat tab of that conversation is the one in front, its plan is read
 * through the source's planPath, the conversation is open in this window's lists, and bringing it forward, sending it a
 * message and closing it go to the pages.
 */
const fs = require('fs');
const path = require('path');
const { boot } = require('../boot');
const { withChatPages } = require('../../src/chat-pages');

module.exports = async ({ eq, tmp, root, wait }) => {
  /* ── The joined source on its own ── */
  {
    const asked = [];
    let part = null;
    const listeners = new Set();
    const own = new Set();
    const changes = (fn) => { listeners.add(fn); return { dispose: () => listeners.delete(fn) }; };
    const fire = (e) => { for (const fn of [...listeners]) fn(e); };
    const source = {
      protocol: 1, id: 'claude-code', features: ['sessions'],
      sessionForTab: (tab) => (tab && tab.panel) || null,
      isFocused: (id) => id === 'P',
      listConversations: async () => [{ sessionId: 'P', title: 'panel' }],
      listSessions: async (args) => ({ sessions: [{ sessionId: 'P', title: 'panel' }], cursor: args && args.cursor ? null : 'next' }),
      reveal: async (id) => { asked.push(['source reveal', id]); return true; },
      canDeliver: () => true,
      deliverAnswer: async (id, text) => { asked.push(['source deliver', id, text]); return { outcome: 'submitted' }; },
      runSessionAction: async (action, ids) => { asked.push(['source ' + action, ids]); return { results: ids.map((id) => ({ sessionId: id, outcome: 'done' })) }; },
      shownIn: () => '',
      onDidChangeConversations: (fn) => { own.add(fn); return { dispose: () => own.delete(fn) }; },
    };
    const j = withChatPages(source, () => part, changes, 'claude-code');
    eq(await j.listConversations(), [{ sessionId: 'P', title: 'panel' }], 'with no part offered the source answers as it is');
    eq([j.sessionForTab({ chat: 'C' }), j.shows('C'), j.features], [null, false, ['sessions']], 'and nothing of the pages is added');
    let heard = 0;
    j.onDidChangeConversations(() => heard++);
    part = {
      shows: (id) => id === 'C', sessionForTab: (tab) => (tab && tab.chat) || null, isFocused: (id) => id === 'C', shownIn: () => 'tab',
      conversations: () => [{ sessionId: 'C', title: 'chat' }, { sessionId: 'P', title: 'dup' }],
      sessionRows: () => [{ sessionId: 'C', title: 'chat' }],
      reveal: async (id) => { asked.push(['part reveal', id]); return true; }, canDeliver: () => true,
      deliver: async (id, text) => { asked.push(['part deliver', id, text]); return { outcome: 'submitted' }; },
      close: async (id) => { asked.push(['part close', id]); return { outcome: 'done' }; },
    };
    fire({ sourceId: 'codex' });
    eq(heard, 0, 'a change of another source\'s part is not this source\'s');
    fire({ sourceId: 'claude-code' });
    eq(heard, 1, 'a change of its part is a change of its conversations');
    eq((await j.listConversations()).map((c) => c.title), ['panel', 'chat'], 'the pages\' conversations join the source\'s, each once, the source\'s first');
    eq([j.sessionForTab({ panel: 'P' }), j.sessionForTab({ chat: 'C' }), j.sessionForTab({})], ['P', 'C', null], 'a tab the source does not claim is asked of the part');
    eq([j.isFocused('P'), j.isFocused('C'), j.isFocused('X')], [true, true, false], 'in front: by the source or by the part');
    eq([j.shows('C'), j.shownIn('C'), j.features.includes('shows')], [true, 'tab', true], 'the part shows its conversation, and features list shows');
    await j.reveal('C'); await j.reveal('P');
    await j.deliverAnswer('C', 'hi', { deliveryId: '1' }); await j.deliverAnswer('P', 'yo', { deliveryId: '2' });
    const closed = await j.runSessionAction('close', ['C', 'P'], {});
    eq(asked.map((a) => JSON.stringify(a)).sort(), [['part reveal', 'C'], ['source reveal', 'P'], ['part deliver', 'C', 'hi'], ['source deliver', 'P', 'yo'], ['part close', 'C'], ['source close', ['P']]].map((a) => JSON.stringify(a)).sort(),
      'bringing forward, a message and closing go to the part for its conversations and to the source for the rest');
    eq(closed.results.map((r) => [r.sessionId, r.outcome]), [['C', 'done'], ['P', 'done']], 'and close answers for both');
    eq((await j.listSessions({ folders: [] })).sessions.map((s) => s.sessionId), ['P', 'C'], 'the first page of the session list has the pages\' conversations');
    eq((await j.listSessions({ cursor: 'next' })).sessions.map((s) => s.sessionId), ['P'], 'a later page is the source\'s as it is');
    {
      const { joined } = require(path.join(root, 'src', 'chat-pages.js'));
      const own = [{ sessionId: 'B', title: 'from the source', kind: 'background', running: false }, { sessionId: 'O', title: 'open in the panel', kind: 'user' }];
      const pages = [{ sessionId: 'B', kind: 'user', running: true, activity: 'working' }, { sessionId: 'O', title: 'the pages\' copy', kind: 'user' }];
      eq(joined(own, pages, () => false), [{ sessionId: 'B', title: 'from the source', kind: 'user', running: true, activity: 'working' }, own[1]],
        'a conversation the source takes for a background run while the pages say the user started it is the pages\' row over the source\'s');
      eq(joined(own, pages, (id) => id === 'O')[1].title, 'the pages\' copy', 'and so is one the pages show');
    }
    eq(j.id, 'claude-code', 'every other member is the source\'s own');
  }

  /* ── Through the core: the work plan of the chat tab in front ── */
  {
    const b = boot(root, tmp, { viewOptions: { listWaitMs: 20, slowMs: 1e9, refreshMs: 1e9 } });
    const { control } = b;
    const ws = tmp('ws');
    b.vscode.workspace.workspaceFolders = [{ uri: b.vscode.Uri.file(ws) }];
    const plans = tmp('plans');
    fs.writeFileSync(path.join(plans, 'C.json'), JSON.stringify({ nodes: [{ title: 'Write the tests', state: 'doing' }] }));
    /* Like Claude Code Plus: it claims only its own panels' tabs. */
    b.api.registerSource({ protocol: 1, id: 'claude-code', label: 'Claude Code', features: ['shows'], planPath: (id) => path.join(plans, id + '.json'), planDir: () => plans,
      sessionForTab: (tab) => (tab && tab.input && tab.input.panel) || null, isFocused: () => false, shows: () => false,
      listConversations: async () => [] });
    const delivered = [];
    const focusListeners = new Set();
    const offer = b.api.offerChatPages('claude-code', {
      sessions: () => ['C'], shows: (id) => id === 'C', reveal: async () => true,
      deliver: async (id, text) => { delivered.push([id, text]); return { outcome: 'submitted' }; }, close: async () => ({ outcome: 'done' }),
      onDidChange: () => ({ dispose() {} }),
      sessionForTab: (tab) => (tab && tab.input && tab.input.chat) || null,
      isFocused: (id) => id === 'C', shownIn: () => 'tab', canDeliver: () => true,
      conversations: () => [{ sessionId: 'C', title: 'In a chat tab', cwd: ws, state: 'working', activity: 'working', running: true }],
      sessionRows: () => [{ sessionId: 'C', title: 'In a chat tab', cwd: ws, kind: 'user', activity: 'working', running: true }],
      onDidFocus: (fn) => { focusListeners.add(fn); return { dispose: () => focusListeners.delete(fn) }; },
    });
    b.api.onDidChangeAllConversations(() => {});
    await wait(120);
    const said = () => control.state.log.filter((l) => / active conversation: |^active conversation: /.test(l)).map((l) => l.replace(/^.*active conversation: /, ''));
    control.setTabs([{ label: 'In a chat tab', input: { chat: 'C' } }]);
    control.fireTabs();
    await wait(30);
    eq(said().slice(-1), ['claude-code C'], 'a chat tab of the conversation is in front, under the source Claude Code Plus registered');
    await control.state.handlers['agentTower.refreshWorkPlan']();
    await wait(20);
    const view = control.state.views['agentTower.workPlan'];
    const shown = view.provider.shown();
    eq([shown && shown.nodes && shown.nodes[0] && shown.nodes[0].title, view.description], ['Write the tests', 'Claude Code'],
      'the Work plan view shows that conversation\'s plan, read through the source\'s planPath');
    const conv = control.state.views['agentTower.conversations'].provider;
    const rows = conv.getChildren().filter((e) => e.kind === 'conversation').map((e) => conv.getTreeItem(e));
    eq(rows.map((r) => r.id), ['conversations/claude-code/C'], 'the Conversations view lists it as running in this window');
    const all = await (async () => { for (let i = 0; i < 40; i++) { const l = b.api.allConversations(); if (l.some((c) => c.sessionId === 'C')) return l; await wait(25); } return b.api.allConversations(); })();
    eq(all.some((c) => c.sourceId === 'claude-code' && c.sessionId === 'C'), true, 'the conversation is among every window\'s conversations');
    offer.dispose();
    control.setTabs([{ label: 'notes', input: {} }]);
    control.fireTabs();
    await wait(30);
    b.close();
    void delivered;
  }
};
