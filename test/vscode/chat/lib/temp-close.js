// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A temporary conversation once its tab closes, in a window of its own with agentTower.chat.runInBackground on (the
 * conversations run in the conversation host, as by default), for Claude Code (the stand-in claude program), Codex (the
 * stand-in app-server) and OpenCode (the fake backend):
 *
 *   empty      closed with no message sent: deleted at once, with no notification
 *   idle       closed once its turn ended: the notification within a second, with Keep, Delete Now and Open, and its
 *              countdown to deletion in the session list's store; a message for it is refused, saying it is closed;
 *              Keep makes it ordinary and sets nothing running
 *   running    closed while a turn runs: the notification within a second, and the turn stops
 *   perm, question  closed while it waits for a permission or an answer: the notification within a second, and the
 *              wait ends
 *   wake       (Claude Code) closed while its program has a wake-up set: once the tab is closed, the turn the program
 *              begins on its own is stopped as it starts
 *   slow list  (Claude Code) closed as soon as its first reply has come, while every listing the session list asks for
 *              answers LIST_DELAY_MS late: the rows the list has are from before the message, and it is not taken for
 *              one never sent a message; the notification comes once a later listing has come, and it counts down
 *   moved      (Claude Code) its tab moved into a new window (Move into New Window) while a turn runs: not closed, the
 *              turn runs on and no countdown starts; when its tab is closed there, the conversation is closed
 *   sidebar    (Codex) one in the sidebar, closed by starting another conversation there: the notification
 *   line       (Claude Code) the countdown's line at the top of the Conversations list, there again after the window
 *              reloads; the line's Delete Now deletes the conversation at once
 *
 * In the window's extension host the step wraps three functions of two of Agent Tower's own modules, as they are
 * looked up at each call: notice-time's info and infoAt, to keep the time and words of each notification Agent Tower
 * shows, and sources.get, to keep the activity of the conversations the step opens from each listSessions call the
 * session list makes, and, while `listDelay` is set, to hand each answer on that many milliseconds late; nothing else is
 * changed.
 */
const fs = require('fs');
const path = require('path');
const sessionList = require('./session-list');

const CORE_ID = 'xnervwang.agent-tower';
const TEMP_TOAST = 'Temporary conversation';
/* The most a notification may take after the tab is closed: in the host, and for its toast to show on the page. */
const NOTICE_MS = 1000;
const TOAST_MS = 2000;
/* How late each listing answers in the slow list case: well past the time from a message to its tab closing there, and
   short enough for two listings in a row to come within closeAndTell's 15 seconds and under the session list's own
   time for a listing (PAGE_MS, src/session-list.js). */
const LIST_DELAY_MS = 4000;

/* The modules wrapped are the copies Agent Tower itself loaded: those its main module's requires reached, found in
   Node's module cache by their file compared without case. A module required here at a path made from extensionPath
   is another copy when that path is written otherwise than the one the extension's own requires resolved to (on
   Windows the drive letter can come in either case, and Node keys its cache by the path as written), and a wrapper on
   it sees none of the extension's calls. Only when no such copy is found is the module required at that path. */
