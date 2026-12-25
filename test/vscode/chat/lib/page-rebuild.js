// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A chat page whose script does not arrive (chat/src/ui/page-rebuild.js), for test/vscode/chat/run.js after its other
 * steps. The installed extension's page script, chat/bundle/page.js (or chat/media/chat.js in a package without the
 * bundle), is moved away while a new conversation opens, so the page's request for it fails. With the file put back as
 * soon as the page reports it, the page built 2 s later works: it shows the model and answers a message.
 *
 * Then, in the secondary side bar, a chat page that VS Code never shows: with one conversation's page shown there,
 * another conversation opens in its place while the page shown gets a load event (lateLoad), as one still loading
 * would. The new page, which asked for its view and did not get it, is built again; that page is shown there and
 * answers a message. The steps' search for a page (frameWith in ./window.js) passes over the one never shown and gives
 * the one built again. The side bar is left as the step found it.
 */
const fs = require('fs');
const path = require('path');
const { NEW_IN_SIDEBAR, frameWith, pendingFrame } = require('./window');
const { sideLeftAsFound } = require('./editor-room');

const PREFIX = 'xnervwang.agent-tower-';
const SIDE = '#workbench\\.parts\\.auxiliarybar';
const VIEW = 'agentTower.chat.sidebarSecondary';

/*
 * Runs in the frame of a webview's own page (VS Code's pre/index.html), as page.evaluate gives it `from`. VS Code keeps
 * a page it is given in a hidden frame of its own ('pending-frame') until the page's load event, or for 200 ms after it
 * writes the page into that frame, and then shows it in place of the page before ('active-frame'). Those 200 ms are
 * one timer for the whole webview, which a load event of any of its frames stops: when the page on the screen is still
 * loading as the next one is given, and its load event comes within the 200 ms, the next page is never shown, and the
 * extension's messages to the webview wait for it. This puts that order in place: once the next chat page that is not
 * conversation `from`'s is written into its hidden frame, the page on the screen gets a load event, as it would if it
 * were still loading. window.__atLateLoad says whether it did, and for which conversation's page.
 */
function lateLoad(from) {
  if (window.__atLateLoad) return true;
  const state = { armed: true, fired: false, conversation: '' };
  window.__atLateLoad = state;
  const seen = new WeakSet();
  const watch = (frame) => {
    if (seen.has(frame) || !frame.contentWindow) return;
    seen.add(frame);
    /* VS Code writes the page into a new frame in a task of its own once the frame's placeholder page has loaded, and
       starts its 200 ms in that task. This listener is added after VS Code's, so the task it starts runs after that
       one. */
    frame.contentWindow.addEventListener('DOMContentLoaded', () => setTimeout(() => {
      if (!state.armed || frame.id !== 'pending-frame') return;
      const doc = frame.contentDocument;
      const conversation = doc && doc.body ? doc.body.dataset.conversation || '' : '';
      if (!conversation || conversation === from || !doc.getElementById('input')) return;
      const shown = document.getElementById('active-frame');
      if (!shown || !shown.contentWindow) return;
      state.armed = false;
      state.fired = true;
      state.conversation = conversation;
      shown.contentWindow.dispatchEvent(new Event('load'));
    }, 0));
  };
  new MutationObserver(() => { for (const f of document.querySelectorAll('iframe')) watch(f); }).observe(document.body, { childList: true });
  return true;
}
/* The log's line once the page is left as it is, without `file`. */
const leftLine = (file) => new RegExp(`the chat page of (ses_\\w+) still did not get ${file.replace(/\./g, '\\.')} after being built again 2 times; left as it is`);

/* The text of every .log file under `dir`. */
function logText(dir) {
  let out = '';
  const walk = (d) => {
    let names = [];
    try { names = fs.readdirSync(d, { withFileTypes: true }); } catch (_) { return; }
    for (const n of names) {
      const f = path.join(d, n.name);
      if (n.isDirectory()) walk(f);
      else if (n.name.endsWith('.log')) { try { out += fs.readFileSync(f, 'utf8'); } catch (_) { /* being written */ } }
    }
  };
  walk(dir);
  return out;
}

