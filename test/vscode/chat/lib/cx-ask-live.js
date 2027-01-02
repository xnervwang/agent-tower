// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * cx-ask-live: a question that Codex's model asks with request_user_input, on the real codex program at the version
 * test/codex-protocol.json records (codexProgram()): the program named by AGENT_TOWER_CHAT_CODEX_PROGRAM if it reports
 * that version; else the program of npm's package of that version for this machine, when that package is in the folder
 * that holds the repository under npm's name for it (codex-<version>-<platform>-<arch>.tgz, as
 * test/vscode/chat/prefetch-packages.js puts it there for the macOS virtual machines, which have no network), unpacked
 * as a download is; else one downloaded from npm (test/codex-against-latest.js fromNpm). That program runs the
 * conversation; its model is a stand-in server on 127.0.0.1, set in the config.toml of
 * the window's Codex home, with features.default_mode_request_user_input and
 * tools.experimental_request_user_input.enabled on, so that Codex offers the tool in its default mode. Codex 0.177 and
 * later ask such a question without blocking (isBlocking false), and answer it themselves when nobody does.
 *
 * Once in a tab and once in the side bar, a new conversation is sent ASK_MESSAGE, which the stand-in answers by
 * searching for the tool and then calling it with QUESTION and its two options; the page shows a card over the message
 * box with the question, both options and Submit answer, and no "Couldn't show this part" anywhere; while it waits the
 * conversation waits for the user and the line under the log says Waiting for your answer, as on Codex's own page; once
 * Staging is picked and submitted, Codex sends the answer to the model in its next request, and the stand-in's reply to
 * that request ends the turn and the card is gone. The stand-in reads each request's own input to answer it
 * (answerOf()), so that a request Codex sends late for the first pass's conversation, as once a question nobody
 * answered is answered by Codex itself, takes nothing from the second pass; what each request was and what it got is
 * written to cx-ask-live-model-requests.json in the run's results.
 *
 * The step puts back what it changes: agentTower.chat.codex.channels, the colour theme and config.toml.
 *
 * Once config.toml is written, test/vscode/lib/codex-net-guard.js (t.codexGuard, from run.js) makes the channel's
 * program in place of that codex: the program, a wrapper off Windows, checks that configuration before codex starts and
 * sends codex's connections to the guard's proxy. On Windows that program is codex itself, and the channel's env
 * carries the proxy.
 */
const cp = require('child_process');
const fs = require('fs');
const http = require('http');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..', '..', '..');
const { fromNpm, fromTarball, tarballName } = require(path.join(ROOT, 'test', 'codex-against-latest.js'));
const officialPackage = require('./official-package');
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
/* Text that chat.js's error boundary puts where it could not draw a part. */
const BROKEN = /Something went wrong|Couldn.t show this part|Error rendering content/;

/* The first words of the prompt Agent Tower asks a title with (src/engines/codex/model-title.js promptOf), and the title
   the stand-in gives. */
const TITLE_ASK = 'Give this conversation a title';
const TITLE = 'Which config to change';

/* The conversation a request is for, from the metadata Codex sends with it, '' when it names none. */
function threadOf(b) {
  try {
    const meta = (b && b.client_metadata) || {};
    return String(meta.thread_id || meta.session_id || JSON.parse(meta['x-codex-turn-metadata'] || '{}').thread_id || '');
  } catch (_) { return ''; }
}

/* The words of an input item that is a message, '' for any other. */
function wordsOf(x) {
  if (!x || x.type !== 'message' && x.role === undefined) return '';
  const c = x.content;
  return typeof c === 'string' ? c : Array.isArray(c) ? c.map((p) => (p && typeof p.text === 'string' ? p.text : '')).join('') : '';
}

/* The pass of the step a call's id names (ts_ask_<n>, call_ask_<n>), or null. */
const passOf = (x, kind) => {
  const m = new RegExp(`^${kind}_(\\d+)$`).exec(String((x && x.call_id) || ''));
  return m ? Number(m[1]) : null;
};

/*
 * What the model answers a request of the question's conversation, read from the request's own input, so that a request
 * Codex sends late for an earlier conversation (as once a question nobody answered is answered by Codex itself), or one
 * more than the step expects, is answered as its own conversation stands and takes nothing from another: with the
 * user's answer to the question in it, the reply to that answer; with the tool search done (the search call of the pass,
 * ts_ask_<n>, among its items), the question itself (call_ask_<n>); with only ASK_MESSAGE, the tool search. The request
 * for a title that Agent Tower sends in a temporary thread of its own with the first message's words
 * (src/engines/codex/model-title.js) gets a title, as JSON of its schema: answered as the question's conversation, it
 * would ask the question too, in a thread nobody answers. A request that gives the model no tools, has no ASK_MESSAGE,
 * or has the question and no answer to it gets the message Done. `pass` is the pass whose ids a conversation seen the
 * first time gets. { items, why }.
 */
