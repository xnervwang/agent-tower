// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The chat pages' Claude Code and Codex sources answer the session list's 'open' (chat/src/host/engine-source.js
 * runOne) once a chat tab of the conversation is in this window, without waiting for the conversation to open in it:
 * one whose program elsewhere still holds it as it lets go, as Codex keeps its lock about a minute after the Agent Tower
 * background process lets go of it, takes that long, and the list would tell the user it did not answer in time while
 * the tab goes on to open it, and hold its next action for that source back meanwhile. With no tab of it yet, and for
 * the sidebar, the answer is the open's own; an open that fails before a tab is there fails.
 */
const path = require('path');

const CX = '01a20000-0000-7000-8000-00000000c0e1';
const CC = 'c1a0d000-1111-4222-8333-44445555e001';

module.exports = async ({ eq, root, wait }) => {
  const { createEngineSource, AGENTS } = require(path.join(root, 'chat', 'src', 'host', 'engine-source.js'));
  let tabs = [];
  const vscode = {
    workspace: { isTrusted: true }, extensions: { getExtension: () => undefined }, Uri: { file: (f) => ({ fsPath: f }) },
    window: { tabGroups: { activeTabGroup: { activeTab: null }, get all() { return [{ tabs: tabs.map((id) => ({ kind: 'chat', input: { uri: { id } } })) }]; },
      onDidChangeTabs: () => ({ dispose() {} }) } },
  };
  /* Each open: resolved by the check, and making a tab of the conversation `tabAfter` ms after it starts unless null. */
  let plan = { tabAfter: 0, result: true, error: null };
  const pending = [];
  const opened = [];
  const deps = {
    vscode,
    backend: { listSessions: async () => [], onDidChangeSessions: () => ({ dispose() {} }), engineOf: (id) => (id === CX ? 'codex' : id === CC ? 'claude' : '') },
    manager: { has: () => false, snapshot: () => null, list: () => [], panelOf: () => null, onDidChange: () => ({ dispose() {} }) },
    open: (id, where) => {
      opened.push([id, where]);
      const p = plan;
      if (p.tabAfter !== null) setTimeout(() => { if (!tabs.includes(id)) tabs.push(id); }, p.tabAfter);
      return new Promise((resolve, reject) => pending.push(() => (p.error ? reject(p.error) : resolve(p.result))));
    },
    isChatTab: (t) => !!t && t.kind === 'chat', sessionOfUri: (u) => (u && u.id) || '', folders: () => [], log: () => {},
  };
  const settleAll = () => { while (pending.length) pending.shift()(); };
  const timed = async (p) => ({ r: await p });
  for (const [engine, id, name] of [['codex', CX, 'Codex'], ['claude', CC, 'Claude Code']]) {
    const made = createEngineSource(AGENTS.find((a) => a.engine === engine), deps);
    const s = made.source;
    const outcome = (x) => x.r.results[0].outcome;

    tabs = [];
    plan = { tabAfter: 50, result: true, error: null };
    const slowAction = s.runSessionAction('open', [id], { where: 'tab' });
    const slow = await Promise.race([slowAction.then((r) => outcome({ r })), wait(3000).then(() => 'still waiting')]);
    eq([slow, pending.length], ['done', 1],
      `${name}: an open whose tab is here while its conversation is still opening is answered done once the tab is there, not when the conversation opens`);
    settleAll();
    await slowAction;

    tabs = [];
    plan = { tabAfter: null, result: true, error: null };
    const quick = s.runSessionAction('open', [id], { where: 'tab' });
    await wait(400);
    settleAll();
    eq(outcome(await timed(quick)), 'done', `${name}: with no tab of it yet, the answer waits for the open, done when it opens`);

    tabs = [];
    plan = { tabAfter: null, result: false, error: null };
    const refused = s.runSessionAction('open', [id], { where: 'tab' });
    await wait(400);
    settleAll();
    eq(outcome(await timed(refused)), 'failed', `${name}: an open that does not get as far as a tab, as another window keeping it, fails`);

    tabs = [];
    plan = { tabAfter: null, result: false, error: new Error('the window is closing') };
    const threw = s.runSessionAction('open', [id], { where: 'tab' });
    await wait(400);
    settleAll();
    const thrown = (await threw).results[0];
    eq([thrown.outcome, thrown.reason], ['failed', 'the window is closing'], `${name}: and one that throws before a tab is there fails with its reason`);

    tabs = [];
    plan = { tabAfter: 50, result: true, error: null };
    const side = s.runSessionAction('open', [id], { where: 'sidebar' });
    await wait(400);
    eq(pending.length, 1, `${name}: in the sidebar, whatever tab there is, the answer waits for the open`);
    settleAll();
    eq(outcome(await timed(side)), 'done', `${name}: and is done once it has opened there`);
    try { made.dispose(); } catch (_) { /* gone */ }
  }
  eq(opened.length, 10, 'every open went to the window once');
};
