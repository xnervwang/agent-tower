// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Opening a conversation that has messages does not flash a new conversation's empty page first, for
 * test/vscode/chat/run.js:
 * an OpenCode conversation on the fake backend, a Codex one on the stand-in app-server (test/fake-codex-app-server.js,
 * the conversation lib/cx-reopentime.js opens) and a Claude Code one on the stand-in claude program
 * (lib/t3-replies-common.js), slow to start as the real program is (CLAUDE_START_MS), each with a message and its
 * reply, opened with agentTower.chat.openConversation while no
 * tab shows it. From the command on, the window is recorded frame by frame (the DevTools screencast) and the chat page
 * is read just before each message the host sends it, including the first, and on every animation frame, by a script
 * put in every frame the window loads (earlyRead). On each page:
 *   - the page is read before its messages are drawn, and then shows them;
 *   - on no frame does it show its empty page (#welcome: the agent's wordmark, its hint and the latest conversations),
 *     which a page shows while it is drawn as a new conversation, until its messages come (chat/src/ui/chat-panel.js
 *     html, held until the first reset is drawn, media/chat.js letWelcomeShow);
 *   - from its first paint its message box is at the foot of the page, where a conversation's is, not under the head as
 *     on a page whose style sheet has not applied yet;
 *   - from the first frame it is seen (it is hidden until its last style sheet applies, chat-panel.js html; one that
 *     opens on messages in the sidebar, or a Codex one, stays hidden until they are drawn), its
 *     header, log and foot keep their place and size, the visible buttons under the message box keep theirs and appear
 *     together, its model's button names the model from the start and never reads Loading models…, and its empty box's
 *     words do not change.
 * The frames and what was read go into <out>/open-flash/window/<agent>/ (timeline.json; each frame's name is its time
 * in ms from the command). With AGENT_TOWER_CHAT_FLASH_HOST=1 the step turns agentTower.chat.runInBackground on, so
 * that the conversations run in the conversation host, and writes into <out>/open-flash/host/. At the end that setting
 * and the channel settings go back as they were, and the tabs close.
 */
const fs = require('fs');
const path = require('path');
const common = require('./t3-replies-common');

const ROOT = path.join(__dirname, '..', '..', '..', '..');
const FAKE_CODEX = path.join(ROOT, 'test', 'fake-codex-app-server.js');
/* The stand-in app-server's conversation with a message and its answer (lib/cx-reopentime.js). */
const CODEX_THREAD = '01a2c0de-0000-7000-8000-0000000000e1';
const CODEX_CHANNEL = 'Codex stand-in';
const CLAUDE_FIRST = 'Reply with the single word READY';
/* How long the Claude Code stand-in takes to start (CLAUDE_STAND_IN_START_MS) before it answers initialize. The stand-in
   answers within a few ms; the real program takes over 100 ms on a fast machine with no settings of its own, and more
   with a user's plugins and servers. The page has the model list from the engine's kept copy at once, so with the real
   program the page always has the models, and shows the row of buttons, before the program says its mode and effort:
   the stand-in waits as long, for the checks to see that order every time. */
const CLAUDE_START_MS = 800;
const OPENCODE_FIRST = 'Reply with only the word delta.';
const EDITOR = '#workbench\\.parts\\.editor';
/* How long the page is read after its log has its rows, and how long it has to show them. */
const AFTER_MS = 1500;
const OPEN_MS = 20000;
/* The most space allowed under the message box when the page has a conversation's layout: the foot's padding and
   margin. */
const FOOT_ROOM = 40;

/* In the page: what it shows now. Times are the page's performance.now(). */
function readNow() {
  const shown = (e) => {
    if (!e || !e.isConnected) return false;
    const s = getComputedStyle(e);
    return s.display !== 'none' && s.visibility !== 'hidden' && e.getClientRects().length > 0;
  };
  const rect = (e) => { if (!e) return null; const r = e.getBoundingClientRect(); return [Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height)]; };
  const log = document.getElementById('log');
  const blank = (e) => ![...e.childNodes].some((c) => c.nodeType === 1 || (c.nodeType === 3 && c.data.length > 0));
  const rows = log ? [...log.children].filter((n) => n.id !== 'status' && !(n.id === 'queued' && blank(n)) && !n.hidden).length : -1;
  const welcome = document.getElementById('welcome');
  const body = document.body;
  const tools = [...document.querySelectorAll('#tools > *, #tools > .send-group > *')].filter((e) => !e.classList.contains('send-group') && !e.classList.contains('spacer') && shown(e))
    .map((e) => [e.id || e.className.split(' ')[0] || e.tagName, Math.round(e.getBoundingClientRect().x)]);
  const model = document.getElementById('model');
  const input = document.getElementById('input');
  return { t: performance.now(), ready: document.readyState, welcome: shown(welcome), rows, composer: rect(document.getElementById('composer')),
    log: rect(log), sheets: document.styleSheets.length, status: body ? (body.dataset.status || '') : '', view: [innerWidth, innerHeight],
    seen: !!body && getComputedStyle(body).visibility !== 'hidden' && !(document.getElementById('middle') && getComputedStyle(document.getElementById('middle')).opacity === '0'),
    head: rect(document.getElementById('pageHead')), foot: rect(document.getElementById('bottom')),
    middle: rect(document.getElementById('middle')), tools, model: model && shown(model) ? model.textContent : null, words: input ? input.placeholder : null,
    opening: body ? (body.dataset.opening || '') : '' };
}