function answerOf(body, pass) {
  let b;
  try { b = JSON.parse(body); } catch (_) { return { items: [message('Done.')], why: 'not JSON' }; }
  const input = Array.isArray(b.input) ? b.input : [];
  const turn = (Array.isArray(b.tools) && b.tools.length > 0) || input.some((x) => x && x.type === 'additional_tools');
  let at = -1;
  input.forEach((x, i) => { if (x && x.role === 'user' && wordsOf(x).includes(ASK_MESSAGE)) at = i; });
  if (input.some((x) => x && x.role === 'user' && wordsOf(x).includes(TITLE_ASK))) return { items: [message(JSON.stringify({ title: TITLE }))], why: 'title' };
  if (!turn) return { items: [message('Done.')], why: 'no tools' };
  if (at < 0) return { items: [message('Done.')], why: 'not the question\'s conversation' };
  const after = input.slice(at + 1);
  const answer = after.filter((x) => x && x.type === 'function_call_output' && passOf(x, 'call_ask') !== null).pop();
  if (answer) {
    const said = typeof answer.output === 'string' ? answer.output : JSON.stringify(answer.output);
    const picked = OPTIONS.map((o) => o.label).find((l) => said.includes(l));
    return { items: [message(picked ? `Changing the ${picked} config.` : `No answer came (${said.slice(0, 120)}).`)], why: `answer to call_ask_${passOf(answer, 'call_ask')}` };
  }
  const asked = after.find((x) => x && x.type === 'function_call' && passOf(x, 'call_ask') !== null);
  if (asked) return { items: [message('Done.')], why: `call_ask_${passOf(asked, 'call_ask')} asked, no answer in it` };
  const searched = after.find((x) => passOf(x, 'ts_ask') !== null);
  if (searched) {
    const n = passOf(searched, 'ts_ask');
    return { items: [{ type: 'function_call', call_id: `call_ask_${n}`, name: 'request_user_input', namespace: 'message_user',
      arguments: JSON.stringify({ questions: [{ id: 'config', header: 'Config', question: QUESTION, options: OPTIONS }] }) }], why: `ts_ask_${n} searched` };
  }
  return { items: [{ type: 'tool_search_call', call_id: `ts_ask_${pass}`, execution: 'client', status: 'completed', arguments: { query: 'ask user question input', limit: 8 } }],
    why: 'asked' };
}

/* What a request was, for model-requests.json: whether it gave tools, its conversation, the ids of the step's calls in
   it, the types of its last items and what it was answered with. */
function summaryOf(body) {
  try {
    const b = JSON.parse(body);
    const input = Array.isArray(b.input) ? b.input : [];
    const ids = [...new Set(input.map((x) => x && x.call_id).filter((id) => /^(ts|call)_ask_\d+$/.test(String(id || ''))))];
    return { thread: threadOf(b), tools: Array.isArray(b.tools) ? b.tools.length : 0, ids, last: input.slice(-6).map((x) => (x && (x.type || x.role)) || '?') };
  } catch (_) { return { thread: '', tools: 0, ids: [], last: [] }; }
}

/*
 * The model behind Codex answers POST .../responses with a streamed Responses API reply, the items answerOf() gives for
 * the request; any other POST to .../responses of a conversation of none of the step's passes gets the message Done. A
 * conversation takes the pass `state.pass` names the first time one of its requests comes. Every request is kept in
 * `seen`, with what it was and what it was answered. Anything else gets 404.
 */
