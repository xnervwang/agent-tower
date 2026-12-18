// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Codex's Windows sandbox not set up, on Codex's own page and on Agent Tower's Codex page, for test/vscode/chat/run.js
 * (step cx-winsandbox-official), on Windows only: elsewhere Codex has no such sandbox and the step notes that it is
 * skipped. Both run Codex's own codex (the one the openai.chatgpt extension ships, official() below; on Windows the guard of
 * test/vscode/lib/codex-net-guard.js checks its config.toml before it starts and gives it the guard's proxy) against a
 * model stand-in on 127.0.0.1 that answers at once. A machine where the sandbox was never set up, as a test machine of
 * the pool is, has codex report it notConfigured.
 *
 *   Codex's own page   a VS Code of its own with only that extension: a new chat, what its banner and its approval
 *                      mode button say, and a message sent from it
 *   Agent Tower        the same in this window, on a channel that runs that codex
 *
 * The checks hold Agent Tower to what Codex's own page does: the same banner, the same approval mode, the message sent
 * once with no dialog, and its turn run in Codex's Read only mode, as the turn_context each codex writes in its rollout
 * records it (active_permission_profile). What each page said goes to <out>/cx-winsandbox-official/, with a picture of
 * each page once its message went.
 */
const fs = require('fs');
const http = require('http');
const path = require('path');

/* openai.chatgpt at the version the comparisons pin, or the one AGENT_TOWER_CHAT_CODEX_OFFICIAL names (an id@version,
   or a .vsix, for a machine with no way to the marketplace): lib/cx-compare.js official(). */
const { official } = require('./cx-compare');
const MESSAGE = 'Sandbox check: explain what this folder holds';
const CHANNEL = 'Codex sandbox check';
const BANNER = 'Finish Windows setup to continue';
const BANNER_DETAIL = 'Finish setup before creating files, editing code, or taking actions';
const KEPT_BACK = 'Unable to send message';
/* Codex's composer, by the words of the row under its box, and the names its approval mode button gives. */
const COMPOSER = /Ask for approval|Approve for me|Full access|IDE context/;
const MODE_NAMES = /^(Ask for approval|Approve for me|Full access|Read only|Custom.*)$/;

/* The model stand-in: POST .../responses streams a reply at once. Each request is noted with its last user message,
   its ends trimmed, and the part of the step it came in (`part()`). */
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
      seen.push({ at: Date.now(), part: part(), user });
      const id = `resp_${n}`;
      const message = { type: 'message', id: `msg_${n}`, role: 'assistant', status: 'completed', content: [{ type: 'output_text', text: `Done: ${user}`, annotations: [] }] };
      res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive' });
      sse(res, 'response.created', { response: { id } });
      sse(res, 'response.output_item.added', { output_index: 0, item: { ...message, content: [] } });
      sse(res, 'response.output_text.delta', { output_index: 0, content_index: 0, item_id: message.id, delta: `Done: ${user}` });
      sse(res, 'response.output_item.done', { output_index: 0, item: message });
      sse(res, 'response.completed', { response: { id, usage: { input_tokens: 100, input_tokens_details: { cached_tokens: 0 }, output_tokens: 5,
        output_tokens_details: { reasoning_tokens: 0 }, total_tokens: 105 } } });
      res.end();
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

/* The text of a frame, the text outside its composer, and its buttons. */
function readFrame() {
  const box = document.querySelector('[contenteditable="true"], textarea');
  const inBox = box ? (box.tagName === 'TEXTAREA' ? box.value : box.innerText) : '';
  const text = (document.body ? document.body.innerText : '').slice(0, 20000);
  return { url: location.href, text, box: inBox, outside: inBox ? text.split(inBox).join('') : text,
    buttons: [...document.querySelectorAll('button')].map((b) => (b.innerText || b.getAttribute('aria-label') || '').trim()).filter(Boolean).slice(0, 200) };
}

/* The codex the official extension installed into extensions folder `exts`. */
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

/* The permission profile of each turn codex `home` ran, from the turn_context lines of its rollouts. */
function turnProfiles(home) {
  const out = [];
  const walk = (d) => {
    let names = [];
    try { names = fs.readdirSync(d, { withFileTypes: true }); } catch (_) { return; }
    for (const e of names) {
      const f = path.join(d, e.name);
      if (e.isDirectory()) walk(f);
      else if (/^rollout-.*\.jsonl$/.test(e.name)) {
        for (const line of fs.readFileSync(f, 'utf8').split('\n')) {
          let r = null;
          try { r = JSON.parse(line); } catch (_) { continue; }
          if (r && r.type === 'turn_context' && r.payload) out.push(String((r.payload.active_permission_profile || {}).id || ''));
        }
      }
    }
  };
  walk(path.join(home, 'sessions'));
  return out;
}