/*
 * In every frame the window loads until `until` (Playwright's addInitScript, before any script of the page runs): once
 * the frame is the chat page of conversation `id`, reads it into window.__openFlash, first just before the page takes
 * the first message the host sends it and again before each later one, and on every animation frame. VS Code writes a
 * webview's page into a frame that first holds an empty document (document.open), which drops what was listening there,
 * so the reader adds its listener at the moment the page's scripts add their first listener for messages, and so ahead
 * of all of theirs. The page draws its messages only from the host's messages, so the first read is always one from
 * before they are drawn, however late the test finds the frame. The reader is given `cfg.arg`.
 */
function earlyRead(cfg) {
  if (typeof window === 'undefined' || location.protocol === 'vscode-file:' || Date.now() > cfg.until) return false;
  /* Each conversation's reader is put in a frame once; a frame that loads before an earlier reader's time has run out
     gets both readers. */
  const hooked = window.__openFlashHooks || (window.__openFlashHooks = new Set());
  if (hooked.has(cfg.id)) return false;
  hooked.add(cfg.id);
  const f = new Function(`return (${cfg.read})`)();
  let S = null;
  const begin = () => {
    if (S) return true;
    const b = document.body;
    if (!b || b.dataset.conversation !== cfg.id || !document.getElementById('log')) return false;
    S = window.__openFlash = { origin: performance.timeOrigin, samples: [] };
    return true;
  };
  const take = () => { if (begin() && !S.stop && S.samples.length < 2000) S.samples.push(f(cfg.arg)); };
  /* A frame that is not the page stops looking once the time is up. */
  const tick = () => { take(); if (S ? !S.stop && S.samples.length < 2000 : Date.now() <= cfg.until) requestAnimationFrame(tick); };
  const add = EventTarget.prototype.addEventListener;
  let put = false;
  EventTarget.prototype.addEventListener = function (type, fn, opts) {
    if (!put && this === window && type === 'message') { put = true; add.call(window, 'message', take, true); requestAnimationFrame(tick); }
    return add.call(this, type, fn, opts);
  };
  return true;
}

/* Records the window and the page of conversation `id` while `go()` opens it: { t0, foundAt, opened, page, frames }, once
   the page's log has rows and another AFTER_MS has passed, or after OPEN_MS at most. */