/* t: { page, call, ext, check, shot, until, sleep, exts, logs } */
async function run(t) {
  const { page, call, ext, check, shot, until, sleep, exts, logs } = t;
  const dir = fs.readdirSync(exts).find((n) => n.startsWith(PREFIX));
  if (!check(!!dir, "the run finds this extension's installed folder", fs.readdirSync(exts))) return;
  /* The page's script: the package's bundle, which holds chat/media/chat.js, where there is one. */
  const bundled = path.join(exts, dir, 'chat', 'bundle', 'page.js');
  const file = fs.existsSync(bundled) ? bundled : path.join(exts, dir, 'chat', 'media', 'chat.js');
  const GAVE_UP = leftLine(path.basename(file));
  const away = `${file}.away`;
  let isAway = false;
  const takeAway = () => { fs.renameSync(file, away); isAway = true; };
  const putBack = () => { if (!isAway) return; fs.renameSync(away, file); isAway = false; };

  const builds = async (id) => ((await ext('return api.test.pageBuilds();')) || []).find((b) => b.id === id) || null;
  const frontId = () => call(`const t = vscode.window.tabGroups.activeTabGroup.activeTab;
    return t && t.input instanceof vscode.TabInputCustom && t.input.viewType === "agentTower.chat.chat" ? t.input.uri.path.split("/")[1] : null;`);
  /* Opens a new conversation; its pages are the frames that were not there before. */
  let before = new Set();
  const openNew = async () => {
    const was = await frontId();
    before = new Set(page.frames());
    await call('return vscode.commands.executeCommand("agentTower.chat.newConversation");');
    return until(async () => { const f = await frontId(); return f && f !== was && /^ses_/.test(f) ? f : null; }, 30000);
  };
  const closeTab = (id) => call(`const t = vscode.window.tabGroups.all.flatMap((g) => g.tabs).find((x) => x.input instanceof vscode.TabInputCustom && x.input.uri.path.split("/")[1] === arg);
    if (t) await vscode.window.tabGroups.close(t); return true;`, id);
  /* The new conversation's chat page as it is now: whether chat/media/chat.js ran in it, and what its model pill says.
     A page built again is a frame of its own, and the one it replaced is detached. */
  const pageNow = async () => {
    for (const f of page.frames().reverse()) {
      if (before.has(f) || f.isDetached()) continue;
      const s = await f.evaluate(() => (document.getElementById('input') ? {
        ran: typeof window.ChatPage === 'object' && !!window.ChatPage, model: (document.getElementById('model') || {}).textContent || '' } : null)).catch(() => null);
      if (s) return { ...s, frame: f };
    }
    return null;
  };

  /* The frame of conversation `id`'s page over the side bar: with `shown`, the one VS Code shows, else one it keeps
     hidden; null when there is none within `ms`. */
  const sidePage = (id, shown, ms) => until(async () => {
    const area = await page.locator(SIDE).first().boundingBox().catch(() => null);
    if (!area) return null;
    for (const f of page.frames()) {
      try {
        if (f.isDetached() || !f.parentFrame() || !(await f.$('#input'))) continue;
        if ((await f.evaluate(() => document.body.dataset.conversation || '')) !== id) continue;
        const own = await f.frameElement();
        if ((await own.isVisible()) !== shown) continue;
        const view = await f.parentFrame().frameElement();
        const b = view && (await view.isVisible()) ? await view.boundingBox() : null;
        if (b && b.x + b.width / 2 >= area.x && b.x + b.width / 2 <= area.x + area.width) return f;
      } catch (_) { /* detached */ }
    }
    return null;
  }, ms, 200);
  /* Whether the page in frame `f` has its view: its script ran and its model pill names the model. */
  const viewed = (f) => f.evaluate(() => {
    const model = (document.getElementById('model') || {}).textContent || '';
    return typeof window.ChatPage === 'object' && !!window.ChatPage && !!model && !/Loading models/.test(model) ? model : null;
  }).catch(() => null);

  await call('await vscode.commands.executeCommand("notifications.clearAll"); return true;').catch(() => {});
  await missing();
  await sideLeftAsFound(neverShown)(t);

  /* The page whose script does not arrive, in a tab. */
  async function missing() {
    let id = '';
    let id2 = '';
    try {
      takeAway();
      id = (await openNew()) || '';
      if (!check(!!id, 'a new conversation opens in a tab while the page script is missing', id)) return;
      const reported = await until(async () => { const b = await builds(id); return b && b.reports >= 1 ? b : null; }, 30000, 100);
      check(!!reported, 'the page tells the extension that its script did not arrive', await builds(id));
      const bare = await pageNow();
      /* Put back before the first build, 2 s after the report, so that build finds the file. */
      putBack();
      check(!!bare && !bare.ran, `the page has its HTML but chat/media/chat.js did not run in it (${path.basename(file)} missing)`, bare && { ran: bare.ran, model: bare.model });
      if (bare) {
        await shot('rb1-script-missing', { features: ['page whose script did not arrive'],
          expect: 'A chat tab whose page has its layout but no working script: the empty page\'s mark and hint in the middle, the message box at the bottom, and the model pill still reading "Loading models…".',
          part: '#workbench\\.parts\\.editor', settle: 0 });
      }
      const up = await until(async () => { const s = await pageNow(); return s && s.ran && s.model && !/Loading models/.test(s.model) ? s : null; }, 30000, 300);
      check(!!up, 'with the file back, the new page runs its script and shows the model', up && { model: up.model });
      const once = await builds(id);
      check(!!once && once.built === 1 && !once.gaveUp, 'the page was built again only once', once);
      if (up) {
        await up.frame.fill('#input', 'Say: built again and answering');
        await up.frame.press('#input', 'Enter');
        const answered = await until(() => up.frame.evaluate(() => (document.querySelector('#log').textContent.split('built again and answering').length > 2 ? true : null)), 30000);
        check(!!answered, 'the new page sends a message and shows the reply');
        await shot('rb2-built-again', { features: ['page built again'],
          expect: 'The same chat tab, now working: the user message "Say: built again and answering" and the reply "built again and answering" in the log, and the model pill showing the model.',
          part: '#workbench\\.parts\\.editor' });
      }
      await closeTab(id);

      takeAway();
      id2 = (await openNew()) || '';
      if (!check(!!id2, 'a second new conversation opens with the page script missing', id2)) return;
      const seen = {};
      const gaveUp = await until(async () => {
        const b = await builds(id2);
        if (b && b.reports && !seen.r1) seen.r1 = Date.now();
        if (b && b.built >= 1 && !seen.b1) seen.b1 = Date.now();
        if (b && b.built >= 2 && !seen.b2) seen.b2 = Date.now();
        return b && b.gaveUp ? b : null;
      }, 40000, 100);
      check(!!gaveUp && gaveUp.built === 2, 'with the file still missing, the page is built again twice', gaveUp || await builds(id2));
      const firstGap = seen.b1 - seen.r1;
      const secondGap = seen.b2 - seen.b1;
      check(firstGap >= 1500 && firstGap <= 5000 && secondGap >= 9500 && secondGap <= 14000,
        'the builds come about 2 s after the first report and 10 s after the first build', { firstGap, secondGap });
      putBack();
      await sleep(12000);
      const after = await builds(id2);
      const still = await pageNow();
      check(!!after && after.built === 2 && !!still && !still.ran, 'putting the file back later brings no third build', { builds: after, ran: still && still.ran });
      const line = await until(() => { const m = GAVE_UP.exec(logText(logs)); return m && m[1] === id2 ? m[0] : null; }, 10000);
      check(!!line, "the extension's log says it stopped rebuilding the page", line);
      await shot('rb3-left-as-is', { features: ['page left as it is'],
        expect: 'A chat tab whose page never got its script, left as it is after two builds: the layout without a conversation, and the model pill reading "Loading models…".',
        part: '#workbench\\.parts\\.editor' });
    } finally {
      putBack();
      for (const x of [id, id2]) if (x) await closeTab(x).catch(() => {});
    }
  }

  /* A chat page in the secondary side bar that VS Code never shows. */
  async function neverShown() {
    let x = '';
    try {
      /* The notice that the page left as it is above couldn't load would cover the side bar's message box. */
      await call('await vscode.commands.executeCommand("notifications.clearAll"); return true;').catch(() => {});
      await call(`await vscode.commands.executeCommand("${VIEW}.focus"); return true;`).catch(() => {});
      x = (await call(NEW_IN_SIDEBAR)) || '';
      const fx = x ? await sidePage(x, true, 30000) : null;
      const xView = fx ? await until(() => viewed(fx), 30000, 300) : null;
      if (!check(!!xView, 'a new conversation opens in the secondary side bar, its page shown there with its view', { x })) return;
      const host = fx.parentFrame();
      await host.evaluate(lateLoad, x);
      const y = (await call(NEW_IN_SIDEBAR)) || '';
      if (!check(!!y && y !== x, 'another new conversation opens in the side bar in its place', { x, y })) return;
      const late = await until(() => host.evaluate(() => (window.__atLateLoad && window.__atLateLoad.fired ? { ...window.__atLateLoad } : null)), 15000, 100);
      if (!late) {
        console.log('  note  page-rebuild: VS Code wrote the side bar\'s next page into no hidden frame of its webview, so the page shown got no load event; the rest of this part is left out');
        return;
      }
      check(late.conversation === y, 'the page shown gets a load event as the new conversation\'s page is written into its hidden frame', late);
      const hidden = await sidePage(y, false, 2000);
      check(!!hidden, 'VS Code keeps that page in its hidden frame, as when the page before it loads that late', { y });
      /* That frame has the page and lies in a webview on the screen, all frameWith asked of a frame before it left out
         the ones a webview has not shown yet; with no other page of conversation y it was the one handed over. */
      const given = hidden ? await frameWith(page, '#input', 30000, y) : null;
      const givenPending = given ? await pendingFrame(given).catch(() => null) : null;
      const built =await until(async () => { const b = await builds(y); return b && b.views && b.views.built >= 1 ? b : null; }, 15000, 200);
      check(!!built && built.views.built === 1 && !built.views.gaveUp, 'the page, which asked for its view and did not take it, is built again once', built || await builds(y));
      const fy = await sidePage(y, true, 30000);
      const yView = fy ? await until(() => viewed(fy), 30000, 300) : null;
      check(!!yView, 'the page built again is shown in the side bar, with its view', { y, model: yView });
      if (hidden) {
        check(!!given && given !== hidden && givenPending === false && given === fy,
          'frameWith passes over the page kept in the hidden frame and gives the page built again, once it is shown',
          { y, given: !!given, sameAsHidden: given === hidden, pending: givenPending, sameAsShown: !!given && given === fy });
      }
      if (fy && yView) {
        await fy.fill('#input', 'Say: shown at last');
        await fy.press('#input', 'Enter');
        const answered = await until(() => fy.evaluate(() => (document.querySelector('#log').textContent.split('shown at last').length > 2 ? true : null)), 30000);
        check(!!answered, 'and sends a message and shows the reply');
        await shot('rb4-side-built-again', { features: ['page built again in the side bar'], part: SIDE,
          expect: 'The secondary side bar with a chat page that works: the user message "Say: shown at last" and the reply "shown at last" in the log, and the model pill showing the model. Not: the opening block with "Opening…", or an empty side bar.' });
      }
    } finally {
      await call('return vscode.commands.executeCommand("agentTower.chat.closeSidebarConversation");').catch(() => {});
    }
  }
}

module.exports = { run, logText, lateLoad };
