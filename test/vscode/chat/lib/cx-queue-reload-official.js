// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A follow-up queued while a turn runs, through a window reload, on Codex's own page and on Agent Tower's Codex page,
 * for test/vscode/chat/run.js (step cx-queue-reload-official). Both run Codex's own codex (the one the openai.chatgpt
 * extension ships, behind the guard of test/vscode/lib/codex-net-guard.js) against a model stand-in on this machine
 * that takes FIRST_MS to answer a conversation's first message and answers any other at once.
 *
 *   Codex's own page   a VS Code of its own with only that extension: a new chat, its first message, a follow-up typed
 *                      while that turn runs (Codex queues it, its default in VS Code), the window reloaded, the chat
 *                      open again, and WAIT_MS later what the model was sent and what the page shows
 *   Agent Tower        the same in this window, agentTower.chat.runInBackground off as this run's settings have it, on a
 *                      channel that runs that codex; then, where the follow-up was not sent, its row's Steer
 *
 * The check holds Agent Tower to what Codex's own page does: the follow-up sent after the reload, or left waiting for
 * the user, the same number of times. What each page said and was sent goes to <out>/cx-queue-reload-official/, with
 * a picture of each page after the reload.
 */
const fs = require('fs');
const http = require('http');
const path = require('path');

/* openai.chatgpt at the version the comparisons pin, or the one AGENT_TOWER_CHAT_CODEX_OFFICIAL names (an id@version,
   or a .vsix, for a machine with no way to the marketplace): lib/cx-compare.js official(). */
const { official } = require('./cx-compare');
const FIRST = 'Queue check: the first message, answered slowly';
const FOLLOW = 'Queue check: a follow-up queued while the turn runs';
const FIRST_MS = 20000;
const WAIT_MS = 30000;
/* How often Codex's own page sent the follow-up after the reload on Linux and Windows, for a machine where it cannot be
   looked at. */
const OFFICIAL_SENDS = 1;
const CHANNEL = 'Codex queue check';
/* Codex's composer, by the words of the row under its box. */
const COMPOSER = /Ask for approval|Approve for me|Full access|IDE context/;

/* The model stand-in: POST .../responses streams a reply; one whose last user message is FIRST after FIRST_MS. Each
   request is noted with that message, its ends trimmed (Codex's own page ends it with a line break), the part of the
   step it came in (`part()`) and its prompt_cache_key, the conversation's id. A request for a title has its own words
   as its last user message, so it is not taken for the message it names. */
function startModel(part) {
  const seen = [];
  const lastUser = (body) => {
    const input = Array.isArray(body.input) ? body.input : [];
    for (let i = input.length - 1; i >= 0; i--) {
      const m = input[i];
      if (m && m.role === 'user' && Array.isArray(m.content)) {
        const t = m.content.filter((c) => c && c.type === 'input_text').map((c) => c.text).join(' ').trim();
        if (t) return t;
      }
    }
    return '';
  };
  const sse = (res, type, payload) => res.write(`event: ${type}\ndata: ${JSON.stringify({ type, ...payload })}\n\n`);
  const answer = (res, n, text) => {
    if (res.destroyed || res.writableEnded) return;
    const id = `resp_${n}`;
    const message = { type: 'message', id: `msg_${n}`, role: 'assistant', status: 'completed', content: [{ type: 'output_text', text, annotations: [] }] };
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive' });
    sse(res, 'response.created', { response: { id } });
    sse(res, 'response.output_item.added', { output_index: 0, item: { ...message, content: [] } });
    sse(res, 'response.output_text.delta', { output_index: 0, content_index: 0, item_id: message.id, delta: text });
    sse(res, 'response.output_item.done', { output_index: 0, item: message });
    sse(res, 'response.completed', { response: { id, usage: { input_tokens: 100, input_tokens_details: { cached_tokens: 0 }, output_tokens: 5,
      output_tokens_details: { reasoning_tokens: 0 }, total_tokens: 105 } } });
    res.end();
  };
  const server = http.createServer((req, res) => {
    let raw = '';
    req.on('data', (c) => { raw += c; });
    req.on('end', () => {
      if (req.method !== 'POST' || !/\/responses$/.test(req.url.replace(/\?.*/, ''))) {
        res.writeHead(404, { 'Content-Type': 'application/json' });
        res.end('{"error":{"message":"not served here"}}');
        return;
      }
      let body = {};
      try { body = JSON.parse(raw); } catch (_) { body = {}; }
      const n = seen.length;
      const user = lastUser(body);
      seen.push({ at: Date.now(), part: part(), user, key: String(body.prompt_cache_key || '') });
      const text = `Done: ${user}`;
      if (user === FIRST) setTimeout(() => answer(res, n, text), FIRST_MS); else answer(res, n, text);
    });
  });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => {
    server.unref();
    resolve({ url: `http://127.0.0.1:${server.address().port}/v1`, seen, close: () => server.close() });
  }));
}