function startModel() {
  const seen = [];
  const state = { pass: 0 };
  /* The pass each conversation took, by its thread. */
  const passes = new Map();
  const sse = (res, type, payload) => res.write(`event: ${type}\ndata: ${JSON.stringify({ type, ...payload })}\n\n`);
  const turnOf = (body) => {
    try {
      const b = JSON.parse(body);
      return (Array.isArray(b.tools) && b.tools.length > 0) || (Array.isArray(b.input) && b.input.some((x) => x && x.type === 'additional_tools'));
    } catch (_) { return false; }
  };
  const passFor = (summary) => {
    if (!summary.thread) return state.pass;
    if (!passes.has(summary.thread)) passes.set(summary.thread, state.pass);
    return passes.get(summary.thread);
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
      const entry = { method: req.method, url: req.url, turn, body, at: Date.now() };
      seen.push(entry);
      if (!responses) {
        res.writeHead(404, { 'Content-Type': 'application/json' });
        res.end('{"error":{"message":"not served here"}}');
        return;
      }
      const summary = summaryOf(body);
      const { items, why } = answerOf(body, passFor(summary));
      Object.assign(entry, summary, { why, answered: items.map((it) => (it.type === 'message' ? `message: ${it.content[0].text}` : `${it.type} ${it.call_id}`)) });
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
/* The output Codex gave the model for call `callId` in a request's body, '' when the body has none for it. */
function outputOf(body, callId) {
  try {
    const input = JSON.parse(body).input || [];
    const out = input.filter((x) => x && x.type === 'function_call_output' && x.call_id === callId).pop();
    if (!out) return '';
    return typeof out.output === 'string' ? out.output : JSON.stringify(out.output);
  } catch (_) { return ''; }
}

/* Pass `n` of the step: the conversation a message sends next asks the question as call_ask_<n> (answerOf()). */
function expectQuestion(model, n) {
  model.state.pass = n;
  return `call_ask_${n}`;
}

/* The step's config.toml in the window's Codex home: the stand-in as the model's provider and the two switches that
   offer request_user_input in the default mode. Analytics, metrics export and the sync of the
   official plugin directory (features.plugins, which each app-server start otherwise does from github.com,
   api.github.com and chatgpt.com) are off, so that nothing reaches beyond this machine. */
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

/* In the page. */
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

/* The codex program the step runs, as the top of this file says: { program, named: true } for the one
   AGENT_TOWER_CHAT_CODEX_PROGRAM names, { program, from, local: true } for the package beside the repository, else
   fromNpm()'s { program, from }. o: { env, beside, fromNpm }, for the tests. */
async function codexProgram(work, o = {}) {
  const env = o.env || process.env;
  const named = String(env.AGENT_TOWER_CHAT_CODEX_PROGRAM || '').trim();
  if (named) return { program: named, named: true };
  const local = officialPackage.beside(tarballName(VERSION), { dir: o.beside });
  if (local) return { ...await fromTarball(local, work), local: true };
  return (o.fromNpm || fromNpm)(work, VERSION);
}

/* What `program --version` prints, or the error running it gave. */
function versionOf(program) {
  try { return cp.execFileSync(program, ['--version'], { encoding: 'utf8', timeout: 30000, stdio: ['ignore', 'pipe', 'pipe'] }).trim(); } catch (e) { return String(e && e.message || e); }
}

/* t: { page, call, ext, check, shot, until, frameWith, folder, root, out, codexGuard: { program(real, { codexHome, cwd }), env() } } */
async function run(t) {
  const { page, call, ext, check, shot, until, frameWith, folder, root } = t;
  const work = path.join(root, 'cx-ask-live');
  fs.mkdirSync(work, { recursive: true });
  let got;
  try { got = await codexProgram(work); } catch (e) {
    check(false, `codex ${VERSION} is downloaded from npm`,
      `${String(e && e.message || e)}; on a machine that cannot reach npm, put npm's package ${tarballName(VERSION)} in ${officialPackage.BESIDE} `
      + `(test/vscode/chat/prefetch-packages.js) or point AGENT_TOWER_CHAT_CODEX_PROGRAM at a codex ${VERSION} binary`);
    return;
  }
  const { program } = got;
  if (got.named || got.local) {
    const said = versionOf(program);
    const what = got.named ? `AGENT_TOWER_CHAT_CODEX_PROGRAM reports codex ${VERSION}` : `codex ${VERSION} is unpacked from ${got.from}, beside the repository; not downloaded`;
    if (!check(said.split(/\s+/).includes(VERSION), what, { program, said })) return;
  } else check(true, `codex ${VERSION} is downloaded from npm`);
  const where = await call('const p = require("path"), os = require("os"); return { codexHome: process.env.CODEX_HOME || p.join(os.homedir(), ".codex"), folder: (vscode.workspace.workspaceFolders || [])[0] ? vscode.workspace.workspaceFolders[0].uri.fsPath : "" };');
  const home = where && where.codexHome;
  if (!check(!!home, "the window's Codex home is known", where)) return;
  const file = path.join(home, 'config.toml');
  const kept = fs.existsSync(file) ? fs.readFileSync(file) : null;
  const channelsWas = await call('return vscode.workspace.getConfiguration("agentTower.chat").inspect("codex.channels").globalValue;');
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const setTo = (section, key, value) => call(`await vscode.workspace.getConfiguration(arg[0]).update(arg[1], arg.length > 2 ? arg[2] : undefined, vscode.ConfigurationTarget.Global); return true;`,
    value === undefined ? [section, key] : [section, key, value]);
  const theme = (id) => setTo('', 'workbench.colorTheme', id);
  const model = await startModel();
  try {
    fs.mkdirSync(home, { recursive: true });
    fs.writeFileSync(file, config(model, where.folder || folder));
    /* The app-server reads config.toml only as it starts, so the channel has a name of its own: an app-server an
       earlier step left running is not reused. */
    const guarded = t.codexGuard ? t.codexGuard.program(program, { codexHome: home, cwd: where.folder || folder }) : program;
    await call(`await vscode.workspace.getConfiguration("agentTower.chat").update("codex.channels", arg, vscode.ConfigurationTarget.Global);
      return vscode.workspace.getConfiguration("agentTower.chat").get("codex.channels");`, [{ name: CHANNEL, program: guarded, args: [], env: t.codexGuard ? t.codexGuard.env() : {} }]);
    await call('await vscode.commands.executeCommand("workbench.action.closeAllEditors"); return vscode.commands.executeCommand("agentTower.chat.closeSidebarConversation");').catch(() => {});

    /* ---- in a tab, dark ---- */
    await theme('Default Dark Modern');
    await call('await vscode.commands.executeCommand("notifications.clearAll"); return vscode.commands.executeCommand("agentTower.chat.newCodexConversation");').catch(() => {});
    const tab = await frameWith(page, 'body[data-agent="Codex"] #input', 45000);
    if (check(!!tab, 'a new Codex conversation opens in a tab')) await ask(t, model, tab, 'tab', 1);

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
    if (check(!!side, 'a new Codex conversation opens in the side bar', { id })) await ask(t, model, side, 'side', 2);
  } finally {
    await call('return vscode.commands.executeCommand("agentTower.chat.closeSidebarConversation");').catch(() => {});
    await call('return vscode.commands.executeCommand("workbench.action.closeAllEditors");').catch(() => {});
    await setTo('agentTower.chat', 'codex.channels', channelsWas).catch(() => {});
    await theme(themeWas).catch(() => {});
    if (kept) fs.writeFileSync(file, kept); else fs.rmSync(file, { force: true });
    model.close();
    /* What each request was and what it was answered, in the run's results, where a run that failed is read from. */
    const requests = JSON.stringify(model.seen.map((s) => ({ at: s.at, method: s.method, url: s.url, turn: s.turn, bytes: s.body.length, thread: s.thread, tools: s.tools, ids: s.ids,
      last: s.last, why: s.why, answered: s.answered })), null, 1);
    fs.writeFileSync(path.join(work, 'model-requests.json'), requests);
    if (t.out) { try { fs.writeFileSync(path.join(t.out, 'cx-ask-live-model-requests.json'), requests); } catch (_) { /* the work folder has it */ } }
  }
}

/* Whether the card shows both options; it may have one more row, for an answer of your own, which Codex adds to each
   question (isOther). */
const withOptions = (card) => OPTIONS.every((o) => card.options.some((x) => x.includes(o.label)));

/* `where` is 'tab' or 'side'. */
async function ask(t, model, chat, where, n) {
  const { check, shot, until } = t;
  const callId = expectQuestion(model, n);
  const read = () => chat.evaluate(readAsk, BROKEN.source);
  await chat.fill('#input', ASK_MESSAGE);
  await chat.press('#input', 'Enter');
  const shown = await until(async () => {
    const r = await read();
    return r && (r.broken || (r.card && r.card.text.includes(QUESTION) && withOptions(r.card) && r.card.submit)) ? r : null;
  }, 90000, 300);
  const last = shown || await read().catch(() => null);
  check(!!last && !last.broken, `${where}: the page draws Codex's question without a "Couldn't show this part"`, last && { broken: last.broken, log: last.log });
  const drawn = !!shown && !shown.broken;
  if (!check(drawn, `${where}: a card at the foot of the page shows the question, its two options and Submit answer`, last)) return;
  check(/Codex answers this itself/.test(shown.card.self), `${where}: the card says Codex answers the question itself if nobody does`, shown.card.self);
  /* As on Codex's own page, the card replaces the message box while the question waits, and the box comes back once
     it is answered. */
  const boxShown = () => chat.evaluate(() => { const c = document.getElementById('composer'); return !!c && c.getClientRects().length > 0; });
  const out = await until(async () => ((await boxShown()) ? null : true), 5000, 200);
  check(!!out, `${where}: while the question is waiting, the card replaces the message box and its row of buttons`);
  /* The conversation waits for the user while the card is up, as Codex's panel lists a thread with such a question open,
     though Codex answers it itself when nobody does: its tab's dot, its row and the status bar read this state. */
  const convId = await chat.evaluate(() => document.body.dataset.conversation || '').catch(() => '');
  const snap = () => t.ext('return api.test.snapshot(arg);', convId).catch(() => null);
  const waiting = convId ? await until(async () => { const s = await snap(); return s && s.activity === 'waiting' ? s : null; }, 5000, 200) : null;
  check(!!waiting && !!waiting.waitingFor && waiting.waitingFor.kind === 'question', `${where}: while the question waits, the conversation waits for you, for a question`,
    waiting || { convId, snapshot: convId ? await snap() : null });
  /* As on Codex's own page, the line under the log says the turn waits for the user's answer, in place of Working…. */
  const line = () => chat.evaluate(() => { const s = document.getElementById('status'); return s ? { shown: !s.hidden && s.getClientRects().length > 0, text: s.textContent.trim() } : null; }).catch(() => null);
  const saysWait = await until(async () => { const l = await line(); return l && l.shown && l.text === 'Waiting for your answer' ? l : null; }, 5000, 200);
  check(!!saysWait, `${where}: while the question waits, the line under the log says Waiting for your answer, not Working…`, saysWait || await line());
  if (where === 'tab') {
    await shot('cx-ask-live-tab', { features: ['codex-question-live'], part: '#workbench\\.parts\\.editor',
      expect: `A question card at the foot of the page where the message box would be, with only the Work locally strip under it: "${QUESTION}", the options Staging and Production with their descriptions, Submit answer, and a line saying Codex answers this itself if you do not. Nothing in the log says "Something went wrong" or "Couldn't show this part".` });
  } else {
    await shot('cx-ask-live-side', { features: ['codex-question-live'],
      expect: `The side bar in the light theme, with the question card at its foot instead of the message box and only the Work locally strip under it: "${QUESTION}", Staging and Production, Submit answer. Neither "Something went wrong" nor "Couldn't show this part" appears.` });
  }
  /* The requests of this pass's conversation that carry the answer: another thread's (a title's) never does. */
  const withAnswer = () => model.seen.filter((s) => s.why === `answer to ${callId}`);
  const answered = () => withAnswer().some((s) => outputOf(s.body, callId));
  await chat.click(`#dock .question .q-option:has-text("${PICK}")`, { timeout: 8000 }).catch(() => {});
  const sent = await until(async () => {
    if (answered()) return true;
    const r = await read();
    if (r && r.card && r.card.submit && !r.card.submit.disabled) await chat.click('#dock .question button.q-submit', { timeout: 3000 }).catch(() => {});
    return answered() || null;
  }, 15000, 500);
  check(!!sent, `${where}: once ${PICK} is picked and submitted, Codex sends the answer to the model`, model.seen.map((s) => [s.thread, s.why]));
  const said = withAnswer().map((s) => outputOf(s.body, callId)).find(Boolean) || '';
  check(said.includes(PICK) && !said.includes(OPTIONS[1].label), `${where}: the answer Codex sends is the picked option`, said);
  const after = await until(async () => {
    const r = await read();
    return r && r.log.includes(REPLY) && !r.card ? r : null;
  }, 60000, 300);
  const end = after || await read().catch(() => null);
  check(!!after && !after.broken, `${where}: the turn ends with the reply to the answer, and the card is gone`, end);
  check(!!(await until(async () => ((await boxShown()) ? true : null), 5000, 200)), `${where}: and the message box is back`);
  const lineAfter = await line();
  check(!!lineAfter && !(lineAfter.shown && lineAfter.text === 'Waiting for your answer'), `${where}: and the line under the log no longer says Waiting for your answer`, lineAfter);
}

/* The step opens its second conversation in the secondary side bar; sideLeftAsFound puts the side bar back as the step
   found it, so that later steps have the editor area's width (lib/editor-room.js). */
module.exports = { run: sideLeftAsFound(run), codexProgram, startModel, answerOf, config, outputOf, expectQuestion, readAsk, ASK_MESSAGE, QUESTION, OPTIONS, REPLY, VERSION };
