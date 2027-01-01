// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The secondary side bar's chat page of one conversation after the side bar went to another one, for
 * test/vscode/chat/run.js. The side bar's conversations share one webview, and VS Code keeps the page shown before on
 * the screen until the next conversation's page has loaded; what that page sends meanwhile must not reach the next
 * conversation (chat/src/ui/chat-panel.js ownsMessage).
 *
 * First the page shown before is kept on the screen as page-rebuild.js does it (its load event late, so that VS Code
 * keeps the pages the side bar is given next, the opening block's and the next conversation's, in its hidden frame
 * until the next conversation's page is built again; lateLoadAgain): a draft typed on it is kept as its own
 * conversation's draft and not as the next one's, a message sent on it does not reach the next conversation and stays
 * in its box (no panel takes it, media/chat.js sendTaken), and the page gets none of the next conversation's messages;
 * the next conversation's own page then sends, its box empty again at once. Then, with no such help, a draft typed
 * into the side bar's conversation 0, 100 and 200 ms before a new conversation takes the side bar, within the 300 ms
 * the page waits before it saves a draft: the conversation typed into keeps it as its draft, which its box has when it
 * opens in a tab, and neither the new conversation's box nor its draft, in the side bar or once it opens in a tab, has
 * the words. The side bar is left as the step found it.
 */
const { NEW_IN_SIDEBAR } = require('./window');
const { sideLeftAsFound } = require('./editor-room');

const SIDE = '#workbench\\.parts\\.auxiliarybar';
const VIEW = 'agentTower.chat.sidebarSecondary';

/*
 * Runs in the frame of the side bar's webview (VS Code's pre/index.html), `from` being the conversation whose page is
 * on the screen. VS Code writes each page it is given into a hidden frame of its own ('pending-frame'), then arms one
 * timer of 200 ms for the whole webview and hooks that page's load event, either of which shows the page in place of
 * the one on the screen; a load event of any of its frames stops the timer. As page-rebuild.js lateLoad, the page on
 * the screen gets a load event, as it would if it were still loading, but at the moment VS Code hooks the hidden
 * page's load event, just after it armed the timer: the timer stops, and the hidden page's own load event then finds
 * none and shows nothing, however soon that page loads. Every page VS Code writes there is held so, among them the
 * opening block's page the side bar shows first while the next conversation opens (chat/src/host/chat-editor.js
 * splash), which loads at once and would otherwise take the place of the page on the screen whenever the next
 * conversation takes longer to open than that page takes to load. Once the next conversation's chat page is held (a
 * page with the message box whose conversation is not `from`), no later page is, so that the one built again for it
 * (chat/src/ui/page-rebuild.js) shows. window.__atLateAgain says whether that page was held, for which conversation,
 * and how many pages were. Armed again on each call.
 */
function lateLoadAgain(from) {
  const state = { armed: true, fired: false, conversation: '', held: 0 };
  window.__atLateAgain = state;
  const hold = (frame) => {
    if (!state.armed || window.__atLateAgain !== state || frame.id !== 'pending-frame') return;
    const doc = frame.contentDocument;
    const conversation = doc && doc.body ? doc.body.dataset.conversation || '' : '';
    if (conversation === from) return;
    const shown = document.getElementById('active-frame');
    if (!shown || !shown.contentWindow) return;
    shown.contentWindow.dispatchEvent(new Event('load'));
    state.held++;
    if (!conversation || !doc.getElementById('input')) return;
    state.armed = false;
    state.fired = true;
    state.conversation = conversation;
  };
  const seen = new WeakSet();
  const watch = (frame) => {
    if (seen.has(frame) || !frame.contentWindow) return;
    seen.add(frame);
    /* The first DOMContentLoaded is that of the empty page VS Code loads into the frame (fake.html) and then writes the
       page it was given into; it hooks that page's load event on the same window afterwards. */
    frame.contentWindow.addEventListener('DOMContentLoaded', () => {
      const own = frame.contentWindow;
      if (!own || own.__atHolds) return;
      own.__atHolds = true;
      const add = own.addEventListener;
      own.addEventListener = function heldAdd(type, ...rest) {
        const r = add.call(this, type, ...rest);
        if (type === 'load') hold(frame);
        return r;
      };
    });
  };
  for (const f of document.querySelectorAll('iframe')) watch(f);
  new MutationObserver(() => { for (const f of document.querySelectorAll('iframe')) watch(f); }).observe(document.body, { childList: true });
  return true;
}

/* Runs in a chat page: keeps what the page is sent, with the conversation a 'conversations' message names as the page's. */
function keepReceived() {
  window.__atReceived = [];
  window.addEventListener('message', (e) => {
    const m = e.data || {};
    window.__atReceived.push({ t: Date.now(), type: m.type, self: m.self && typeof m.self.sessionId === 'string' ? m.self.sessionId : '' });
  });
  return true;
}

/* t: { page, call, ext, check, shot, until, sleep } */
async function run(t) {
  const { page, call, ext, check, shot, until, sleep } = t;
  const kept = (id) => ext('return api.test.keptDraft(arg);', id);
  const current = async () => (((await ext('return api.test.sidebar();').catch(() => null)) || {}).current || '');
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
  }, ms, 100);
  /* The chat page of conversation `id` in a tab of the editor, once VS Code shows it. */
  const tabPage = (id, ms) => until(async () => {
    for (const f of page.frames()) {
      try {
        if (f.isDetached() || !(await f.$('#input'))) continue;
        if ((await f.evaluate(() => document.body.dataset.conversation || '')) !== id) continue;
        if (await (await f.frameElement()).isVisible()) return f;
      } catch (_) { /* detached */ }
    }
    return null;
  }, ms, 200);
  /* Whether the page in frame `f` has its view: its script ran and its model pill names the model. */
  const viewed = (f) => f.evaluate(() => {
    const model = (document.getElementById('model') || {}).textContent || '';
    return typeof window.ChatPage === 'object' && !!window.ChatPage && !!model && !/Loading models/.test(model) ? model : null;
  }).catch(() => null);
  const boxOf = (f) => f.evaluate(() => (document.getElementById('input') || {}).value || '').catch(() => null);
  const logOf = (f) => f.evaluate(() => (document.getElementById('log') || {}).textContent || '').catch(() => '');
  const closeSide = () => call('return vscode.commands.executeCommand("agentTower.chat.closeSidebarConversation");').catch(() => {});
  const closeTab = (id) => call(`const t = vscode.window.tabGroups.all.flatMap((g) => g.tabs).find((x) => x.input instanceof vscode.TabInputCustom && x.input.uri.path.split("/")[1] === arg);
    if (t) await vscode.window.tabGroups.close(t); return true;`, id).catch(() => {});
  const showSide = () => call(`await vscode.commands.executeCommand("${VIEW}.focus"); return true;`).catch(() => {});
  /* A new conversation in the side bar whose page is shown there with its view: its id and frame, or null. */
  const sideNew = async () => {
    const id = (await call(NEW_IN_SIDEBAR)) || '';
    const f = id ? await sidePage(id, true, 30000) : null;
    return f && (await until(() => viewed(f), 30000, 300)) ? { id, f } : null;
  };

  await call('await vscode.commands.executeCommand("notifications.clearAll"); return true;').catch(() => {});
  await sideLeftAsFound(async () => {
    try {
      await showSide();
      await heldOnScreen();
      await typedJustBefore();
    } finally { await closeSide(); }
  })(t);

  /* The page shown before kept on the screen while the next conversation's page loads hidden. */
  async function heldOnScreen() {
    const x = await sideNew();
    if (!check(!!x, 'a new conversation opens in the secondary side bar, its page shown there with its view')) return;
    const host = x.f.parentFrame();
    await x.f.evaluate(keepReceived);
    await host.evaluate(lateLoadAgain, x.id);
    const opened = Date.now();
    const y = (await call(NEW_IN_SIDEBAR)) || '';
    if (!check(!!y && y !== x.id, 'another new conversation takes the side bar', { x: x.id, y })) return;
    const late = await until(() => host.evaluate(() => (window.__atLateAgain && window.__atLateAgain.fired ? { ...window.__atLateAgain } : null)), 15000, 50);
    if (!check(!!late, 'the new conversation\'s page is written into a hidden frame of the side bar\'s webview and held there, the page shown before on the screen',
      await host.evaluate(() => window.__atLateAgain || null).catch(() => null))) return;
    const xShown = await x.f.frameElement().then((e) => e.isVisible()).catch(() => false);
    if (!check(xShown && (await current()) === y, 'the side bar holds the new conversation while the page shown before is still on the screen', { xShown, current: await current(), y, held: late.held })) return;
    const tok = `p${Date.now().toString(36)}`;
    await x.f.click('#input');
    await x.f.type('#input', `Say: typed on the page before ${tok}`, { delay: 5 });
    /* Past the page's 300 ms before it saves the draft. */
    await sleep(700);
    const draft = await kept(y);
    check(!String(draft || '').includes(tok), 'a draft typed on the page shown before is not kept as the new conversation\'s', { draft });
    const xDraft = await kept(x.id);
    check(String(xDraft || '').includes(tok), 'it is kept as the draft of the conversation that page is for', { draft: xDraft });
    await x.f.press('#input', 'Enter');
    await sleep(800);
    const received = await x.f.evaluate((at) => (window.__atReceived || []).filter((m) => m.t >= at), opened).catch(() => null);
    check(Array.isArray(received) && !received.some((m) => m.type === 'reset' || m.type === 'update' || m.self === y),
      'the page shown before gets none of the new conversation\'s messages', received);
    const heldBox = await boxOf(x.f);
    check(String(heldBox || '').includes(tok), 'a message sent on it, which no panel takes, stays in its box', { box: heldBox });
    const fy = await sidePage(y, true, 30000);
    const yView = fy ? await until(() => viewed(fy), 30000, 300) : null;
    if (!check(!!yView, 'the new conversation\'s page is shown in the side bar, with its view', { y })) return;
    await sleep(3000);
    check(!(await logOf(fy)).includes(tok), 'a message sent on the page shown before does not reach the new conversation');
    const xAfter = await kept(x.id);
    check(String(xAfter || '').includes(tok), 'and its words are still that conversation\'s draft once the page before has gone', { draft: xAfter });
    const own = `own page ${tok}`;
    await fy.fill('#input', `Say: ${own}`);
    const pressed = Date.now();
    await fy.press('#input', 'Enter');
    const emptied = await until(async () => ((await boxOf(fy)) === '' ? Date.now() - pressed : null), 2000, 20);
    check(emptied !== null, 'the new conversation\'s own page takes its message: the box is empty again at once', { ms: emptied, box: await boxOf(fy) });
    const answered = await until(() => fy.evaluate((w) => ((document.getElementById('log') || {}).textContent.split(w).length > 2 ? true : null), own), 30000);
    check(!!answered, 'the new conversation\'s own page sends a message and shows the reply');
    await shot('sp1-side-own-page', { features: ['the side bar\'s page takes only its own page\'s messages'], part: SIDE,
      expect: `The secondary side bar with one conversation: the user message "Say: ${own}" and the reply "${own}" in the log, and no message "Say: typed on the page before …". Not: an empty side bar or the opening block.` });
  }

  /* A draft typed into the side bar's conversation, then a new conversation at once, `wait` ms after the last key. */
  async function typedJustBefore() {
    for (const wait of [0, 100, 200]) {
      await showSide();
      const x = await sideNew();
      if (!check(!!x, `a new conversation opens in the side bar with its view (${wait} ms)`)) return;
      const tok = `d${wait}x${Date.now().toString(36)}`;
      await x.f.click('#input');
      await x.f.type('#input', `draft before ${tok}`, { delay: 5 });
      if (wait) await sleep(wait);
      const next = await sideNew();
      if (!check(!!next, `another new conversation takes the side bar ${wait} ms after the last key, its page shown with its view`)) return;
      await sleep(1500);
      const box = await boxOf(next.f);
      const draft = await kept(next.id);
      check(box === '' && !String(draft || '').includes(tok), `the new conversation's box and draft do not have the words typed into the one before (${wait} ms)`, { box, draft });
      const own = await kept(x.id);
      check(String(own || '').includes(tok), `the one before keeps them as its own draft (${wait} ms)`, { draft: own });
      await closeSide();
      await call('return vscode.commands.executeCommand("agentTower.chat.openConversation", arg);', next.id).catch(() => {});
      const tab = await tabPage(next.id, 20000);
      if (check(!!tab, `the new conversation opens in a tab (${wait} ms)`)) {
        await sleep(2500);
        const inTab = await boxOf(tab);
        check(inTab === '', `and its box there does not have them either (${wait} ms)`, { box: inTab });
      }
      await closeTab(next.id);
      await call('return vscode.commands.executeCommand("agentTower.chat.openConversation", arg);', x.id).catch(() => {});
      const xTab = await tabPage(x.id, 20000);
      if (check(!!xTab, `the one before opens in a tab (${wait} ms)`)) {
        const back = await until(async () => (String((await boxOf(xTab)) || '').includes(tok) ? await boxOf(xTab) : null), 5000, 200);
        check(!!back, `and its box there has the words typed into it (${wait} ms)`, { box: back || await boxOf(xTab) });
      }
      await closeTab(x.id);
    }
  }
}

module.exports = { run, lateLoadAgain };
