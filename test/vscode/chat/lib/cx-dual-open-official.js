// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Step cx-dual-open-official of test/vscode/chat/run.js: one Codex conversation open on Codex's own page and in an
 * Agent Tower tab at the same time, both on the codex program the openai.chatgpt extension ships and on one Codex home.
 * Codex lets one process hold a conversation's writer lock (src/engines/codex/holders.js), so at any moment one side
 * drives the conversation and the other only shows it. A model stand-in on this machine answers at once, after SLOW_MS
 * for a message marked [slow], with an update_plan call for one marked [checklist] and with a proposed plan for one
 * marked [proposed]; it records each request with the part of the step during which it arrived.
 *
 *   Codex's page holds it   a separate VS Code with only that extension installed starts the conversation (A1). This
 *                           window opens it in a tab, which shows its history with the banner in place of the message
 *                           box, sends nothing, and refuses Set Goal with a message saying where it is open. Codex's
 *                           page then runs a slow turn (A2), during which pressing Stop or Esc in the tab does not
 *                           stop it, and a turn that updates its plan (A3); the tab shows each once it ends.
 *   Codex's page lets go    its tab closes and its window is quit, as its user quits it (Codex keeps the lock while that
 *                           window is open, tab or no tab): the tab here opens the conversation by itself, with A1 to
 *                           A3, and sends T1, which carries all three.
 *   Agent Tower holds it    Codex's page opens it and tries to send a message, which never reaches the model. A slow
 *                           turn here (T2) runs to its end while Codex's page presses Stop; Stop here ends the next one
 *                           (T3), and T4 goes after it. Set, Pause, Resume and Clear Goal each change the goal here;
 *                           plan mode gives a proposed plan (T5); a goal is then set and left paused.
 *   Agent Tower lets go     its tab closes; Codex's page takes the conversation and sends O2, which carries every
 *                           earlier message; Resume and Clear Goal here are refused with a message saying where it
 *                           is open.
 *   read back               every line of the rollout is JSON, `codex exec resume` sends the model every message in
 *                           order, and the conversation opened again here shows them all.
 *
 * What each page showed, the lock's state at each point and every request the model was sent go to
 * <out>/cx-dual-open-official/summary.json.
 */
const fs = require('fs');
const http = require('http');
const path = require('path');
const { spawn } = require('child_process');
const { official, dismissDialogs } = require('./cx-compare');
const { ownTabsClosed } = require('./own-tabs');

const ROOT = path.join(__dirname, '..', '..', '..', '..');
const H = require(path.join(ROOT, 'src', 'engines', 'codex', 'holders.js'));
const SLOW_MS = 20000;
/* How long a goal's turn takes, so that a pause comes before the next one starts. */
const GOAL_MS = 6000;
/* How long a tab showing the conversation may take to show a turn that ended elsewhere. */
const SHOWN_MS = 30000;
/* How long Codex keeps a conversation's lock after it lets the conversation go, plus a margin. */
const LET_GO_MS = 100000;
/* How long Codex's window has to end by itself once it is asked to quit. */
const QUIT_MS = 60000;
/* How long the message a refused goal command tells the user may take to come. */
const TOLD_MS = 5000;
const CHANNEL = 'Codex dual check';
const M = Object.freeze({
  A1: 'Dual check A1: the first message, from Codex\'s page',
  A2: 'Dual check A2: a slow turn on Codex\'s page [slow]',
  A3: 'Dual check A3: plan the steps [checklist]',
  T1: 'Dual check T1: Agent Tower takes over',
  T2: 'Dual check T2: a slow turn in Agent Tower [slow]',
  T3: 'Dual check T3: a turn Agent Tower stops [slow]',
  T4: 'Dual check T4: after the stop',
  T5: 'Dual check T5: propose a plan [proposed]',
  O1: 'Dual check O1: Codex\'s page while Agent Tower has it',
  O1B: 'Dual check O1b: Codex\'s page during a turn of Agent Tower\'s',
  O2: 'Dual check O2: Codex\'s page after Agent Tower let go',
  R1: 'Dual check R1: read back with codex exec resume',
  HELD: 'Dual check H1: typed into the tab while Codex\'s page has it',
});
const GOAL = 'Dual check goal: keep the notes tidy';
const PLAN_STEPS = ['Read the notes', 'Write the summary'];
const PROPOSED = 'Dual check plan';
/* The notice Codex's own page shows for a conversation another program has open (chat/src/host/chat-editor.js
   CODEX_HELD). */
const HELD_TEXT = /This is open in another app/;
const COMPOSER = /Ask for approval|Approve for me|Full access|IDE context/;

const DUAL = /^Dual check /;
const textsOf = (m) => (Array.isArray(m && m.content) ? m.content : []).filter((c) => c && (c.type === 'input_text' || c.type === 'output_text')).map((c) => c.text).join(' ').trim();

/* The model stand-in. Each request is noted with its last user message, the part of the step it came in (`part()`),
   its prompt_cache_key (the conversation's id), whether a tool's output follows that message (the request after a
   call), the step's messages it carries, in order, and the names of the tools it offers. */