const configOf = (url) => [
  'model = "gpt-test"', 'model_provider = "local"', '',
  '[model_providers.local]', 'name = "Local"', `base_url = "${url}"`, 'wire_api = "responses"', 'requires_openai_auth = false', '',
  '[analytics]', 'enabled = false', '', '[otel]', 'metrics_exporter = "none"', '', '[features]', 'plugins = false', ''].join('\n');

/* The text of a frame, what its composer holds, the text outside the composer, and its buttons. */
function readFrame() {
  const box = document.querySelector('[contenteditable="true"], textarea');
  const inBox = box ? (box.tagName === 'TEXTAREA' ? box.value : box.innerText) : '';
  const text = (document.body ? document.body.innerText : '').slice(0, 20000);
  return { url: location.href, text, box: inBox, outside: inBox ? text.split(inBox).join('') : text,
    buttons: [...document.querySelectorAll('button')].map((b) => (b.getAttribute('aria-label') || b.innerText || '').trim()).filter(Boolean).slice(0, 200) };
}

/* What an Agent Tower Codex page shows: its conversation, its messages sent, its queued rows with their buttons, and
   whether it says the queue waits. */
function readTower() {
  const words = (e) => (e.innerText || '').replace(/\s+/g, ' ').trim();
  const queued = [...document.querySelectorAll('#log .msg.user.queued-msg')].map((r) => ({ text: words(r.querySelector('.bubble') || r),
    buttons: [...r.querySelectorAll('button')].map((b) => b.getAttribute('aria-label') || b.title || '') }));
  return { agent: document.body.dataset.agent || '', conversation: document.body.dataset.conversation || '', ready: !!document.body.dataset.status,
    working: !!document.getElementById('status') && !document.getElementById('status').hidden,
    users: [...document.querySelectorAll('#log .msg.user:not(.queued-msg)')].map(words), queued,
    paused: !!document.querySelector('.queue-paused'), replies: [...document.querySelectorAll('#log .msg.reply')].map(words) };
}

/* The codex the official extension installed into extensions folder `exts`: the guard's stand-in where there is one. */
function codexIn(exts) {
  let dirs = [];
  try { dirs = fs.readdirSync(exts).filter((d) => /^openai\.chatgpt-/.test(d)); } catch (_) { return ''; }
  for (const d of dirs) {
    const bin = path.join(exts, d, 'bin');
    let plats = [];
    try { plats = fs.readdirSync(bin); } catch (_) { continue; }
    for (const p of plats) for (const n of ['codex', 'codex.exe']) if (fs.existsSync(path.join(bin, p, n))) return path.join(bin, p, n);
  }
  return '';
}

