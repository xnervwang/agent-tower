// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Opening a conversation through a source (src/views.js): a window takes another window's request to open a
 * conversation when its source's `shows` says the window shows it; when no window has a conversation of this window's
 * folder, it opens in this window if the source lists `openHere` in its features, and is said to be open nowhere only
 * when it cannot, or when a supervisor's label or badge asks for it (`onlyOpen`). Conversations of other projects are
 * in 46q-open-route.js.
 */
const fs = require('fs');
const path = require('path');
const { boot } = require('../boot');

module.exports = async ({ eq, tmp, root, wait }) => {
  const viewOptions = { listWaitMs: 40, slowMs: 300, refreshMs: 1e9, openWaitMs: 300, attentionMs: 20 };
  const S = '01a10000-0000-7000-8000-000000000002';
  /* This window's folder is the conversations' own, '/w'. */
  const inW = (b) => { b.vscode.workspace.workspaceFolders = [{ uri: b.vscode.Uri.file('/w'), name: 'w', index: 0 }]; return b; };
  {
    const b = inW(boot(root, tmp, { viewOptions }));
    const revealed = [], here = [];
    let opens = true;
    b.api.registerSource({ protocol: 1, id: 'codex', label: 'Codex', features: ['openHere'], listConversations: async () => [],
      reveal: async (id) => { revealed.push(id); return false; }, openHere: async (id, row) => { here.push([id, row.title]); return opens; } });
    await wait(60);
    await b.control.state.handlers['agentTower.openConversation']({ sourceId: 'codex', sessionId: S, title: 'Galaxy', cwd: '/w' });
    for (let i = 0; i < 100 && !here.length; i++) await wait(20);
    const nowhere = () => b.control.state.said.filter((m) => /not open in any/.test(m.message)).map((m) => [m.message, m.buttons]);
    eq([revealed, nowhere(), here], [[S], [], [[S, 'Galaxy']]],
      'when no window has the conversation, a source with openHere opens it in this window at once, with nothing to answer first');
    opens = false;
    await b.control.state.handlers['agentTower.openConversation']({ sourceId: 'codex', sessionId: S, title: 'Galaxy', cwd: '/w' });
    for (let i = 0; i < 100 && !nowhere().length; i++) await wait(20);
    eq(nowhere(), [['"Galaxy" is not open in any VS Code window on this machine.', []]], 'and when it cannot open it here, that it is open nowhere is said');
    b.close();
  }
  {
    /* A supervisor's label or badge (onlyOpen) does not open here one that no window shows and the host does not hold:
       that it is open nowhere is said. */
    const b = inW(boot(root, tmp, { viewOptions }));
    const revealed = [], here = [];
    b.api.registerSource({ protocol: 1, id: 'codex', label: 'Codex', features: ['openHere'], listConversations: async () => [],
      reveal: async (id) => { revealed.push(id); return false; }, openHere: async (id, row) => { here.push([id, row.title]); return true; } });
    await wait(60);
    await b.control.state.handlers['agentTower.openConversation']({ sourceId: 'codex', sessionId: S, title: 'Lead', cwd: '/w', onlyOpen: true });
    const nowhere = () => b.control.state.said.filter((m) => /not open in any/.test(m.message)).map((m) => m.message);
    for (let i = 0; i < 100 && !nowhere().length; i++) await wait(20);
    eq([revealed, here, nowhere()], [[S], [], ['"Lead" is not open in any VS Code window on this machine.']],
      'a supervisor\'s label for a lead no window shows and the host does not hold opens nothing here and says it is open nowhere');
    b.close();
  }
  {
    const b = boot(root, tmp, { viewOptions });
    const revealed = [];
    b.api.registerSource({ protocol: 1, id: 'codex', label: 'Codex', features: ['shows'], listConversations: async () => [],
      shows: (id) => id === S, reveal: async (id) => { revealed.push(id); return true; } });
    await wait(60);
    const dir = path.join(b.home, 'open');
    fs.mkdirSync(dir, { recursive: true });
    const id = `${Date.now().toString(36)}-0badcafe`;
    fs.writeFileSync(path.join(dir, id + '.json'), JSON.stringify({ format: 1, at: Date.now(), from: 'other-00000000', sourceId: 'codex',
      sessionId: S, title: 'Galaxy', cwd: '/w' }));
    for (let i = 0; i < 100 && !fs.existsSync(path.join(dir, id + '.done')); i++) await wait(20);
    eq([fs.existsSync(path.join(dir, id + '.done')), revealed], [true, [S]],
      'a window whose source shows the conversation outside a tab takes another window\'s request to open it, and reveals it in that window');
    b.close();
  }
  {
    const windows = require(path.join(root, 'src', 'session-windows.js'));
    const b = boot(root, tmp, { viewOptions: Object.assign({}, viewOptions, { openWaitMs: 5000 }) });
    const plan = tmp('windowless-plan');
    const own = path.join(plan, windows.WINDOWS_DIR, `${process.pid}.json`);
    fs.mkdirSync(path.dirname(own), { recursive: true });
    const entry = (pageAt) => fs.writeFileSync(own, JSON.stringify({ pid: process.pid, at: Date.now(), name: 'here', sessions: [S], pageAt }));
    entry(Date.now() - windows.NO_PAGE_MS - 60000);
    const revealed = [];
    b.api.registerSource({ protocol: 1, id: 'codex', label: 'Codex', features: ['shows'], listConversations: async () => [], planDir: () => plan,
      shows: (id) => id === S, reveal: async (id) => { revealed.push(id); return true; } });
    await wait(60);
    const dir = path.join(b.home, 'open');
    fs.mkdirSync(dir, { recursive: true });
    const id = `${Date.now().toString(36)}-0badf00d`;
    fs.writeFileSync(path.join(dir, id + '.json'), JSON.stringify({ format: 1, at: Date.now(), from: 'other-00000000', sourceId: 'codex',
      sessionId: S, title: 'Galaxy', cwd: '/w' }));
    await wait(600);
    eq([fs.existsSync(path.join(dir, id + '.json')), fs.existsSync(path.join(dir, id + '.done')), revealed], [true, false, []],
      'a window whose own entry has a pageAt older than NO_PAGE_MS does not take a request to open that source\'s conversation');
    entry(Date.now());
    const again = `${Date.now().toString(36)}-0badbeef`;
    fs.writeFileSync(path.join(dir, again + '.json'), JSON.stringify({ format: 1, at: Date.now(), from: 'other-00000000', sourceId: 'codex',
      sessionId: S, title: 'Galaxy', cwd: '/w' }));
    const done = (n) => fs.existsSync(path.join(dir, n + '.done'));
    for (let i = 0; i < 200 && !(done(id) && done(again)); i++) await wait(20);
    eq([done(id), done(again), revealed], [true, true, [S, S]],
      'once its page reports in again, the window takes both waiting requests and reveals the conversation for each');
    b.close();
    const elsewhere = (now) => [...windows.elsewhere([{ sourceId: 'codex', planDir: plan }], { self: -1, now, alive: () => true }).keys()];
    entry(Date.now() - windows.NO_PAGE_MS - 60000);
    eq([elsewhere(Date.now()), windows.drawnHere(plan, { pid: process.pid })], [[], false],
      'the session list counts no conversation as open in a window whose pageAt is older than NO_PAGE_MS, and drawnHere() is false for that window');
    entry(Date.now());
    eq([elsewhere(Date.now()), windows.drawnHere(plan, { pid: process.pid })], [[JSON.stringify(['codex', S])], true],
      'with its page reporting in, the same window shows the conversation to the others again');
    fs.writeFileSync(own, JSON.stringify({ pid: process.pid, at: Date.now(), name: 'older build', sessions: [S] }));
    eq([elsewhere(Date.now()), windows.drawnHere(plan, { pid: process.pid })], [[JSON.stringify(['codex', S])], true],
      'an entry from an older build, which has no pageAt, counts as drawn');
    const other = (pid, extra) => fs.writeFileSync(path.join(plan, windows.WINDOWS_DIR, `${pid}.json`),
      JSON.stringify(Object.assign({ pid, at: Date.now(), sessions: [] }, extra)));
    const silent = Date.now() - windows.NO_PAGE_MS - 60000;
    entry(silent);
    other(424201, {});
    other(424202, { pageAt: silent + 1000 });
    other(424203, { pageAt: silent - 1000 });
    other(424204, { at: Date.now() - windows.STALE_MS - 1000 });
    const later = (pids, alive = () => true) => windows.seenLater(plan, pids, { pid: process.pid, alive });
    eq([later([424201]), later([424202]), later([424203]), later([424204]), later([424205]), later([424201], () => false), later([424203, 424202]), later([])],
      [true, true, false, false, false, false, true, false],
      'seenLater() is true only for another live window whose recent entry has no pageAt, or a later one than this window\'s');
  }
};
