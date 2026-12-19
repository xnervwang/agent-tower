// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Claude Code's panel processes on Windows, for moving its tabs (chat/src/host/official-tabs.js): Windows gives a
 * process's parent only from a PowerShell run, so the table of processes (src/engines/claude/sessions.js
 * windowsAncestry) answers parentOf(pid) from a fresh table that has the pid, starts a run for one it has not, and says
 * 0 while no run may start; the move waits for ready() before it reads the panel's processes, at the start, for the
 * command, for one tab, and when finishing a move that a reload cut short.
 */
const path = require('path');

module.exports = async ({ eq, root }) => {
  const S = require(path.join(root, 'src', 'engines', 'claude', 'sessions.js'));
  const m = require(path.join(root, 'chat', 'src', 'host', 'official-tabs.js'));
  const until = async (fn, ms) => { for (const end = Date.now() + ms; Date.now() < end; await new Promise((r) => setTimeout(r, 10))) if (fn()) return true; return false; };

  /* parentOf() from the table. */
  {
    const proc = (p, q, n, s) => ({ p, q, n, s: String(s) });
    let list = [proc(100, 1, 'Code.exe', 100), proc(200, 100, 'claude.exe', 200)];
    let answer = () => JSON.stringify({ ok: true, list });
    let runs = 0, clock = 1000, heard = 0;
    const A = S.createWindowsAncestry({ run: async () => { runs++; return answer(); }, now: () => clock, tableMs: 60000 });
    A.onTable(() => { heard++; });
    eq(A.parentOf(200), undefined, 'before any table arrives, a parent is unknown and a run is started');
    await until(() => heard > 0, 5000);
    eq([A.parentOf(200), A.parentOf(100), runs], [100, 1, 1], 'once it comes, each process has its parent');
    list = list.concat(proc(300, 100, 'claude.exe', 300));
    eq(A.parentOf(300), undefined, 'a process started since the table was read is not known, and another run is started');
    await until(() => heard > 1, 5000);
    eq([A.parentOf(300), runs], [100, 2], 'and that run gives the new process\'s parent');
    answer = () => 'not an answer';
    eq(A.parentOf(400), undefined, 'a pid the table does not have starts a run');
    await new Promise((r) => setTimeout(r, 50));
    clock += 1000;
    eq([A.parentOf(400), A.parentOf(300), runs], [0, 100, 3], 'after a run that gave nothing, no run starts for a while and an unknown pid gets 0 meanwhile; the fresh table still answers for the others');
  }

  /* The move reads the panel's processes once ready() has resolved. */
  {
    class TabInputWebview { constructor(viewType) { this.viewType = viewType; } }
    const fake = (groups) => {
      const closed = [];
      const vscode = { TabInputWebview, TabInputCustom: class {},
        window: { tabGroups: { all: groups, close: async (tabs) => { closed.push(...tabs.map((t) => t.label)); } },
          showInformationMessage: async (msg, opts) => (opts && opts.modal ? 'Move to Agent Tower' : undefined) } };
      const store = new Map();
      return { vscode, closed, state: { get: (k) => store.get(k), update: async (k, v) => { store.set(k, v); } } };
    };
    const tab = { label: 'Fix the tests', input: new TabInputWebview('mainThreadWebview-claudeVSCodePanel') };
    /* As on Windows: the process counts once its parent is known, which ready() waits for. */
    const windows = () => {
      let known = false;
      return { ready: async () => { await new Promise((r) => setTimeout(r, 5)); known = true; },
        panelProcesses: () => (known ? [{ sessionId: 'S-FIX', pid: 11, busy: false }] : []) };
    };
    const opened = [];
    const base = { alive: () => false, titleOf: () => '', chatTabs: () => [], open: async (id, col) => { opened.push(`${id}@${col}`); }, wait: async () => {} };
    {
      const f = fake([{ viewColumn: 2, tabs: [tab] }]);
      const r = await m.offer({ vscode: f.vscode, state: f.state, ...base, ...windows(), force: true, foundWaitMs: 0 });
      eq([r.moved, r.missed, opened.slice(-1)], [1, [], ['S-FIX@2']], 'the command matches the tab to its process once ready() has resolved, and has no wait of its own');
    }
    {
      const f = fake([{ viewColumn: 2, tabs: [tab] }]);
      const ok = await m.moveOne('S-FIX', { vscode: f.vscode, ...base, ...windows() });
      eq([ok, f.closed, opened.slice(-1)], [true, ['Fix the tests'], ['S-FIX@2']], 'moving one tab finds it the same way');
    }
    {
      const f = fake([{ viewColumn: 2, tabs: [tab] }]);
      await f.state.update(m.PENDING, [{ session: 'S-FIX', viewColumn: 2, engine: 'claude', label: 'Fix the tests' }]);
      const r = await m.resume({ vscode: f.vscode, state: f.state, ...base, ...windows() });
      eq([r.resumed, f.closed, opened.slice(-1)], [1, ['Fix the tests'], ['S-FIX@2']], 'a move a reload cut short finds the official tab VS Code brought back the same way, and closes it first');
    }
  }
};
