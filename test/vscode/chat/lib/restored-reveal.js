// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A chat tab VS Code brings back behind another, for test/vscode/chat/run.js on the fake backend. After a reload such a
 * tab has no page and its conversation is not open, yet Agent Tower's session list shows the conversation in this
 * window: clicking its row brings that tab to the front, where its page is built with the conversation so far
 * (chat/src/host/agenttower-source.js reveal), and Agent Tower's Go to a Conversation does the same at once, without
 * first asking the other windows. Then a window of its own, on a home of its own, is quit with VS Code's Quit command
 * and opened again: the row of the tab behind brings it to the front there too, whether VS Code kept the tab or the
 * chat opened it again from its record (chat/src/host/tab-record.js).
 *
 * Before that tab is shown, it is named by its conversation's title (chat/src/host/restored-names.js), though it was
 * opened when its conversation was new and its resource said "New conversation", and has its agent's mark as its icon
 * (package.json's chat tab languages); and the window's entry, which the other windows read to see what it shows
 * (chat/src/host/window-sessions.js), lists its conversation, so that another window brings this one forward for it
 * rather than open the conversation a second time.
 */
const fs = require('fs');
const path = require('path');
const sessionList = require('./session-list');

/* The fake backend answers "Reply with only the word <word>." with the word alone. */
const ASK = (word) => `Reply with only the word ${word}.`;

/* The chat tabs of a window: conversation, whether in front of its group, whether its group is the active one. */
const chatTabs = (call) => call(`return vscode.window.tabGroups.all.flatMap((g) => g.tabs.filter((t) => t.input instanceof vscode.TabInputCustom && t.input.viewType === "agentTower.chat.chat")
  .map((t) => ({ id: t.input.uri.path.split("/")[1], active: t.isActive, group: g.isActive, column: g.viewColumn })));`);

/* A chat tab's name: its title shortened as the Claude Code panel shortens a tab's. */
const tabName = (title) => (title.length > 25 ? `${title.slice(0, 24)}\u2026` : title);
/* This window's chat tabs with their names and resources. */
const namedTabs = (call) => call(`return vscode.window.tabGroups.all.flatMap((g) => g.tabs.filter((t) => t.input instanceof vscode.TabInputCustom && t.input.viewType === "agentTower.chat.chat")
  .map((t) => ({ id: t.input.uri.path.split("/")[1], label: t.label, name: t.input.uri.path.split("/").slice(2).join("/"), active: t.isActive, column: g.viewColumn, at: g.tabs.indexOf(t) })));`);
/* The conversations the window entry of extension host `pid` lists, in the plans folder `plans`, or null. */
const entrySessions = (plans, pid) => {
  const dir = path.join(plans, 'windows');
  let names = [];
  try { names = fs.readdirSync(dir).filter((n) => n.endsWith('.json')); } catch (_) { return null; }
  for (const n of names) {
    try { const d = JSON.parse(fs.readFileSync(path.join(dir, n), 'utf8')); if (d && d.pid === pid && Array.isArray(d.sessions)) return d.sessions; } catch (_) { /* another's, being written */ }
  }
  return null;
};

/* The command line call with which a window that took another window's request brings itself to the front
   (src/window-open.js bringToFront), noted in this window's extension host instead of run: each test window has a user
   data folder of its own, so VS Code's command line, which knows only the default one, would start another VS Code. */
const HOLD_FRONT = `const cp = require("child_process"), p = require("path");
  const g = globalThis.__agentTowerChatFrontTest = globalThis.__agentTowerChatFrontTest || {};
  g.calls = [];
  if (!g.orig) {
    g.orig = cp.execFile;
    cp.execFile = function (file, ...rest) {
      const named = String(file).replace(/^"(.*)"$/, "$1"), base = p.basename(named);
      if (base !== "code" && base !== "code.cmd") return g.orig.call(this, file, ...rest);
      g.calls.push({ file: named, args: Array.isArray(rest[0]) ? rest[0] : [] });
      const done = rest.find((x) => typeof x === "function");
      if (done) setImmediate(() => done(null, "", ""));
      return null;
    };
  }
  return true;`;
const FRONT_CALLS = 'const g = globalThis.__agentTowerChatFrontTest; return g ? g.calls : [];';
const LET_FRONT = 'const g = globalThis.__agentTowerChatFrontTest; if (g && g.orig) { require("child_process").execFile = g.orig; g.orig = null; } return true;';
/* How long a window that asks the others waits before it opens a conversation itself (src/window-open.js WAIT_MS). */
const ASK_WAIT_MS = 5000;

/*
 * R1b: after a reload this window has the tab of `behind` restored behind that of `ahead`, with no page. A second
 * window on the same home and folder (t.second) lists `behind` as open in another VS Code window, from this window's
 * entry; a click on its row there brings the tab forward here, with its page and `word`'s reply, and opens no tab of its
 * own, also after the wait in which it would have opened one when no window answered. At the end `ahead` is in front
 * again, as the steps after this one expect.
 */
async function otherWindow(t, { behind, ahead, word }) {
  const { page, call, ext, check, shot, until, sleep, reload } = t;
  await reload();
  await until(() => ext('return !!(api && api.test);'), 60000);
  const unshown = await until(async () => {
    const all = (await chatTabs(call)) || [];
    const y = all.find((z) => z.id === behind);
    return y && !y.active && all.some((z) => z.id === ahead && z.active) && !((await ext('return api.test.chatPages();')) || []).includes(behind) ? y : null;
  }, 30000);
  check(!!unshown, 'after a reload with the other tab in front, the tab behind is back with no page', { tabs: await chatTabs(call), behind, ahead });
  if (!unshown) return;
  let two = null;
  try {
    two = await t.second({ 'agentTower.chat.runInBackground': false }, 'reveal-other');
    const h = sessionList.create({ page: two.page, call: two.call, until, sleep });
    const listed = await h.show() ? await h.wait((rs) => { const r = h.find(rs, behind, 'ungrouped'); return !!r && r.stripe === 'elsewhere'; }, 30000) : null;
    const row = listed ? h.find(listed, behind, 'ungrouped') : h.sl ? h.find(await h.rows().catch(() => []), behind) : null;
    check(!!row && row.stripe === 'elsewhere' && row.dim,
      "a second window's session list has the tab restored behind as open in another VS Code window: an outlined stripe and its title dimmed", row || { listed: !!h.sl });
    if (!row) return;
    await h.row(behind, 'ungrouped').hover().catch(() => {});
    const tip = await until(async () => { const x = await h.hover().catch(() => ''); return /the VS Code window/.test(x) ? x : null; }, 8000);
    check(!!tip && tip.includes(behind), "its row's hover says the VS Code window it is open in, with its session id", tip || await h.hover().catch(() => ''));
    const notes = await h.notice().catch(() => []);
    check(notes.every((x) => x.logo && !/\(not installed\)/.test(x.logo)),
      `the notes above the list (${notes.length}) start with their agent's logo, not the grey icon the New bar gives an agent that is not installed`, notes);
    await h.away();
    await shot('restored-reveal-00b-other-window', { on: two.page, part: '#workbench\\.parts\\.sidebar', features: ['restored tab in another window'],
      expect: `A second window's side bar with Agent Tower's session list. Among the rows, two whose titles start "Reply with only the" (the side bar may cut them short) stand for the two tabs of the first window, one of them "${ASK(word)}", restored behind the other and not clicked yet: both rows have an outlined stripe at their start, their title and logo greyed, and a small icon of two windows just before their time, as open in another VS Code window. Rows of other conversations an earlier step left may be there too. No error and no notice.` });
    await call(HOLD_FRONT);
    const here = Date.now();
    await h.row(behind, 'ungrouped').click();
    const front = await until(async () => { const y = ((await chatTabs(call)) || []).find((z) => z.id === behind); return y && y.active ? y : null; }, 15000, 200);
    const paged = front ? await until(() => ext('return api.test.chatPages().includes(arg);', behind), 10000) : false;
    let drawn = false;
    if (paged) {
      drawn = !!await until(async () => {
        for (const f of page.frames()) {
          try { if (await f.evaluate((w) => document.body.dataset.conversation === w.id && [...document.querySelectorAll('#log .msg.reply')].some((m) => m.innerText.includes(w.word)), { id: behind, word })) return true; } catch (_) { /* not that frame */ }
        }
        return null;
      }, 15000);
    }
    const asked = (await call(FRONT_CALLS)) || [];
    check(!!front && !!paged && drawn && asked.length >= 1,
      'a click on that row there brings the tab forward in this window, with its page and the conversation so far, and this window asks VS Code to bring itself to the front',
      { front, paged: !!paged, drawn, asked, ms: Date.now() - here });
    /* Past the wait after which a window that got no answer would open the conversation itself. */
    await sleep(Math.max(0, here + ASK_WAIT_MS + 2500 - Date.now()));
    const theirs = ((await chatTabs(two.call)) || []).filter((z) => z.id === behind);
    const pages2 = (await two.ext('return api.test.chatPages();').catch(() => null)) || [];
    check(!theirs.length && !pages2.includes(behind), 'and the second window opens no tab of that conversation of its own', { theirs, pages: pages2 });
  } finally {
    await call(LET_FRONT).catch(() => {});
    if (two) await two.close().catch(() => {});
    /* The steps after this one take the tab of `ahead` to be in front. */
    await call(`const t = vscode.window.tabGroups.all.flatMap((g) => g.tabs).find((x) => x.input instanceof vscode.TabInputCustom && x.input.uri.path.split("/")[1] === arg);
      if (t) await vscode.commands.executeCommand("vscode.openWith", t.input.uri, "agentTower.chat.chat", { viewColumn: t.group.viewColumn, preview: false });
      return !!t;`, ahead).catch(() => false);
    await until(async () => { const y = ((await chatTabs(call)) || []).find((z) => z.id === ahead); return y && y.active ? true : null; }, 10000);
  }
}

/* t: { page, call, ext, check, shot, until, sleep, reload, own(), second(), plans } where own() opens a window of its own
   on a home of its own, and resolves { page, call, ext, quit(), open() }: quit() quits it with VS Code's Quit command,
   open() opens it again on the same folders; second(settings, name) opens another window on this window's home and
   folder (run.js); `plans` is the window's OpenCode plans folder. */
async function run(t) {
  const { page, call, ext, check, shot, until, sleep, reload } = t;
  const made = [];
  /* A new conversation in front, which has had one turn. */
  const start = async (c, x, word) => {
    const known = ((await chatTabs(c)) || []).map((y) => y.id);
    await c('return vscode.commands.executeCommand("agentTower.chat.newConversation");');
    const id = await until(async () => { const y = ((await chatTabs(c)) || []).find((z) => z.active && z.group && !known.includes(z.id)); return y ? y.id : null; }, 30000);
    if (!id) return '';
    await x('await api.test.send(arg.id, arg.text); return true;', { id, text: ASK(word) });
    const done = await until(() => x('const s = api.test.snapshot(arg); return !!(s && s.activity === "stopped" && s.lastReplyAt);', id), 60000);
    return done ? id : '';
  };
  /* The row of conversation `id` in a window's session list, clicked, and whether its tab then comes to the front with a
     page that shows `word`'s reply. */
  const clickRow = async (c, x, p, id, word) => {
    const h = sessionList.create({ page: p, call: c, until, sleep });
    if (!await h.show()) return { listed: false };
    const listed = await h.wait((rows) => !!h.find(rows, id, 'ungrouped'), 30000);
    if (!listed) return { listed: false };
    await h.row(id).click();
    const front = await until(async () => { const y = ((await chatTabs(c)) || []).find((z) => z.id === id); return y && y.active && y.group ? y : null; }, 10000, 200);
    const paged = await until(() => x('return api.test.chatPages().includes(arg);', id), 10000);
    const drawn = paged ? await until(async () => {
      for (const f of p.frames()) {
        try { if (await f.evaluate((w) => document.body.dataset.conversation === w.id && [...document.querySelectorAll('#log .msg.reply')].some((m) => m.innerText.includes(w.word)), { id, word })) return true; } catch (_) { /* not that frame */ }
      }
      return null;
    }, 15000) : null;
    await h.away();
    return { listed: true, front: !!front, paged: !!paged, drawn: !!drawn };
  };

  // R1. After a reload, the row of a tab behind another brings it to the front with its page.
  const behind = await start(call, ext, 'alpha');
  const ahead = behind ? await start(call, ext, 'bravo') : '';
  check(!!behind && !!ahead, 'two conversations open, each in a tab of its own, the second in front of the first', { behind, ahead });
  if (!behind || !ahead) return;
  made.push(behind, ahead);
  try {
    const title = (await ext('const s = api.test.snapshot(arg); return s ? s.title : "";', behind)) || '';
    const before = ((await namedTabs(call)) || []).find((y) => y.id === behind) || null;
    await reload();
    await until(() => ext('return !!(api && api.test);'), 60000);
    const back = await until(async () => { const all = (await chatTabs(call)) || []; return all.some((y) => y.id === behind) && all.some((y) => y.id === ahead && y.active) ? all : null; }, 30000);
    const pages = (await ext('return api.test.chatPages();')) || [];
    check(!!back && !back.find((y) => y.id === behind).active && !pages.includes(behind),
      'after a reload the first tab is back behind the second, with no page and its conversation not open', { back, pages });
    /* Named by its conversation's title, in its place, still behind and with no page. */
    const named = await until(async () => { const all = (await namedTabs(call)) || []; const y = all.find((z) => z.id === behind); return y && y.label === tabName(title) ? all : null; }, 15000, 300);
    const namedTab = named ? named.find((z) => z.id === behind) : null;
    const pagesNamed = (await ext('return api.test.chatPages();')) || [];
    check(!!title && !!namedTab && !namedTab.active && !!before && namedTab.at === before.at && namedTab.column === before.column && !pagesNamed.includes(behind),
      'before it is shown, the tab behind is named by its conversation\'s title, though it opened when the conversation was new, in the place it had, still behind the other and with no page',
      { title, before, after: named || await namedTabs(call), pages: pagesNamed });
    /* Drawn with its agent's mark, the icon package.json gives its resource's language, rather than VS Code's file icon:
       VS Code saved no icon with it, as it opened again under its title without a page. */
    const iconOf = await page.evaluate((name) => {
      const tab = [...document.querySelectorAll('.tabs-container .tab')].find((x) => { const n = x.querySelector('.label-name'); return n && n.textContent === name; });
      const label = tab && tab.querySelector('.monaco-icon-label');
      return label ? { classes: [...label.classList], image: getComputedStyle(label, '::before').backgroundImage } : null;
    }, tabName(title)).catch(() => null);
    check(!!iconOf && iconOf.classes.includes('agentTower.chatTab.opencode-lang-file-icon') && /\/chat\/images\/tabs\/opencode-(dark|light)\.svg/.test(iconOf.image),
      "and it has the OpenCode mark as its icon, as its conversation's agent, not VS Code's file icon", iconOf);
    if (t.plans) {
      const pid = await ext('return process.pid;');
      const listed = await until(() => { const l = entrySessions(t.plans, pid); return l && l.includes(behind) ? l : null; }, 15000, 500);
      check(!!listed && listed.includes(ahead), "and this window's entry, which the other windows read to see what it shows, lists the tab behind with the one in front",
        { pid, listed: listed || entrySessions(t.plans, pid), behind, ahead });
    }
    await shot('restored-reveal-00-named', { features: ['restored tab names'], part: '#workbench\\.parts\\.editor',
      expect: `After a reload, two chat tabs: the one in front shows "${ASK('bravo')}" and its reply "bravo"; the tab beside it, not clicked yet, is named "${tabName(title)}", not "New conversation", and has the OpenCode mark as its icon (an upright rectangular frame with the lower two thirds of its inside filled faintly), not a plain file icon. A tab an earlier step left may be there too.` });
    const row = await clickRow(call, ext, page, behind, 'alpha');
    check(row.listed && row.front && row.paged && row.drawn,
      "clicking the session list's row of the tab behind brings that tab to the front, and its page shows the conversation so far", row);
    await shot('restored-reveal-01-row', { features: ['restored tab from the session list'], part: '#workbench\\.parts\\.editor',
      expect: `The chat tab in front is named after "${ASK('alpha')}" or a title made from it, and shows that message with the reply "alpha" under it. Beside it is a tab named after "${ASK('bravo')}" or a title made from it; a tab an earlier step left may be there too.` });

    // R1b. Another window on the same home, opened after a reload left the second tab behind with no page: its session
    // list has that conversation open in this window, and a click on its row has this window bring the tab forward
    // rather than open the conversation a second time there.
    if (typeof t.second === 'function') await otherWindow(t, { behind: ahead, ahead: behind, word: 'bravo' });

    // R2. Go to a Conversation brings such a tab forward at once.
    await reload();
    await until(() => ext('return !!(api && api.test);'), 60000);
    const sourceId = (await ext('return api.test.source ? api.test.source.id : "";')) || 'opencode';
    const unshown = await until(async () => {
      const all = (await chatTabs(call)) || [];
      const y = all.find((z) => z.id === ahead);
      return y && !y.active && !((await ext('return api.test.chatPages();')) || []).includes(ahead) ? y : null;
    }, 30000);
    const at = Date.now();
    await call('await vscode.commands.executeCommand("agentTower.openConversation", arg); return true;', { sourceId, sessionId: ahead, title: '' });
    const went = await until(async () => { const y = ((await chatTabs(call)) || []).find((z) => z.id === ahead); return y && y.active ? Date.now() - at : null; }, 10000, 100);
    /* Asking the other windows first would take window-open.js's WAIT_MS, five seconds, before this window opened it. */
    check(!!unshown && !!went && went < 4000, 'Agent Tower: Go to a Conversation brings a tab restored behind another to the front at once, without first asking the other windows', { unshown: !!unshown, went });
  } finally {
    await call('await vscode.window.tabGroups.close(vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom && arg.includes(x.input.uri.path.split("/")[1]))); return true;', made).catch(() => false);
    await sleep(800);
  }

  // R3. A window quit with VS Code's Quit command and opened again.
  if (typeof t.own !== 'function') return;
  let w = null;
  try {
    w = await t.own();
    const first = await start(w.call, w.ext, 'charlie');
    const second = first ? await start(w.call, w.ext, 'delta') : '';
    check(!!first && !!second, 'in a window of its own, two conversations open in tabs, the second in front', { first, second });
    if (!first || !second) return;
    /* The chat writes its record of the tabs half a second after they change. */
    await sleep(1500);
    const before = typeof w.seen === 'function' ? w.seen() : null;
    const quit = await w.quit();
    check(quit, 'VS Code quits with its Quit command');
    if (!quit) return;
    /* The window that quit is not closed again (its close() would end a process tree that is gone). */
    const reopen = w.open;
    w = null;
    w = await reopen();
    const again = await until(async () => {
      const all = (await chatTabs(w.call).catch(() => null)) || [];
      return all.some((y) => y.id === first) && all.some((y) => y.id === second && y.active) ? all : null;
    }, 60000, 500);
    const how = again ? ((await w.ext('return api.test.chatPages();').catch(() => null)) || []).includes(first) ? 'with a page' : 'with no page' : 'missing';
    console.log(`  note  after the quit the first tab is back ${how}`);
    const allTabs = again ? null : await w.call('return vscode.window.tabGroups.all.map((g) => ({ column: g.viewColumn, tabs: g.tabs.map((t) => ({ label: t.label, active: t.isActive, uri: t.input && t.input.uri ? t.input.uri.toString() : "" })) }));').catch((e) => String(e));
    check(!!again, 'opened again, the window has both chat tabs back, the second in front',
      { first, second, before, after: typeof w.seen === 'function' ? w.seen() : null, tabs: allTabs });
    const row = again ? await clickRow(w.call, w.ext, w.page, first, 'charlie') : { listed: false };
    check(row.listed && row.front && row.paged && row.drawn,
      "there, clicking the session list's row of the tab behind brings that tab to the front, and its page shows the conversation so far", row);
  } finally {
    if (w) await w.close().catch(() => {});
  }
}

module.exports = { run };