/* t: run.js's corpusT with the main window's { page, call } and codexGuard: { program(real, { codexHome, cwd }), env() } */
async function run(t) {
  const { check, shot, until, sleep, out, instance, note, root, page, call, folder } = t;
  if (process.platform !== 'win32') {
    note(`cx-winsandbox-official: Codex's Windows sandbox is set up only on Windows, so the two pages are not compared on ${process.platform}`);
    return;
  }
  const { setting } = require('./window').helpers(call);
  const { readPage } = require('./cx-winsandbox');
  const dir = path.join(out, 'cx-winsandbox-official');
  const offHome = path.join(dir, 'codex-home-official');
  const towerHome = path.join(dir, 'codex-home-tower');
  for (const d of [offHome, towerHome]) fs.mkdirSync(d, { recursive: true });
  let part = 'official';
  const model = await startModel(() => part);
  for (const d of [offHome, towerHome]) fs.writeFileSync(path.join(d, 'config.toml'), configOf(model.url));
  const sent = (p) => model.seen.filter((x) => x.part === p && x.user === MESSAGE).length;
  const result = { official: null, tower: null };
  const save = () => fs.writeFileSync(path.join(dir, 'summary.json'), JSON.stringify({ ...result, requests: model.seen }, null, 2));
  const was = await call('const i = vscode.workspace.getConfiguration("agentTower.chat.codex").inspect("channels"); return i && i.globalValue !== undefined ? i.globalValue : null;');
  let v = null;
  try {
    // Codex's own page; where it cannot be looked at, Agent Tower's still is.
    official: try {
      v = await instance('cx-winsandbox-official', { install: [process.env.AGENT_TOWER_TEST_CODEX_VSIX || official()], tower: false, extra: { CODEX_HOME: offHome } });
      const frames = async () => {
        const got = [];
        for (const f of v.page.frames()) {
          if (!/^vscode-webview:/.test(f.url())) continue;
          try { const r = await f.evaluate(readFrame); if (r.text.trim()) got.push({ f, r }); } catch (_) { /* detached */ }
        }
        return got;
      };
      note(`cx-winsandbox-official: Codex ${await v.call('const x = vscode.extensions.getExtension("openai.chatgpt"); return x ? x.packageJSON.version : "";').catch(() => '')}`);
      await v.call('await vscode.commands.executeCommand("vscode.openWith", vscode.Uri.parse(arg), "chatgpt.conversationEditor"); return true;', 'openai-codex://route/extension/panel/new').catch(() => false);
      const chat = await until(async () => (await frames()).find((x) => COMPOSER.test(x.r.text) && x.r.text.includes(BANNER)) || null, 60000);
      /* The approval mode's button is drawn once the composer has read the conversation's permissions. */
      const named = chat ? await until(async () => { const x = (await frames()).find((y) => y.r.text.includes(BANNER)); return x && x.r.buttons.some((b) => MODE_NAMES.test(b)) ? x : null; }, 20000) : null;
      const shown = (named || chat || {}).r || ((await frames()).find((x) => COMPOSER.test(x.r.text)) || {}).r || null;
      const modeOf = (r) => (r ? r.buttons.find((b) => MODE_NAMES.test(b)) || '' : '');
      result.official = { banner: !!chat && shown.text.includes(BANNER), detail: !!chat && shown.text.includes(BANNER_DETAIL), mode: modeOf(shown) };
      if (!check(!!chat, 'cx-winsandbox-official: Codex\'s own page opens a new chat with its Windows setup banner', { ...result.official, frames: (await frames()).map((x) => x.r.text.slice(0, 400)) })) break official;
      await chat.f.locator('[contenteditable="true"], textarea').first().click({ timeout: 10000 }).catch(() => {});
      await v.page.keyboard.type(MESSAGE).catch(() => {});
      await v.page.keyboard.press('Enter').catch(() => {});
      const asked = await until(() => (sent('official') ? true : null), 60000);
      await sleep(3000);
      const after = (await frames()).find((x) => COMPOSER.test(x.r.text));
      await v.page.screenshot({ path: path.join(dir, '01-official.png') }).catch(() => {});
      await shot('cx-winsandbox-official-01-official', { on: v.page, features: ['cx-winsandbox-official'],
        expect: 'Codex\'s own page in a VS Code with only the Codex extension, on Windows with Codex\'s sandbox not set up: a chat with the message sent and its reply, the banner "Finish Windows setup to continue" over the message box, and the approval mode named in the row under the box.' });
      Object.assign(result.official, { asked: !!asked, sent: sent('official'), dialog: !!after && after.r.outside.includes(KEPT_BACK), profiles: turnProfiles(offHome),
        modeAfter: modeOf(after && after.r) });
      if (!result.official.mode) result.official.mode = result.official.modeAfter;
      fs.writeFileSync(path.join(dir, '01-official.json'), JSON.stringify(after ? after.r : null, null, 2));
      check(result.official.sent === 1 && !result.official.dialog, 'cx-winsandbox-official: on Codex\'s own page the message goes, once, with no dialog', result.official);
    } catch (e) {
      check(false, 'cx-winsandbox-official: the look at Codex\'s own page ran to its end', (e && e.stack) || String(e));
    } finally {
      if (v) await v.close().catch(() => {});
      save();
    }

    // Agent Tower's Codex page, on that codex.
    part = 'tower';
    const real = codexIn(path.join(root, 'exts-cx-winsandbox-official'));
    if (!check(!!real, 'cx-winsandbox-official: the codex of Codex\'s extension is there for Agent Tower\'s channel', real)) return;
    const program = t.codexGuard ? t.codexGuard.program(real, { codexHome: towerHome, cwd: folder }) : real;
    /* Agent Tower starts the program with app-server after the channel's arguments. */
    await setting('agentTower.chat.codex.channels', [{ name: CHANNEL, program, args: [],
      env: { CODEX_HOME: towerHome, CODEX_INTERNAL_APP_SERVER_REMOTE_CONTROL_DISABLED: '1', ...(t.codexGuard ? t.codexGuard.env() : {}) } }]);
    const pageOf = () => until(async () => {
      for (const f of page.frames()) {
        let r = null;
        try { r = await f.evaluate(readPage); } catch (_) { r = null; }
        if (r && r.banner && r.banner.shown) return { f, r };
      }
      return null;
    }, 90000);
    await call('await vscode.commands.executeCommand("workbench.action.closeAllEditors"); await vscode.commands.executeCommand("notifications.clearAll"); return vscode.commands.executeCommand("agentTower.chat.newCodexConversation");').catch(() => {});
    const opened = await pageOf();
    if (!check(!!opened, 'cx-winsandbox-official: a new Codex conversation of Agent Tower\'s, on that codex, shows the Windows setup banner')) return;
    const f = opened.f;
    const named = await until(async () => { const r = await f.evaluate(readPage).catch(() => null); return r && r.mode ? r : null; }, 20000);
    const users = opened.r.users;
    await f.fill('#input', MESSAGE);
    await f.press('#input', 'Enter');
    const asked = await until(() => (sent('tower') ? true : null), 90000);
    const went = await until(async () => { const r = await f.evaluate(readPage).catch(() => null); return r && (r.dialog || r.users > users) ? r : null; }, 20000);
    await sleep(3000);
    const now = await f.evaluate(readPage).catch(() => null);
    await shot('cx-winsandbox-official-02-tower', { features: ['cx-winsandbox-official'],
      expect: 'Agent Tower\'s Codex page in a chat tab, on Windows with Codex\'s sandbox not set up, on the codex of Codex\'s extension: the message sent and its reply, the banner "Finish Windows setup to continue" with Windows\'s logo and Continue over the message box, the approval mode button saying "Ask for approval", and no dialog.' });
    result.tower = { banner: opened.r.banner, mode: named ? named.mode : '', asked: !!asked, sent: sent('tower'), dialog: now ? now.dialog : null, users: now ? now.users : null,
      profiles: turnProfiles(towerHome) };
    save();
    check(result.tower.sent === 1 && !result.tower.dialog && !!went && !went.dialog,
      'cx-winsandbox-official: on Agent Tower\'s Codex page the message goes, once, with no dialog, as on Codex\'s own page', result.tower);
    const off = result.official || {};
    check(result.tower.banner.title === BANNER && result.tower.banner.detail === BANNER_DETAIL && off.banner === true && off.detail === true,
      'cx-winsandbox-official: both pages show Codex\'s banner, "Finish Windows setup to continue" with "Finish setup before creating files, editing code, or taking actions"', { official: off, tower: result.tower.banner });
    check(!!off.mode && result.tower.mode === off.mode, 'cx-winsandbox-official: Agent Tower\'s approval mode button names the mode Codex\'s own page names', { official: off.mode, tower: result.tower.mode });
    const readOnly = (list) => list.length > 0 && list.every((x) => x === ':read-only');
    check(readOnly(result.tower.profiles) && readOnly(off.profiles || []),
      'cx-winsandbox-official: on both pages codex runs the turn in its Read only mode (:read-only in the turn_context of its rollout)', { official: off.profiles, tower: result.tower.profiles });
  } finally {
    save();
    part = 'done';
    await call('return vscode.commands.executeCommand("workbench.action.closeAllEditors");').catch(() => {});
    await setting('agentTower.chat.codex.channels', was).catch(() => {});
    model.close();
  }
}

module.exports = { run, turnProfiles };