async function watch(t, id, go) {
  const { page, sleep } = t;
  const cdp = await page.context().newCDPSession(page);
  const frames = [];
  cdp.on('Page.screencastFrame', (f) => {
    frames.push({ at: Math.round(f.metadata.timestamp * 1000), data: f.data });
    cdp.send('Page.screencastFrameAck', { sessionId: f.sessionId }).catch(() => {});
  });
  await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 80, everyNthFrame: 1 });
  /* Reads the page from before the host sends it its first message, in whichever frame it loads in (earlyRead). */
  await page.addInitScript(earlyRead, { id, read: String(readNow), until: Date.now() + OPEN_MS });
  const t0 = Date.now();
  let found = null;
  let foundAt = 0;
  const finder = (async () => {
    while (!found && Date.now() - t0 < OPEN_MS) {
      for (const f of page.frames()) {
        if (found) break;
        try { if (await f.evaluate(() => !!window.__openFlash)) { found = f; foundAt = Date.now(); } } catch (_) { /* not ready, or gone */ }
      }
      if (!found) await sleep(5);
    }
  })();
  const opened = Promise.resolve().then(go).catch((e) => ({ error: String((e && e.message) || e) }));
  await finder;
  let rowsAt = 0;
  while (found && Date.now() - t0 < OPEN_MS) {
    const s = await found.evaluate(() => { const S = window.__openFlash; const l = S && S.samples[S.samples.length - 1]; return l ? { rows: l.rows, welcome: l.welcome } : null; }).catch(() => null);
    if (s && s.rows > 0 && !s.welcome) { if (!rowsAt) rowsAt = Date.now(); else if (Date.now() - rowsAt >= AFTER_MS) break; }
    await sleep(50);
  }
  if (!found) await sleep(AFTER_MS);
  const got = found ? await found.evaluate(() => {
    const S = window.__openFlash;
    if (S) S.stop = true;
    return S ? { origin: S.origin, samples: S.samples, paint: performance.getEntriesByType('paint').map((p) => [p.name, p.startTime]) } : null;
  }).catch(() => null) : null;
  await cdp.send('Page.stopScreencast').catch(() => {});
  await cdp.detach().catch(() => {});
  return { t0, foundAt, opened: await opened, page: got, frames };
}

/* Writes the frames of a recording into `dir` and the timeline beside them, and returns the timeline: times in ms from
   the command. */
function keep(dir, rec) {
  fs.mkdirSync(dir, { recursive: true });
  for (const n of fs.readdirSync(dir)) if (/^\d{3}-\d+ms\.jpg$/.test(n)) fs.rmSync(path.join(dir, n));
  const names = rec.frames.map((f, i) => {
    const name = `${String(i).padStart(3, '0')}-${String(Math.max(0, f.at - rec.t0)).padStart(5, '0')}ms.jpg`;
    fs.writeFileSync(path.join(dir, name), Buffer.from(f.data, 'base64'));
    return name;
  });
  const p = rec.page;
  const rel = (at) => (p ? Math.round(p.origin + at - rec.t0) : null);
  const timeline = {
    found: rec.foundAt ? rec.foundAt - rec.t0 : null, opened: rec.opened, origin: p ? Math.round(p.origin - rec.t0) : null,
    paint: p ? p.paint.map(([n, at]) => [n, rel(at)]) : [], samples: p ? p.samples.map((s) => ({ ...s, t: rel(s.t) })) : [], frames: names,
  };
  fs.writeFileSync(path.join(dir, 'timeline.json'), JSON.stringify(timeline, null, 1));
  return timeline;
}

/* For the run's log: when the page began and could first be read, whether its empty page showed, when its rows came
   and when it first painted. */
function summary(kind, tl) {
  const s = tl.samples;
  const first = s[0];
  const empty = s.filter((x) => x.welcome);
  const rows = s.find((x) => x.rows > 0);
  return `${kind}: page at ${tl.origin} ms, read from ${first ? first.t : '-'} ms (${first ? (first.welcome ? 'empty page' : `${first.rows} rows`) : 'never'}), `
    + `empty page in ${empty.length} of ${s.length} frames${empty.length ? ` (${empty[0].t}-${empty[empty.length - 1].t} ms)` : ''}, rows from ${rows ? rows.t : '-'} ms, `
    + `paint ${JSON.stringify(tl.paint)}, ${tl.frames.length} screen frames`;
}

function judge(check, kind, tl) {
  const s = tl.samples;
  const firstRows = s.findIndex((x) => x.rows > 0);
  check(s.length > 0 && firstRows >= 0, `${kind}: the conversation opened from its id shows its messages`, { found: tl.found, opened: tl.opened, last: s[s.length - 1] });
  check(firstRows > 0, `${kind}: the first frame read has no messages yet`, { first: s[0] });
  check(s.length > 0 && !s.some((x) => x.welcome), `${kind}: no frame shows a new conversation's empty page`,
    { empty: s.filter((x) => x.welcome).slice(0, 3), frames: s.length });
  const painted = (tl.paint.find(([n]) => n === 'first-paint') || [])[1];
  const low = s.filter((x) => painted !== undefined && x.t >= painted && x.seen !== false && x.composer && x.view[1] - (x.composer[1] + x.composer[3]) > FOOT_ROOM);
  check(painted !== undefined && !low.length, `${kind}: the message box is at the bottom of the page from the first paint, as in a conversation`,
    { painted, low: low.slice(0, 3) });
}

