// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * cx-ask-live: a question Codex's model asks with request_user_input, on Codex itself: the codex program of the version
 * test/codex-protocol.json records, taken from npm (test/codex-against-latest.js fromNpm), or on a machine with no way
 * to npm the one AGENT_TOWER_CHAT_CODEX_PROGRAM names, once it says it is that version, runs the conversation, and
 * the model behind it is a stand-in on 127.0.0.1 named in the config.toml of the window's Codex home, with
 * features.default_mode_request_user_input and tools.experimental_request_user_input.enabled on, so that Codex offers
 * the tool in its default mode. Codex 0.177 and later ask such a question without blocking (isBlocking false), Codex
 * answering it by itself when nobody does.
 *
 * Once in a tab and once in the side bar, in a new conversation: the message ASK_MESSAGE, which the stand-in answers by
 * searching for the tool and then calling it with QUESTION and its two options; the page shows the question as a card
 * over the message box with the question, both options and Submit answer, and nothing of Couldn't show this part;
 * Staging picked and the answer submitted, Codex hands the answer to the model in the next request, and the reply the
 * stand-in gives for it, REPLY, ends the turn with the card gone from over the message box.
 *
 * The step puts back what it changes: agentTower.chat.codex.channels, the colour theme and config.toml.
 *
 * The channel's program is the one test/vscode/lib/codex-net-guard.js puts in place of that codex (t.codexGuard, from
 * run.js), made once config.toml is written: it checks that configuration before codex starts and sends codex's
 * connections to the guard's proxy, and on Windows, where it is codex itself, the channel's env carries the proxy.
 */
const cp = require('child_process');
const fs = require('fs');
const http = require('http');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..', '..', '..');
const { fromNpm } = require(path.join(ROOT, 'test', 'codex-against-latest.js'));
const { sideLeftAsFound } = require('./editor-room');
const VERSION = JSON.parse(fs.readFileSync(path.join(ROOT, 'test', 'codex-protocol.json'), 'utf8')).codex;

const PROVIDER = 'askstand';
const MODEL = 'gpt-5.5';
const CHANNEL = `Codex ${VERSION} (cx-ask-live)`;
const ASK_MESSAGE = 'Ask me which config to change.';
const QUESTION = 'Which config should I change?';
const OPTIONS = [{ label: 'Staging', description: 'The staging config' }, { label: 'Production', description: 'The production config' }];
const PICK = 'Staging';
const REPLY = `Changing the ${PICK} config.`;
/* What a page shows where a part of it could not be drawn (chat.js's error boundary). */
const BROKEN = /Something went wrong|Couldn.t show this part|Error rendering content/;

/*
 * The model behind Codex: POST .../responses is answered with a streamed response of the Responses API. A request of a
 * turn (one that gives the model tools) takes the first entry of `state.queue`, the output items to stream or a
 * function of the request's body that returns them; any other request, and a turn's once the queue is empty, gets the
 * message Done. Every request is kept in `seen`. Anything else gets 404.
 */
function startModel() {
  const seen = [];
  const state = { queue: [] };
  const sse = (res, type, payload) => res.write(`event: ${type}\ndata: ${JSON.stringify({ type, ...payload })}\n\n`);
  const turnOf = (body) => {
    try {
      const b = JSON.parse(body);
      return (Array.isArray(b.tools) && b.tools.length > 0) || (Array.isArray(b.input) && b.input.some((x) => x && x.type === 'additional_tools'));
    } catch (_) { return false; }
  };
  const stream = (res, n, items) => {
    const id = `resp_${n}`;
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive' });
    sse(res, 'response.created', { response: { id } });
    items.forEach((given, i) => {
      const it = { id: `${given.type}_${n}_${i}`, ...given };
      if (it.type === 'message') {
        sse(res, 'response.output_item.added', { output_index: i, item: { ...it, content: [] } });
        sse(res, 'response.output_text.delta', { item_id: it.id, output_index: i, content_index: 0, delta: it.content.map((c) => c.text).join('') });
      } else sse(res, 'response.output_item.added', { output_index: i, item: it });
      sse(res, 'response.output_item.done', { output_index: i, item: it });
    });
    sse(res, 'response.completed', { response: { id, usage: { input_tokens: 1200, input_tokens_details: { cached_tokens: 0 }, output_tokens: 20,
      output_tokens_details: { reasoning_tokens: 0 }, total_tokens: 1220 } } });
    res.end();
  };
  const server = http.createServer((req, res) => {
    let body = '';
    req.on('data', (c) => { body += c; });
    req.on('end', () => {
      const responses = req.method === 'POST' && /\/responses$/.test(req.url.replace(/\?.*/, ''));
      const turn = responses && turnOf(body);
      seen.push({ method: req.method, url: req.url, turn, body });
      if (!responses) {
        res.writeHead(404, { 'Content-Type': 'application/json' });
        res.end('{"error":{"message":"not served here"}}');
        return;
      }
      const next = turn && state.queue.length ? state.queue.shift() : null;
      const items = typeof next === 'function' ? next(body) : next || [message('Done.')];
      try { stream(res, seen.length, items); } catch (_) { res.end(); }
    });
  });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => {
    server.unref();
    resolve({ url: `http://127.0.0.1:${server.address().port}/v1`, seen, state, close: () => server.close() });
  }));
}

