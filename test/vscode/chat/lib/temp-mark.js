// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A temporary conversation's hourglass, in a window of its own with agentTower.chat.runInBackground on, for Claude Code
 * (the stand-in claude program), Codex (the stand-in app-server) and OpenCode (the fake backend):
 *
 *   again     for each agent in turn, a conversation started from the New bar with its hourglass on and closed with no
 *             message, after conversations of the other two agents were started and closed: the hourglass is off and
 *             says so, and the next one started with it turned on again is registered as temporary, its tab titled with
 *             the hourglass and left out of the Conversations list, also once it has a message
 *   entries   with the hourglass on, a conversation started from each of the window's other New Conversation entries
 *             (New Session in the Conversations title bar, Ctrl+N on a chat page, New Conversation and the agent's own
 *             command in the Command Palette, and the chat sidebar's New Session) is temporary as one from the bar is:
 *             registered as temporary, its tab (the chat sidebar's New Session opens none) titled with the hourglass,
 *             and the hourglass off
 *             once it has started. Codex takes every entry. The entries that pass the agent on as a value
 *             (src/session-list.js takeTemporaryNext and create, chat/index.js newConversationId) are taken once
 *             between Claude Code and OpenCode: New Session in the title bar and Ctrl+N by Claude Code, New Conversation
 *             by OpenCode, whose agent it reads off the New bar; each takes its own command, and OpenCode the chat
 *             sidebar's New Session, which Claude Code has none of. The session list's create with the hourglass on,
 *             which New Session in the title bar runs, starts each agent's temporary conversation in `again`
 *   renamed   the hourglass stays before the title of a temporary conversation that renames itself (retitle.py, or
 *             OpenCode's set_title tool) and of another one a supervisor renames (Agent Tower's rename with by
 *             'supervisor'); one conversation cannot take both, since one that renamed itself takes no other rename for
 *             a day. A Claude Code or Codex conversation renames itself by running retitle.py, as the stand-ins do, so
 *             on a machine with no Python (python on Windows, python3 elsewhere) that rename is left out, said in a
 *             note, and the conversation keeps its title for what follows
 *   restored  after VS Code quits and opens the folder again, every temporary conversation's tab is back, for each
 *             agent, with the hourglass before its title: the one in front, the ones behind it whose pages are not
 *             made yet, and any VS Code dropped, which the record of the window's chat tabs opens again; each is
 *             still temporary and still left out of the Conversations list. Back in its tab each is open: more than
 *             a minute after the start none has a countdown, a countdown line or a notification. Once those tabs are
 *             closed, each one's countdown of 10 minutes starts, with its line at the top of the Conversations list
 */
const cp = require('child_process');
const fs = require('fs');
const path = require('path');
const sessionList = require('./session-list');

const CORE_ID = 'xnervwang.agent-tower';
const HOURGLASS = '\u23F3';
const marked = (label) => typeof label === 'string' && label.startsWith(`${HOURGLASS} `);
/* Whether this machine has the Python the stand-ins run retitle.py with (test/vscode/chat/helper/stand-in-turns/
   tempmark-retitle.js, test/fake-codex/tempmark.js). */
function havePython() {
  try {
    const r = cp.spawnSync(process.platform === 'win32' ? 'python' : 'python3', ['--version'], { encoding: 'utf8', windowsHide: true, timeout: 20000 });
    return r.status === 0 && /Python 3/.test(`${r.stdout || ''}${r.stderr || ''}`);
  } catch (_) { return false; }
}

/* t: { check, shot, until, sleep, open } */
async function run(t) {
  const { check, shot, until, sleep } = t;
  let w = null;
  try {
    w = await t.open();
    let { page, call, ext } = w;
    await call(`const e = vscode.extensions.getExtension(${JSON.stringify(CORE_ID)}); const f = (vscode.workspace.workspaceFolders || [])[0];
      require(require("path").join(e.extensionPath, "src", "engines", "claude", "trust.js")).trustFolder(f.uri.fsPath); return true;`).catch(() => false);
    check((await ext('return api.test.usesHost();').catch(() => null)) === true, 'the window runs its conversations in the conversation host');
    await page.bringToFront().catch(() => {});
    let h = sessionList.create({ page, call, until, sleep });
    if (!await h.show()) { check(false, 'the session list is shown'); return; }
    const core = (body, arg) => call(`const a = vscode.extensions.getExtension(${JSON.stringify(CORE_ID)}).exports.agentTower; ${body}`, arg);
    const isTemp = (src, id) => core('return a.isTemporary(arg[0], arg[1]) === true;', [src, id]).catch(() => null);
    const tabIds = () => call('return vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom).map((x) => x.input.uri.path.split("/")[1]);').catch(() => []);
    const labelOf = (id) => call('const t = vscode.window.tabGroups.all.flatMap((g) => g.tabs).find((x) => x.input instanceof vscode.TabInputCustom && x.input.uri.path.split("/")[1] === arg); return t ? t.label : null;', id).catch(() => null);
    const sideNow = () => ext('const s = api.test.sidebar(); return (s && s.current) || "";').catch(() => '');
    const snap = (id) => ext('const s = api.test.snapshot(arg); return s ? { activity: s.activity, lastReplyAt: s.lastReplyAt || 0, title: s.title || "" } : null;', id).catch(() => null);
    const clearToasts = () => call('await vscode.commands.executeCommand("notifications.clearAll"); return true;').catch(() => {});
    /* The hourglass button beside the New bar as the page draws it. */
    const glass = () => h.sl.evaluate(() => {
      const b = document.querySelector('.sl-new-temp');
      return b ? { pressed: b.getAttribute('aria-pressed'), on: b.classList.contains('sl-on'), disabled: b.disabled, label: b.getAttribute('aria-label') || '' } : null;
    }).catch(() => null);
    const agentNow = () => h.sl.evaluate(() => {
      const b = document.querySelector('.sl-new-agent');
      const m = /start in (.+?)\. Click/.exec((b && (b.getAttribute('aria-label') || b.title)) || '');
      return m ? m[1] : '';
    }).catch(() => '');
    const pickAgent = async (label) => {
      if ((await agentNow()) === label) return true;
      await h.sl.locator('.sl-new-agent').click();
      const agents = await h.menu();
      if (!agents || !agents.includes(label)) { await page.keyboard.press('Escape'); return false; }
      await h.item(label).click();
      return !!await until(async () => ((await agentNow()) === label ? true : null), 5000);
    };
    /* Sets the hourglass on or off with a click, once the hourglass can be clicked. */
    const setGlass = async (on) => {
      await h.show();
      if (!await until(async () => { const g = await glass(); return g && !g.disabled ? g : null; }, 15000)) return false;
      if (((await glass()).pressed === 'true') !== on) await h.sl.locator('.sl-new-temp').click();
      return !!await until(async () => { const g = await glass(); return g && (g.pressed === 'true') === on ? true : null; }, 5000);
    };
    /* The conversation a start opened: a new tab in front, or, for the sidebar, the conversation it now shows. */
    async function started(go, where) {
      const before = await tabIds();
      const was = where === 'sidebar' ? await sideNow() : await h.frontId().catch(() => '');
      await go();
      const now = () => (where === 'sidebar' ? sideNow() : h.frontId().catch(() => ''));
      const id = await until(async () => { const f = await now(); return f && f !== was && !before.includes(f) ? f : null; }, 30000);
      if (id && where !== 'sidebar') await h.loaded(id).catch(() => null);
      return id || '';
    }
    /* A new conversation of agent `label` from the New bar, temporary unless `plain`. */
    async function fromBar(label, { where = 'tab', plain = false } = {}) {
      await h.show();
      if (!await pickAgent(label)) return { error: `no ${label} in the New bar's menu` };
      if (!await setGlass(!plain)) return { error: `the hourglass cannot be turned ${plain ? 'off' : 'on'}` };
      const id = await started(() => h.sl.locator(`.sl-new-half[data-where="${where}"]`).click(), where);
      return id ? { id } : { error: 'no new conversation in front' };
    }
    const sendWait = async (id, text, ms = 30000) => {
      await ext('return api.test.send(arg[0], arg[1]);', [id, text]).catch(() => null);
      return until(async () => { const s = await snap(id); return s && s.activity === 'stopped' && s.lastReplyAt > 0 ? s : null; }, ms, 200);
    };
    /* Waits until a tab's label passes `want` (a test on the label) and returns it, or returns the label it has after
       `ms`. */
    const labelWhen = async (id, want, ms = 15000) => (await until(async () => { const l = await labelOf(id); return want(l) ? l : null; }, ms, 200)) || await labelOf(id);
    const listed = async (id) => ((await h.show()) ? (await h.rows().catch(() => [])).some((r) => r.id === id) : null);

    const AGENTS = [
      { key: 'claude', src: 'claude-code', label: 'Claude Code', quick: 'Reply with the single word ready', self: (title) => `[turn:tempmark-retitle] ${title}`,
        own: 'agentTower.chat.newClaudeConversation', sidebar: false, python: true },
      { key: 'codex', src: 'codex', label: 'Codex', quick: 'hello', self: (title) => `tempmark retitle ${title}`, own: 'agentTower.chat.newCodexConversation', sidebar: true, python: true },
      { key: 'opencode', src: 'opencode', label: '', quick: 'Say: ready', self: (title) => `Use the set_title tool to rename this conversation to ${title}.`,
        own: 'agentTower.chat.newOpenCodeConversation', sidebar: true },
    ];
    AGENTS[2].label = (await ext('return api.test.source.label;').catch(() => '')) || 'OpenCode';
    AGENTS[2].src = (await ext('return api.test.source.id;').catch(() => '')) || 'opencode';
    /* For each agent, the temporary conversation the step keeps for its own rename and for the restart, and the one a
       supervisor renames: a conversation that renamed itself accepts no other rename for a day
       (chat/src/host/title-record.js). */
    const kept = {};
    const outside = {};
    /* The title each kept conversation has once it renamed itself, or kept when it could not. */
    const keptTitle = {};
    const python = havePython();

    // again
    for (const A of AGENTS) {
      const first = await fromBar(A.label);
      check(!!first.id, `${A.label}: the New bar with its hourglass on starts a conversation`, first);
      if (!first.id) continue;
      check(await until(() => isTemp(A.src, first.id), 10000) === true && marked(await labelWhen(first.id, marked)),
        `${A.label}: it is registered as temporary and its tab is titled with the hourglass`, { label: await labelOf(first.id) });
      for (const B of AGENTS.filter((x) => x !== A)) {
        const other = await fromBar(B.label, { plain: true });
        check(!!other.id && (await isTemp(B.src, other.id)) === false && !marked(await labelOf(other.id)),
          `${A.label}: a ${B.label} conversation started from the bar with the hourglass off is ordinary`, { other, label: other.id ? await labelOf(other.id) : null });
        if (other.id) await h.close(other.id);
      }
      await h.close(first.id);
      check(!!await until(async () => ((await isTemp(A.src, first.id)) === false ? true : null), 10000, 200),
        `${A.label}: closed with no message, it is deleted at once`);
      await h.show();
      const g = await glass();
      console.log(`  note  temp-mark: ${A.label}: the hourglass after the first temporary tab closed: ${JSON.stringify(g)}`);
      check(!!g && g.pressed === 'false' && !g.on && /Temporary conversation: off/.test(g.label),
        `${A.label}: once the first temporary tab has closed, the hourglass is drawn off and its label reads "Temporary conversation: off"`, g);
      await h.away();
      const look = { features: ['temporary conversation'], part: '#workbench\\.parts\\.sidebar',
        expect: 'The Conversations list in the side bar. At its top the New bar shows the agent logo with a caret, then New in tab and New in sidebar; the hourglass button at the right end of that row is not pressed: an outlined hourglass on the bar\'s background, not filled with the button colour.' };
      if (A.key === 'claude') await shot('tm1-claude-glass-after-close', look);
      else if (A.key === 'codex') await shot('tm1-codex-glass-after-close', look);
      else await shot('tm1-opencode-glass-after-close', look);
      const second = await fromBar(A.label);
      check(!!second.id, `${A.label}: with the hourglass turned on again, the bar starts another conversation`, second);
      if (!second.id) continue;
      const replied = await sendWait(second.id, A.quick);
      check(!!replied && (await isTemp(A.src, second.id)) === true && marked(await labelWhen(second.id, marked)) && (await listed(second.id)) === false,
        `${A.label}: that one is temporary once it has a message: registered, its tab titled with the hourglass, and not in the list`,
        { replied: !!replied, label: await labelOf(second.id), listed: await listed(second.id) });
      kept[A.key] = second.id;
    }

    // entries
    /* Each entry of the window that starts a conversation, run with the hourglass on: { name, where, go(A), before(A) }
       where `before`, if given, first brings up the page the entry is used from (with front()). */
    const front = async (id) => { await call('const t = vscode.window.tabGroups.all.flatMap((g) => g.tabs).find((x) => x.input instanceof vscode.TabInputCustom && x.input.uri.path.split("/")[1] === arg);'
      + ' if (t) await vscode.commands.executeCommand("vscode.openWith", t.input.uri, t.input.viewType, { viewColumn: t.group.viewColumn, preview: false }); return !!t;', id).catch(() => false); };
    const command = (name, arg) => call(`return !!(await vscode.commands.executeCommand(${JSON.stringify(name)}${arg === undefined ? '' : `, ${JSON.stringify(arg)}`}));`).catch((e) => String(e && e.message));
    const ENTRIES = [
      { name: 'New Session in the Conversations title bar', where: 'tab', only: (A) => A.key !== 'opencode', go: () => command('agentTower.newSession') },
      { name: 'Ctrl+N on a chat page', where: 'tab', only: (A) => A.key !== 'opencode', before: (A) => front(kept[A.key]), go: () => command('agentTower.chat.newConversationFromPage', { where: 'tab' }) },
      { name: 'New Conversation in the Command Palette', where: 'tab', only: (A) => A.key !== 'claude', go: () => command('agentTower.chat.newConversation') },
      { name: "the agent's own New Conversation command", where: 'tab', go: (A) => command(A.own) },
      { name: "the chat sidebar's New Session", where: 'sidebar', only: (A) => A.sidebar, go: () => command('agentTower.chat.sidebarNewSession') },
    ];
    for (const A of AGENTS) {
      if (!kept[A.key]) continue;
      for (const E of ENTRIES) {
        if (E.only && !E.only(A)) continue;
        await h.show();
        if (!await pickAgent(A.label) || !await setGlass(true)) { check(false, `${A.label}: the hourglass is on before ${E.name}`); continue; }
        if (E.before) await E.before(A);
        const id = await started(() => E.go(A), E.where);
        await h.show();
        const g = await glass();
        const temp = id ? await until(() => isTemp(A.src, id), 8000) : null;
        const label = id && E.where === 'tab' ? await labelWhen(id, marked, 5000) : null;
        console.log(`  note  temp-mark: ${A.label}: ${E.name} with the hourglass on: ${JSON.stringify({ id, temporary: temp, label, glass: g })}`);
        check(!!id && temp === true && (E.where !== 'tab' || marked(label)) && !!g && g.pressed === 'false',
          `${A.label}: with the hourglass on, ${E.name} starts a temporary conversation with the hourglass in its title and turns the toggle off`, { id, temporary: temp, label, glass: g });
        if (id && E.where === 'tab') await h.close(id);
        if (id && E.where === 'sidebar') await call('await vscode.commands.executeCommand("agentTower.chat.closeSidebarConversation"); return true;').catch(() => {});
        if (g && g.pressed === 'true') await setGlass(false);
        await clearToasts();
      }
    }

    // renamed
    for (const A of AGENTS) {
      const id = kept[A.key];
      if (!id) continue;
      await front(id);
      const self = `${A.key} self title`;
      if (A.python && !python) {
        keptTitle[A.key] = ((await snap(id)) || {}).title || '';
        console.log(`  note  temp-mark: ${A.label}: this machine has no Python to run retitle.py with, so the conversation does not rename itself here; it keeps ${JSON.stringify(keptTitle[A.key])}`);
      } else {
        keptTitle[A.key] = self;
        const s = await sendWait(id, A.self(self), 40000);
        const l1 = await labelWhen(id, (l) => marked(l) && l.includes(self), 20000);
        console.log(`  note  temp-mark: ${A.label}: after renaming itself: ${JSON.stringify({ label: l1, title: s && s.title })}`);
        check(marked(l1) && l1.includes(self) && (await isTemp(A.src, id)) === true,
          `${A.label}: a temporary conversation that renames itself keeps the hourglass before its new title`, { label: l1, snap: await snap(id) });
      }
      const third = await fromBar(A.label);
      const answered = third.id ? await sendWait(third.id, A.quick) : null;
      if (!third.id || !answered) { check(false, `${A.label}: a third temporary conversation, the one a supervisor will rename, answers`, third); continue; }
      outside[A.key] = third.id;
      const other = `${A.key} renamed outside`;
      const r = await core('return a.rename({ sourceId: arg[0], sessionId: arg[1], title: arg[2], by: "supervisor" });', [A.src, third.id, other]).catch((e) => ({ error: String(e && e.message) }));
      const l2 = await labelWhen(third.id, (l) => marked(l) && l.includes(other), 15000);
      console.log(`  note  temp-mark: ${A.label}: after a supervisor's rename: ${JSON.stringify({ r, label: l2 })}`);
      check(!!r && r.outcome === 'done' && marked(l2) && l2.includes(other) && (await isTemp(A.src, third.id)) === true && (await listed(third.id)) === false,
        `${A.label}: renamed by a supervisor, a temporary conversation keeps the hourglass before the new title and stays out of the list`, { r, label: l2 });
    }
    await h.away();
    await shot('tm2-renamed-tabs', { features: ['temporary conversation'], part: '#workbench\\.parts\\.editor',
      expect: 'The editor area\'s tab bar holds six chat tabs whose titles start with an hourglass and a space: "claude self title", "codex self title", "opencode self title", "claude renamed outside", "codex renamed outside" and "opencode renamed outside", in some order (each may be cut short with an ellipsis; tabs that do not fit may be scrolled out of sight). The tab in front shows its chat page.' });

    // restored
    const ids = AGENTS.flatMap((A) => [kept[A.key], outside[A.key]].filter(Boolean).map((id) => [A, id]));
    if (ids.length) {
      /* Once the window opens again, the first tab is in front and the others are behind it with no page. */
      await front(ids[0][1]);
      await sleep(1500);
      /* The conversation host outlives VS Code: the window that opens again reaches the host that ran before. Read as
         the instance in the host's lock (src/agent-host/dirs.js) and whether the process holding it still runs: a host
         that ended leaves its lock behind until the next one takes it. */
      const hostNow = () => call(`const e = vscode.extensions.getExtension(${JSON.stringify(CORE_ID)}); const p = require("path");
        const D = require(p.join(e.extensionPath, "src", "agent-host", "dirs.js")); const d = D.dirs(D.home());
        let h = null; try { h = JSON.parse(require("fs").readFileSync(p.join(d.lock, "instance.json"), "utf8")); } catch (_) { return null; }
        let alive = false; try { process.kill(Number(h.pid), 0); alive = true; } catch (err) { alive = !!err && err.code === "EPERM"; }
        return { id: String(h.instanceId || ""), alive };`).catch(() => null);
      const hostBefore = await hostNow();
      /* On Windows the window's close() ends VS Code with taskkill /T, which follows the processes' parents and so ends
         the conversation host as well, which a user quitting VS Code does not: there VS Code quits as the user quits
         it, and close() only ends what is left. Elsewhere close() signals VS Code's own process group, which the host
         is not in. */
      if (process.platform === 'win32') {
        await call('setTimeout(() => vscode.commands.executeCommand("workbench.action.quit"), 200); return true;').catch(() => {});
        const quit = await until(() => (w.proc && (w.proc.exitCode !== null || w.proc.signalCode !== null)) || null, 30000, 200);
        console.log(`  note  temp-mark: VS Code ${quit ? 'quit' : 'had not quit 30 s after Quit'}`);
      }
      await w.close();
      w = await t.open();
      const openedAt = Date.now();
      ({ page, call, ext } = w);
      h = sessionList.create({ page, call, until, sleep });
      await page.bringToFront().catch(() => {});
      /* The window's chat tabs every half second for 10 seconds from when it answers: which ones VS Code brought back,
         which the record of its chat tabs opened again, and which is in front, so that a tab missing or out of place
         at the check below reads as one that never came or one read too early. Printed as they change. */
      const tabsNow = () => call('return vscode.window.tabGroups.all.flatMap((g) => g.tabs.filter((x) => x.input instanceof vscode.TabInputCustom)'
        + '.map((x) => ({ id: x.input.uri.path.split("/")[1], label: x.label, active: x.isActive, group: g.viewColumn })));').catch((e) => String((e && e.message) || e));
      const opened = Date.now();
      let was = '';
      for (let i = 0; i <= 20; i++) {
        const tabs = await tabsNow();
        const now = JSON.stringify(Array.isArray(tabs) ? tabs.map((x) => ({ ...x, kept: ids.some(([, id]) => id === x.id) })) : tabs);
        if (now !== was) console.log(`  note  temp-mark: the chat tabs ${Date.now() - opened} ms after the window opened again: ${now}`);
        was = now;
        if (i < 20) await sleep(500);
      }
      const hostAfter = await hostNow();
      check(!!hostBefore && !!hostBefore.id && !!hostAfter && hostAfter.id === hostBefore.id && hostAfter.alive,
        'once VS Code quits and opens again, the conversation host that ran before still runs and holds its lock', { before: hostBefore, after: hostAfter });
      /* VS Code may drop the tabs opened since it last saved the window's state; the record of the window's chat tabs
         opens them again behind the tab in front, those of every agent (chat/index.js tabRecord). Every tab is back:
         the one in front and the others behind it with no page. */
      await until(async () => ((await tabIds()).filter((x) => ids.some(([, id]) => id === x)).length >= ids.length ? true : null), 20000);
      await ext('return api.test.startTabs();').catch(() => null);
      const reopened = (await ext('return api.test.droppedTabs();').catch(() => null)) || [];
      console.log(`  note  temp-mark: the record of the window's chat tabs opened again: ${JSON.stringify(reopened.map((id) => { const x = ids.find(([, y]) => y === id); return x ? `${x[0].label} ${id}` : id; }))}`);
      const backs = [];
      for (const [A, id] of ids) {
        const back = (await tabIds()).includes(id);
        const l = back ? await labelWhen(id, marked, 20000) : null;
        const temp = back ? await until(() => isTemp(A.src, id), 10000) : null;
        console.log(`  note  temp-mark: ${A.label}: its tab after VS Code opened again: ${JSON.stringify({ id, back, label: l, temporary: temp, reopened: reopened.includes(id) })}`);
        backs.push({ agent: A.label, id, back, label: l, temporary: temp === true });
      }
      const frontNow = await h.frontId().catch(() => '');
      const behind = backs.filter((b) => b.back && b.id !== frontNow);
      check(backs.every((b) => b.back && marked(b.label) && b.temporary) && backs.some((b) => b.id === frontNow) && behind.length >= 2,
        'after VS Code quits and opens again, the tab of every temporary conversation of each agent is back, titled with the hourglass and still temporary: the one in front and the ones behind it with no page',
        { backs, front: frontNow, reopened });
      check((await h.show()) && !(await h.rows().catch(() => [])).some((r) => ids.some(([, id]) => r.id === id)), 'and the list still leaves out every temporary conversation kept for the restart');
      await h.away();
      await shot('tm3-restored-tabs', { features: ['temporary conversation'], part: '#workbench\\.parts\\.editor',
        expect: 'The editor area\'s tab bar after VS Code opened the folder again: "claude self title" in front and, behind it, the chat tabs "codex self title", "opencode self title", "claude renamed outside", "codex renamed outside" and "opencode renamed outside", every title starting with an hourglass and a space (each perhaps cut short with an ellipsis; tabs that do not fit may be scrolled out of sight). No chat tab without the hourglass. The ones behind the tab in front have not been clicked since.' });

      /* Back in their tabs they are open: no countdown starts, also once the minute after the start in which the list
         waits for restored tabs is over (src/session-list.js TEMP_SETTLE_MS). The store under the shared folder keeps
         each one's closing and due times. */
      const shared = await call(`const e = vscode.extensions.getExtension(${JSON.stringify(CORE_ID)}); return require(require("path").join(e.extensionPath, "src", "files.js")).sharedHome();`).catch(() => '');
      const storeDir = shared ? path.join(shared, 'session-list') : '';
      const tempRecord = (id) => {
        try {
          for (const n of fs.readdirSync(storeDir).filter((x) => x.endsWith('.json'))) {
            const d = JSON.parse(fs.readFileSync(path.join(storeDir, n), 'utf8'));
            for (const [k, r] of Object.entries((d && d.s) || {})) if (k.includes(id) && r && Array.isArray(r.t)) return r.t[0];
          }
        } catch (_) { /* not written yet */ }
        return undefined;
      };
      const closedToasts = () => page.$$eval('.notifications-toasts .notification-toast', (els) => els.filter((e) => e.offsetParent)
        .map((e) => e.textContent.trim()).filter((x) => /Temporary conversation .* was closed/.test(x))).catch(() => []);
      const countdownLines = async () => ((await h.show()) ? (await h.notice().catch(() => [])).filter((n) => n.text.includes('will be deleted in')).map((n) => n.text) : []);
      await sleep(Math.max(0, openedAt + 75000 - Date.now()));
      const held = [];
      for (const [A, id] of ids) held.push({ agent: A.label, id, rec: tempRecord(id), temporary: (await isTemp(A.src, id)) === true });
      const linesOpen = await countdownLines();
      const toastsOpen = await closedToasts();
      await h.away();
      console.log(`  note  temp-mark: 75 s after VS Code opened again: ${JSON.stringify({ held, lines: linesOpen, toasts: toastsOpen })}`);
      check(held.every((x) => !!x.rec && x.rec.closedAt === 0 && x.rec.deleteAt === 0 && x.temporary) && !linesOpen.length && !toastsOpen.length,
        'more than a minute after VS Code opened again, no countdown has started for any of them, whatever its agent: back in its tab, each is open and still temporary, with no countdown line and no notification',
        { held, lines: linesOpen, toasts: toastsOpen, store: storeDir });

      /* Closing those tabs starts each one's countdown, as closing any temporary conversation's tab does. */
      for (const [, id] of ids) await h.close(id);
      const recs = await until(() => { const r = ids.map(([, id]) => tempRecord(id)); return r.every((x) => x && x.closedAt > 0) ? r : null; }, 15000, 300)
        || ids.map(([, id]) => tempRecord(id));
      const titles = ids.map(([A, id]) => (id === kept[A.key] ? keptTitle[A.key] || `${A.key} self title` : `${A.key} renamed outside`));
      const linesClosed = (await until(async () => { const l = await countdownLines(); return titles.every((x) => l.some((y) => y.includes(`"${x}"`))) ? l : null; }, 15000, 300)) || await countdownLines();
      await h.away();
      console.log(`  note  temp-mark: once their tabs are closed: ${JSON.stringify({ recs, lines: linesClosed })}`);
      check(recs.every((r) => !!r && r.closedAt > 0 && r.deleteAt - r.closedAt === 10 * 60e3)
        && titles.every((x) => linesClosed.some((y) => y.includes(`"${x}"`) && /will be deleted in 10 minutes\./.test(y))),
        'closing each of those tabs starts its countdown of 10 minutes, for every agent: its due time in the store and its line at the top of the Conversations list',
        { recs, lines: linesClosed, titles });
    }
  } catch (e) {
    check(false, `the temp-mark step ran to its end: ${String((e && e.stack) || e).slice(0, 600)}`);
  } finally {
    if (w) await w.close().catch(() => {});
  }
}

module.exports = { run };