const INSTALL = `const e = vscode.extensions.getExtension(${JSON.stringify(CORE_ID)}); const p = require("path");
  const low = (f) => String(f || "").toLowerCase();
  /* A file of the extension as its path from extensionPath, and as that path with its links resolved, which is how
     Node names a module it loaded. */
  const names = (rel) => { const j = p.join(e.extensionPath, ...rel); let r = j; try { r = require("fs").realpathSync(j); } catch (_) {} return [low(j), low(r)]; };
  const mainRel = String(e.packageJSON.main || "extension.js").replace(/\\.js$/, "") + ".js";
  const root = Object.values(require.cache).find((m) => m && names([mainRel]).includes(low(m.filename)));
  const own = (rel) => {
    const want = names(rel), seen = new Set(), todo = root ? [root] : [];
    while (todo.length) {
      const m = todo.shift();
      if (!m || seen.has(m)) continue;
      seen.add(m);
      if (want.includes(low(m.filename))) return { m: m.exports, file: m.filename };
      todo.push(...(m.children || []));
    }
    const file = p.join(e.extensionPath, ...rel);
    return { m: require(file), file: "required " + file };
  };
  const n = own(["src", "notice-time.js"]), s = own(["src", "sources.js"]);
  const N = n.m, S = s.m, F = require(p.join(e.extensionPath, "src", "files.js"));
  const g = globalThis;
  if (!g.__tcl) {
    g.__tcl = { notices: [], rows: {}, watch: new Set(), listDelay: 0 };
    const get0 = S.get;
    S.get = function (o, key) {
      const v = get0(o, key);
      if (key !== "listSessions" || typeof v !== "function") return v;
      return function (...a) {
        return Promise.resolve(v.apply(this, a)).then(async (r) => {
          if (g.__tcl.listDelay > 0) await new Promise((done) => setTimeout(done, g.__tcl.listDelay));
          try { for (const x of (r && Array.isArray(r.sessions) ? r.sessions : [])) if (x && g.__tcl.watch.has(x.sessionId)) g.__tcl.rows[x.sessionId] = { at: Date.now(), activity: x.activity || "" }; } catch (_) {}
          return r;
        });
      };
    };
    for (const k of ["info", "infoAt"]) {
      const f = N[k];
      N[k] = function (...a) { try { g.__tcl.notices.push({ at: Date.now(), text: String(k === "infoAt" ? a[2] : a[1]).slice(0, 300) }); } catch (_) {} return f.apply(this, a); };
    }
  }
  return { shared: F.sharedHome(), extensionPath: e.extensionPath, main: root ? root.filename : "", wrapped: [n.file, s.file],
    copies: Object.keys(require.cache).filter((k) => /[\\\\/]src[\\\\/]notice-time\\.js$/i.test(k)) };`;

