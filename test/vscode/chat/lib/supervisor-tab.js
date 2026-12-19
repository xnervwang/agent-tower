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

/* t: { page, call, check, shot, until, sleep, frameWith, openWindow, root, chatHome } */
async function run(t) {
  const { page, call, check, shot, until, sleep, frameWith, openWindow, root, chatHome } = t;
  /* How many times Agent Tower's log of this run's windows says it brought the window on `folder` to the front. */
  const frontCount = (folder) => {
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
          for (const l of text.split('\n')) if (l.includes('open: bringing this window to the front: ') && l.includes(folder)) n++;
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
  let b = null, OC = 'opencode';
  try {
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
  } finally {
    if (b) await b.close().catch(() => {});
    await page.bringToFront().catch(() => {});
  }
}

module.exports = { run };