function message(text) {
  return { type: 'message', role: 'assistant', status: 'completed', content: [{ type: 'output_text', text, annotations: [] }] };
}
/* The output Codex gave the model for call `callId` in a request's body, '' when it has none. */
function outputOf(body, callId) {
  try {
    const input = JSON.parse(body).input || [];
    const out = input.filter((x) => x && x.type === 'function_call_output' && x.call_id === callId).pop();
    if (!out) return '';
    return typeof out.output === 'string' ? out.output : JSON.stringify(out.output);
  } catch (_) { return ''; }
}

/* The turn of one question, on `model`: the tool searched for, then asked, then the reply to the answer. Resolves the
   call's id, for outputOf. */
function queueQuestion(model, n) {
  const callId = `call_ask_${n}`;
  model.state.queue = [
    [{ type: 'tool_search_call', call_id: `ts_ask_${n}`, execution: 'client', status: 'completed', arguments: { query: 'ask user question input', limit: 8 } }],
    [{ type: 'function_call', call_id: callId, name: 'request_user_input', namespace: 'message_user',
      arguments: JSON.stringify({ questions: [{ id: 'config', header: 'Config', question: QUESTION, options: OPTIONS }] }) }],
    (body) => {
      const said = outputOf(body, callId);
      const picked = OPTIONS.map((o) => o.label).find((l) => said.includes(l));
      return [message(picked ? `Changing the ${picked} config.` : `No answer came (${said.slice(0, 120)}).`)];
    },
  ];
  return callId;
}

/* The config.toml of the window's Codex home for the step: the stand-in as the model's provider, the two switches that
   offer request_user_input in the default mode, and the window's folder trusted. Nothing reaches beyond this machine:
   analytics off, no sync of the official plugin directory (features.plugins, which each app-server start otherwise does
   from github.com, api.github.com and chatgpt.com), and no metrics exported. */
function config(model, folder) {
  return [
    `model = "${MODEL}"`, `model_provider = "${PROVIDER}"`, 'model_reasoning_effort = "medium"', '',
    `[model_providers.${PROVIDER}]`, 'name = "Made-up model for the question step"', `base_url = "${model.url}"`, 'wire_api = "responses"',
    'requires_openai_auth = false', '', '[analytics]', 'enabled = false', '',
    '[features]', 'default_mode_request_user_input = true', 'plugins = false', '',
    '[otel]', 'metrics_exporter = "none"', '',
    '[tools.experimental_request_user_input]', 'enabled = true', '',
    `[projects.${JSON.stringify(folder)}]`, 'trust_level = "trusted"', '',
  ].join('\n');
}

/* In the page: what it shows of a question over the message box, and whether a part of it could not be drawn. */
function readAsk(broken) {
  const text = (document.body && document.body.innerText) || '';
  const bad = new RegExp(broken).exec(text);
  const dock = document.getElementById('dock');
  const card = dock ? [...dock.children].find((c) => c.classList.contains('question') && c.getClientRects().length > 0) : null;
  const submit = card ? [...card.querySelectorAll('button.q-submit')].find((b) => b.getClientRects().length > 0) : null;
  const self = card ? card.querySelector('.q-self') : null;
  const log = document.getElementById('log');
  return {
    broken: bad ? text.slice(Math.max(0, bad.index - 40), bad.index + 160) : '',
    card: card ? { text: card.innerText, options: [...card.querySelectorAll('.q-option')].filter((o) => o.getClientRects().length > 0).map((o) => o.innerText.trim()),
      submit: submit ? { words: submit.textContent.trim(), disabled: submit.disabled } : null, self: self && !self.hidden ? self.textContent : '' } : null,
    log: log ? log.innerText.slice(-600) : '',
    width: Math.round(document.documentElement.clientWidth),
    theme: document.body.classList.contains('vscode-light') ? 'light' : document.body.classList.contains('vscode-high-contrast') ? 'hc' : 'dark',
  };
}

