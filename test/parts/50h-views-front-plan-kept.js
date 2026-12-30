// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The plan the work plan view shows is kept in the plan cache (src/views.js letGo) for as long as it shows it, though
 * no pass of the Conversations tree reads it: here its conversation is one its source does not list. A plan no pass
 * reads is otherwise let go after two passes. Let go, the shown plan would be read in full at the next refresh with
 * its file unchanged, and a half-written file would have no last good parse to show. Once the view shows another
 * conversation, that plan is let go as before.
 */
const fs = require('fs');
const path = require('path');
const { boot } = require('../boot');

module.exports = async ({ eq, tmp, root, wait }) => {
  const b = boot(root, tmp, { viewOptions: { listWaitMs: 20, slowMs: 1e9, refreshMs: 1e9, debounceMs: 10 } });
  const { vscode, control } = b;
  const ws = tmp('ws');
  vscode.workspace.workspaceFolders = [{ uri: vscode.Uri.file(ws) }];
  const dir = tmp('plans');
  const S = 'cccccccc-2222-4333-8444-555555555555', O = 'dddddddd-2222-4333-8444-555555555555';
  const file = path.join(dir, S + '.json'), other = path.join(dir, O + '.json');
  const plan = (title) => JSON.stringify({ nodes: [{ title, state: 'todo' }] });
  fs.writeFileSync(file, plan('first'));
  fs.writeFileSync(other, plan('other'));
  const tab = { label: 'Front', input: new vscode.TabInputWebview('front-panel') };
  const otherTab = { label: 'Other', input: new vscode.TabInputWebview('other-panel') };
  const changed = new vscode.EventEmitter();
  let lists = 0;
  b.api.registerSource({ protocol: 1, id: 'front', label: 'Front', planPath: (id) => path.join(dir, id + '.json'), planDir: () => dir,
    sessionForTab: (t) => (t.input === tab.input ? S : t.input === otherTab.input ? O : null),
    onDidChangeConversations: changed.event, listConversations: async () => { lists++; return []; } });
  const view = control.state.views['agentTower.workPlan'];
  const titleNow = () => {
    const p = view.provider.shown();
    if (!p) return 'none';
    return p.error ? 'error' : p.nodes.length ? p.nodes[0].title : 'empty';
  };
  const until = async (test) => {
    for (const end = Date.now() + 5000; Date.now() < end && !test();) await wait(5);
    return test();
  };
  const to = (t) => { control.setTabs([t]); control.fireTabs(); };
  to(tab);
  const shownFirst = await until(() => titleNow() === 'first');

  const realRead = fs.readFileSync, realStat = fs.statSync;
  let reads = 0, stats = 0;
  fs.readFileSync = (p, ...rest) => { if (p === file) reads++; return realRead.call(fs, p, ...rest); };
  fs.statSync = (p, ...rest) => { if (p === file) stats++; return realStat.call(fs, p, ...rest); };
  /* Each change of the source's conversations has the next pass of the tree ask for its list, and the pass is over by
     the time a timer runs after the list was asked for: what is left of it runs on the list's answer. */
  const passes = async (n) => {
    const from = lists;
    for (let i = 0; i < n; i++) {
      const before = lists;
      changed.fire();
      if (!await until(() => lists > before)) break;
    }
    await wait(0);
    return lists - from;
  };
  /* A file event for the plan has the work plan view read it again; the view's read looks at the file first. */
  const refreshed = async () => {
    const before = stats;
    for (const w of control.state.watchers) if (!w.disposed) w.fire('change', vscode.Uri.file(file));
    return until(() => stats > before);
  };
  try {
    const firstPasses = await passes(3);
    const read = await refreshed();
    eq([shownFirst, firstPasses, read, reads, titleNow()], [true, 3, true, 0, 'first'],
      'a plan in front that no pass of the Conversations tree reads is not read again after three passes when its file has not changed');

    const atSecond = reads;
    fs.writeFileSync(file, plan('second'));
    await refreshed();
    const second = [reads - atSecond, titleNow()];
    const morePasses = await passes(3);
    /* Half a file, as a reader lands on while another process is writing it. */
    fs.writeFileSync(file, '{"nodes": [');
    const readHalf = await refreshed();
    eq([second, morePasses, readHalf, titleNow()], [[1, 'second'], 3, true, 'second'],
      'after three more passes, a half-written plan in front still shows the last plan that parsed');

    fs.writeFileSync(file, plan('third'));
    const longAgo = Date.now() / 1000 - 5;
    fs.utimesSync(file, longAgo, longAgo);
    await refreshed();
    const third = titleNow();
    to(otherTab);
    const shownOther = await until(() => titleNow() === 'other');
    const awayPasses = await passes(3);
    const atBack = reads;
    to(tab);
    const back = await until(() => titleNow() === 'third');
    eq([third, shownOther, awayPasses, back, reads - atBack], ['third', true, 3, true, 1],
      'once the view shows another conversation, the plan it showed before is let go as usual and read again on coming back');
  } finally {
    fs.readFileSync = realRead;
    fs.statSync = realStat;
  }
  b.close();
};