/* t: { check, shot, until, sleep, open, standInLog } */
async function run(t) {
  const { check, shot, until, sleep } = t;
  let w = null;
  try {
    w = await t.open();
    const { page, call, ext } = w;
    const inst = await call(INSTALL).catch((e) => ({ error: String(e && e.message) }));
    console.log(`  note  temp-close: extensionPath ${JSON.stringify(inst && inst.extensionPath)}, main ${JSON.stringify(inst && inst.main)}, wrapped ${JSON.stringify(inst && inst.wrapped)}, notice-time.js in the module cache ${JSON.stringify(inst && inst.copies)}`);
    await call(`const e = vscode.extensions.getExtension(${JSON.stringify(CORE_ID)}); const f = (vscode.workspace.workspaceFolders || [])[0];
      require(require("path").join(e.extensionPath, "src", "engines", "claude", "trust.js")).trustFolder(f.uri.fsPath); return true;`).catch(() => false);
    check(!!(inst && inst.shared) && (await ext('return api.test.usesHost();').catch(() => null)) === true, 'the window runs its conversations in the conversation host', inst);
    check(!!(inst && Array.isArray(inst.wrapped)) && inst.wrapped.length === 2 && inst.wrapped.every((f) => typeof f === 'string' && f && !f.startsWith('required ')),
      'the step wraps the copies of notice-time.js and sources.js that Agent Tower loaded', inst);
    await page.bringToFront().catch(() => {});
    const storeDir = inst && inst.shared ? path.join(inst.shared, 'session-list') : '';
    const h = sessionList.create({ page, call, until, sleep });
    if (!await h.show()) { check(false, 'the session list is shown'); return; }
    const core = (body, arg) => call(`const a = vscode.extensions.getExtension(${JSON.stringify(CORE_ID)}).exports.agentTower; ${body}`, arg);
    const isTemp = (src, id) => core('return a.isTemporary(arg[0], arg[1]) === true;', [src, id]).catch(() => null);
    const tabIds = () => call('return vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom).map((x) => x.input.uri.path.split("/")[1]);').catch(() => []);
    const snap = (id) => ext('const s = api.test.snapshot(arg); return s ? { activity: s.activity, lastReplyAt: s.lastReplyAt || 0 } : null;', id).catch(() => null);
    const tempRecord = (id) => {
      try {
        for (const n of fs.readdirSync(storeDir).filter((x) => x.endsWith('.json'))) {
          const d = JSON.parse(fs.readFileSync(path.join(storeDir, n), 'utf8'));
          for (const [k, r] of Object.entries((d && d.s) || {})) if (k.includes(id) && r && Array.isArray(r.t)) return r.t[0];
        }
      } catch (_) { /* not written yet */ }
      return undefined;
    };
    /* Adds conversation `id` to those whose activity the wrapped sources.get keeps. */
    const watch = (id) => call('globalThis.__tcl.watch.add(arg); return true;', id).catch(() => false);
    /* [id, activity] of conversation `id` from the session list's latest listing after `since`, or null. */
    const listed = async (src, id, since = 0) => {
      const r = await call('return globalThis.__tcl.rows[arg] || null;', id).catch(() => null);
      return r && r.at >= since ? [id, r.activity] : null;
    };
    const notices = (from) => call('return globalThis.__tcl.notices.filter((n) => n.at >= arg);', from).catch(() => []);
    const toasts = () => page.$$eval('.notifications-toasts .notification-toast', (els) => els.filter((e) => e.offsetParent).map((e) => ({
      text: (e.querySelector('.notification-list-item-message') || e).textContent.trim().slice(0, 300),
      buttons: [...e.querySelectorAll('.monaco-button')].map((b) => b.textContent.trim()) }))).catch(() => []);
    const clearToasts = () => call('await vscode.commands.executeCommand("notifications.clearAll"); return true;').catch(() => {});
    const clickToast = (text, button) => page.evaluate(([text, button]) => {
      for (const n of document.querySelectorAll('.notifications-toasts .notification-toast')) {
        if (!n.offsetParent || !n.textContent.includes(text)) continue;
        const b = [...n.querySelectorAll('.monaco-button')].find((x) => x.textContent.trim() === button);
        if (b) { b.click(); return true; }
      }
      return false;
    }, [text, button]).catch(() => false);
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
    /* Starts a new conversation of agent `label` from the New bar, temporary unless `plain`, in a tab or the
       sidebar. */
    async function newConv(label, { where = 'tab', plain = false } = {}) {
      await h.show();
      if (!await pickAgent(label)) return { error: `no ${label} in the New bar's menu` };
      const temp = h.sl.locator('.sl-new-temp');
      if (!plain) {
        if (!await until(() => temp.evaluate((b) => !b.disabled).catch(() => false), 15000)) return { error: 'the hourglass stays disabled' };
        if ((await temp.getAttribute('aria-pressed').catch(() => null)) !== 'true') await temp.click();
      }
      const before = await tabIds();
      /* For a tab, the conversation in front; for the sidebar, the one it shows (api.test.sidebar). */
      const shown = () => (where === 'tab' ? h.frontId() : ext('const s = api.test.sidebar(); return (s && s.current) || "";').catch(() => ''));
      const was = await shown();
      await h.sl.locator(`.sl-new-half[data-where="${where}"]`).click();
      const id = await until(async () => { const f = await shown(); return f && f !== was && !before.includes(f) ? f : null; }, 30000);
      if (!id) return { error: 'no new conversation in front' };
      await watch(id);
      if (where === 'tab') await h.loaded(id).catch(() => null);
      return { id };
    }
    const sendWait = async (id, text, want, ms = 30000) => {
      await ext('return api.test.send(arg[0], arg[1]);', [id, text]).catch(() => null);
      return until(async () => { const s = await snap(id); return s && want(s) ? s : null; }, ms, 200);
    };
    /* Closes `id`'s tab and waits for its notification: when Agent Tower showed it and when it was on the page, in ms
       after the close began; and the toast. */
    async function closeAndTell(id, close = () => h.close(id)) {
      await clearToasts();
      const from = Date.now();
      await close();
      let seenAt = 0, toast = null;
      await until(async () => { const ts = await toasts(); const x = ts.find((y) => y.text.includes(TEMP_TOAST) && y.text.includes('was closed')); if (x) { toast = x; seenAt = Date.now() - from; return true; } return null; }, 15000, 100);
      const told = (await notices(from)).find((n) => n.text.includes(TEMP_TOAST) && n.text.includes('was closed'));
      console.log(`  note  temp-close: ${id} notified ${told ? told.at - from : -1} ms and seen ${toast ? seenAt : -1} ms after its close began`);
      return { from, toldMs: told ? told.at - from : -1, seenMs: toast ? seenAt : -1, toast };
    }

    const AGENTS = [
      { key: 'claude', src: 'claude-code', label: 'Claude Code', quick: 'Reply with the single word ready', slow: '[turn:tempclose-slow] 15000', perm: '[turn:tempclose-ask] bash', question: '[turn:tempclose-ask] question' },
      { key: 'codex', src: 'codex', label: 'Codex', quick: 'hello', slow: 'tempclose slow 15000', perm: 'approve', question: 'ask' },
      { key: 'opencode', src: 'opencode', label: '', quick: 'Say: ready', slow: `Slow\nPlay: ${JSON.stringify([{ type: 'text', delta: 'Starting.' }, { wait: 15000 }, { type: 'text', delta: 'Slow turn done.' }])}`,
        perm: `Ask\nPlay: ${JSON.stringify([{ type: 'permission', requestId: 'perm-tc', request: { kind: 'bash', tool: 'bash', summary: 'Run echo tempclose' } }, { type: 'text', delta: 'Done.' }])}`, question: '' },
    ];
    AGENTS[2].label = (await ext('return api.test.source.label;').catch(() => '')) || 'OpenCode';
    const quick = (A, s) => s.activity === 'stopped' && s.lastReplyAt > 0;

    for (const A of AGENTS) {
      // empty
      {
        const n = await newConv(A.label);
        check(!!n.id, `${A.label}: a new temporary conversation opens`, n);
        if (n.id) {
          await sleep(1500);
          await clearToasts();
          const from = Date.now();
          await h.close(n.id);
          const gone = await until(async () => ((await isTemp(A.src, n.id)) === false ? true : null), 8000, 200);
          await sleep(1500);
          const told = (await notices(from)).filter((x) => x.text.includes(TEMP_TOAST));
          check(!!gone && !told.length, `${A.label}: closed with no message sent, it is deleted at once with no notification`, { gone: !!gone, told });
        }
      }
      // idle, a message refused while it counts down, then Keep
      {
        const n = await newConv(A.label);
        if (n.id) {
          const s = await sendWait(n.id, A.quick, (x) => quick(A, x));
          check(!!s, `${A.label}: it answers`, await snap(n.id));
          await sleep(800);
          const c = await closeAndTell(n.id);
          const rec = tempRecord(n.id);
          check(c.toldMs >= 0 && c.toldMs <= NOTICE_MS && c.seenMs >= 0 && c.seenMs <= TOAST_MS && !!c.toast && ['Keep', 'Delete Now', 'Open'].every((b) => c.toast.buttons.includes(b))
            && !!rec && rec.closedAt > 0 && rec.deleteAt - rec.closedAt === 10 * 60e3,
          `${A.label}: closed when idle, its notification comes within a second with Keep, Delete Now and Open, and its countdown of 10 minutes is in the store`, { ...c, rec });
          const sent = await core('return a.deliver({ sourceId: arg[0], sessionId: arg[1], text: "Wake up and carry on." });', [A.src, n.id]).catch((e) => ({ error: String(e && e.message) }));
          check(!!sent && sent.outcome === 'notReceived' && /closed and waiting to be deleted/.test(sent.reason || ''), `${A.label}: a message for it while it counts down is refused, saying it is closed`, sent);
          const kept = await clickToast(TEMP_TOAST, 'Keep');
          const ordinary = kept && await until(async () => ((await isTemp(A.src, n.id)) === false ? true : null), 6000, 200);
          const k0 = Date.now();
          await sleep(3000);
          /* Keep changes nothing a source lists, so the next listing can be the session list's own: it refreshes every
             30 seconds (src/session-list-host.js) and reads a source again there once a minute has passed since it last
             did (RELIST_MS, src/session-list.js), up to 90 seconds after a listing that came just before Keep. */
          const row = await until(async () => listed(A.src, n.id, k0), 100000, 500);
          check(!!ordinary && !!row && row[1] !== 'working', `${A.label}: Keep makes it ordinary, and nothing starts running in it`, { kept, ordinary: !!ordinary, row, tab: (await tabIds()).includes(n.id) });
          const again = await core('return a.deliver({ sourceId: arg[0], sessionId: arg[1], text: "x" });', [A.src, n.id]).catch(() => null);
          check(!again || !/closed and waiting to be deleted/.test(again.reason || ''), `${A.label}: once kept, a message for it is no longer refused as closed`, again);
        }
      }
      // running
      {
        const n = await newConv(A.label);
        if (n.id) {
          const s = await sendWait(n.id, A.slow, (x) => x.activity === 'working', 15000);
          check(!!s, `${A.label}: a slow turn runs`, await snap(n.id));
          await sleep(1500);
          const c = await closeAndTell(n.id);
          check(c.toldMs >= 0 && c.toldMs <= NOTICE_MS && c.seenMs >= 0 && c.seenMs <= TOAST_MS, `${A.label}: closed while a turn runs, its notification comes within a second`, c);
          const stopped = await until(async () => { const r = await listed(A.src, n.id, c.from); return r && r[1] !== 'working' ? r : null; }, 6000, 300);
          check(!!stopped, `${A.label}: and that turn stops at once rather than running its 15 seconds`, { row: await listed(A.src, n.id), since: Date.now() - c.from });
          const shown = await toasts();
          const at = Date.now();
          const clicked = await clickToast(TEMP_TOAST, 'Delete Now');
          const deleted = await until(async () => ((await isTemp(A.src, n.id)) === false ? true : null), 15000, 300);
          check(!!deleted, `${A.label}: Delete Now deletes it`, deleted ? undefined : { clicked, toasts: shown, told: await notices(at),
            backend: ((await ext('return api.test.sessions();').catch(() => null)) || []).filter((r) => r.id === n.id)
              .map((r) => ({ status: r.status, open: r.open, live: r.live, elsewhere: r.elsewhere })) });
        }
      }
      // waiting for a permission or an answer
      for (const kind of ['perm', 'question']) {
        if (!A[kind]) continue;
        const n = await newConv(A.label);
        if (!n.id) continue;
        const s = await sendWait(n.id, A[kind], (x) => x.activity === 'waiting', 20000);
        check(!!s, `${A.label}: it waits for ${kind === 'perm' ? 'a permission' : 'an answer'}`, await snap(n.id));
        await sleep(1500);
        const c = await closeAndTell(n.id);
        check(c.toldMs >= 0 && c.toldMs <= NOTICE_MS && c.seenMs >= 0 && c.seenMs <= TOAST_MS, `${A.label}: closed while it waits for ${kind === 'perm' ? 'a permission' : 'an answer'}, its notification comes within a second`, c);
        const ended = await until(async () => { const r = await listed(A.src, n.id, c.from); return r && r[1] !== 'waiting' && r[1] !== 'working' ? r : null; }, 8000, 300);
        check(!!ended, `${A.label}: and the wait ends with its turn`, await listed(A.src, n.id));
        await clickToast(TEMP_TOAST, 'Delete Now');
        await until(async () => ((await isTemp(A.src, n.id)) === false ? true : null), 15000, 300);
      }
    }

    // wake (Claude Code): once it is closed, a turn its program begins on its own is stopped as soon as it starts
    {
      const C = AGENTS[0];
      const wakes = () => { try { return fs.readFileSync(t.standInLog, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)).filter((x) => x.tempcloseWake); } catch (_) { return []; } };
      const n = await newConv(C.label);
      if (n.id) {
        const before = wakes().length;
        const s = await sendWait(n.id, '[turn:tempclose-wake] 5000', (x) => x.activity === 'stopped' && x.lastReplyAt > 0);
        check(!!s, 'Claude Code: a turn that sets a wake-up answers', await snap(n.id));
        await closeAndTell(n.id);
        const started = await until(() => (wakes().slice(before).some((x) => x.tempcloseWake === 'started') ? true : null), 20000, 200);
        const ended = started && await until(() => wakes().slice(before).find((x) => x.tempcloseWake !== 'started') || null, 6000, 200);
        check(!!started && !!ended && ended.tempcloseWake === 'stopped', 'Claude Code: once closed, a turn its program begins on its own is stopped as soon as it starts', wakes().slice(before));
        check(await isTemp(C.src, n.id) === true, 'and it is still temporary, counting down');
        await clickToast(TEMP_TOAST, 'Delete Now');
        if (!await until(async () => ((await isTemp(C.src, n.id)) === false ? true : null), 10000, 300)) {
          await h.show();
          await h.sl.locator('.sl-countdown .sl-note-btn', { hasText: 'Delete Now' }).first().click().catch(() => {});
          await until(async () => ((await isTemp(C.src, n.id)) === false ? true : null), 10000, 300);
        }
      }
    }

    // slow list (Claude Code): closed as soon as its first reply has come, while the session list's listings answer late
    {
      const C = AGENTS[0];
      const n = await newConv(C.label);
      if (n.id) {
        const slow = (ms) => call('globalThis.__tcl.listDelay = arg; return true;', ms).catch(() => false);
        let s = null, c = null, rec;
        try {
          await slow(LIST_DELAY_MS);
          s = await sendWait(n.id, C.quick, (x) => quick(C, x));
          c = await closeAndTell(n.id);
          rec = tempRecord(n.id);
        } finally { await slow(0); }
        check(!!s && !!c && c.toldMs >= 0 && !!c.toast && ['Keep', 'Delete Now', 'Open'].every((b) => c.toast.buttons.includes(b))
          && !!rec && rec.closedAt > 0 && rec.deleteAt - rec.closedAt === 10 * 60e3 && await isTemp(C.src, n.id) === true,
        "Claude Code: closed as soon as its first reply has come, before the list's late listing of it, it is not deleted as one never sent a message: the notification comes and it counts down 10 minutes", { ...c, rec, snap: s });
        await clickToast(TEMP_TOAST, 'Delete Now');
        await until(async () => ((await isTemp(C.src, n.id)) === false ? true : null), 15000, 300);
      }
    }

    // moved (Claude Code): a tab moved into a new window is not closed
    {
      const C = AGENTS[0];
      const n = await newConv(C.label);
      if (n.id) {
        const s = await sendWait(n.id, C.slow, (x) => x.activity === 'working', 15000);
        check(!!s, 'Claude Code: a slow turn runs before its tab moves', await snap(n.id));
        await clearToasts();
        const from = Date.now();
        const moved = await call('const t = vscode.window.tabGroups.all.flatMap((g) => g.tabs).find((x) => x.input instanceof vscode.TabInputCustom && x.input.uri.path.split("/")[1] === arg);'
          + ' if (!t) return "no tab"; if (!t.isActive) return "not in front"; await vscode.commands.executeCommand("workbench.action.moveEditorToNewWindow"); return "moved";', n.id).catch((e) => String(e && e.message));
        await sleep(4000);
        const told = (await notices(from)).filter((x) => x.text.includes(TEMP_TOAST));
        const rec = tempRecord(n.id);
        const now0 = await snap(n.id);
        const tabs = await call('return vscode.window.tabGroups.all.length;').catch(() => 0);
        check(moved === 'moved' && tabs > 1 && (await tabIds()).includes(n.id) && !told.length && !(rec && rec.closedAt > 0) && !!now0 && now0.activity === 'working',
          'Claude Code: its tab moved into a new window, it is not closed: no notification, no countdown, and its turn runs on', { moved, told, rec, snap: now0, groups: tabs, tab: (await tabIds()).includes(n.id) });
        const c = await closeAndTell(n.id);
        const stopped = await until(async () => { const r = await listed(C.src, n.id, c.from); return r && r[1] !== 'working' ? r : null; }, 6000, 300);
        check(c.toldMs >= 0 && c.toldMs <= NOTICE_MS && !!stopped, 'Claude Code: closing it in that window does close it: the notification comes within a second, and its turn stops', { ...c, stopped });
        await clickToast(TEMP_TOAST, 'Delete Now');
        await until(async () => ((await isTemp(C.src, n.id)) === false ? true : null), 15000, 300);
      }
    }

    // sidebar (Codex): showing another conversation there closes the temporary one
    {
      const n = await newConv('Codex', { where: 'sidebar' });
      if (n.id) {
        await sendWait(n.id, 'hello', (x) => x.activity === 'stopped' && x.lastReplyAt > 0);
        await sleep(800);
        let other = null;
        const c = await closeAndTell(n.id, async () => { other = await newConv('Codex', { where: 'sidebar', plain: true }); });
        check(!!other && !!other.id && c.seenMs >= 0 && c.seenMs <= 15000 && !!tempRecord(n.id) && tempRecord(n.id).closedAt > 0,
          'Codex: a temporary conversation in the sidebar is closed when the sidebar shows another one, and the window tells the user', { ...c, other });
        await clickToast(TEMP_TOAST, 'Delete Now');
        await until(async () => ((await isTemp('codex', n.id)) === false ? true : null), 15000, 300);
      }
    }

    // the countdown's line (Claude Code), over a reload, and its Delete Now
    {
      const C = AGENTS[0];
      const n = await newConv(C.label);
      if (n.id) {
        await sendWait(n.id, C.quick, (x) => quick(C, x));
        /* Its title, from its tab once the conversation has named itself. */
        const title = await until(async () => {
          const t2 = await call('const t = vscode.window.tabGroups.all.flatMap((g) => g.tabs).find((x) => x.input instanceof vscode.TabInputCustom && x.input.uri.path.split("/")[1] === arg); return t ? t.label : "";', n.id).catch(() => '');
          return t2 && !/^\u23f3 ?(Claude Code|New conversation)$/.test(t2) ? t2.replace(/^\u23f3 /, '') : null; }, 15000, 500);
        await sleep(800);
        await closeAndTell(n.id);
        await clearToasts();
        await h.show();
        /* Its own line: one a conversation of an earlier case left counting down may be above it. */
        const stem = String(title || '').replace(/\u2026$/, '');
        const mine = (x) => x.text.includes('will be deleted in') && (!stem || x.text.includes(stem));
        const line = await until(async () => (await h.notice()).find(mine) || null, 5000, 200);
        check(!!line && /will be deleted in 10 minutes\./.test(line.text) && ['Keep', 'Delete Now', 'Open'].every((b) => line.buttons.includes(b)),
          'Claude Code: while it counts down, a line at the top of the Conversations list names it, with the minutes left and Keep, Delete Now and Open', { line, title });
        await h.away();
        await shot('tc1-countdown-line', { features: ['temporary conversation close'], part: '#workbench\\.parts\\.sidebar',
          expect: `The Conversations list in the side bar. Above its sections, under the New bar, one line reads "${title || '<its title>'}" will be deleted in 10 minutes., followed by three small buttons: Keep, Delete Now and Open. The conversation has no row in the list.` });
        await w.reload();
        await call(INSTALL).catch(() => null);
        await page.bringToFront().catch(() => {});
        await h.show();
        const after = await until(async () => (await h.notice()).find(mine) || null, 20000, 300);
        check(!!after, 'Claude Code: after a reload the line is still there', after);
        if (after) {
          const at = Date.now();
          await h.sl.locator('.sl-countdown', { hasText: stem }).locator('.sl-note-btn', { hasText: 'Delete Now' }).first().click();
          const gone = await until(async () => ((await isTemp(C.src, n.id)) === false ? true : null), 10000, 200);
          check(!!gone && Date.now() - at <= 3000, "Claude Code: the line's Delete Now deletes it at once, within three seconds", { ms: Date.now() - at, gone: !!gone });
          check(!!await until(async () => (!(await h.notice()).some(mine) ? true : null), 5000, 200), 'and its line goes');
        }
      }
    }
  } catch (e) {
    check(false, `the temp-close step ran to its end: ${String((e && e.stack) || e).slice(0, 600)}`);
  } finally {
    if (w) await w.close().catch(() => {});
  }
}

module.exports = { run };