/* t: { page, call, ext, check, shot, until, frameWith, folder, root, codexGuard: { program(real, { codexHome, cwd }), env() } } */
async function run(t) {
  const { page, call, ext, check, shot, until, frameWith, folder, root } = t;
  const work = path.join(root, 'cx-ask-live');
  fs.mkdirSync(work, { recursive: true });
  let program = (process.env.AGENT_TOWER_CHAT_CODEX_PROGRAM || '').trim();
  if (program) {
    let said = '';
    try { said = cp.execFileSync(program, ['--version'], { encoding: 'utf8', timeout: 30000, stdio: ['ignore', 'pipe', 'pipe'] }).trim(); } catch (e) { said = String(e && e.message || e); }
    if (!check(said.split(/\s+/).includes(VERSION), `codex ${VERSION} is the program AGENT_TOWER_CHAT_CODEX_PROGRAM names, for the question step`, { program, said })) return;
  } else {
    try { ({ program } = await fromNpm(work, VERSION)); } catch (e) {
      check(false, `codex ${VERSION} is taken from npm for the question step`,
        `${String(e && e.message || e)}; on a machine with no way to npm, AGENT_TOWER_CHAT_CODEX_PROGRAM names a codex ${VERSION} program`);
      return;
    }
    check(true, `codex ${VERSION} is taken from npm for the question step`);
  }
  const where = await call('const p = require("path"), os = require("os"); return { codexHome: process.env.CODEX_HOME || p.join(os.homedir(), ".codex"), folder: (vscode.workspace.workspaceFolders || [])[0] ? vscode.workspace.workspaceFolders[0].uri.fsPath : "" };');
  const home = where && where.codexHome;
  if (!check(!!home, "the window's Codex home is known", where)) return;
  const file = path.join(home, 'config.toml');
  const kept = fs.existsSync(file) ? fs.readFileSync(file) : null;
  const channelsWas = await call('return vscode.workspace.getConfiguration("agentTower.chat").inspect("codex.channels").globalValue;');
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  /* A setting given a value, or put back to none with undefined. */
  const setTo = (section, key, value) => call(`await vscode.workspace.getConfiguration(arg[0]).update(arg[1], arg.length > 2 ? arg[2] : undefined, vscode.ConfigurationTarget.Global); return true;`,
    value === undefined ? [section, key] : [section, key, value]);
  const theme = (id) => setTo('', 'workbench.colorTheme', id);
  const model = await startModel();
  try {
    fs.mkdirSync(home, { recursive: true });
    fs.writeFileSync(file, config(model, where.folder || folder));
    /* The config.toml is read by the app-server as it starts: the channel's own name keeps the step's app-server
       apart from one an earlier step left running. The provider is the one config.toml names; the env is the guard's
       where it gives one (Windows). */
    const guarded = t.codexGuard ? t.codexGuard.program(program, { codexHome: home, cwd: where.folder || folder }) : program;
    await call(`await vscode.workspace.getConfiguration("agentTower.chat").update("codex.channels", arg, vscode.ConfigurationTarget.Global);
      return vscode.workspace.getConfiguration("agentTower.chat").get("codex.channels");`, [{ name: CHANNEL, program: guarded, args: [], env: t.codexGuard ? t.codexGuard.env() : {} }]);
    await call('await vscode.commands.executeCommand("workbench.action.closeAllEditors"); return vscode.commands.executeCommand("agentTower.chat.closeSidebarConversation");').catch(() => {});

    /* ---- in a tab, dark ---- */
    await theme('Default Dark Modern');
    await call('await vscode.commands.executeCommand("notifications.clearAll"); return vscode.commands.executeCommand("agentTower.chat.newCodexConversation");').catch(() => {});
    const tab = await frameWith(page, 'body[data-agent="Codex"] #input', 45000);
    if (check(!!tab, 'a new Codex conversation opens in a tab on codex itself')) await ask(t, model, tab, 'tab', 1);

    /* ---- in the side bar, light ---- */
    await call('return vscode.commands.executeCommand("workbench.action.closeAllEditors");').catch(() => {});
    await theme('Default Light Modern');
    const before = ((await ext('return api.test.sidebar();')) || {}).current || '';
    await call('return vscode.commands.executeCommand("agentTower.chat.newCodexConversationInSidebar");').catch(() => {});
    const id = await until(async () => { const s = (await ext('return api.test.sidebar();')) || {}; return s.current && s.current !== before ? s.current : null; }, 30000);
    const side = id ? await until(async () => {
      for (const fr of page.frames()) {
        try {
          if ((await fr.$('body[data-agent="Codex"] #input')) && (await fr.evaluate(() => document.body.dataset.conversation || '')) === id) return fr;
        } catch (_) { /* a frame going away */ }
      }
      return null;
    }, 30000) : null;
    if (check(!!side, 'a new Codex conversation opens in the side bar on codex itself', { id })) await ask(t, model, side, 'side', 2);
  } finally {
    await call('return vscode.commands.executeCommand("agentTower.chat.closeSidebarConversation");').catch(() => {});
    await call('return vscode.commands.executeCommand("workbench.action.closeAllEditors");').catch(() => {});
    await setTo('agentTower.chat', 'codex.channels', channelsWas).catch(() => {});
    await theme(themeWas).catch(() => {});
    if (kept) fs.writeFileSync(file, kept); else fs.rmSync(file, { force: true });
    model.close();
    fs.writeFileSync(path.join(work, 'model-requests.json'), JSON.stringify(model.seen.map((s) => ({ method: s.method, url: s.url, turn: s.turn, bytes: s.body.length })), null, 1));
  }
}

