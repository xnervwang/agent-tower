// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Step supervisor-tab of test/vscode/chat/run.js: where a conversation a supervisor resumes opens, across two windows of
 * the same VS Code, on the fake backend with the conversation host off. The step calls Agent Tower's
 * resumeConversation() with `open` and `by`, as src/supervisors/window.js does for steward-relay.py --resume with
 * --tab, --show or neither (src/supervisors/relay.js openOf).
 *
 *   A   the run's window, on its folder: the one the user is in, with the system's focus
 *   B   a second window on another folder, where conversation "Tab target" (X) was started; another conversation,
 *       "Front page" (Y), is the tab in front there
 *
 * From A, with X in no tab:
 *   tab    X's tab opens in B behind Y, which stays in front, and B does not take the focus; A keeps it and shows a
 *          notification naming X, the supervisor and B, with a Show button; X answers the message. Show brings X's tab
 *          to the front in B and B to the front.
 *   show   X's tab opens in front in B and B comes to the front.
 *   none   X answers the message with no tab in either window; Y stays in front in B, A keeps the focus, and no
 *          notification comes.
 *
 * Then the same three ways for a Codex conversation of B, "Codex target" (Z), on the stand-in app-server
 * (test/fake-codex-app-server.js with test/fake-codex/supervisor-tab.js, which keeps its threads in a file that the
 * app-server of each window reads, so that B's session list lists Z once its tab is closed). Each message is signed with
 * a supervisor's first line, as src/supervisors/relay.js signs the text of a resume:
 *   tab    as above; Show brings Z's tab to the front and its page is Z's: the supervisor's message once, drawn as the
 *          supervisor's with "Sent by Lead" under it, and its reply once.
 *   show   as above, and Z answers the message.
 *   none   as above, and B has Z open with no page. Opened afterwards from B's session list, its page is Z's, with each
 *          of the supervisor's messages and its reply once.
 *
 * Where both windows say they have the focus (vscode.window.state.focused), as on the Linux test machines, whose X
 * server runs no window manager, which window has it cannot be told: the step notes it and leaves out the checks of
 * the focus, and takes the notification from whichever window shows it, and for "to the front" checks instead that B's
 * Agent Tower ran the command line that brings a window to the front (src/window-open.js bringToFront), as its log says.
 * Windows and macOS runs check the focus.
 */
const fs = require('fs');
const path = require('path');
const { CHAT } = require('./window');

const CORE = 'const e = vscode.extensions.getExtension("xnervwang.agent-tower"); const ap = (e.isActive ? e.exports : await e.activate()).agentTower;';
const SCHEME = 'agenttowerchat-session:/';
const ROOT = path.join(__dirname, '..', '..', '..', '..');
const FAKE_CODEX = path.join(ROOT, 'test', 'fake-codex-app-server.js');
const CODEX_EXTRA = path.join(ROOT, 'test', 'fake-codex', 'supervisor-tab.js');
const supervisorLine = require(path.join(ROOT, 'src', 'supervisor-line.js'));
/* The supervisor that signs the Codex conversation's messages: a key no window has, so that the page names it by the
   title its line gives. */
const LEAD_KEY = 'opencode:ses_supervisortablead';
const EDITOR = '#workbench\\.parts\\.editor';
const CODEX_INPUT = 'body[data-agent="Codex"] #input';

/* t: { page, call, check, shot, until, sleep, frameWith, openWindow, root, chatHome } */
async function run(t) {
  const { page, call, check, shot, until, sleep, frameWith, openWindow, root, chatHome } = t;
  /* How many times Agent Tower's log of this run's windows says it brought the window on `folder` to the front. The log
     names the folder as VS Code gives it, whose drive letter on Windows is in lower case ("c:\..."), while `folder` is
     Node's ("C:\..."): there the case of the letters does not count. */
  const frontCount = (folder) => {
    const win = process.platform === 'win32';
    const want = win ? String(folder).toLowerCase() : String(folder);
    let n = 0;
    const walk = (d, depth) => {
      let names = [];
      try { names = fs.readdirSync(d, { withFileTypes: true }); } catch (_) { return; }
      for (const e of names) {
        const p = path.join(d, e.name);
        if (e.isDirectory() && depth < 6) walk(p, depth + 1);
        else if (/Agent Tower\.log$/.test(e.name)) {
          let text = '';
          try { text = fs.readFileSync(p, 'utf8'); } catch (_) { continue; }
          for (const l of text.split('\n')) if (l.includes('open: bringing this window to the front: ') && (win ? l.toLowerCase() : l).includes(want)) n++;
        }
      }
    };
    if (t.user) walk(path.join(t.user, 'logs'), 0);
    return n;
  };
  /* Window B came to the front: by its focus where the system tells it, else by its log. */
  const cameUp = (tells, before) => until(async () => (tells ? (await focused(b)) === true : frontCount(b.folder) > before) || null, 20000, 250);
  const name = 'supervisor-tab';
  if (typeof openWindow !== 'function') { check(false, `${name}: this run can open a second window`); return; }
  const ext = (w, body, arg, ms) => w.call(`${CHAT} ${body}`, arg, ms);
  const a = { page, call };
  /* The tab in front of the active group, by its conversation for a chat tab, else by its label. */
  const front = (w) => w.call('const t = vscode.window.tabGroups.activeTabGroup.activeTab; return t ? (t.input instanceof vscode.TabInputCustom ? t.input.uri.path.split("/")[1] : t.label) : "";').catch(() => '');
  const chatTabs = (w) => w.call('return vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom).map((x) => ({ id: x.input.uri.path.split("/")[1], active: x.isActive }));').catch(() => []);
  const tabOf = async (w, id) => ((await chatTabs(w)) || []).find((x) => x.id === id) || null;
  const focused = (w) => w.call('return vscode.window.state.focused === true;').catch(() => null);
  const closeTab = (w, id) => w.call('await vscode.window.tabGroups.close(vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom && x.input.uri.path.split("/")[1] === arg)); return true;', id).catch(() => false);
  const toasts = (w) => w.page.evaluate(() => [...document.querySelectorAll('.notifications-toasts .notification-toast')].map((d) => ({
    text: d.innerText.replace(/\s+/g, ' ').trim(), buttons: [...d.querySelectorAll('.monaco-button')].map((x) => x.innerText.trim()).filter(Boolean) }))).catch(() => []);
  const clearToasts = (w) => w.call('await vscode.commands.executeCommand("notifications.clearAll"); return true;').catch(() => false);
  /* The words of the replies the fake backend recorded for conversation `id` after its message `words`. */
  const replyTo = (id, words) => {
    let evs = [];
    try { evs = (((JSON.parse(fs.readFileSync(path.join(chatHome, 'fake-backend.json'), 'utf8')).sessions || {})[id] || {}).events) || []; } catch (_) { evs = []; }
    let at = -1;
    evs.forEach((e, i) => { if (e && e.type === 'userMessage' && String(e.text).endsWith(words)) at = i; });
    return at < 0 ? null : evs.slice(at + 1).filter((e) => e && e.type === 'text').map((e) => e.delta).join('');
  };
  /* Puts window A in front of the desktop and waits for VS Code to say so. */
  const aInFront = async () => {
    await page.bringToFront().catch(() => {});
    return until(async () => ((await focused(a)) === true && (await focused(b)) === false) || null, 15000, 250);
  };
  const resume = (id, words, open) => call(`${CORE} return ap.resumeConversation({ sourceId: arg.source, sessionId: arg.id, text: arg.words, title: "Tab target", open: arg.open, by: "Lead" });`,
    { source: OC, id, words, open }, 180000).catch((e) => ({ outcome: 'threw', reason: String(e) }));

  const folderB = fs.mkdtempSync(path.join(root, 'suptab-b-'));
  /* Codex's channel, for window B as it opens: the stand-in, its threads in `codexState`, its requests in `codexLog`. */
  const { setting } = require('./window').helpers(call);
  const codexDir = fs.mkdtempSync(path.join(root, 'suptab-codex-'));
  const codexHome = path.join(codexDir, 'home');
  fs.mkdirSync(codexHome, { recursive: true });
  const codexState = path.join(codexDir, 'threads.json');
  const codexLog = path.join(codexDir, 'requests.jsonl');
  const wasChannels = await call('const i = vscode.workspace.getConfiguration("agentTower.chat.codex").inspect("channels"); return i && i.globalValue !== undefined ? i.globalValue : null;').catch(() => null);
  let b = null, OC = 'opencode';
  try {
    await setting('agentTower.chat.codex.channels', [{ name: 'Codex stand-in', program: process.execPath, args: [FAKE_CODEX],
      env: { CODEX_HOME: codexHome, FAKE_CODEX_EXTRA: CODEX_EXTRA, FAKE_CONV_STATE: codexState, FAKE_CODEX_LOG: codexLog } }]);
    b = await openWindow({ name: 'suptab-b', folder: folderB });
    const up = await until(() => ext(b, 'return !!(api && api.test);').catch(() => false), 60000);
    if (!check(!!up, `${name}: window B opens on another folder`, up)) return;
    OC = (await ext(b, 'return api.test.source.id;')) || 'opencode';
    const nameB = await b.call('return vscode.workspace.name || "";').catch(() => '');
    /* A conversation of B with a turn of its own, under `title`. */
    const fresh = async (title) => {
      const known = (await chatTabs(b)).map((x) => x.id);
      await b.call('await vscode.commands.executeCommand("notifications.clearAll"); return vscode.commands.executeCommand("agentTower.chat.newConversation");').catch(() => {});
      const id = await until(async () => { const x = await front(b); return x && !known.includes(x) ? x : null; }, 20000) || '';
      const f = id ? await frameWith(b.page, '#input', 30000, id) : null;
      if (!f) return { id };
      await f.fill('#input', 'Reply with only the word ready.');
      await f.press('#input', 'Enter');
      await until(() => f.evaluate(() => (document.body.dataset.status === 'idle' && [...document.querySelectorAll('#log .msg.reply')].some((r) => /ready/.test(r.textContent))) || null), 30000);
      await ext(b, 'return api.test.rename(arg.id, arg.title);', { id, title });
      return { id, f };
    };
    const x = await fresh('Tab target');
    const y = await fresh('Front page');
    if (!check(!!x.f && !!y.f, `${name}: two conversations answer in window B, Tab target and Front page`, { x: x.id, y: y.id })) return;
    const X = x.id, Y = y.id;
    await closeTab(b, X);
    const ready = await until(async () => (!(await tabOf(b, X)) && (await front(b)) === Y) || null, 15000);
    check(!!ready, `${name}: with Tab target's tab closed, Front page is the tab in front in window B`, await chatTabs(b));
    /* B's session list has Tab target, so that B is the window that opens it for A. */
    await sleep(3000);

    // tab: behind Front page in B, the user told in A.
    await clearToasts(a);
    const inFront = await aInFront();
    /* Whether this system tells the windows' focus apart (see above). */
    const tells = !!inFront;
    if (!tells) console.log(`  note  ${name}: both windows say they have the focus here (${JSON.stringify({ a: await focused(a), b: await focused(b) })}), so the checks of which one has it are left out`);
    const r1 = await resume(X, 'Reply with only the word behind.', 'tab');
    const opened = await until(() => tabOf(b, X), 20000);
    const toldIn = async (w) => (await toasts(w)).find((n) => /opened "Tab target" in a background tab/.test(n.text)) || null;
    let toldBy = null;
    const told = await until(async () => { const x = await toldIn(a); if (x) { toldBy = a; return x; } if (!tells) { const y = await toldIn(b); if (y) { toldBy = b; return y; } } return null; }, 15000);
    const replied = await until(() => (/behind/.test(replyTo(X, 'Reply with only the word behind.') || '') ? true : null), 30000);
    const after = { frontB: await front(b), tab: await tabOf(b, X), focusA: await focused(a), focusB: await focused(b) };
    console.log(`  note  ${name}: tab: ${JSON.stringify({ r1, after, told })}`);
    check(!!r1 && r1.outcome === 'submitted' && r1.opened === true && !!opened && after.tab && !after.tab.active && after.frontB === Y && !!replied,
      `${name}: --tab opens Tab target's tab in window B behind Front page, which stays the tab in front there, and Tab target answers the message`, { r1, after, replied });
    if (tells) {
      check(after.focusA === true && after.focusB === false, `${name}: window B does not take the focus, and window A keeps it`, after);
      check(!!told && toldBy === a && told.buttons.includes('Show') && /The supervisor "Lead"/.test(told.text) && (!nameB || told.text.includes(`"${nameB}"`)),
        `${name}: window A, the one with the focus, says the supervisor Lead opened Tab target in a background tab in window B, with a Show button`, { told, nameB, all: await toasts(a) });
    } else {
      check(!!told && told.buttons.includes('Show') && /The supervisor "Lead"/.test(told.text),
        `${name}: a window with the focus says the supervisor Lead opened Tab target in a background tab, with a Show button`, { told, inA: await toasts(a), inB: await toasts(b) });
    }
    const where = toldBy === b ? 'Window B of the run (which said it had the focus too), its tab in front "Front page"' : 'Window A of the run, as it was';
    await (toldBy || a).page.mouse.move(2, 300).catch(() => {});
    await shot('st1-tab-notice', { features: ['supervisor tabs'], on: (toldBy || a).page,
      expect: `${where}, with a notification at its bottom right: "The supervisor "Lead" opened "Tab target" in a background tab${toldBy === b ? '' : ' in the VS Code window "<window B\'s folder>"'}." with a Show button. No error.` });
    const before1 = frontCount(b.folder);
    if (told) await toldBy.page.locator('.notifications-toasts .notification-toast', { hasText: 'opened "Tab target"' }).locator('.monaco-button', { hasText: /^Show$/ }).first().click().catch(() => {});
    const shown = told ? await until(async () => ((await front(b)) === X) || null, 20000, 250) : null;
    /* From B's own notification Show only reveals the tab, as the window is the one the user is in. */
    const up1 = shown && toldBy !== b ? await cameUp(tells, before1) : shown;
    check(!!shown && !!up1, `${name}: Show brings Tab target's tab to the front in window B${toldBy === b ? '' : ', and window B to the front'}`, { frontB: await front(b), focusB: await focused(b), focusA: await focused(a), toldBy: toldBy === b ? 'B' : 'A' });

    // show: in front in B, and B to the front.
    await closeTab(b, X);
    await until(async () => (!(await tabOf(b, X)) || null), 15000);
    await clearToasts(a);
    await aInFront();
    const before2 = frontCount(b.folder);
    const r2 = await resume(X, 'Reply with only the word shown.', 'show');
    const there = await until(async () => ((await front(b)) === X) || null, 25000, 250);
    const up2 = there ? await cameUp(tells, before2) : null;
    const r2told = (await toasts(a)).filter((n) => /background tab/.test(n.text));
    check(!!r2 && r2.outcome === 'submitted' && !!there && !!up2 && !r2told.length,
      `${name}: --show opens Tab target's tab in front in window B and brings window B to the front, with no notification`, { r2, frontB: await front(b), focusB: await focused(b), fronted: frontCount(b.folder) - before2, r2told });
    await until(() => (/shown/.test(replyTo(X, 'Reply with only the word shown.') || '') ? true : null), 30000);

    // none: no tab anywhere.
    await closeTab(b, X);
    await until(async () => (!(await tabOf(b, X)) || null), 15000);
    await ext(b, 'return true;');
    await b.call('const t = vscode.window.tabGroups.all.flatMap((g) => g.tabs).find((x) => x.input instanceof vscode.TabInputCustom && x.input.uri.path.split("/")[1] === arg); if (t) await vscode.commands.executeCommand("vscode.openWith", t.input.uri, t.input.viewType, { viewColumn: t.group.viewColumn }); return true;', Y).catch(() => {});
    await clearToasts(a);
    await aInFront();
    const r3 = await resume(X, 'Reply with only the word quiet.', 'none');
    const quiet = await until(() => (/quiet/.test(replyTo(X, 'Reply with only the word quiet.') || '') ? true : null), 30000);
    await sleep(3000);
    const none = { frontB: await front(b), tabB: await tabOf(b, X), tabA: await tabOf(a, X), focusA: await focused(a), told: (await toasts(a)).filter((n) => /Tab target/.test(n.text)) };
    none.toldB = (await toasts(b)).filter((n) => /background tab/.test(n.text));
    check(!!r3 && r3.outcome === 'submitted' && !!quiet && !none.tabB && !none.tabA && none.frontB === Y && (!tells || none.focusA === true) && !none.told.length && !none.toldB.length,
      `${name}: with neither, Tab target answers the message with no tab in either window, Front page stays in front in window B, window A keeps the focus, and nothing is said`, { r3, quiet, none });

    // Codex: conversation "Codex target" (Z) of window B, on the stand-in app-server, the same three ways.
    const tag = `${name}: Codex`;
    const snapB = (id) => ext(b, 'return api.test.snapshot(arg);', id).catch(() => null);
    const kept = () => { try { return JSON.parse(fs.readFileSync(codexState, 'utf8')); } catch (_) { return {}; } };
    const itemText = (i) => (i && i.type === 'userMessage' ? ((i.content || []).find((c) => c && c.type === 'text') || {}).text || '' : (i && i.text) || '');
    /* The reply the stand-in recorded for conversation `id` to its message that ends in `words`, or null. */
    const codexReply = (id, words) => {
      const turn = (((kept()[id] || {}).turns) || []).find((x) => (x.items || []).some((i) => i.type === 'userMessage' && itemText(i).endsWith(words)));
      const reply = turn && (turn.items || []).find((i) => i.type === 'agentMessage');
      return reply ? reply.text : null;
    };
    /* How many times an app-server of the run was asked to resume thread `id`. */
    const resumesOf = (id) => {
      let n = 0;
      let text = '';
      try { text = fs.readFileSync(codexLog, 'utf8'); } catch (_) { return 0; }
      for (const l of text.split('\n')) { try { const m = JSON.parse(l); if (m && m.method === 'thread/resume' && m.params && m.params.threadId === id) n++; } catch (_) { /* a line being written */ } }
      return n;
    };
    const signed = (words) => `${supervisorLine.firstLine({ title: 'Lead', key: LEAD_KEY })}\n${words}`;
    const resumeCodex = (id, words, open) => call(`${CORE} return ap.resumeConversation({ sourceId: "codex", sessionId: arg.id, text: arg.text, title: "Codex target", open: arg.open, by: "Lead" });`,
      { id, text: signed(words), open }, 180000).catch((e) => ({ outcome: 'threw', reason: String(e) }));
    /* On Z's page: how many times the supervisor's message `words` is there, whether the first is drawn as the
       supervisor's and what is said under it, and how many replies hold those words. */
    const drawnOn = (f, words) => f.evaluate((words) => {
      const norm = (s) => String(s || '').replace(/\s+/g, ' ').trim();
      const ms = [...document.querySelectorAll('#log .msg.user:not(.queued-msg)')].filter((x) => ((x.querySelector('.bubble') || {}).textContent || '') === words);
      const by = ms[0] ? ms[0].querySelector('.relay-by') : null;
      return { id: document.body.dataset.conversation || '', messages: ms.length, relayed: !!ms[0] && ms[0].classList.contains('supervisor'), by: by ? norm(by.textContent) : '',
        replies: [...document.querySelectorAll('#log .msg.reply')].filter((r) => norm(r.textContent).includes(words)).length };
    }, words).catch(() => null);
    const once = (d) => !!d && d.messages === 1 && d.relayed && d.by === 'Sent by Lead' && d.replies === 1;
    const closeTabs = (w, ids) => w.call('await vscode.window.tabGroups.close(vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom && arg.includes(x.input.uri.path.split("/")[1]))); return true;', ids).catch(() => false);
    const yFront = async () => {
      await b.call('const t = vscode.window.tabGroups.all.flatMap((g) => g.tabs).find((x) => x.input instanceof vscode.TabInputCustom && x.input.uri.path.split("/")[1] === arg); if (t) await vscode.commands.executeCommand("vscode.openWith", t.input.uri, t.input.viewType, { viewColumn: t.group.viewColumn }); return true;', Y).catch(() => {});
      return until(async () => ((await front(b)) === Y) || null, 10000);
    };
    /* Closes Z's tab in B and waits until B has let Z go, as the conversation host is off. */
    const letGo = async (id) => { await closeTab(b, id); return until(async () => (!(await tabOf(b, id)) && !(await snapB(id))) || null, 20000); };
    /* Window A in front where the system tells the windows apart; elsewhere aInFront() would only wait out its time. */
    const toA = async () => { if (tells) await aInFront(); else await page.bringToFront().catch(() => {}); };
    const clearBoth = async () => { await clearToasts(a); await clearToasts(b); };

    const knownB = (await chatTabs(b)).map((x) => x.id);
    await b.call('await vscode.commands.executeCommand("notifications.clearAll"); return vscode.commands.executeCommand("agentTower.chat.newCodexConversation");').catch(() => {});
    const standby = await until(async () => { const x = await front(b); return x && !knownB.includes(x) ? x : null; }, 20000) || '';
    const cf = standby ? await frameWith(b.page, CODEX_INPUT, 30000, standby) : null;
    if (cf) { await cf.fill('#input', 'Reply with only the word ready.'); await cf.press('#input', 'Enter'); }
    /* The message starts a conversation, which takes over the page it was typed on (lib/cx-firstsend.js). */
    const Z = cf ? await until(async () => { const x = await cf.evaluate(() => document.body.dataset.conversation || '').catch(() => ''); return x && x !== standby ? x : null; }, 30000) || '' : '';
    const zReady = Z ? await until(async () => { const s = await snapB(Z); return codexReply(Z, 'Reply with only the word ready.') && s && s.activity !== 'working' ? s : null; }, 40000) : null;
    if (!check(!!Z && !!zReady, `${tag}: a Codex conversation started in window B answers its first message`, { standby, Z, zReady })) return;
    await ext(b, 'return api.test.rename(arg.id, arg.title);', { id: Z, title: 'Codex target' }).catch(() => {});
    const zNamed = await until(() => (((kept()[Z] || {}).name) === 'Codex target' ? true : null), 15000);
    await closeTabs(b, [standby, Z]);
    const zGone = await until(async () => (!(await tabOf(b, standby)) && !(await tabOf(b, Z)) && !(await snapB(Z))) || null, 20000);
    const yBack = await yFront();
    const listB = require('./session-list').create({ page: b.page, call: b.call, until, sleep });
    await listB.show().catch(() => null);
    const ROW = `.sl-row[data-key='${JSON.stringify(['codex', Z])}']`;
    const zListed = listB.sl ? await until(() => listB.sl.evaluate((sel) => !!document.querySelector(sel) || null, ROW).catch(() => null), 60000) : null;
    if (!check(!!zNamed && !!zGone && !!yBack && !!zListed,
      `${tag}: renamed Codex target and its tab closed, window B lets it go, lists it in its session list, and Front page is the tab in front there`,
      { zNamed, zGone, yBack, zListed, front: await front(b) })) return;

    // tab: behind Front page in B, the user told.
    await clearBoth();
    await toA();
    const c1 = await resumeCodex(Z, 'Reply with only the word behind.', 'tab');
    const c1Opened = await until(() => tabOf(b, Z), 20000);
    const c1In = async (w) => (await toasts(w)).find((n) => /opened "Codex target" in a background tab/.test(n.text)) || null;
    let c1By = null;
    const c1Told = await until(async () => { const x = await c1In(a); if (x) { c1By = a; return x; } if (!tells) { const y = await c1In(b); if (y) { c1By = b; return y; } } return null; }, 15000);
    const c1Replied = await until(() => (/behind/.test(codexReply(Z, 'Reply with only the word behind.') || '') ? true : null), 30000);
    const c1After = { frontB: await front(b), tab: await tabOf(b, Z), focusA: await focused(a), focusB: await focused(b) };
    console.log(`  note  ${tag}: tab: ${JSON.stringify({ c1, c1After, c1Told })}`);
    check(!!c1 && c1.outcome === 'submitted' && c1.opened === true && !!c1Opened && c1After.tab && !c1After.tab.active && c1After.frontB === Y && !!c1Replied,
      `${tag}: --tab opens Codex target's tab in window B behind Front page, which stays the tab in front there, and Codex target answers the message`, { c1, c1After, c1Replied, reply: codexReply(Z, 'Reply with only the word behind.') });
    if (tells) {
      check(c1After.focusA === true && c1After.focusB === false, `${tag}: window B does not take the focus, and window A keeps it`, c1After);
      check(!!c1Told && c1By === a && c1Told.buttons.includes('Show') && /The supervisor "Lead"/.test(c1Told.text) && (!nameB || c1Told.text.includes(`"${nameB}"`)),
        `${tag}: window A, the one with the focus, says the supervisor Lead opened Codex target in a background tab in window B, with a Show button`, { c1Told, nameB, all: await toasts(a) });
    } else {
      check(!!c1Told && c1Told.buttons.includes('Show') && /The supervisor "Lead"/.test(c1Told.text),
        `${tag}: a window with the focus says the supervisor Lead opened Codex target in a background tab, with a Show button`, { c1Told, inA: await toasts(a), inB: await toasts(b) });
    }
    const c1Before = frontCount(b.folder);
    if (c1Told) await c1By.page.locator('.notifications-toasts .notification-toast', { hasText: 'opened "Codex target"' }).locator('.monaco-button', { hasText: /^Show$/ }).first().click().catch(() => {});
    const c1Shown = c1Told ? await until(async () => ((await front(b)) === Z) || null, 20000, 250) : null;
    const c1Up = c1Shown && c1By !== b ? await cameUp(tells, c1Before) : c1Shown;
    check(!!c1Shown && !!c1Up, `${tag}: Show brings Codex target's tab to the front in window B${c1By === b ? '' : ', and window B to the front'}`, { frontB: await front(b), focusB: await focused(b), toldBy: c1By === b ? 'B' : 'A' });
    const c1Page = c1Shown ? await frameWith(b.page, CODEX_INPUT, 30000, Z) : null;
    const c1Drawn = c1Page ? await until(async () => { const d = await drawnOn(c1Page, 'Reply with only the word behind.'); return d && d.messages && d.replies ? d : null; }, 20000) : null;
    check(once(c1Drawn) && c1Drawn.id === Z,
      `${tag}: its page is Codex target's: the supervisor's message once, drawn as the supervisor's with "Sent by Lead" under it, and its reply once`, c1Drawn || (c1Page ? await drawnOn(c1Page, 'Reply with only the word behind.') : null));
    await b.page.mouse.move(2, 450).catch(() => {});
    await shot('st2-codex-shown', { features: ['supervisor tabs'], on: b.page, part: EDITOR,
      expect: 'Window B\'s "Codex target" Codex chat tab, brought to the front by the notification\'s Show button. Its first message "Reply with only the word ready." with the stand-in\'s reply under it, then "Reply with only the word behind." in a box like the user\'s own but with a purple bar down its left edge and small grey "Sent by Lead" under it, then the reply "Done: Sent by the supervisor ..." that ends in the same words. The message box empty and ready. No error.' });

    // show: in front in B, and B to the front.
    const c2Free = await letGo(Z);
    await clearBoth();
    await toA();
    const c2Before = frontCount(b.folder);
    const c2 = await resumeCodex(Z, 'Reply with only the word shown.', 'show');
    const c2There = await until(async () => ((await front(b)) === Z) || null, 25000, 250);
    const c2Up = c2There ? await cameUp(tells, c2Before) : null;
    const c2Replied = await until(() => (/shown/.test(codexReply(Z, 'Reply with only the word shown.') || '') ? true : null), 30000);
    const c2Told = [...(await toasts(a)), ...(await toasts(b))].filter((n) => /background tab/.test(n.text));
    check(!!c2Free && !!c2 && c2.outcome === 'submitted' && !!c2There && !!c2Up && !!c2Replied && !c2Told.length,
      `${tag}: --show opens Codex target's tab in front in window B and brings window B to the front, with no notification, and Codex target answers the message`,
      { c2Free, c2, frontB: await front(b), focusB: await focused(b), fronted: frontCount(b.folder) - c2Before, c2Replied, c2Told });

    // none: no tab anywhere; then opened from B's session list.
    const c3Free = await letGo(Z);
    const c3Y = await yFront();
    await clearBoth();
    await toA();
    const resumesBefore = resumesOf(Z);
    const c3 = await resumeCodex(Z, 'Reply with only the word quiet.', 'none');
    const c3Replied = await until(() => (/quiet/.test(codexReply(Z, 'Reply with only the word quiet.') || '') ? true : null), 30000);
    /* A tab the resume would open comes with its message; this waits as long again for one. */
    const c3Tab = await until(async () => (await tabOf(b, Z)) || (await tabOf(a, Z)) || null, 5000);
    const c3After = { frontB: await front(b), tabB: await tabOf(b, Z), tabA: await tabOf(a, Z), focusA: await focused(a), open: await snapB(Z),
      told: [...(await toasts(a)), ...(await toasts(b))].filter((n) => /Codex target|background tab/.test(n.text)) };
    check(!!c3Free && !!c3Y && !!c3 && c3.outcome === 'submitted' && !!c3Replied && !c3Tab && !c3After.tabB && !c3After.tabA && c3After.frontB === Y && (!tells || c3After.focusA === true) && !c3After.told.length,
      `${tag}: with neither, Codex target answers the message with no tab in either window, Front page stays in front in window B, window A keeps the focus, and nothing is said`,
      { c3Free, c3Y, c3, c3Replied, c3Tab, c3After: Object.assign({}, c3After, { open: !!c3After.open }) });
    check(!!c3After.open, `${tag}: window B has Codex target open with no page`, c3After.open);
    await listB.show().catch(() => null);
    const zRow = listB.sl ? listB.sl.locator(`${ROW}:visible`).first() : null;
    const clicked = zRow ? await zRow.click({ timeout: 10000 }).then(() => true, () => false) : false;
    const c4Back = clicked ? await until(async () => ((await front(b)) === Z) || null, 20000, 250) : null;
    const c4Page = c4Back ? await frameWith(b.page, CODEX_INPUT, 30000, Z) : null;
    const WORDS = ['Reply with only the word behind.', 'Reply with only the word shown.', 'Reply with only the word quiet.'];
    const c4Drawn = c4Page ? await until(async () => { const d = await drawnOn(c4Page, WORDS[2]); return d && d.messages && d.replies ? d : null; }, 20000) : null;
    const c4All = c4Page ? await Promise.all(WORDS.map((w) => drawnOn(c4Page, w))) : [];
    console.log(`  note  ${tag}: none: thread/resume asked ${resumesBefore} times before the resume, ${resumesOf(Z)} after the page opened from the session list`);
    check(clicked && !!c4Back && c4All.length === WORDS.length && c4All.every((d) => once(d) && d.id === Z),
      `${tag}: opened afterwards from window B's session list, its page is Codex target's, with each of the supervisor's three messages once, drawn as the supervisor's with "Sent by Lead" under it, and each reply once`,
      { clicked, c4Back, c4Drawn, c4All });
  } finally {
    if (b) await b.close().catch(() => {});
    await page.bringToFront().catch(() => {});
    await setting('agentTower.chat.codex.channels', wasChannels).catch(() => {});
    /* The stand-in's threads and requests, with VS Code's logs that the run keeps. */
    if (t.user) { try { fs.cpSync(codexDir, path.join(t.user, 'logs', 'supervisor-tab-codex'), { recursive: true }); } catch (_) { /* nothing written */ } }
  }
}

module.exports = { run };