/* The checks that nothing moves on a page once it is seen: its frame (header, log, foot), the row of buttons under its
   message box, the model button's label and the empty box's placeholder, each from the first frame it is seen to the
   last read. */
function judgeSteady(check, kind, tl) {
  const seen = tl.samples.filter((x) => x.seen);
  const last = seen[seen.length - 1];
  check(seen.length > 0 && !!last, `${kind}: the page is seen once it has opened`, { frames: tl.samples.length });
  if (!last) return;
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const where = (r) => (r ? [r[0], r[1], r[3]] : null);
  /* A Codex page's foot grows once its Work locally bar comes over the message box (codex-chrome.js), which that page's
     own code draws; the run's log says by how much, and its header and log are checked as the others'. */
  const ownFoot = kind === 'codex';
  const moved = seen.filter((x) => !same(where(x.head), where(last.head)) || (!ownFoot && !same(where(x.foot), where(last.foot))) || !same(x.middle && x.middle[0], last.middle && last.middle[0]));
  check(!moved.length, `${kind}: from the first frame it is seen, its header, log and ${ownFoot ? 'message box' : 'foot'} keep their place and size`,
    { moved: moved.slice(0, 2).map((x) => ({ t: x.t, head: x.head, foot: x.foot, middle: x.middle })), last: { head: last.head, foot: last.foot, middle: last.middle } });
  if (ownFoot) {
    const grew = seen.filter((x) => !same(where(x.foot), where(last.foot)));
    console.log(`  note  open-flash ${kind}: its foot changed in ${grew.length} of ${seen.length} frames seen${grew.length ? ` (${JSON.stringify(grew[0].foot)} at ${grew[0].t} ms, ${JSON.stringify(last.foot)} at the end)` : ''}`);
    const box = seen.filter((x) => !same(x.composer && [x.composer[0], x.composer[1] + x.composer[3]], last.composer && [last.composer[0], last.composer[1] + last.composer[3]]));
    check(box.length <= 1, `${kind}: the bottom of its message box does not move once the page is seen`, { moved: box.slice(0, 2).map((x) => ({ t: x.t, composer: x.composer })), last: last.composer });
  }
  const withTools = seen.filter((x) => x.tools.length);
  const toolsMoved = withTools.filter((x) => !same(x.tools, last.tools));
  check(withTools.length > 0 && !toolsMoved.length, `${kind}: the buttons under its message box show together and keep their place`,
    { first: withTools[0] && { t: withTools[0].t, tools: withTools[0].tools }, moved: toolsMoved.slice(0, 2).map((x) => ({ t: x.t, tools: x.tools })), last: last.tools });
  const named = seen.filter((x) => x.model !== null);
  check(named.length > 0 && named.every((x) => x.model === last.model && !/Loading models/.test(x.model)),
    `${kind}: the model button shows the model name on every frame, never Loading models…`, { names: [...new Set(named.map((x) => x.model))] });
  const idle = seen.filter((x) => (x.status || 'idle') === 'idle');
  check(idle.every((x) => x.words === last.words), `${kind}: the placeholder text of its empty message box does not change as it opens`, { words: [...new Set(idle.map((x) => x.words))] });
}

