// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

/* A chat tab VS Code did not bring back with its window, which Agent Tower opens again from its record of the
   window's chat tabs (chat/src/host/tab-record.js, docs/chat.md "Chat tabs after you reopen a window"), opens behind
   the tab in front as VS Code restores a tab behind another: its page not made, nothing after its title, and its
   session list row unread, 10 and 20 seconds after the reload, until it is clicked. A tab opened so has no icon of its
   own until its page is made, so the bell of its reply not looked at yet is on its row only.
   VS Code is made to drop the tab as a window does whose extension host was gone when VS Code saved its tabs: the
   tab is closed, and once the record has followed, the record is put back as it was. */
module.exports = {
  order: 1100,
  window: 'codex',
  needs: [],
  run: (context) => { with (context) return (async () => { 'use strict';
    await cxClear();
    const name = 'Dropped and reopened';
    const id = await cxStart(name);
    if (!check(!!id, 'a Codex conversation is started in a tab and its turn ends', await cxConvs())) return;
    await showSessions('agentTower.sessions');
    const read = await cxRowWait(id, (r) => !r.unread && !r.envelope, 15000);
    if (!check(!!read, 'set up: the conversation in front has its first reply read', await cxRow(id))) return;
    if (!check(await cxBehind(id), 'set up: notes.txt opens in front of its tab, in its group', await cxTabs())) return;
    await sleep(1000);
    await cxSend(id, 'Say what you found');
    const { isUnread, tabIconFile } = require('./chat/lib/tab-icons');
    const tabNow = async () => { const x = await cxTab(id); return x ? { ...x, icon: await tabIconFile(page, x.label) } : null; };
    const told = await until(async () => { const x = await tabNow(); return x && isUnread(x.icon) ? x : null; }, 20000, 300);
    if (!check(!!told && !told.active && told.label === name, 'set up: its reply in the tab behind notes.txt puts the bell on the tab\'s icon, and nothing after its title', told || await tabNow())) return;
    if (!check(!!await cxRowWait(id, (r) => r.unread && r.envelope, 15000), 'set up: and its row in the session list has the bell', await cxRow(id))) return;
    const before = told.label;
    /* So that the session list still lists the conversation after the reload: the stand-in app-server lists the
       threads written to its file, this one with its latest reply now. Codex's list changes with files of its own;
       the engine compares them before it reuses its last listing for a window instead of reading Codex again
       (src/engines/codex/index.js QUIET_LIST_MS): where Codex's home has its name index, session_index.jsonl, as a
       corpus home does, the conversation's name goes in it as Codex writes it for a named thread. Otherwise the step
       would reuse the listing from before the reload, which lacked this conversation. */
    writeThreads([COLOURED_THREAD, { thread: cxThread(id, name, Date.now()), turn: cxTurn(id, REPLIED, Date.now()) }]);
    const nameIndex = path.join(CODEX_HOME, 'session_index.jsonl');
    if (fs.existsSync(nameIndex)) fs.appendFileSync(nameIndex, `${JSON.stringify({ id, thread_name: name, updated_at: new Date().toISOString() })}\n`);
    const records = () => {
      const ws = path.join(profile.user, 'User', 'workspaceStorage');
      return (fs.existsSync(ws) ? fs.readdirSync(ws) : []).map((d) => path.join(ws, d, 'xnervwang.agent-tower', 'chat-tabs.json')).filter((f) => fs.existsSync(f));
    };
    const holds = (f) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')).tabs.some((t) => t.sessionId === id); } catch (_) { return false; } };
    const file = await until(() => records().find(holds) || null, 10000, 300);
    if (!check(!!file, 'set up: the record of the window\'s chat tabs lists the tab', records())) return;
    const kept = fs.readFileSync(file, 'utf8');
    const shut = await call(`const of = ${TAB_OF}; const t = vscode.window.tabGroups.all.flatMap((g) => g.tabs)
          .find((x) => x.input instanceof vscode.TabInputCustom && (x.input.uri.path.split("/")[1] === arg || of(x.input.uri) === arg));
        return { found: !!t, closed: t ? await vscode.window.tabGroups.close(t, true) : false };`, id).catch((e) => ({ error: String((e && e.message) || e) }));
    note(`cx-dropped-envelope: closing its tab: ${JSON.stringify(shut)}`);
    /* Where the tab stays, with notes.txt in front of its group: closing the group's other editors closes it, as the
       tab strip's Close Others does, without bringing it to the front. */
    if (!await until(async () => (!(await cxTab(id)) ? true : null), 3000, 300)) {
      await exec('workbench.action.closeOtherEditors').catch(() => {});
      note('cx-dropped-envelope: the tab was still there; Close Others was run with notes.txt in front');
    }
    const left = await until(async () => (!holds(file) && !(await cxTab(id)) ? true : null), 10000, 300);
    if (!check(!!left, 'set up: its tab closes and leaves the record of the window\'s chat tabs', { tabs: await cxTabs(), record: fs.readFileSync(file, 'utf8') })) return;
    fs.writeFileSync(`${file}.tmp`, kept);
    fs.renameSync(`${file}.tmp`, file);
    await sleep(1000);
    if (!check(holds(file), 'set up: the record is back as it was, with the tab VS Code will not bring back', fs.readFileSync(file, 'utf8'))) return;
    const logAt = cxRequests().length;
    await cxReload();
    const pages = () => chatTest('return t.chatPages();').catch(() => []);
    const labels = [];
    for (const ms of [10000, 10000]) {
      await sleep(ms);
      labels.push(await tabNow());
    }
    check(labels.every((x) => !!x && x.label === before && !x.active && !x.label.includes(COLOUR) && !x.label.includes(TEXT)), `after the reload Agent Tower opens the dropped tab again behind notes.txt, and not clicked it still says "${before}" with nothing after it, 10 and 20 seconds on`, { before, after: labels, tabs: await cxTabs() });
    note(`cx-dropped-envelope: the icon file of the tab opened again, before its page is made: ${JSON.stringify(labels.map((x) => x && x.icon))}`);
    check(!(await pages()).includes(id), 'and its page has not been made: the tab was not looked at', await pages());
    /* The session list's page is a new one after the reload. */
    await showSessions('agentTower.sessions');
    const row = await cxRowWait(id, (r) => r.unread && r.envelope, 20000);
    check(!!row, 'its row in the session list is still unread, with the bell', await cxRow(id));
    if (!row) {
      /* How to tell a listing given again from one read afresh: the rows on the list's page, and whether the
         stand-in was asked for the window's folder since the reload. */
      const lists = cxRequests().slice(logAt).filter((r) => r.method === 'thread/list').map((r) => (r.params && r.params.cwd ? 'folder' : 'other'));
      note(`cx-dropped-envelope: the list's rows: ${JSON.stringify(await cxRows())}; thread/list since the reload: ${lists.filter((x) => x === 'folder').length} for the window's folder, ${lists.filter((x) => x === 'other').length} others`);
    }
    await look('cx-dropped-envelope', { expect: `The window after a reload: notes.txt in front in the editor area, and behind it a tab titled ${before}, with nothing after its title, that Agent Tower opened again; its icon is Codex's X in a green frame, the icon of a tab whose page is not made yet.` });
    await page.locator('.tabs-container .tab', { hasText: name }).first().click();
    const clicked = await until(async () => { const x = await tabNow(); return x && x.active && /tab-[A-Za-z]+-/.test(x.icon) && !isUnread(x.icon) && !x.label.includes(COLOUR) && !x.label.includes(TEXT) ? x : null; }, 20000, 300);
    check(!!clicked, 'clicked, the tab comes to the front with its page and no bell on its icon', clicked || await tabNow());
  })(); },
};