/* t: run.js's corpusT with the main window's { page, call, win } */
async function run(t) {
  const { check, shot, until, sleep, out, instance, note, root, page, call, win } = t;
  const { setting } = require('./window').helpers(call);
  const dir = path.join(out, 'cx-queue-reload-official');
  const offHome = path.join(dir, 'codex-home-official');
  const towerHome = path.join(dir, 'codex-home-tower');
  for (const d of [offHome, towerHome]) fs.mkdirSync(d, { recursive: true });
  let part = 'official';
  const model = await startModel(() => part);
  for (const d of [offHome, towerHome]) fs.writeFileSync(path.join(d, 'config.toml'), configOf(model.url));
  const sent = (p, text, after = 0) => model.seen.filter((x) => x.part === p && x.user === text && x.at >= after).length;
  const result = { official: {}, tower: {} };
  const save = () => fs.writeFileSync(path.join(dir, 'summary.json'), JSON.stringify({ ...result, requests: model.seen }, null, 2));
  let v = null;
  const was = await call('const i = vscode.workspace.getConfiguration("agentTower.chat.codex").inspect("channels"); return i && i.globalValue !== undefined ? i.globalValue : null;');
  try {
    // Codex's own page; where it cannot be looked at, Agent Tower's still is.
    official: try {
      v = await instance('cx-queue-reload-official', { install: [process.env.AGENT_TOWER_TEST_CODEX_VSIX || official()], tower: false, extra: { CODEX_HOME: offHome } });
      const frames = async () => {
        const got = [];
        for (const f of v.page.frames()) {
          if (!/^vscode-webview:/.test(f.url())) continue;
          try { const r = await f.evaluate(readFrame); if (r.text.trim()) got.push({ f, r }); } catch (_) { /* detached */ }
        }
        return got;
      };
      const keep = async (name) => {
        const seen = (await frames()).map((x) => x.r);
        fs.writeFileSync(path.join(dir, `${name}.json`), JSON.stringify(seen, null, 2));
        return seen;
      };
      const withText = (re, ms = 30000) => until(async () => (await frames()).find((x) => re.test(x.r.text)) || null, ms);
      const openRoute = (route) => v.call('await vscode.commands.executeCommand("vscode.openWith", vscode.Uri.parse(arg), "chatgpt.conversationEditor"); return true;', `openai-codex://route${route}`).catch(() => false);
      const tabs = () => v.call('return vscode.window.tabGroups.all.flatMap((g) => g.tabs).map((x) => (x.input && x.input.uri ? x.input.uri.toString() : x.label));').catch(() => []);
      const typeInto = async (words) => {
        const chat = await withText(COMPOSER);
        if (!chat) return false;
        await chat.f.locator('[contenteditable="true"], textarea').first().click({ timeout: 10000 }).catch(() => {});
        await v.page.keyboard.type(words).catch(() => {});
        await v.page.keyboard.press('Enter').catch(() => {});
        return true;
      };
      note(`cx-queue-reload-official: Codex ${await v.call('const x = vscode.extensions.getExtension("openai.chatgpt"); return x ? x.packageJSON.version : "";').catch(() => '')}`);
      await openRoute('/extension/panel/new');
      const typedFirst = await typeInto(FIRST);
      const firstAsked = typedFirst && await until(() => model.seen.find((x) => x.part === 'official' && x.user === FIRST) || null, 40000);
      await sleep(1500);
      const typedFollow = firstAsked && await typeInto(FOLLOW);
      /* Taken once the composer no longer holds it. */
      const shownQueued = typedFollow && await until(async () => { const x = (await frames()).find((y) => COMPOSER.test(y.r.text)); return x && !x.r.box.includes(FOLLOW) ? x : null; }, 15000);
      await sleep(1500);
      const before = await keep('01-official-queued');
      await v.page.screenshot({ path: path.join(dir, '01-official-queued.png') }).catch(() => {});
      result.official.queued = { asked: !!firstAsked, shown: !!shownQueued, sentBeforeReload: sent('official', FOLLOW), key: firstAsked ? firstAsked.key : '', tabs: await tabs() };
      if (!check(!!firstAsked && !!shownQueued && result.official.queued.sentBeforeReload === 0,
        'cx-queue-reload-official: on Codex\'s own page a follow-up typed while the first turn runs waits, not yet sent', { ...result.official.queued, frames: before.map((r) => r.text.slice(0, 400)) })) break official;
      await sleep(1500);
      const reloadedAt = Date.now();
      await v.reload();
      /* The tab comes back on the new chat's route, its composer holding the first message's words; the chat is opened by
         its id, the prompt_cache_key of its requests. */
      await withText(COMPOSER, 40000);
      result.official.tabsAfter = await tabs();
      result.official.tabFirst = await keep('02a-official-tab-after-reload');
      await v.page.screenshot({ path: path.join(dir, '02a-official-tab-after-reload.png') }).catch(() => {});
      const id = result.official.queued.key;
      if (id) await openRoute(`/local/${id}`);
      const back = id && await until(async () => (await frames()).find((x) => x.r.outside.includes(FIRST)) || null, 40000);
      result.official.openedById = id;
      await sleep(Math.max(0, WAIT_MS - (Date.now() - reloadedAt)));
      const after = await keep('02-official-after-reload');
      await shot('cx-queue-reload-official-01-official', { on: v.page, features: ['cx-queue-reload-official'],
        expect: 'Codex\'s own page in a VS Code with only the Codex extension, 30 seconds after a window reload: the chat whose first message was cut by the reload, and the follow-up queued before it, as Codex shows it then (queued, paused, or sent with its reply).' });
      await v.page.screenshot({ path: path.join(dir, '02-official-after-reload.png') }).catch(() => {});
      const page2 = after.find((r) => r.outside.includes(FIRST));
      const firstSend = model.seen.find((x) => x.part === 'official' && x.user === FOLLOW && x.at >= reloadedAt);
      result.official.after = { reopened: !!back, sentAfterReload: sent('official', FOLLOW, reloadedAt), sentInAll: sent('official', FOLLOW),
        secondsAfterReload: firstSend ? Math.round((firstSend.at - reloadedAt) / 100) / 10 : null, firstSentAgain: sent('official', FIRST, reloadedAt),
        text: page2 ? page2.outside.slice(0, 3000) : '', buttons: page2 ? page2.buttons : [] };
      note(`cx-queue-reload-official: Codex's own page sent the follow-up ${result.official.after.sentAfterReload} time(s) in the ${WAIT_MS / 1000} s after the reload`);
      check(!!back, 'cx-queue-reload-official: Codex\'s own page shows the chat again after the reload', result.official.after);
    } catch (e) {
      check(false, 'cx-queue-reload-official: the look at Codex\'s own page ran to its end', (e && e.stack) || String(e));
    } finally {
      if (v) await v.close().catch(() => {});
      save();
    }

    // Agent Tower's Codex page, on that codex.
    part = 'tower';
    const program = codexIn(path.join(root, 'exts-cx-queue-reload-official'));
    if (!check(!!program, 'cx-queue-reload-official: the codex of Codex\'s extension is there for Agent Tower\'s channel', program)) return;
    const background = await call('return vscode.workspace.getConfiguration("agentTower.chat").get("runInBackground");');
    if (!check(background === false, 'cx-queue-reload-official: agentTower.chat.runInBackground is off, so the window runs its own app-server', background)) return;
    /* Agent Tower starts the program with app-server after the channel's arguments. */
    await setting('agentTower.chat.codex.channels', [{ name: CHANNEL, program, args: [],
      env: { CODEX_HOME: towerHome, CODEX_INTERNAL_APP_SERVER_REMOTE_CONTROL_DISABLED: '1' } }]);
    const pageOf = (id = '') => until(async () => {
      for (const f of page.frames()) {
        let r = null;
        try { r = await f.evaluate(readTower); } catch (_) { r = null; }
        if (r && r.agent === 'Codex' && r.ready && (!id || r.conversation === id)) return { f, r };
      }
      return null;
    }, 60000);
    await call('await vscode.commands.executeCommand("workbench.action.closeAllEditors"); await vscode.commands.executeCommand("notifications.clearAll"); return vscode.commands.executeCommand("agentTower.chat.newCodexConversation");').catch(() => {});
    const opened = await pageOf();
    if (!check(!!opened, 'cx-queue-reload-official: a new Codex conversation opens in a tab of Agent Tower')) return;
    const f = opened.f;
    await f.fill('#input', FIRST);
    await f.press('#input', 'Enter');
    const firstAsked = await until(() => model.seen.find((x) => x.part === 'tower' && x.user === FIRST) || null, 90000);
    await sleep(1500);
    await f.fill('#input', FOLLOW);
    await f.press('#input', 'Enter');
    const queuedRow = firstAsked && await until(async () => { const r = await f.evaluate(readTower).catch(() => null); return r && r.queued.some((q) => q.text.includes(FOLLOW)) ? r : null; }, 20000);
    result.tower.queued = { asked: !!firstAsked, shown: !!queuedRow, sentBeforeReload: sent('tower', FOLLOW), conversation: queuedRow ? queuedRow.conversation : '' };
    if (!check(!!firstAsked && !!queuedRow && result.tower.queued.sentBeforeReload === 0,
      'cx-queue-reload-official: on Agent Tower\'s Codex page a follow-up sent while the first turn runs is queued, not yet sent', { ...result.tower.queued, page: queuedRow })) { save(); return; }
    await sleep(1500);
    const reloadedAt = Date.now();
    await win.reload();
    const back = await pageOf(queuedRow.conversation);
    await sleep(Math.max(0, WAIT_MS - (Date.now() - reloadedAt)));
    const now = back ? await back.f.evaluate(readTower).catch(() => null) : null;
    result.tower.after = { reopened: !!back, sentAfterReload: sent('tower', FOLLOW, reloadedAt), page: now };
    if (back) {
      await back.f.hover('#log .msg.user.queued-msg').catch(() => {});
      await shot('cx-queue-reload-official-02-tower', { features: ['cx-queue-reload-official'],
        expect: 'Agent Tower\'s Codex page in a chat tab, 30 seconds after a window reload: the conversation whose first message was cut by the reload, and the follow-up queued before it, as the page shows it then (a queued row with its buttons, or sent with its reply).' });
    }
    note(`cx-queue-reload-official: Agent Tower's Codex page sent the follow-up ${result.tower.after.sentAfterReload} time(s) in the ${WAIT_MS / 1000} s after the reload`);
    const off = result.official.after ? result.official.after.sentAfterReload : null;
    if (off !== null) {
      check(result.tower.after.sentAfterReload === off,
        'cx-queue-reload-official: after a window reload Agent Tower\'s Codex page does with the follow-up queued before it what Codex\'s own page does: sends it as often, or leaves it waiting',
        { official: off, tower: result.tower.after.sentAfterReload });
    } else {
      /* Where Codex's own page could not be looked at (a machine that cannot reach what its page loads), what it did on
         the others: sent once. */
      check(result.tower.after.sentAfterReload === OFFICIAL_SENDS,
        'cx-queue-reload-official: after a window reload Agent Tower\'s Codex page sends the follow-up queued before it once, as Codex\'s own page does where it could be looked at',
        { tower: result.tower.after.sentAfterReload });
    }
    if (result.tower.after.sentAfterReload === 0) {
      const row = now && now.queued.find((q) => q.text.includes(FOLLOW));
      const steerAt = Date.now();
      const pressed = !!row && await back.f.evaluate(() => { const b = document.querySelector('#log .msg.user.queued-msg .queued-act[data-action="steer"]'); if (b) b.click(); return !!b; }).catch(() => false);
      const went = pressed && await until(() => (sent('tower', FOLLOW, steerAt) ? true : null), 40000);
      await sleep(2000);
      result.tower.steer = { row: row || null, pressed, sent: sent('tower', FOLLOW, steerAt) };
      check(!!row && pressed && !!went && result.tower.steer.sent === 1,
        'cx-queue-reload-official: left waiting, the follow-up shows in its queued row after the reload, and that row\'s Steer sends it, once', result.tower.steer);
    }
  } finally {
    save();
    part = 'done';
    await call('return vscode.commands.executeCommand("workbench.action.closeAllEditors");').catch(() => {});
    await setting('agentTower.chat.codex.channels', was).catch(() => {});
    model.close();
  }
}

module.exports = { run };
