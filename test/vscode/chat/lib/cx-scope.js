// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Step cx-scope of test/vscode/chat/run.js: for each switch of a Codex page and each thing the page remembers, how
 * far it reaches (one conversation, one window, every window, Codex's configuration). It runs on the stand-in
 * app-server (test/fake-codex-app-server.js, with test/fake-codex/scope.js) as the only Codex channel, in two windows
 * of one VS Code: window A, the run's own, and window B, opened beside it on the same folder (lib/window.js
 * openWindow). With agentTower.chat.runInBackground off (the run's setting), each window runs its own engine and its
 * own app-server; the global state, the engine's storage folder and the stand-in's request log are the same for both.
 *
 *   window       agentTower.chat.codex.contextWindow goes with the request that starts a conversation, config.toml
 *                left as it is
 *   model        a model picked on a page of window A goes with that conversation's next turn, and is saved with its
 *                effort to config.toml for the conversations started after it, as Codex's composer saves it; the
 *                conversation open in window B keeps its own, and the next one window A starts runs the saved model
 *   recent       Recent models on a page of window B lists the model and effort of the turn a conversation of
 *                window A ran at High, which is neither the effort of window B's conversation nor the default of
 *                any model Codex lists
 *   effort, plan the effort and plan mode picked on a page of window A go with that conversation's next turn alone
 *   focus        Focus view turned on in a conversation of window A is that conversation's alone: off in window B's
 *                conversation and in a new one, and on again when window B opens window A's
 *   speed        a speed picked in one conversation of window A applies to that conversation and is written to
 *                config.toml; another conversation open beside it keeps its own, as each page shows
 *   attachment   a text attached over the box of one conversation shows over no other conversation's box, in
 *                window A or window B
 *   usage banner a usage banner dismissed on one page does not come back there when Codex sends it again, and still
 *                shows on other conversations' pages in either window
 *   meter        with neither agentTower.chat.contextMeter nor agentTower.chat.codex.contextMeter set, a Codex page
 *                has no context meter, like Codex's own page in a new setup; Codex pages follow the shared one where it
 *                is set, and follow agentTower.chat.codex.contextMeter instead once that is set
 *   settings tab the Codex Settings tab does not come back after a reload, like Codex's own settings panel
 *   IDE context  turned off on a page of window A, it reads off on a page of window B once window B is brought to the
 *                front
 *   approval     Approve for me picked in window A is the mode window B's next new conversation starts in; Ask for
 *                approval picked in window A afterwards leaves that conversation in Approve for me: between those two
 *                modes, Codex's composer keeps each conversation's own
 *   up           each window keeps what was typed in it and writes it to the global state at most once a minute and
 *                as it closes; once window A and then window B have written theirs, Up in the empty box of a new
 *                conversation in window A brings back the message window B sent last
 *   draft        a conversation whose tab window A closed with words left in its box has them there when window B
 *                opens it
 *   place        a conversation the sidebar of window A shows again opens at the row it was scrolled to, away from its
 *                end: the sidebar's page is drawn again as after it went to another conversation and back, here by a
 *                reload of window A, the stand-in giving the same history each time (test/fake-codex/scope.js)
 *
 * Window B is closed at the end, the channel setting and the IDE context switch are put back, and the tabs close.
 */
const fs = require('fs');
const path = require('path');
const { readJsonLines } = require('../../../lib/jsonl');

const ROOT = path.join(__dirname, '..', '..', '..', '..');
const FAKE = path.join(ROOT, 'test', 'fake-codex-app-server.js');
/* Threads numbered after the stand-in's process, so that the stand-ins of the two windows never give two conversations
   the same id. */
const OWN_IDS = path.join(ROOT, 'test', 'fake-codex', 'scope.js');
const CHANNEL = 'Codex scope';
const DRAFT = 'Words left for the other window';
const SIDE = { 'agentTower.chat.sidebar': '#workbench\\.parts\\.sidebar', 'agentTower.chat.sidebarSecondary': '#workbench\\.parts\\.auxiliarybar' };
/* How long window B's Recent models may take to show what window A's turn wrote to the global state (step 1c'). */
const RECENT_WAIT_MS = 90000;
/* The text attached over a page's box (step 1c''). */
const ATTACHED = Object.freeze({ name: 'Notes for the scope check', text: 'Kept over this box alone.\n' });
/* A usage banner in the shape of Codex's rateLimitUpsell, for step 1c'''. */
const UPSELL = Object.freeze({ title: 'Usage limit almost reached', markdown: '', dismissible: true, dismissal: { key: 'cx-scope-usage', resetAt: null },
  ctas: [{ label: 'Upgrade', url: 'https://example.com/upgrade' }] });
/* The stand-in's models (the first has a speed) and its ChatGPT sign-in, which offers speeds
   (test/fake-codex/chatgpt.js). */
const CHATGPT = path.join(ROOT, 'test', 'fake-codex', 'chatgpt.js');
const efforts = (...names) => names.map((reasoningEffort) => ({ reasoningEffort, description: '' }));
const MODELS = [
  { id: 'gpt-test', model: 'gpt-test', displayName: 'GPT Test', description: '', hidden: false, isDefault: true, inputModalities: ['text', 'image'], defaultReasoningEffort: 'medium',
    supportedReasoningEfforts: efforts('low', 'medium', 'high'), defaultServiceTier: null, serviceTiers: [{ id: 'fast', name: 'Fast', description: '1.5x speed, increased usage' }] },
  { id: 'gpt-other', model: 'gpt-other', displayName: 'GPT Other', description: '', hidden: false, isDefault: false, inputModalities: ['text'], defaultReasoningEffort: 'low',
    supportedReasoningEfforts: efforts('low', 'medium'), defaultServiceTier: null, serviceTiers: [] },
];
const SIGNED_IN = { models: MODELS, config: {}, account: { account: { type: 'chatgpt', email: 'pat@example.com', planType: 'plus' }, requiresOpenaiAuth: true } };
const CHAT = 'const e = vscode.extensions.getExtension("xnervwang.agent-tower"); const ex = e.isActive ? e.exports : await e.activate(); const api = ex && ex.chat;';

/* What a Codex page shows: its conversation, whether its scripts have run and it is idle, its messages, the IDE context
   button, its approval mode, the words in its box, and where its log is scrolled to: the first row that reaches below
   the log's top, how far below the top that row starts, the start of its words, and whether the log is at its end. */
function readPage() {
  const log = document.getElementById('log');
  const ide = document.getElementById('ideCtx');
  const status = document.getElementById('status');
  const top = log ? log.getBoundingClientRect().top : 0;
  let reading = null;
  for (const n of log ? log.children : []) {
    if (!n.dataset || !n.dataset.id || !n.getClientRects().length) continue;
    const r = n.getBoundingClientRect();
    if (r.bottom - top > 0) { reading = { id: n.dataset.id, offset: Math.round(r.top - top), words: (n.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 60) }; break; }
  }
  const input = document.getElementById('input');
  return { agent: document.body.dataset.agent || '', conversation: document.body.dataset.conversation || '', ready: !!document.body.dataset.status, idle: !status || status.hidden,
    focus: document.body.classList.contains('focus-view'), off: (document.body.dataset.off || '').split(' ').filter(Boolean),
    speeds: window.__cxScopeSpeeds || null,
    users: document.querySelectorAll('#log .msg.user').length, replies: document.querySelectorAll('#log .msg.reply').length,
    ide: !!ide && !ide.hidden && ide.getClientRects().length > 0, mode: (document.getElementById('mode') || {}).value || '', box: input ? input.value : '',
    reading, end: !!log && log.scrollHeight - log.scrollTop - log.clientHeight < 40, tall: log ? log.scrollHeight / Math.max(1, log.clientHeight) : 0 };
}

/* t: { page, call, ext, win, check, shot, until, sleep, out } */
async function run(t) {
  const { page, call, ext, win, check, shot, until, sleep, out } = t;
  const { setting } = require('./window').helpers(call);
  const { reload } = win;
  const dir = path.join(out, 'cx-scope');
  const home = path.join(dir, 'codex-home');
  fs.mkdirSync(home, { recursive: true });
  const log = path.join(dir, 'requests.jsonl');
  const asked = (method) => { try { return readJsonLines(log).filter((r) => r.method === method).map((r) => r.params || {}); } catch (_) { return []; } };
  const textOf = (p) => ((p.input || []).find((c) => c && c.type === 'text') || {}).text || '';
  const was = await call('const i = vscode.workspace.getConfiguration("agentTower.chat.codex").inspect("channels"); return i && i.globalValue !== undefined ? i.globalValue : null;');
  const seen = { a: new Set(), b: new Set() };
  let b = null;
  /* Saves a screenshot of window B beside the step's other results when a check that looks at it fails. */
  const keepB = async (name) => { if (b) await b.page.screenshot({ path: path.join(dir, `b-${name}.png`) }).catch(() => {}); };
  /* Waits for a Codex chat page in `pg` that no step here has used yet, or for the page of conversation `id`, and
     returns it once its scripts have run. */
  const pageIn = (pg, known, id = '') => until(async () => {
    for (const f of pg.frames()) {
      let r = null;
      try { r = await f.evaluate(() => (document.body && document.body.dataset.agent === 'Codex' && document.getElementById('input') && document.body.dataset.status ? document.body.dataset.conversation || '' : null)); } catch (_) { r = null; }
      if (r === null) continue;
      if (id ? r === id : !known.has(r)) return f;
    }
    return null;
  }, 30000);
  const look = (f) => f.evaluate(readPage).catch(() => null);
  /* Sends `words` from page `f` and waits for its turn to end. Returns what the page then shows, with `f` the frame
     that now shows the conversation: a new conversation's first message can replace the page it was typed in. */
  const say = async (pg, f, words, side) => {
    const before = (await look(f)) || { users: 0, conversation: '' };
    await f.fill('#input', words);
    await f.press('#input', 'Enter');
    return until(async () => {
      for (const g of pg.frames()) {
        const r = await look(g);
        if (!r || r.agent !== 'Codex' || !r.ready || !r.conversation) continue;
        const mine = g === f || r.conversation === before.conversation || !seen[side].has(r.conversation);
        if (mine && r.users > before.users && r.idle && r.replies >= r.users) return { ...r, f: g };
      }
      return null;
    }, 30000);
  };
  /* A new Codex conversation in a tab of the window `w` ({ page, call }) and its first message: { f, id }. */
  const startIn = async (w, side, words) => {
    await w.call('await vscode.commands.executeCommand("notifications.clearAll"); return vscode.commands.executeCommand("agentTower.chat.newCodexConversation");').catch(() => {});
    const f = await pageIn(w.page, seen[side]);
    if (!f) return null;
    const done = await say(w.page, f, words, side);
    if (!done) return null;
    seen[side].add(done.conversation);
    return { f: done.f, id: done.conversation };
  };
  try {
    await setting('agentTower.chat.codex.channels', [{ name: CHANNEL, program: process.execPath, args: [FAKE], env: { CODEX_HOME: home, FAKE_CODEX_LOG: log,
      FAKE_CODEX_EXTRA: [OWN_IDS, CHATGPT].join(path.delimiter), FAKE_CODEX_CHATGPT_STATE: JSON.stringify(SIGNED_IN), FAKE_SCOPE_STATE: path.join(dir, 'threads.json') } }]);
    await setting('agentTower.chat.codex.contextWindow', { 'gpt-test': '512K' });
    await call('await vscode.commands.executeCommand("workbench.action.closeAllEditors"); await vscode.commands.executeCommand("notifications.clearAll"); return true;').catch(() => {});
    b = await win.openWindow({ name: 'cx-scope-b' });
    const upB = await until(() => b.call(`${CHAT} return !!(api && api.test);`).catch(() => false), 90000);
    if (!check(!!upB, 'cx-scope: a second window on the same folder opens with Agent Tower in it')) return;

    // 1. The model picked in one conversation.
    const x = await startIn({ page, call }, 'a', 'First in window A');
    const y = x && await startIn(b, 'b', 'First in window B');
    if (!check(!!x && !!y, 'cx-scope: a Codex conversation runs a turn in each window', { x: x && x.id, y: y && y.id })) { await keepB('start'); return; }
    const startedX = asked('thread/start').find((q) => q && q.config && q.config.model_context_window) || null;
    const windowWrites = [...asked('config/batchWrite'), ...asked('config/value/write')].filter((w) => JSON.stringify(w).includes('model_context_window'));
    check(!!startedX && Number(startedX.config.model_context_window) > 0 && !windowWrites.length,
      'cx-scope: agentTower.chat.codex.contextWindow goes with the request that starts a conversation, and config.toml is not written', { start: startedX && startedX.config, writes: windowWrites });
    await x.f.evaluate(() => { const api = window.ChatVsCodeApi(); for (const id of ['codex/gpt-other', 'gpt-other']) api.postMessage({ type: 'setModel', id }); });
    await sleep(800);
    await say(page, x.f, 'After the pick in window A', 'a');
    const ranX = asked('turn/start').filter((p) => p.threadId === x.id).pop() || {};
    check(textOf(ranX) === 'After the pick in window A' && ranX.model === 'gpt-other', "cx-scope: window A's conversation runs its next turn on the model picked in it", ranX);
    await say(b.page, y.f, 'Again in window B', 'b');
    const ranY = asked('turn/start').filter((p) => p.threadId === y.id).pop() || {};
    check(textOf(ranY) === 'Again in window B' && ranY.model !== 'gpt-other', "cx-scope: the other window's open conversation keeps its own model", ranY);
    /* Codex's composer saves a model picked in its model menu, with its effort, to config.toml for the conversations
       started after it (setDefaultModelConfig); the pick writes nothing else. */
    const writes = [...asked('config/batchWrite'), ...asked('config/value/write')];
    const savedModel = writes.filter((w) => (w.edits || []).some((e) => e.keyPath === 'model' && e.value === 'gpt-other')
      && (w.edits || []).some((e) => e.keyPath === 'model_reasoning_effort'));
    check(savedModel.length > 0 && writes.every((w) => savedModel.includes(w)),
      "cx-scope: a model and effort picked in a conversation are saved to config.toml for later conversations, as on Codex's page", writes);

    // 1a. The effort and plan mode picked in one conversation.
    /* GPT Other, the model picked above, takes Low, and Codex lists Low as its default. */
    const settingsBefore = asked('thread/settings/update').length;
    await x.f.evaluate(() => { const api = window.ChatVsCodeApi(); api.postMessage({ type: 'setOption', id: 'effort', value: 'low' }); api.postMessage({ type: 'setOption', id: 'collaborationMode', value: 'plan' }); });
    await sleep(800);
    await say(page, x.f, 'With low effort and a plan', 'a');
    await say(b.page, y.f, 'Still as it was in window B', 'b');
    const effX = asked('turn/start').filter((q) => q.threadId === x.id).pop() || {};
    const effY = asked('turn/start').filter((q) => q.threadId === y.id).pop() || {};
    const keptX = asked('thread/settings/update').slice(settingsBefore).filter((q) => q.threadId === x.id && q.effort === 'low');
    const keptY = asked('thread/settings/update').slice(settingsBefore).filter((q) => q.threadId === y.id && ('effort' in q || 'collaborationMode' in q));
    const effortOf = (q) => q.effort || ((q.collaborationMode || {}).settings || {}).reasoning_effort || '';
    check((keptX.length > 0 || effortOf(effX) === 'low') && (effX.collaborationMode || {}).mode === 'plan' && !keptY.length && effortOf(effY) !== 'low' && (!effY.collaborationMode || effY.collaborationMode.mode !== 'plan'),
      "cx-scope: the effort and plan mode picked in window A's conversation go with its next turn, and window B's conversation keeps its own",
      { x: { effort: effortOf(effX), kept: keptX.length, mode: effX.collaborationMode }, y: { effort: effortOf(effY), kept: keptY, mode: effY.collaborationMode } });
    await x.f.evaluate(() => window.ChatVsCodeApi().postMessage({ type: 'setOption', id: 'collaborationMode', value: 'default' }));
    await sleep(500);

    // 1b. Focus view, kept for the conversation it was turned on in.
    /* The page's own Focus button: it switches the page to Focus view and tells the extension. */
    await x.f.click('#focusBtn', { timeout: 10000 }).catch(() => {});
    const focusX = await until(async () => { const r = await look(x.f); return r && r.focus ? r : null; }, 10000);
    await sleep(800);
    const focusY = await look(y.f);
    check(!!focusX && !!focusY && !focusY.focus, "cx-scope: Focus view turned on in window A's conversation does not turn on in window B's", { x: focusX, y: focusY && focusY.focus });

    // 1c. A speed picked in one conversation, with another open beside it.
    const x2 = await startIn({ page, call }, 'a', 'Second in window A');
    if (check(!!x2, 'cx-scope: a second Codex conversation runs a turn in window A')) {
      const firstX2 = asked('turn/start').find((q) => q.threadId === x2.id) || {};
      check(firstX2.model === 'gpt-other', "cx-scope: once a model is picked, window A's next conversation runs the model that config.toml now names", firstX2);
      /* Both conversations are moved to gpt-test, the model that offers speeds: step 1 moved the first one to another
         model, which the second started on. */
      const movedFrom = asked('thread/settings/update').length;
      for (const f of [x.f, x2.f]) await f.evaluate(() => { const api = window.ChatVsCodeApi(); for (const id of ['codex/gpt-test', 'gpt-test']) api.postMessage({ type: 'setModel', id }); });
      const moved = await until(() => {
        const u = asked('thread/settings/update').slice(movedFrom).filter((q) => q.model === 'gpt-test');
        return [x.id, x2.id].every((id) => u.some((q) => q.threadId === id)) || null;
      }, 15000);
      for (const f of [x.f, x2.f]) await f.evaluate(() => { window.__cxScopeSpeeds = null; window.addEventListener('message', (e) => { if (e.data && e.data.type === 'codexSpeeds') window.__cxScopeSpeeds = e.data; }); });
      const before = asked('thread/settings/update').length;
      await x2.f.evaluate(() => window.ChatVsCodeApi().postMessage({ type: 'codexSpeed', tier: 'fast' }));
      const own = await until(async () => { const r = await look(x2.f); return r && r.speeds && r.speeds.selected === 'fast' ? r : null; }, 15000);
      await sleep(1500);
      const beside = await look(x.f);
      const updates = asked('thread/settings/update').slice(before).filter((q) => 'serviceTier' in q);
      const written = asked('config/batchWrite').some((w) => JSON.stringify(w).includes('"service_tier"') && JSON.stringify(w).includes('fast'));
      check(!!own && written && updates.length === 1 && updates[0].threadId === x2.id && !!beside && (!beside.speeds || !beside.speeds.selected),
        'cx-scope: a speed picked in one conversation applies to it and is written to config.toml; the conversation open beside it keeps its own speed on its page',
        { moved: !!moved, picked: own && own.speeds, beside: beside && beside.speeds, updates, written });
      // 1c'. Recent models, kept for every window: a turn at High in window A, then what window B's page has for it.
      /* What window A writes to the global state reaches window B's when VS Code passes it on, not at once: up to
         RECENT_WAIT_MS. */
      await x2.f.evaluate(() => window.ChatVsCodeApi().postMessage({ type: 'setOption', id: 'effort', value: 'high' }));
      await sleep(800);
      const high = await say(page, x2.f, 'At high in window A', 'a');
      await b.page.bringToFront();
      let recentSeq = 7000;
      let recentB = null;
      const listed = high && await until(async () => {
        const n = ++recentSeq;
        recentB = await y.f.evaluate((seq) => new Promise((done) => {
          const on = (ev) => { const m = ev && ev.data; if (m && m.type === 'cxChromeRecent' && m.seq === seq) { window.removeEventListener('message', on); done(m.rows || []); } };
          window.addEventListener('message', on);
          window.ChatVsCodeApi().postMessage({ type: 'cxChromeRecent', seq });
          setTimeout(() => { window.removeEventListener('message', on); done(null); }, 3000);
        }), n).catch(() => null);
        return Array.isArray(recentB) && recentB.some((r) => r && String(r.model || '').replace(/^codex\//, '') === 'gpt-test' && r.effort === 'high') ? recentB : null;
      }, RECENT_WAIT_MS, 1000);
      check(!!listed, "cx-scope: window B's Recent models lists the model and effort of the turn window A ran at High", { ran: !!high, rows: recentB });
      await page.bringToFront();
    }

    // 1c''. A text attached over one page's box, as an editor command attaches it ('attachText').
    if (x2) {
      const cards = (f) => f.evaluate(() => [...document.querySelectorAll('#attachments .att-chip')].map((c) => (c.querySelector('.att-name') || c).textContent.trim())).catch(() => null);
      const attached = await until(async () => {
        const now = await cards(x2.f);
        if (now && now.includes(ATTACHED.name)) return now;
        await x2.f.evaluate((a) => window.dispatchEvent(new MessageEvent('message', { data: { type: 'attachText', attachments: [a] } })), ATTACHED).catch(() => {});
        return null;
      }, 15000);
      const besideA = await cards(x.f);
      const besideB = await cards(y.f);
      check(!!attached && Array.isArray(besideA) && !besideA.length && Array.isArray(besideB) && !besideB.length,
        "cx-scope: a text attached over one conversation's box shows over no other conversation's box, in either window",
        { attached, besideA, besideB });
      await x2.f.evaluate(() => { for (const b of document.querySelectorAll('#attachments .att-remove')) b.click(); }).catch(() => {});

      // 1c'''. A usage banner dismissed on one page (the host passes Codex's rateLimitUpsell on as 'codexUpsell').
      const banner = (f) => f.evaluate(() => !!document.querySelector('.cx-upsell')).catch(() => null);
      const sendBanner = (f, u) => f.evaluate((v) => window.dispatchEvent(new MessageEvent('message', { data: { type: 'codexUpsell', upsell: v } })), u).catch(() => {});
      const shownX = await until(async () => { if (await banner(x.f)) return true; await sendBanner(x.f, UPSELL); return null; }, 10000);
      /* Pressed in the page: its tab is behind the second conversation's, where a click from outside does not reach. */
      const dismissed = await x.f.evaluate(() => { const b = document.querySelector('.cx-upsell-x'); if (b) b.click(); return !!b; }).catch(() => false);
      for (const f of [x.f, x2.f, y.f]) await sendBanner(f, UPSELL);
      await sleep(300);
      const after = { here: await banner(x.f), beside: await banner(x2.f), b: await banner(y.f) };
      check(!!shownX && dismissed && after.here === false && after.beside === true && after.b === true,
        "cx-scope: a usage banner dismissed on one page does not come back there when Codex sends it again, and still shows on other conversations' pages in either window",
        { shown: !!shownX, dismissed, after });
      for (const f of [x.f, x2.f, y.f]) await sendBanner(f, null);
    }

    // 1d. The context meter of Codex pages.
    const meterWas = await call('const i = vscode.workspace.getConfiguration("agentTower.chat").inspect("contextMeter"); return i && i.globalValue !== undefined ? i.globalValue : null;');
    await setting('agentTower.chat.codex.contextMeter', undefined);
    await setting('agentTower.chat.contextMeter', undefined);
    const freshOff = await until(async () => { const r = await look(x.f); return r && r.off.includes('contextMeter') ? r : null; }, 10000);
    check(!!freshOff, 'cx-scope: with neither agentTower.chat.contextMeter nor agentTower.chat.codex.contextMeter set, a Codex page has no context meter, as Codex\'s own page in a new setup',
      { now: await look(x.f) });
    await setting('agentTower.chat.contextMeter', true);
    const sharedOn = await until(async () => { const r = await look(x.f); return r && !r.off.includes('contextMeter') ? r : null; }, 10000);
    await setting('agentTower.chat.contextMeter', false);
    const sharedOff = await until(async () => { const r = await look(x.f); return r && r.off.includes('contextMeter') ? r : null; }, 10000);
    await setting('agentTower.chat.codex.contextMeter', true);
    const ownOn = await until(async () => { const r = await look(x.f); return r && !r.off.includes('contextMeter') ? r : null; }, 10000);
    check(!!sharedOn && !!sharedOff && !!ownOn, 'cx-scope: a Codex page follows agentTower.chat.contextMeter until agentTower.chat.codex.contextMeter is set, and then follows the latter',
      { sharedOn: !!sharedOn, sharedOff: !!sharedOff, ownOn: !!ownOn, now: await look(x.f) });
    await setting('agentTower.chat.codex.contextMeter', undefined);
    await setting('agentTower.chat.contextMeter', meterWas === null ? undefined : meterWas);

    // 2. The IDE context switch.
    const ideA = await until(async () => { const r = await look(x.f); return r && r.ide ? r : null; }, 10000);
    const ideB = await until(async () => { const r = await look(y.f); return r && r.ide ? r : null; }, 10000);
    if (check(!!ideA && !!ideB, 'cx-scope: IDE context is on on both pages', { a: await look(x.f), b: await look(y.f) })) {
      await x.f.evaluate(() => window.ChatVsCodeApi().postMessage({ type: 'setIdeContext', on: false }));
      const offA = await until(async () => { const r = await look(x.f); return r && !r.ide ? r : null; }, 10000);
      check(!!offA, 'cx-scope: once IDE context is turned off in window A, its page shows it off', await look(x.f));
      await b.page.bringToFront();
      const focusedB = await until(async () => ((await b.call('return vscode.window.state.focused;').catch(() => null)) === true) || null, 10000, 200);
      const offB = await until(async () => { const r = await look(y.f); return r && !r.ide ? r : null; }, 15000);
      if (!check(!!offB, 'cx-scope: window B\'s page shows IDE context off too, once window B comes to the front', { page: await look(y.f), focused: !!focusedB })) await keepB('ide');
      await page.bringToFront();
      await x.f.evaluate(() => window.ChatVsCodeApi().postMessage({ type: 'setIdeContext', on: true }));
      await until(async () => { const r = await look(x.f); return r && r.ide ? r : null; }, 10000);
    }

    // 3. The approval mode picked last.
    await x.f.evaluate(() => window.ChatVsCodeApi().postMessage({ type: 'setOption', id: 'mode', value: 'auto-review' }));
    await sleep(1000);
    const z = await startIn(b, 'b', 'Second in window B');
    const startZ = z ? asked('thread/start').pop() || {} : {};
    check(!!z && startZ.approvalsReviewer === 'auto_review', "cx-scope: Approve for me picked in window A is the mode window B's next new conversation starts in", startZ);
    // 3b. Up on a new conversation's page with no message of its own: the messages sent in any Codex conversation.
    /* Each window writes what was typed in it to the global state at most once a minute and as it closes
       (src/host/prompt-recall.js). Here each window writes its list the way it does on closing: window A first,
       then window B once it has window A's, so that window A's list ends with the message window B sent last. */
    const listIn = (w) => w.call(`${CHAT} return await api.test.prompts("codex");`).catch(() => null);
    const wroteA = await call(`${CHAT} return await api.test.flushPrompts();`).catch((e) => ({ error: e.message }));
    /* Window A's own list right after its write: read until it has an entry, with what the first read gave kept, so
       that a read that comes back empty or fails shows as such. */
    let firstA;
    const ownA = await until(async () => {
      const l = await call(`${CHAT} return await api.test.prompts("codex");`).catch((e) => ({ error: String((e && e.message) || e).slice(0, 300) }));
      if (firstA === undefined) firstA = Array.isArray(l) ? { entries: l.length } : l;
      return Array.isArray(l) && l.length ? l : null;
    }, 10000, 200);
    const lastA = (ownA || []).slice(-1)[0];
    if (!firstA || firstA.error || !firstA.entries) console.log(`  note  cx-scope: window A's first read of its own list after its write gave ${JSON.stringify(firstA)}`);
    const hadA = await until(async () => { const l = await listIn(b); return Array.isArray(l) && l.includes(lastA) ? l : null; }, 20000, 200);
    const wroteB = await b.call(`${CHAT} return await api.test.flushPrompts();`).catch((e) => ({ error: e.message }));
    const inA = await until(async () => { const l = await listIn({ call }); return Array.isArray(l) && l[l.length - 1] === 'Second in window B' ? l : null; }, 20000, 200);
    check(!!lastA && !!hadA && !!inA, "cx-scope: once each window has written what was typed in it, the other window has it too, and window B's last message is last in window A's list",
      { wroteA, wroteB, lastA, firstA, b: hadA ? 'has it' : await listIn(b), a: inA || await listIn({ call }) });
    await call('return vscode.commands.executeCommand("agentTower.chat.newCodexConversation");').catch(() => {});
    const blank = await pageIn(page, seen.a);
    let upped = null;
    if (blank) {
      await blank.click('#input', { timeout: 10000 }).catch(() => {});
      await page.keyboard.press('ArrowUp').catch(() => {});
      upped = await until(async () => { const r = await look(blank); return r && r.box ? r : null; }, 5000);
    }
    check(!!upped && upped.box === 'Second in window B', 'cx-scope: Up in the empty box of a new conversation brings back the message sent last in any Codex conversation, here window B\'s', upped || (blank ? await look(blank) : null));
    if (blank) await blank.fill('#input', '').catch(() => {});
    const focusZ = z ? await look(z.f) : null;
    check(!!focusZ && !focusZ.focus, 'cx-scope: a new conversation starts with Focus view as agentTower.chat.focusView says, not as another conversation has it', focusZ && focusZ.focus);
    await x.f.evaluate(() => window.ChatVsCodeApi().postMessage({ type: 'setOption', id: 'mode', value: 'ask' }));
    await sleep(500);
    // 3c. Between Ask for approval and Approve for me, a conversation keeps its own mode.
    if (z) {
      const turnsBefore = asked('turn/start').length;
      const again = await say(b.page, z.f, 'Third in window B', 'b');
      const turnZ = asked('turn/start').slice(turnsBefore).find((q) => q.threadId === z.id) || null;
      const shownZ = again ? await look(again.f) : null;
      if (!check(!!turnZ && turnZ.approvalsReviewer !== 'user' && !!shownZ && shownZ.mode === 'auto-review',
        "cx-scope: Ask for approval picked last in window A leaves window B's conversation in Approve for me, and its next turn carries no other mode",
        { turn: turnZ && { approvalPolicy: turnZ.approvalPolicy, approvalsReviewer: turnZ.approvalsReviewer }, mode: shownZ && shownZ.mode })) await keepB('asking-modes');
    }

    // 4. A draft left in a conversation window A closes.
    await x.f.fill('#input', DRAFT);
    await sleep(800);
    /* Its tab keeps the resource it had while the conversation waited for its first message, so it is closed with all
       of window A's editors (the second conversation's and the new one's among them), not by the conversation's id. */
    await call('return vscode.commands.executeCommand("workbench.action.closeAllEditors");').catch(() => {});
    await until(() => asked('thread/unsubscribe').some((p) => p.threadId === x.id), 15000);
    await b.call('return vscode.commands.executeCommand("agentTower.chat.openConversation", arg);', x.id).catch(() => {});
    const xB = await pageIn(b.page, new Set(), x.id);
    const draftB = xB && await until(async () => { const r = await look(xB); return r && r.box === DRAFT ? r : null; }, 15000);
    if (!check(!!draftB, 'cx-scope: a conversation window A closed with words left in its box has them there when window B opens it', xB ? await look(xB) : null)) await keepB('draft');
    check(!!draftB && draftB.focus, 'cx-scope: opened in window B, that conversation still has the Focus view turned on for it in window A', draftB && draftB.focus);
    if (xB) await xB.fill('#input', '').catch(() => {});

    // 5. Where the sidebar's conversation was scrolled to, kept when its page is drawn again.
    await call('await vscode.commands.executeCommand("workbench.action.closeAllEditors"); return vscode.commands.executeCommand("agentTower.chat.newCodexConversationInSidebar");').catch(() => {});
    const sp = await pageIn(page, seen.a);
    let p = '';
    if (sp) {
      let f = sp;
      for (let n = 1; n <= 4; n++) {
        const r = await say(page, f, `Sidebar message ${n}`, 'a');
        if (!r) break;
        f = r.f;
        seen.a.add(r.conversation);
        if (n === 4) p = r.conversation;
      }
    }
    /* Reloads the window and waits for the sidebar to draw its conversation again from the stand-in's history. */
    const drawnAgain = async () => {
      await reload();
      const shows = await until(async () => { const v = await ext('return api.test.sidebar();').catch(() => null); return v && v.current === p ? v : null; }, 60000);
      const f = shows && await pageIn(page, new Set(), p);
      return f ? until(async () => { const r = await look(f); return r && r.users >= 4 && r.replies >= 4 && r.reading ? { ...r, f } : null; }, 30000) : null;
    };
    const first = p ? await drawnAgain() : null;
    if (check(!!first && first.tall > 2, 'cx-scope: a Codex conversation the sidebar shows is drawn again after a reload with a log over two screens long', first)) {
      await first.f.evaluate(() => { const l = document.getElementById('log'); l.scrollTop = Math.round((l.scrollHeight - l.clientHeight) * 0.4); });
      await sleep(1500);
      const left = await look(first.f);
      await call('return vscode.commands.executeCommand("agentTower.chat.openCodexSettings");').catch(() => {});
      const settingsTab = 'return vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.label === "Codex Settings").length;';
      const opened = await until(async () => ((await call(settingsTab).catch(() => 0)) > 0) || null, 15000);
      const again = await drawnAgain();
      const tabsAfter = await call(settingsTab).catch(() => null);
      check(!!opened && tabsAfter === 0, 'cx-scope: the Codex Settings tab does not come back after a reload, like Codex\'s own settings panel', { opened: !!opened, after: tabsAfter });
      await sleep(1000);
      const now = again ? await look(again.f) : null;
      check(!!left && !!left.reading && !left.end && !!now && !!now.reading && !now.end && now.reading.words === left.reading.words && Math.abs(now.reading.offset - left.reading.offset) <= 40,
        'cx-scope: drawn again, the sidebar\'s conversation opens at the row it was scrolled to, away from its end', { left: left && left.reading, now: now && now.reading, end: now && now.end });
      const where = await ext('return api.test.sidebar();').catch(() => null);
      await page.mouse.move(2, 450);
      await shot('cx-scope-01-place', { features: ['cx-scope'], part: SIDE[(where || {}).viewId] || null,
        expect: 'The Agent Tower Chat view in the side bar shows a Codex conversation whose replies read "Line 1 of the answer to Sidebar message …" and so on, scrolled to somewhere in its middle rather than its end, with the Jump to bottom button over the log.' });
    }
  } finally {
    await call('return vscode.commands.executeCommand("agentTower.chat.closeSidebarConversation");').catch(() => {});
    await call('return vscode.commands.executeCommand("workbench.action.closeAllEditors");').catch(() => {});
    if (b) await b.close().catch(() => {});
    await page.bringToFront().catch(() => {});
    await setting('agentTower.chat.codex.channels', was).catch(() => {});
    await setting('agentTower.chat.codex.contextWindow', undefined).catch(() => {});
  }
}

module.exports = { run, readPage };