/* Whether a card read by readAsk shows both options; its rows may hold one more, for an answer of one's own, which
   Codex asks for with each question (isOther). */
const withOptions = (card) => OPTIONS.every((o) => card.options.some((x) => x.includes(o.label)));

/* The question asked, drawn, answered and gone on from in page `chat` ('tab' or 'side'). */
async function ask(t, model, chat, where, n) {
  const { check, shot, until } = t;
  const callId = queueQuestion(model, n);
  const read = () => chat.evaluate(readAsk, BROKEN.source);
  await chat.fill('#input', ASK_MESSAGE);
  await chat.press('#input', 'Enter');
  const shown = await until(async () => {
    const r = await read();
    return r && (r.broken || (r.card && r.card.text.includes(QUESTION) && withOptions(r.card) && r.card.submit)) ? r : null;
  }, 90000, 300);
  const last = shown || await read().catch(() => null);
  check(!!last && !last.broken, `${where}: the page draws Codex's question with nothing of Couldn't show this part`, last && { broken: last.broken, log: last.log });
  const drawn = !!shown && !shown.broken;
  if (!check(drawn, `${where}: the question waits over the message box as a card with the question, its two options and Submit answer`, last)) return;
  check(/Codex answers this itself/.test(shown.card.self), `${where}: the card says Codex answers the question itself if nobody does`, shown.card.self);
  if (where === 'tab') {
    await shot('cx-ask-live-tab', { features: ['codex-question-live'], part: '#workbench\\.parts\\.editor',
      expect: `Right above the message box a question card: "${QUESTION}", the options Staging and Production with their descriptions, Submit answer, and a line saying Codex answers this itself if you do not. Nothing in the log says Something went wrong or Couldn't show this part.` });
  } else {
    await shot('cx-ask-live-side', { features: ['codex-question-live'],
      expect: `In the side bar, light theme, right above the message box the same question card: "${QUESTION}", Staging and Production, Submit answer. Nothing says Something went wrong or Couldn't show this part.` });
  }
  const answered = () => model.seen.some((s) => s.turn && outputOf(s.body, callId));
  await chat.click(`#dock .question .q-option:has-text("${PICK}")`, { timeout: 8000 }).catch(() => {});
  /* Submit answer, when picking the option did not send the answer by itself. */
  const sent = await until(async () => {
    if (answered()) return true;
    const r = await read();
    if (r && r.card && r.card.submit && !r.card.submit.disabled) await chat.click('#dock .question button.q-submit', { timeout: 3000 }).catch(() => {});
    return answered() || null;
  }, 15000, 500);
  check(!!sent, `${where}: ${PICK} picked and submitted, Codex hands the answer to the model`, model.seen.filter((s) => s.turn).map((s) => outputOf(s.body, callId)).filter(Boolean));
  const said = model.seen.map((s) => outputOf(s.body, callId)).find(Boolean) || '';
  check(said.includes(PICK) && !said.includes(OPTIONS[1].label), `${where}: the answer Codex hands on is the option picked`, said);
  const after = await until(async () => {
    const r = await read();
    return r && r.log.includes(REPLY) && !r.card ? r : null;
  }, 60000, 300);
  const end = after || await read().catch(() => null);
  check(!!after && !after.broken, `${where}: the turn goes on to the reply to the answer, the card gone from over the message box`, end);
}

/* The step opens its second conversation in the secondary side bar: the side bar is left as the step found it, so that
   the steps after it have the editor area's room (lib/editor-room.js). */
module.exports = { run: sideLeftAsFound(run), startModel, config, outputOf, queueQuestion, readAsk, QUESTION, OPTIONS, REPLY, VERSION };