/* t: { page, call, ext, check, shot, until, sleep, reload, folder, root, out } */
async function run(t) {
  const { call, ext, check, shot, until } = t;
  const { setting } = require('./window').helpers(call);
  const host = process.env.AGENT_TOWER_CHAT_FLASH_HOST === '1';
  const out = path.join(t.out, 'open-flash', host ? 'host' : 'window');
  const tabs = () => call(`return vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom && x.input.viewType === "agentTower.chat.chat")
    .map((x) => ({ id: x.input.uri.path.split("/")[1], active: x.isActive }));`);
  const closeTab = (id) => call('await vscode.window.tabGroups.close(vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom && x.input.uri.path.split("/")[1] === arg)); return true;', id).catch(() => false);
  const gone = (id) => until(async () => (((await tabs()) || []).some((x) => x.id === id) ? null : true), 15000);
  const openIt = (id) => call('await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return vscode.commands.executeCommand("agentTower.chat.openConversation", arg);', id);
  const codexWas = await call('const i = vscode.workspace.getConfiguration("agentTower.chat.codex").inspect("channels"); return i && i.globalValue !== undefined ? i.globalValue : null;');
  const backgroundWas = await call('return vscode.workspace.getConfiguration().inspect("agentTower.chat.runInBackground").globalValue;');
  const reloaded = async () => { await t.reload(); return until(() => ext('return !!(api && api.test);'), 60000); };
  if (host) {
    await setting('agentTower.chat.runInBackground', true);
    await reloaded();
    check(await ext('return api.test.usesHost();') === true, 'with agentTower.chat.runInBackground on, the chat pages use the conversation host');
  }
  let claude = null;
  try {
    // OF1. An OpenCode conversation with a turn, and a Claude Code one on the stand-in, their tabs closed.
    const known = ((await tabs()) || []).map((x) => x.id);
    await call('await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return vscode.commands.executeCommand("agentTower.chat.newConversation");');
    const oc = await until(async () => { const x = ((await tabs()) || []).find((y) => y.active && !known.includes(y.id)); return x ? x.id : null; }, 30000);
    if (check(!!oc, 'a new OpenCode conversation opens in a tab of its own')) {
      await ext('await api.test.send(arg.id, arg.text); return true;', { id: oc, text: OPENCODE_FIRST });
      const done = await until(() => ext('const s = api.test.snapshot(arg); return s && s.activity === "stopped" && s.lastReplyAt ? true : null;', oc), 60000);
      check(!!done, 'its first turn ends', await ext('return api.test.snapshot(arg);', oc));
      await closeTab(oc);
      await gone(oc);
    }
    /* The Claude Code channel stays until the end, for the conversation to open again on it. */
    claude = await common.open(t, 'open-flash', { CLAUDE_STAND_IN_TRANSCRIPT: '1', CLAUDE_STAND_IN_START_MS: String(CLAUDE_START_MS) });
    if (claude) {
      await claude.send(CLAUDE_FIRST);
      check(!!(await claude.ended('READY')), 'the stand-in answers a first message, which gives the conversation its transcript', await claude.state().catch(() => null));
      await closeTab(claude.id);
      await gone(claude.id);
    }
    await setting('agentTower.chat.codex.channels', [{ name: CODEX_CHANNEL, program: process.execPath, args: [FAKE_CODEX], env: {} }]);

    // OF2. Each opened again from its id, read from its first frame.
    const pictures = { opencode: (o) => shot('open-flash-01-opencode', o), codex: (o) => shot('open-flash-02-codex', o), claude: (o) => shot('open-flash-03-claude', o) };
    const pages = [['opencode', oc, 'OpenCode', `"${OPENCODE_FIRST}" and the fake reply "delta" under it`],
      ['codex', CODEX_THREAD, 'Codex', '"Earlier question" and "Earlier answer", then a "Working folder changed" line'],
      ['claude', claude && claude.id, 'Claude Code', `"${CLAUDE_FIRST}" and the reply READY under it`]];
    for (const [kind, id, agent, log] of pages) {
      if (!id) continue;
      await call('await vscode.commands.executeCommand("notifications.clearAll"); return true;').catch(() => {});
      const tl = keep(path.join(out, kind), await watch(t, id, () => openIt(id)));
      console.log(`  note  open-flash ${summary(kind, tl)}`);
      judge(check, kind, tl);
      judgeSteady(check, kind, tl);
      await t.page.mouse.move(2, 450);
      await pictures[kind]({ features: ['open without empty page'], part: EDITOR,
        expect: `A ${agent} conversation just opened again in its tab: its header with its title, ${log} in its log, and its message box at the bottom, empty. Not: the ${agent} wordmark with a hint or a list of recent conversations in the middle of the page.` });
      await closeTab(id);
      await gone(id);
    }
  } finally {
    await setting('agentTower.chat.codex.channels', codexWas).catch(() => {});
    if (claude) await claude.close();
    if (host) {
      await setting('agentTower.chat.runInBackground', backgroundWas).catch(() => {});
      await reloaded().catch(() => {});
    }
  }
}

module.exports = { run, readNow, earlyRead, summary, judge, judgeSteady };