function startModel(part) {
  const seen = [];
  const sse = (res, type, payload) => res.write(`event: ${type}\ndata: ${JSON.stringify({ type, ...payload })}\n\n`);
  const usage = { input_tokens: 100, input_tokens_details: { cached_tokens: 0 }, output_tokens: 5, output_tokens_details: { reasoning_tokens: 0 }, total_tokens: 105 };
  const head = (res) => res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive' });
  const answer = (res, n, text) => {
    if (res.destroyed || res.writableEnded) return;
    const id = `resp_${n}`;
    const message = { type: 'message', id: `msg_${n}`, role: 'assistant', status: 'completed', content: [{ type: 'output_text', text, annotations: [] }] };
    head(res);
    sse(res, 'response.created', { response: { id } });
    sse(res, 'response.output_item.added', { output_index: 0, item: { ...message, content: [] } });
    sse(res, 'response.output_text.delta', { output_index: 0, content_index: 0, item_id: message.id, delta: text });
    sse(res, 'response.output_item.done', { output_index: 0, item: message });
    sse(res, 'response.completed', { response: { id, usage } });
    res.end();
  };
  const call = (res, n, name, args) => {
    if (res.destroyed || res.writableEnded) return;
    const id = `resp_${n}`;
    const item = { type: 'function_call', id: `fc_${n}`, call_id: `call_${n}`, name, arguments: JSON.stringify(args), status: 'completed' };
    head(res);
    sse(res, 'response.created', { response: { id } });
    sse(res, 'response.output_item.added', { output_index: 0, item: { ...item, arguments: '' } });
    sse(res, 'response.output_item.done', { output_index: 0, item });
    sse(res, 'response.completed', { response: { id, usage } });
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
      const input = Array.isArray(body.input) ? body.input : [];
      let at = -1;
      for (let i = input.length - 1; i >= 0; i--) if (input[i] && input[i].role === 'user' && textsOf(input[i])) { at = i; break; }
      const user = at >= 0 ? textsOf(input[at]) : '';
      const fnOut = at >= 0 && input.slice(at + 1).some((x) => x && x.type === 'function_call_output');
      const n = seen.length;
      const p = part();
      seen.push({ at: Date.now(), part: p, user, fnOut, key: String(body.prompt_cache_key || ''),
        users: input.filter((x) => x && x.role === 'user').map(textsOf).filter((x) => DUAL.test(x)),
        tools: n === 0 || p === 'readback' ? (Array.isArray(body.tools) ? body.tools.map((x) => x && (x.name || (x.function && x.function.name) || x.type)).filter(Boolean) : []) : undefined });
      if (/\[checklist\]$/.test(user) && !fnOut) {
        call(res, n, 'update_plan', { explanation: 'Dual check plan update', plan: [{ step: PLAN_STEPS[0], status: 'completed' }, { step: PLAN_STEPS[1], status: 'in_progress' }] });
        return;
      }
      const text = /\[proposed\]$/.test(user) ? `<proposed_plan>\n# ${PROPOSED}\n\n- ${PLAN_STEPS[0]}\n- ${PLAN_STEPS[1]}\n</proposed_plan>` : `Done: ${user}`;
      const ms = /\[slow\]$/.test(user) && !fnOut ? SLOW_MS : p === 'goal' ? GOAL_MS : 0;
      if (ms) setTimeout(() => answer(res, n, text), ms); else answer(res, n, text);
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

/* What a frame of Codex's own page shows. */
function readFrame() {
  const box = document.querySelector('[contenteditable="true"], textarea');
  const inBox = box ? (box.tagName === 'TEXTAREA' ? box.value : box.innerText) : '';
  const text = (document.body ? document.body.innerText : '').slice(0, 20000);
  return { url: location.href, text, box: inBox, outside: inBox ? text.split(inBox).join('') : text,
    buttons: [...document.querySelectorAll('button')].map((b) => (b.getAttribute('aria-label') || b.innerText || '').trim()).filter(Boolean).slice(0, 200) };
}

/* What an Agent Tower Codex page shows: its state, the messages and replies in its log, its queued rows, the banner of a
   conversation open elsewhere and whether the message box is in use. */
function readTower() {
  const words = (e) => (e.innerText || '').replace(/\s+/g, ' ').trim();
  const bar = document.getElementById('heldBar');
  const form = document.getElementById('composer');
  const stop = document.getElementById('stop');
  const log = document.getElementById('log');
  return { agent: document.body.dataset.agent || '', conversation: document.body.dataset.conversation || '', status: document.body.dataset.status || '',
    stopShown: !!stop && !stop.hidden && stop.offsetParent !== null,
    users: [...document.querySelectorAll('#log .msg.user:not(.queued-msg)')].map(words),
    queued: [...document.querySelectorAll('#queued .queued-msg')].map(words),
    replies: [...document.querySelectorAll('#log .msg.reply')].map(words),
    held: !!bar && bar.isConnected, heldText: bar ? words(bar.querySelector('.held-text') || bar) : '',
    boxed: document.body.classList.contains('cx-held-box'), inert: !!form && form.inert === true,
    implement: /Implement this plan/.test(document.body.innerText || ''),
    log: log ? String(log.innerText || '').slice(-6000) : '' };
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

/* The rollout of conversation `id` in Codex home `home`, or ''. */
function rolloutOf(home, id) {
  const walk = (dir, depth) => {
    let names = [];
    try { names = fs.readdirSync(dir, { withFileTypes: true }); } catch (_) { return ''; }
    for (const e of names) {
      const p = path.join(dir, e.name);
      if (e.isDirectory() && depth < 4) { const got = walk(p, depth + 1); if (got) return got; }
      else if (e.isFile() && e.name.endsWith(`${id}.jsonl`)) return p;
    }
    return '';
  };
  return walk(path.join(home, 'sessions'), 0);
}

/* Every line of rollout `file`, parsed, and the user messages of this step that it records, in order. */
function readRollout(file) {
  const out = { file, lines: 0, bad: [], users: [] };
  let text = '';
  try { text = fs.readFileSync(file, 'utf8'); } catch (e) { out.bad.push(`not read: ${e.message}`); return out; }
  const lines = text.split('\n').filter((l) => l.trim());
  out.lines = lines.length;
  for (const [i, l] of lines.entries()) {
    let o = null;
    try { o = JSON.parse(l); } catch (e) { out.bad.push(`line ${i + 1}: ${e.message}`); continue; }
    const p = o && o.payload;
    if (o && o.type === 'response_item' && p && p.type === 'message' && p.role === 'user') {
      const t = textsOf(p);
      if (DUAL.test(t)) out.users.push(t);
    }
  }
  return out;
}

/* Runs `program` with `args` and environment `env` in `cwd`, without blocking this process (the model stand-in answers
   from it): { status, out }. */
function runProgram(program, args, { env, cwd, ms = 180000 } = {}) {
  return new Promise((resolve) => {
    let out = '';
    let child;
    try { child = spawn(program, args, { env, cwd, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] }); } catch (e) { resolve({ status: -1, out: String(e && e.message) }); return; }
    const timer = setTimeout(() => { try { child.kill(); } catch (_) { /* gone */ } }, ms);
    child.stdout.on('data', (c) => { out += c; });
    child.stderr.on('data', (c) => { out += c; });
    child.on('error', (e) => { out += `\n${e.message}`; });
    child.on('close', (status) => { clearTimeout(timer); resolve({ status, out: out.slice(-6000) }); });
  });
}

/* t: run.js's corpusT with the main window's { page, call, ext, win } and codexGuard: { program(real, { codexHome, cwd }), env() } */
async function run(t) {
  const { check, shot, until, sleep, out, instance, note, root, page, call, ext } = t;
  const { setting } = require('./window').helpers(call);
  const dir = path.join(out, 'cx-dual-open-official');
  const home = path.join(dir, 'codex-home');
  fs.mkdirSync(home, { recursive: true });
  let part = 'official';
  const model = await startModel(() => part);
  fs.writeFileSync(path.join(home, 'config.toml'), configOf(model.url));
  const lockList = fs.existsSync('/proc/locks');
  /* The requests that start a turn with `text` (not the follow-up after a tool's output), sent at or after `after`,
     and in part `p` if one is given. */
  const asked = (text, p = '', after = 0) => model.seen.filter((x) => x.user === text && !x.fnOut && (!p || x.part === p) && x.at >= after);
  const result = { lockList, platform: process.platform, phases: {}, locks: [] };
  const save = () => fs.writeFileSync(path.join(dir, 'summary.json'), JSON.stringify({ ...result, requests: model.seen }, null, 2));
  let id = '';
  /* The lock of the conversation now: whether its file is there, and who holds it in this machine's lock list (null
     where there is none). */
  const lockNow = (why) => {
    const file = id ? path.join(home, H.LOCK_DIR, `${id.toLowerCase()}.lock`) : '';
    const holders = id && lockList ? H.lockHolders(id, { codexHome: home }) : null;
    const s = { at: Date.now(), why, file: !!file && fs.existsSync(file), holders };
    result.locks.push(s);
    return s;
  };
  const free = () => { const s = lockNow('waiting for it to be let go'); return lockList ? Array.isArray(s.holders) && s.holders.length === 0 : !s.file; };
  /* Whether the processes that held the conversation at `was` (a lockNow() reading) no longer do: off Linux, whether its
     lock file has gone. Another process may have taken it since, as the tab here does once it is let go. */
  const letGoBy = (was) => { const s = lockNow('waiting for it to be let go'); return lockList ? Array.isArray(s.holders) && !(was.holders || []).some((p) => s.holders.includes(p)) : !s.file; };
  const told = async () => ((await ext('return api.test.told();').catch(() => [])) || []);
  /* Waits up to TOLD_MS until the messages told since `from` (a length of told()) include one that matches each of
     `want`; resolves with those messages, whether or not they all came. */
  const toldSince = async (from, want) => {
    let got = [];
    await until(async () => { got = (await told()).slice(from); return want.every((re) => got.some((x) => re.test(x))) || null; }, TOLD_MS);
    return got;
  };
  const rowOf = async () => ((await ext('return (await api.test.sessions()).find((x) => x.id === arg) || null;', id).catch(() => null)) || null);
  const was = await call('const i = vscode.workspace.getConfiguration("agentTower.chat.codex").inspect("channels"); return i && i.globalValue !== undefined ? i.globalValue : null;');

  /* ── Codex's own page ── */
  let v = null;
  let offName = 'cx-dual-open-official';
  const offFrames = async () => {
    const got = [];
    if (!v) return got;
    for (const f of v.page.frames()) {
      if (!/^vscode-webview:/.test(f.url())) continue;
      try { const r = await f.evaluate(readFrame); if (r.text.trim()) got.push({ f, r }); } catch (_) { /* detached */ }
    }
    return got;
  };
  const offKeep = async (name) => {
    const seen = (await offFrames()).map((x) => x.r);
    fs.writeFileSync(path.join(dir, `${name}.json`), JSON.stringify(seen, null, 2));
    if (v) await v.page.screenshot({ path: path.join(dir, `${name}.png`) }).catch(() => {});
    return seen;
  };
  const offWith = (re, ms = 30000) => until(async () => (await offFrames()).find((x) => re.test(x.r.text)) || null, ms);
  const offRoute = (route) => v.call('await vscode.commands.executeCommand("vscode.openWith", vscode.Uri.parse(arg), "chatgpt.conversationEditor"); return true;', `openai-codex://route${route}`).catch(() => false);
  /* Types `words` into Codex's composer and presses Enter: false when the page shows no composer. With `orHeld`, for a
     conversation open here, a page that shows Codex's notice that it is open in another app and no composer is not
     waited on for one: that page has no composer to show. */
  const offType = async (words, { orHeld = false } = {}) => {
    const chat = await offWith(orHeld ? new RegExp(`${COMPOSER.source}|${HELD_TEXT.source}`) : COMPOSER, 20000);
    if (!chat || !COMPOSER.test(chat.r.text)) return false;
    await chat.f.locator('[contenteditable="true"], textarea').first().click({ timeout: 10000 }).catch(() => {});
    await v.page.keyboard.type(words).catch(() => {});
    await v.page.keyboard.press('Enter').catch(() => {});
    return true;
  };
  const offOpen = async (name) => {
    offName = name;
    v = await instance(name, { install: [process.env.AGENT_TOWER_TEST_CODEX_VSIX || official()], tower: false, extra: { CODEX_HOME: home } });
    note(`cx-dual-open-official: Codex ${await v.call('const x = vscode.extensions.getExtension("openai.chatgpt"); return x ? x.packageJSON.version : "";').catch(() => '')} in VS Code ${name}`);
  };
  const offClose = async () => { if (v) { const x = v; v = null; await x.close().catch(() => {}); } };
  /* Codex's window closed as its user closes it: asked to quit, and given QUIT_MS to end by itself before close() ends
     what is left. close() alone ends the window's process tree at once (lib/window.js), which can end Codex's app-server
     before it lets the conversation go; off Linux its lock file is then left behind, and that file going is the only
     sign of the release another process gets (src/engines/codex/elsewhere.js). close() then copies its logs and ends
     what is left. Resolves with the milliseconds the window took to end, or null when it had not ended in QUIT_MS. */
  const offQuit = async () => {
    if (!v) return null;
    const { proc } = v;
    const ended = () => !proc || proc.exitCode !== null || proc.signalCode !== null;
    const askedAt = Date.now();
    await v.call('setTimeout(() => vscode.commands.executeCommand("workbench.action.quit"), 200); return true;').catch(() => false);
    const done = await until(() => ended() || null, QUIT_MS, 500);
    const ms = done ? Date.now() - askedAt : null;
    await offClose();
    return ms;
  };
  const offTabs = () => (v ? v.call('await vscode.commands.executeCommand("workbench.action.closeAllEditors"); return true;').catch(() => false) : false);

  /* ── this window's Codex page ── */
  const frameOf = (want, ms = 60000) => until(async () => {
    for (const f of page.frames()) {
      let r = null;
      try { r = await f.evaluate(readTower); } catch (_) { r = null; }
      if (r && r.agent === 'Codex' && r.conversation === id && want(r)) return { f, r };
    }
    return null;
  }, ms);
  const towerNow = async () => { const x = await frameOf(() => true, 5000); return x ? x.r : null; };
  const openTab = () => call('return vscode.commands.executeCommand("agentTower.chat.openConversation", arg);', id).catch(() => false);
  const closeTabs = () => call('await vscode.commands.executeCommand("workbench.action.closeAllEditors"); await vscode.commands.executeCommand("notifications.clearAll"); return true;').catch(() => false);
  const sendHere = async (f, text) => { await f.fill('#input', text); await f.press('#input', 'Enter'); };
  const has = (list, text) => (list || []).some((x) => x.includes(text));
  const GOAL_CALLS = {
    setGoal: 'return vscode.commands.executeCommand("agentTower.chat.setGoal", arg[0], arg[1]);',
    pauseGoal: 'return vscode.commands.executeCommand("agentTower.chat.pauseGoal", arg[0]);',
    resumeGoal: 'return vscode.commands.executeCommand("agentTower.chat.resumeGoal", arg[0]);',
    clearGoal: 'return vscode.commands.executeCommand("agentTower.chat.clearGoal", arg[0]);',
  };
  const goalCmd = (cmd, extra) => call(GOAL_CALLS[cmd], [id, extra || '']).catch((e) => `threw: ${e.message}`);
  const goalOf = async () => { const r = await rowOf(); return r && r.goal ? r.goal.status : ''; };

  try {
    // 1. Codex's page starts the conversation and holds it.
    part = 'official';
    try {
      await offOpen('cx-dual-open-official');
      await offRoute('/extension/panel/new');
      const typed = await offType(M.A1);
      const a1 = typed && await until(() => asked(M.A1, 'official')[0] || null, 60000);
      id = a1 ? a1.key : '';
      const replied = !!id && await offWith(new RegExp(`Done: ${M.A1.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`), 30000);
      result.phases.started = { typed, id, replied: !!replied, lock: lockNow('Codex\'s page sent A1') };
      await offKeep('01-official-a1');
    } catch (e) {
      check(false, 'cx-dual-open-official: Codex\'s own page starts a conversation without an error', (e && e.stack) || String(e));
    }
    if (!check(!!id && asked(M.A1).length === 1, 'cx-dual-open-official: Codex\'s own page sends its first message once, and the model names the conversation', result.phases.started)) return;

    // 2. This window opens it in a tab, which shows its history and the banner in place of the message box.
    const program0 = codexIn(path.join(root, 'exts-cx-dual-open-official'));
    if (!check(!!program0, 'cx-dual-open-official: the codex program from Codex\'s extension is available to Agent Tower\'s channel', program0)) return;
    const program = t.codexGuard ? t.codexGuard.program(program0, { codexHome: home, cwd: t.folder }) : program0;
    const guardEnv = t.codexGuard ? t.codexGuard.env() : {};
    const background = await call('return vscode.workspace.getConfiguration("agentTower.chat").get("runInBackground");');
    if (!check(background === false, 'cx-dual-open-official: agentTower.chat.runInBackground is off, so the window runs its own app-server', background)) return;
    await setting('agentTower.chat.codex.channels', [{ name: CHANNEL, program, args: [], env: { CODEX_HOME: home, CODEX_INTERNAL_APP_SERVER_REMOTE_CONTROL_DISABLED: '1', ...guardEnv } }]);
    await dismissDialogs(page).catch(() => 0);
    await closeTabs();
    part = 'tower-held';
    await openTab();
    const held = await frameOf((r) => r.held && has(r.users, M.A1), 90000);
    result.phases.held = { page: held ? held.r : await towerNow(), lock: lockNow('the tab opened the conversation Codex\'s page has') };
    check(!!held && HELD_TEXT.test(held.r.heldText) && held.r.boxed && held.r.inert && has(held.r.replies, `Done: ${M.A1}`),
      'cx-dual-open-official: a tab opening the conversation Codex\'s page has shows its history, with Codex\'s notice in place of the message box, which is out of use',
      result.phases.held);
    if (held) {
      await shot('cx-dual-open-official-01-held', { features: ['cx-dual-open-official'],
        expect: 'Agent Tower\'s Codex page in a chat tab for a conversation Codex\'s own page has open: the first message and its reply, and in place of the message box a notice with a lock icon and a Retry button, saying it is open in another app and to close it there.' });
      /* Typing into the tab: its message box takes no input, and nothing goes to the model. */
      await held.f.click('#input', { timeout: 3000 }).catch(() => {});
      await held.f.type('#input', M.HELD, { timeout: 3000 }).catch(() => {});
      await held.f.press('#input', 'Enter', { timeout: 3000 }).catch(() => {});
      await sleep(3000);
      const after = await towerNow();
      result.phases.heldTyped = { page: after, sent: asked(M.HELD).length };
      check(asked(M.HELD).length === 0 && !!after && !has(after.users, M.HELD) && !has(after.queued, M.HELD),
        'cx-dual-open-official: words typed into that tab neither reach the model nor show as sent', result.phases.heldTyped);
    }
    /* Set Goal here is refused with a message that says where the conversation is open. */
    const toldBefore = (await told()).length;
    const set1 = await goalCmd('setGoal', GOAL);
    const said1 = await toldSince(toldBefore, [/^Not (set|changed): /]);
    result.phases.heldGoal = { set: set1, told: said1, goal: await goalOf(), lock: lockNow('Set Goal while Codex\'s page has it') };
    check(set1 === false && said1.some((x) => /^Not (set|changed): /.test(x) && (lockList ? /Codex's panel in another editor window/.test(x) : /another Codex process|open in/.test(x)) && /Change its goal there/.test(x)) && !result.phases.heldGoal.goal,
      `cx-dual-open-official: Set Goal on the conversation Codex's page has is refused, in words that say ${lockList ? 'it is open in Codex\'s panel in another window' : 'another Codex process has it'} and to change it there`,
      result.phases.heldGoal);

    // 3. A slow turn on Codex's page: pressing Stop or Esc in the tab does not stop it, and the tab shows the turn once
    // it ends.
    part = 'official';
    const a2Typed = await offType(M.A2).catch(() => false);
    const a2 = a2Typed && await until(() => asked(M.A2, 'official')[0] || null, 30000);
    await sleep(2000);
    const during = await towerNow();
    const tab = await frameOf(() => true, 5000);
    if (tab) {
      await tab.f.press('body', 'Escape').catch(() => {});
      await tab.f.evaluate(() => { const b = document.getElementById('stop'); if (b) b.click(); }).catch(() => {});
    }
    const a2Done = a2 && await offWith(new RegExp(`Done: ${M.A2.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`), SLOW_MS + 30000);
    const a2End = Date.now();
    const shown2 = await frameOf((r) => has(r.users, M.A2) && has(r.replies, `Done: ${M.A2}`) && r.status !== 'working', SHOWN_MS);
    result.phases.officialSlow = { typed: a2Typed, asked: !!a2, during, ended: !!a2Done, shownAfter: shown2 ? Math.round((Date.now() - a2End) / 100) / 10 : null,
      page: shown2 ? shown2.r : await towerNow(), lock: lockNow('Codex\'s page ran A2') };
    await offKeep('02-official-a2');
    check(!!a2 && !!a2Done && asked(M.A2).length === 1, 'cx-dual-open-official: a slow turn on Codex\'s page runs to its end while Esc and Stop are pressed in the tab here', result.phases.officialSlow);
    check(!!shown2, `cx-dual-open-official: within ${SHOWN_MS / 1000} s of that turn's end the tab here shows its message and reply, and no longer shows a turn running`, result.phases.officialSlow);

    // 4. A turn on Codex's page that updates its plan.
    const a3Typed = await offType(M.A3).catch(() => false);
    const a3 = a3Typed && await until(() => model.seen.find((x) => x.user === M.A3 && x.fnOut) || null, 40000);
    const a3End = Date.now();
    const shown3 = a3 && await frameOf((r) => has(r.users, M.A3) && PLAN_STEPS.every((s) => r.log.includes(s)) && r.status !== 'working', SHOWN_MS);
    result.phases.officialPlan = { typed: a3Typed, called: !!a3, shownAfter: shown3 ? Math.round((Date.now() - a3End) / 100) / 10 : null, page: shown3 ? shown3.r : await towerNow() };
    await offKeep('03-official-a3');
    check(!!a3 && !!shown3, `cx-dual-open-official: when a turn on Codex's page updates its plan, the plan shows in the tab here within ${SHOWN_MS / 1000} s of that turn`, result.phases.officialPlan);

    // 5. Codex's page lets go: the tab here opens the conversation by itself.
    const heldBy = lockNow('Codex\'s page has it, before it closes its tab');
    const openHere = async () => { const x = await towerNow(); return !!x && !x.held && !x.inert; };
    const goneThere = async () => (letGoBy(heldBy) || await openHere() ? true : null);
    await offTabs();
    /* Codex's page keeps the conversation while its window is open, with no tab showing it, and lets it go once the
       window is quit; so the window is quit as soon as its tab is closed, as its user quits it, with no wait for the
       tab alone to let it go. `byTab` says whether it had let go by then. */
    let letGo = !!(await goneThere());
    result.phases.officialLetGo = { holders: heldBy.holders, byTab: letGo, afterTab: letGo ? 0 : null };
    if (!letGo) {
      result.phases.officialLetGo.quitMs = await offQuit();
      const closedAt = Date.now();
      /* Off Linux Codex's app-server let go of it about 45 s after its window closed. */
      letGo = await until(goneThere, LET_GO_MS);
      result.phases.officialLetGo.byWindow = !!letGo;
      result.phases.officialLetGo.afterWindow = letGo ? Math.round((Date.now() - closedAt) / 1000) : null;
    }
    const freeAt = Date.now();
    lockNow('Codex\'s page let go');
    part = 'tower';
    const opened = await frameOf((r) => !r.held && !r.inert && has(r.users, M.A3), 60000);
    result.phases.officialLetGo.openedAfter = opened ? Math.round((Date.now() - freeAt) / 100) / 10 : null;
    result.phases.officialLetGo.page = opened ? opened.r : await towerNow();
    check(!!letGo, 'cx-dual-open-official: Codex lets go of the conversation once Codex\'s page closes it (its tab, else its window)', result.phases.officialLetGo);
    check(!!opened, 'cx-dual-open-official: once Codex\'s page lets go, the tab here opens the conversation by itself, with the messages sent there', result.phases.officialLetGo);
    if (!opened) {
      /* Retry, for the rest of the step. */
      const x = await frameOf(() => true, 5000);
      if (x) await x.f.evaluate(() => { const b = document.querySelector('#heldBar .held-retry'); if (b) b.click(); }).catch(() => {});
      if (!await frameOf((r) => !r.held && !r.inert, 60000)) { check(false, 'cx-dual-open-official: Retry opens the conversation here once Codex\'s page let go'); return; }
    }

    // 6. This window holds the conversation, and T1 carries the messages Codex's page sent.
    let f = (await frameOf((r) => !r.held, 10000)).f;
    const order = (r) => [M.A1, M.A2, M.A3].every((x) => has(r.users, x));
    const before = await towerNow();
    check(!!before && order(before) && has(before.replies, `Done: ${M.A2}`) && PLAN_STEPS.every((s) => before.log.includes(s)),
      'cx-dual-open-official: the tab that took the conversation over shows every message, reply and plan Codex\'s page gave it', before);
    await sendHere(f, M.T1);
    const t1 = await until(() => asked(M.T1, 'tower')[0] || null, 60000);
    const t1Shown = t1 && await frameOf((r) => has(r.replies, `Done: ${M.T1}`) && r.status !== 'working', 30000);
    result.phases.takeOver = { asked: !!t1, users: t1 ? t1.users : null, page: t1Shown ? t1Shown.r : await towerNow(), lock: lockNow('the tab sent T1') };
    check(!!t1 && asked(M.T1).length === 1 && [M.A1, M.A2, M.A3, M.T1].every((x, i, a) => t1.users.indexOf(x) >= 0 && (i === 0 || t1.users.indexOf(x) > t1.users.indexOf(a[i - 1]))) && !!t1Shown,
      'cx-dual-open-official: the first message sent here goes once, with every message Codex\'s page sent before it in order, and its reply shows', result.phases.takeOver);

    // 7. Codex's page opens the conversation this window holds and tries to send a message, which never reaches the
    // model.
    part = 'official-refused';
    if (!v) await offOpen('cx-dual-open-official-2');
    await offRoute(`/local/${id}`);
    await offWith(new RegExp(M.A1.slice(0, 30).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')), 40000);
    /* Once the page has tried to take the conversation it shows Codex's notice that it is open in another app, or a
       composer. */
    await offWith(new RegExp(`${HELD_TEXT.source}|${COMPOSER.source}`), 20000);
    const shownThere = await offKeep('04-official-while-tower-has-it');
    const o1Typed = await offType(M.O1, { orHeld: true }).catch(() => false);
    /* A message Codex's page typed has this long to reach the model, were the page to send it. */
    if (o1Typed) await sleep(5000);
    const here7 = await towerNow();
    result.phases.officialRefused = { held: shownThere.some((r) => HELD_TEXT.test(r.text)), typed: o1Typed, sent: asked(M.O1).length, page: here7, lock: lockNow('Codex\'s page tried O1'),
      officialText: (shownThere.find((r) => r.text.includes(M.A1.slice(0, 30))) || {}).text || '' };
    await offKeep('05-official-o1');
    check(asked(M.O1).length === 0 && !!here7 && !here7.held && !here7.inert && !has(here7.users, M.O1),
      'cx-dual-open-official: while the tab here has the conversation, nothing Codex\'s page sends reaches the model, and the tab goes on as it was', result.phases.officialRefused);

    // 8. A slow turn here while Codex's page sends and presses Stop; then Stop here.
    part = 'tower';
    f = (await frameOf(() => true, 10000)).f;
    await sendHere(f, M.T2);
    const t2 = await until(() => asked(M.T2, 'tower')[0] || null, 30000);
    await sleep(1500);
    part = 'official-refused';
    const o1bTyped = await offType(M.O1B, { orHeld: true }).catch(() => false);
    if (v) await v.page.keyboard.press('Escape').catch(() => {});
    part = 'tower';
    const t2Shown = t2 && await frameOf((r) => has(r.replies, `Done: ${M.T2}`) && r.status !== 'working', SLOW_MS + 30000);
    result.phases.towerSlow = { asked: !!t2, officialTyped: o1bTyped, officialSent: asked(M.O1B).length, page: t2Shown ? t2Shown.r : await towerNow() };
    check(!!t2 && !!t2Shown && asked(M.T2).length === 1 && asked(M.O1B).length === 0,
      'cx-dual-open-official: a slow turn here runs to its end, its reply shown, while Codex\'s page sends and presses Stop, and nothing of that reaches the model', result.phases.towerSlow);
    f = (await frameOf(() => true, 10000)).f;
    await sendHere(f, M.T3);
    const t3 = await until(() => asked(M.T3, 'tower')[0] || null, 30000);
    await sleep(1500);
    const stopAt = Date.now();
    await f.evaluate(() => { const b = document.getElementById('stop'); if (b) b.click(); }).catch(() => {});
    const stopped = t3 && await frameOf((r) => r.status !== 'working' && !r.stopShown, 15000);
    result.phases.towerStop = { asked: !!t3, stoppedAfter: stopped ? Math.round((Date.now() - stopAt) / 100) / 10 : null, page: stopped ? stopped.r : await towerNow() };
    check(!!t3 && !!stopped, 'cx-dual-open-official: Stop here ends the turn running here within 15 s, and the page no longer shows a turn running', result.phases.towerStop);
    await sleep(2000);
    f = (await frameOf(() => true, 10000)).f;
    await sendHere(f, M.T4);
    const t4 = await until(() => asked(M.T4, 'tower')[0] || null, 30000);
    const t4Shown = t4 && await frameOf((r) => has(r.replies, `Done: ${M.T4}`) && r.status !== 'working', 30000);
    result.phases.afterStop = { asked: asked(M.T4).length, page: t4Shown ? t4Shown.r : await towerNow() };
    check(asked(M.T4).length === 1 && !!t4Shown, 'cx-dual-open-official: the message sent after the stop reaches the model once, and its reply shows', result.phases.afterStop);

    // 9. Set, Pause, Resume and Clear Goal each change the goal here; then plan mode proposes a plan, and a goal is set
    // and left paused.
    const goalSteps = [];
    const goalStep = async (cmd, extra, want) => {
      const k = (await told()).length;
      const r = await goalCmd(cmd, extra);
      const got = await until(async () => { const g = await goalOf(); return g === want ? g || 'none' : null; }, 15000);
      const s = { cmd, returned: r, goal: await goalOf(), told: (await told()).slice(k), reached: !!got };
      goalSteps.push(s);
      return s;
    };
    part = 'goal';
    const g1 = await goalStep('setGoal', GOAL, 'active');
    const goalTurn = await until(() => model.seen.find((x) => x.part === 'goal') || null, 20000);
    const g2 = await goalStep('pauseGoal', '', 'paused');
    const g3 = await goalStep('resumeGoal', '', 'active');
    const g4 = await goalStep('clearGoal', '', '');
    part = 'tower';
    const idle9 = await frameOf((r) => r.status !== 'working', GOAL_MS * 3 + 20000);
    result.phases.goals = { steps: goalSteps, goalTurn: !!goalTurn, page: idle9 ? idle9.r : await towerNow() };
    check(g1.returned === true && g1.reached && g2.returned === true && g2.reached && g3.returned === true && g3.reached && g4.returned === true && g4.reached && !!goalTurn && !!idle9,
      'cx-dual-open-official: while the tab here has the conversation, Set, Pause, Resume and Clear Goal each change its goal, and its turns end', result.phases.goals);
    f = (await frameOf(() => true, 10000)).f;
    await f.evaluate(() => window.ChatVsCodeApi().postMessage({ type: 'setOption', id: 'collaborationMode', value: 'plan' })).catch(() => {});
    await sleep(1500);
    await sendHere(f, M.T5);
    const t5 = await until(() => asked(M.T5, 'tower')[0] || null, 30000);
    const t5Shown = t5 && await frameOf((r) => r.log.includes(PROPOSED) && r.status !== 'working', 30000);
    result.phases.proposed = { asked: asked(M.T5).length, page: t5Shown ? t5Shown.r : await towerNow() };
    check(asked(M.T5).length === 1 && !!t5Shown, 'cx-dual-open-official: in plan mode, the plan the model proposes is shown here', result.phases.proposed);
    if (t5Shown) await shot('cx-dual-open-official-02-tower', { features: ['cx-dual-open-official'],
      expect: 'Agent Tower\'s Codex page in a chat tab, holding the conversation Codex\'s own page also has open: the messages sent there and here, a plan update with two steps, a turn stopped, and a plan proposed in plan mode.' });
    await f.evaluate(() => window.ChatVsCodeApi().postMessage({ type: 'setOption', id: 'collaborationMode', value: 'default' })).catch(() => {});
    part = 'goal';
    await goalStep('setGoal', GOAL, 'active');
    await goalStep('pauseGoal', '', 'paused');
    part = 'tower';
    await frameOf((r) => r.status !== 'working', GOAL_MS * 3 + 20000);
    await offKeep('06-official-after-tower-turns');

    // 10. This window lets go; Codex's page takes it and sends O2; Resume and Clear Goal here are refused.
    await offTabs();
    await closeTabs();
    const towerClosed = Date.now();
    const towerLetGo = await until(() => (free() ? true : null), LET_GO_MS);
    result.phases.towerLetGo = { letGo: !!towerLetGo, after: towerLetGo ? Math.round((Date.now() - towerClosed) / 1000) : null };
    part = 'official2';
    if (!v) await offOpen('cx-dual-open-official-3');
    await offRoute(`/local/${id}`);
    await sleep(4000);
    const o2Typed = await offType(M.O2).catch(() => false);
    const o2 = o2Typed && await until(() => asked(M.O2, 'official2')[0] || null, 60000);
    result.phases.officialAgain = { typed: o2Typed, asked: !!o2, users: o2 ? o2.users : null, lock: lockNow('Codex\'s page sent O2') };
    await offKeep('07-official-o2');
    check(!!towerLetGo, 'cx-dual-open-official: Codex lets go of the conversation once the tab here closes', result.phases.towerLetGo);
    check(!!o2 && asked(M.O2).length === 1 && [M.A1, M.T1, M.T4, M.T5, M.O2].every((x) => o2.users.includes(x)) && !o2.users.includes(M.O1) && !o2.users.includes(M.O1B),
      'cx-dual-open-official: Codex\'s page then sends its message once, with every message of both sides before it and none of the ones it could not send', result.phases.officialAgain);
    const k10 = (await told()).length;
    const resumed = await goalCmd('resumeGoal');
    const cleared = await goalCmd('clearGoal');
    const said10 = await toldSince(k10, [/^Not resumed: /, /^Not cleared: /]);
    result.phases.heldGoal2 = { resumed, cleared, told: said10, goal: await goalOf(), lock: lockNow('Resume and Clear Goal while Codex\'s page has it') };
    const place = (x) => (lockList ? /Codex's panel in another editor window/.test(x) : /another Codex process|open in/.test(x)) && /Change its goal there/.test(x);
    check(resumed === false && cleared === false && said10.some((x) => /^Not resumed: /.test(x) && place(x)) && said10.some((x) => /^Not cleared: /.test(x) && place(x)),
      'cx-dual-open-official: Resume and Clear Goal on the conversation Codex\'s page has are refused, each in words that say where it is open and to change it there', result.phases.heldGoal2);

    // 11. Read back: the rollout, `codex exec resume`, and the conversation opened here again.
    await offTabs();
    await offClose();
    await until(() => (free() ? true : null), 30000);
    const rollout = readRollout(rolloutOf(home, id));
    part = 'readback';
    const env = { ...process.env, ...(t.env || {}), ...guardEnv, CODEX_HOME: home, CODEX_INTERNAL_APP_SERVER_REMOTE_CONTROL_DISABLED: '1' };
    const exec = await runProgram(program, ['exec', '--skip-git-repo-check', 'resume', id, M.R1], { env, cwd: t.folder });
    const r1 = asked(M.R1, 'readback')[0] || null;
    const all = [M.A1, M.A2, M.A3, M.T1, M.T2, M.T3, M.T4, M.T5, M.O2];
    /* Whether `list` has every message of both sides in order: a page's rows carry "You said:" and a time before the words. */
    const inOrder = (list) => { const at = (x) => (list || []).findIndex((u) => u === x || u.endsWith(` ${x}`) || u.includes(` ${x} `)); return all.every((x, i) => at(x) >= 0 && (i === 0 || at(x) > at(all[i - 1]))); };
    result.phases.readBack = { rollout, exec, asked: !!r1, users: r1 ? r1.users : null };
    check(!!rollout.file && !rollout.bad.length && inOrder(rollout.users) && !rollout.users.includes(M.O1) && !rollout.users.includes(M.O1B),
      'cx-dual-open-official: every line of the conversation\'s rollout is JSON, and it records each message both sides sent, in order, and none they could not', { ...rollout, users: rollout.users });
    check(exec.status === 0 && !!r1 && inOrder(r1.users), 'cx-dual-open-official: codex exec resume reads the conversation back, and sends the model every message in order', result.phases.readBack);
    part = 'tower-again';
    await openTab();
    const again = await frameOf((r) => !r.held && inOrder(r.users), 60000);
    result.phases.reopened = { page: again ? again.r : await towerNow() };
    check(!!again, 'cx-dual-open-official: the conversation, opened here again, shows every message from both sides in order', result.phases.reopened);
  } catch (e) {
    check(false, 'cx-dual-open-official: the step runs without an error', (e && e.stack) || String(e));
  } finally {
    save();
    part = 'done';
    await offClose();
    await closeTabs();
    await setting('agentTower.chat.codex.channels', was).catch(() => {});
    model.close();
  }
}

module.exports = { run: ownTabsClosed(run) };
