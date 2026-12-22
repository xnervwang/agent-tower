// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The pictures of what only a Codex conversation has, named codex-<what>. Each is a shot of
 * test/vscode/readme-shots.js, whose header says what a shot is and what the context `t` gives. The demo conversation
 * runs on the stand-in app-server with shots/demo-codex.js, which gives the turns its rollout recorded; no picture
 * starts a turn.
 *
 * demo-codex.js requires this file in the stand-in's own process. There, item() moves the times of the recorded items by
 * as much as readme-shots.js moved the rollout's own, and once demo-codex.js has loaded this file answers before it
 * (standIn()): the methods the control file (CONTROL_NAME, at the run's root) names, answered as given, and its
 * notifications, each sent once. prepare() writes the file with what every Codex picture shares (baseOf(): the models,
 * Codex's two collaboration modes, the skills); a picture that needs Codex to say more adds to it with say() and its
 * restore goes back with unsay().
 *
 * What Codex alone cannot be made to show is drawn on the demo conversation's page as the extension draws a turn: the
 * view model (chat/src/ui/view-model.js) makes the rows of a few made-up events, which are added after the demo's own
 * ('update'), and the picture's restore closes the tab, which shows the demo's own rows again once it opens.
 */
const cp = require('child_process');
const fs = require('fs');
const path = require('path');

const REPO = path.join(__dirname, '..', '..', '..');
const CONTROL_NAME = 'codex-shots.json';

/* ---------- in the stand-in's process ---------- */

const codexHome = () => process.env.CODEX_HOME || path.join(require('os').homedir(), '.codex');

/* How far readme-shots.js moved the rollout's times: its file's time, which is when it last spoke, less the newest time
   an item of it completed at, which its copy keeps as recorded. */
let shift = null;
function shiftOf() {
  if (shift !== null) return shift;
  shift = 0;
  const walk = (d) => {
    let names = [];
    try { names = fs.readdirSync(d, { withFileTypes: true }); } catch (_) { return; }
    for (const n of names) {
      const f = path.join(d, n.name);
      if (n.isDirectory()) walk(f);
      else if (/^rollout-.*\.jsonl$/.test(n.name)) {
        let last = 0;
        for (const m of fs.readFileSync(f, 'utf8').matchAll(/"completed_at_ms":(\d{12,})/g)) last = Math.max(last, Number(m[1]));
        if (last) shift = fs.statSync(f).mtimeMs - last;
      }
    }
  };
  walk(path.join(codexHome(), 'sessions'));
  return shift;
}
function item(recorded, given) {
  const d = shiftOf();
  if (!d || !given) return given;
  const moved = { ...given };
  for (const k of ['startedAtMs', 'completedAtMs']) if (typeof moved[k] === 'number') moved[k] = Math.round(moved[k] + d);
  return moved;
}

function standIn() {
  /* The run's root is two folders over CODEX_HOME (<root>/home/.codex). */
  const file = path.join(path.resolve(codexHome(), '..', '..'), CONTROL_NAME);
  let send = null;
  let kept = { at: 0, value: {} };
  const sent = new Set();
  const control = () => {
    let st;
    try { st = fs.statSync(file); } catch (_) { kept = { at: 0, value: {} }; return kept.value; }
    if (st.mtimeMs !== kept.at) {
      try { kept = { at: st.mtimeMs, value: JSON.parse(fs.readFileSync(file, 'utf8')) || {} }; } catch (_) { /* half written: the next look reads it */ }
    }
    return kept.value;
  };
  setInterval(() => {
    if (!send) return;
    for (const n of control().notes || []) {
      if (!n || !n.id || sent.has(n.id)) continue;
      sent.add(n.id);
      send({ method: n.method, params: n.params || {} });
    }
  }, 200).unref();
  return (method, params, fake) => {
    send = send || fake.send;
    const answers = control().answers || {};
    if (!Object.prototype.hasOwnProperty.call(answers, method)) return false;
    const a = answers[method];
    if (a && typeof a === 'object' && typeof a.error === 'string') fake.fail(a.error);
    else fake.reply(a);
    return true;
  };
}

if (require.main && /fake-codex-app-server\.js$/.test(require.main.filename || '')) {
  const mine = standIn();
  /* demo-codex.js is loading this file: its handle is in place once it has. */
  process.nextTick(() => {
    const demo = require.cache[require.resolve('./demo-codex.js')];
    if (!demo || typeof demo.exports.handle !== 'function') return;
    const theirs = demo.exports.handle;
    demo.exports.handle = (method, params, fake) => mine(method, params, fake) || theirs.call(demo.exports, method, params, fake);
  });
}

/* ---------- what Codex says ---------- */

const EMAIL = 'someone@example.com';
const efforts = (...names) => names.map((reasoningEffort) => ({ reasoningEffort, description: '' }));
/* The models model/list gives, in Codex 0.177's shapes: the demo's, with the speeds and efforts of its kind, another of
   its family and an experimental one. */
const MODELS = [
  { id: 'openai.gpt-6.1-sol', model: 'openai.gpt-6.1-sol', displayName: 'GPT-6.1-Sol', description: '', hidden: false, isDefault: true, inputModalities: ['text', 'image'],
    defaultReasoningEffort: 'medium', supportedReasoningEfforts: efforts('low', 'medium', 'high', 'xhigh', 'ultra'), defaultServiceTier: null,
    serviceTiers: [{ id: 'fast', name: 'Fast', description: '1.5x speed, increased usage' }], upgrade: null, upgradeInfo: null },
  { id: 'openai.gpt-6.1-terra', model: 'openai.gpt-6.1-terra', displayName: 'GPT-6.1-Terra', description: '', hidden: false, isDefault: false, inputModalities: ['text', 'image'],
    defaultReasoningEffort: 'low', supportedReasoningEfforts: efforts('low', 'medium', 'high'), defaultServiceTier: null, serviceTiers: [], upgrade: null, upgradeInfo: null },
  { id: 'codex_experiment:openai.gpt-6.2-sol', model: 'codex_experiment:openai.gpt-6.2-sol', displayName: 'GPT-6.2-Sol', description: '', hidden: false, isDefault: false,
    inputModalities: ['text'], defaultReasoningEffort: 'medium', supportedReasoningEfforts: efforts('low', 'medium', 'high'), defaultServiceTier: null, serviceTiers: [], upgrade: null, upgradeInfo: null },
];
/* The skills skills/list gives for the demo project: the work plan plugin's, one of the project's and one of the user's. */
function skillsOf(demo) {
  const plugin = (name, description) => ({ name: `agent-work-plan:${name}`, description, path: path.join(demo.home, '.codex', 'plugins', 'cache', 'agent-tower', 'agent-work-plan', '1.0.0', 'skills', name, 'SKILL.md'),
    scope: 'user', enabled: true, pluginId: 'agent-work-plan@agent-tower' });
  return [
    { name: 'csv-fixtures', description: 'Write sample bank statement CSVs for the import tests', shortDescription: 'Sample bank statements for tests', path: path.join(demo.folder, '.agents', 'skills', 'csv-fixtures', 'SKILL.md'),
      scope: 'repo', enabled: true, pluginId: null },
    { name: 'release-notes', description: 'Draft release notes from the commits since the last tag', shortDescription: 'Draft release notes', path: path.join(demo.home, '.codex', 'skills', 'release-notes', 'SKILL.md'),
      scope: 'user', enabled: true, pluginId: null },
    plugin('maintain', "Keep this conversation's work plan up to date"),
    plugin('messages', 'List or message other conversations on this machine'),
    plugin('retitle', 'Rename this conversation when its title no longer fits'),
  ];
}
function baseOf(demo) {
  return {
    'model/list': { data: MODELS, nextCursor: null },
    'collaborationMode/list': { data: [{ name: 'Plan', mode: 'plan', model: null, reasoning_effort: 'medium' }, { name: 'Default', mode: 'default', model: null, reasoning_effort: null }] },
    'skills/list': { data: [{ cwd: demo.folder, skills: skillsOf(demo), errors: [] }] },
    'thread/settings/update': {},
  };
}

/* A ChatGPT sign-in on the Plus plan, with its limits and its token use. */
function chatgpt() {
  const now = Math.floor(Date.now() / 1000);
  const limit = { limitId: 'codex', limitName: null, planType: 'plus', rateLimitReachedType: null, spendControlReached: null, individualLimit: null, credits: null,
    primary: { usedPercent: 42, windowDurationMins: 300, resetsAt: now + 2 * 3600 + 30 * 60 }, secondary: { usedPercent: 7, windowDurationMins: 10080, resetsAt: now + 4 * 86400 } };
  return {
    'account/read': { account: { type: 'chatgpt', email: EMAIL, planType: 'plus', workspaceName: null }, requiresOpenaiAuth: true, userId: 'user-demo' },
    'account/rateLimits/read': { accountId: 'acct-demo', rateLimits: limit, rateLimitsByLimitId: { codex: limit }, ordinaryUsageAllowed: true,
      rateLimitResetCredits: { availableCount: 1, credits: [{ id: 'rc-1', resetType: 'codexRateLimits', status: 'available', grantedAt: now - 86400, expiresAt: now + 7 * 86400,
        title: 'Weekly reset', description: 'Restores your 5-hour and weekly limits' }] }, rateLimitUpsell: null },
    'account/usage/read': { summary: { lifetimeTokens: 52340000, peakDailyTokens: 900000, currentStreakDays: 3, longestStreakDays: 9, longestRunningTurnSec: 1200 }, dailyUsageBuckets: [] },
  };
}
const SIGNED_IN = { method: 'account/updated', params: { authMode: 'chatgpt', planType: 'plus' } };
/* Codex's account part reads the account again for an account/updated it hears 10 s or more after its last reading;
   one it hears sooner only marks the reading old, for the next accountInfo(), which a page's sign-in does not ask.
   sayTwice() says it, waits that long and says it once more. */
async function sayTwice(t, said) {
  say(t, said);
  await t.sleep(10500);
  say(t, said);
}
const BACK_TO_KEY = { method: 'account/updated', params: { authMode: 'apikey', planType: null } };

/* The work plan plugin's hooks as hooks/list gives them, from the plugin's own hooks.json as Agent Tower installs it,
   trusted: each command starts its script's Node form through Agent Tower's launcher in the demo HOME, as staging
   rewrites the python3 commands the plugin ships (src/engines/codex/plugin.js fitHooks()). */
function hooksOf(demo) {
  const id = 'agent-work-plan@agent-tower';
  const file = path.join(REPO, 'chat', 'codex-plugin', 'agent-work-plan', 'hooks', 'hooks.json');
  const all = JSON.parse(fs.readFileSync(file, 'utf8'));
  const plugin = require(path.join(REPO, 'src', 'engines', 'codex', 'plugin.js'));
  const program = plugin.programWord(plugin.launcherFor({ agentTowerHome: path.join(demo.home, '.agent-tower') }), process.platform);
  const installed = (command) => command.replace(/^python3 ("\$\{PLUGIN_ROOT\}\/hooks\/[A-Za-z0-9_.-]+)\.py"/, `${program} $1.js"`);
  const snake = (s) => s.replace(/([a-z])([A-Z])/g, '$1_$2').toLowerCase();
  const camel = (s) => s[0].toLowerCase() + s.slice(1);
  const out = [];
  for (const [event, groups] of Object.entries(all.hooks || all)) {
    (groups || []).forEach((g, gi) => ((g && g.hooks) || []).forEach((h, hi) => {
      const hash = `sha256:${String(out.length + 1).padStart(4, '0')}`;
      out.push({ key: `${id}:hooks/hooks.json:${snake(event)}:${gi}:${hi}`, eventName: camel(event), handlerType: h.type || 'command', command: installed(h.command || ''), matcher: g.matcher || null,
        source: 'plugin', sourcePath: path.join(demo.home, '.codex', 'plugins', 'cache', 'agent-tower', 'agent-work-plan', '1.0.0', 'hooks', 'hooks.json'), pluginId: id,
        currentHash: hash, displayOrder: out.length, isManaged: false, timeoutSec: h.timeout || 600, statusMessage: h.statusMessage || null, enabled: true, trustStatus: 'trusted' });
    }));
  }
  return out;
}
/* What Codex Settings reads, for a ChatGPT sign-in with the work plan plugin installed. */
function settingsOf(demo) {
  const hooks = hooksOf(demo);
  return {
    ...chatgpt(),
    'config/read': { config: { model: 'openai.gpt-6.1-sol', model_reasoning_effort: 'ultra', plugins: { 'agent-work-plan@agent-tower': { enabled: true } },
      hooks: { state: Object.fromEntries(hooks.map((h) => [h.key, { trusted_hash: h.currentHash }])) } }, origins: {} },
    'hooks/list': { data: [{ cwd: demo.folder, hooks, warnings: [], errors: [] }] },
    'mcpServerStatus/list': { data: [{ name: 'work_plan', pluginId: 'agent-work-plan@agent-tower', serverInfo: { name: 'work_plan', title: 'Work plan', version: '1.0.0' },
      tools: { plan_read: { name: 'plan_read', inputSchema: {} } }, toolsError: null, authStatus: 'unsupported', resources: [], resourceTemplates: [], runtimeStatus: null }], nextCursor: null },
    'experimentalFeature/list': { data: [], nextCursor: null },
    'memory/status': { v2ConsolidatedThreads: 0, v2Ready: true },
  };
}

/* ---------- in the window ---------- */

let demoOf = null;
let noteSeq = 0;
/* Codex says baseOf()'s answers and `answers` from now on, and sends `notes` once. */
function say(t, { answers = {}, notes = [] } = {}) {
  const all = { ...baseOf(t.demo || demoOf), ...answers };
  fs.writeFileSync(path.join((t.demo || demoOf).root, CONTROL_NAME), JSON.stringify({ answers: all, notes: notes.map((n) => ({ id: `n${++noteSeq}`, ...n })) }));
}
const unsay = (t, notes = []) => say(t, { notes });

/* The demo project as a git repository, the import's work on a branch of its own, as a project is: Work locally and
   /review read it. */
function makeRepo(folder, home) {
  if (fs.existsSync(path.join(folder, '.git'))) return;
  const env = { ...process.env, HOME: home, GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: path.join(home, '.gitconfig-none'), GIT_AUTHOR_NAME: 'Demo', GIT_AUTHOR_EMAIL: EMAIL,
    GIT_COMMITTER_NAME: 'Demo', GIT_COMMITTER_EMAIL: EMAIL };
  const git = (...args) => cp.execFileSync('git', ['-c', 'commit.gpgsign=false', '-c', 'init.defaultBranch=main', ...args], { cwd: folder, env, stdio: 'pipe' });
  git('init', '-q');
  git('add', '-A');
  git('commit', '-q', '-m', 'Expense tracker');
  git('checkout', '-q', '-b', 'csv-import');
}

/* The demo conversation's page in its tab. */
async function page(t) {
  const f = (await t.chat(t.demo.codex[0])) || await t.open('codex');
  if (!f) throw new Error('the demo Codex conversation did not open');
  await f.evaluate(() => { const a = document.activeElement; if (a && a !== document.body && a.blur) a.blur(); }).catch(() => {});
  return f;
}
async function toEnd(t, f) {
  await f.evaluate(() => { const l = document.getElementById('log'); if (l) l.scrollTop = l.scrollHeight; });
  await t.sleep(700);
}
/* How far t.unpin may move the log: a reply's line of times and model under it makes the end of the log that much
   taller than the demo's own. */
const LOOSE = { past: 40, into: 30 };
/* CHART_ROOM: at the end of the demo conversation's log the top of the chart its last reply shows, under the reply's
   line of times and model, comes under the pinned copy of your message, and t.unpin would have to take the log back
   from its end by more than the page's end line for it to show whole, which would show the page's Jump to bottom
   button. The pictures of the page at its end hide the tab bar, which they leave out, so that the page is that much
   taller and the log need not go back as far. */
/* The log moved down until no line of its text shows half over the top edge of `sel` (a menu over the page): the line
   that would goes under it whole. */
async function underTop(t, f, sel) {
  const moved = await f.evaluate((s) => {
    const m = document.querySelector(s);
    const log = document.getElementById('log');
    if (!m || !log) return 0;
    const top = m.getBoundingClientRect().top;
    let need = 0;
    const walk = document.createTreeWalker(log, NodeFilter.SHOW_TEXT);
    for (let n = walk.nextNode(); n; n = walk.nextNode()) {
      if (!n.textContent.trim()) continue;
      const r = document.createRange();
      r.selectNodeContents(n);
      for (const b of r.getClientRects()) if (b.height && b.top < top && b.bottom > top) need = Math.max(need, top - b.top + 2);
    }
    if (need) log.scrollTop = Math.max(0, log.scrollTop - Math.ceil(need));
    return Math.ceil(need);
  }, sel);
  if (moved) { t.log(`underTop: moved the log ${moved} px down under ${sel}`); await t.sleep(500); }
}
/* Box `box` with its top edge moved down under a picture of the log that it would cut, while that leaves the edge above
   the top of `sel`. */
async function offPicture(t, f, box, sel) {
  const o = await t.box(f, 'body');
  if (!o) return box;
  const to = await f.evaluate(([y, s]) => {
    const m = document.querySelector(s);
    const top = m ? m.getBoundingClientRect().top : Infinity;
    let at = null;
    for (const i of document.querySelectorAll('#log img')) {
      const b = i.getBoundingClientRect();
      if (b.top < y && b.bottom > y && b.bottom + 6 < top) at = Math.max(at || 0, b.bottom + 6);
    }
    return at;
  }, [box.y - o.y, sel]);
  if (to === null) return box;
  const y = o.y + to;
  t.log(`offPicture: moved the top edge ${Math.round(y - box.y)} px down off a picture`);
  return { ...box, y, height: box.y + box.height - y };
}
/* Box `box` with its top edge moved down off each line of the log's text that would show cut in it: one the edge
   crosses, such as the line under a picture offPicture() moved the edge to, and one menu `sel` covers the foot of, such
   as the line underTop() moved under the menu that the page took back to the log's end, which takes the edge to the
   menu's top. t.edgeClear() counts neither, a line whose middle the menu covers being one it takes for hidden. */
async function clearTop(t, f, box, sel) {
  const o = box && f && await t.box(f, 'body');
  if (!o) return box;
  const y = await f.evaluate(([y, s]) => {
    const m = document.querySelector(s);
    const top = m ? m.getBoundingClientRect().top : Infinity;
    const log = document.getElementById('log');
    let edge = y;
    for (let round = 0; log && round < 20; round++) {
      let next = edge;
      const walk = document.createTreeWalker(log, NodeFilter.SHOW_TEXT);
      for (let n = walk.nextNode(); n; n = walk.nextNode()) {
        if (!n.textContent.trim()) continue;
        const r = document.createRange();
        r.selectNodeContents(n);
        for (const b of r.getClientRects()) {
          if (!b.height) continue;
          if (b.top < edge - 0.5 && b.bottom > edge + 0.5) next = Math.max(next, b.bottom + 4);
          if (b.top < top - 0.5 && b.bottom > top + 0.5 && top > Math.max(edge, b.top) + 0.5) next = Math.max(next, top);
        }
      }
      if (next === edge) break;
      edge = next;
    }
    return Math.min(edge, top);
  }, [box.y - o.y, sel]);
  const at = o.y + y;
  if (at <= box.y + 0.5) return box;
  t.log(`clearTop: moved the top edge ${Math.round(at - box.y)} px down off a line of the log`);
  return { ...box, y: at, height: box.y + box.height - at };
}
const post = (f, m) => f.evaluate((x) => window.postMessage({ ...x, now: Date.now() }, '*'), m);
const closeTabs = (t) => t.call('const tabs = vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom || x.input instanceof vscode.TabInputWebview); if (tabs.length) await vscode.window.tabGroups.close(tabs); return tabs.length;').catch(() => 0);
const setting = (t, key, value) => t.call('await vscode.workspace.getConfiguration().update(arg.key, arg.value, vscode.ConfigurationTarget.Global); return true;', { key, value });
const settingNow = (t, key) => t.call('const i = vscode.workspace.getConfiguration().inspect(arg); return i ? { v: i.globalValue } : { v: undefined };', key);

/* The view model's rows and head for `events`, the rows numbered past the demo's own. */
function viewOf(events) {
  const vm = require(path.join(REPO, 'chat', 'src', 'ui', 'view-model.js'));
  const now = Date.now();
  let s = vm.reduce(vm.initialState(), { type: 'ui.agent', engine: 'codex' });
  s = vm.reduceAll(events.map((e, i) => ({ at: now - (events.length - i) * 2000, ...e })), s, now);
  /* The view model numbers its rows i1, i2, ... by their place; these go after the demo's, so their numbers and the
     references between them move on together. */
  const v = vm.toView(s);
  return { items: JSON.parse(JSON.stringify(v.items).replace(/"i(\d+)"/g, (_, n) => `"i${Number(n) + 90000}"`)), head: v.head };
}
/* `events` added at the end of the page's log, with the head of a conversation whose last turn they are: its status
   theirs, its title and share of the window the page's own, its model left as the page has it. */
async function add(t, f, events) {
  const v = viewOf(events);
  await f.evaluate(([items, head]) => {
    const ring = document.getElementById('ring');
    const m = /Context: (\d+)%/.exec((ring && ring.getAttribute('aria-label')) || '');
    window.postMessage({ type: 'update', items, head: { ...head, title: document.title, contextPct: m ? Number(m[1]) : head.contextPct, model: null }, now: Date.now() }, '*');
  }, [v.items, v.head]);
  await t.sleep(900);
  await toEnd(t, f);
}
/* A turn added as the page sees one: running with `events` until its end, then ended. */
async function addTurn(t, f, events, turnId) {
  await add(t, f, events);
  await t.sleep(800);
  await add(t, f, [...events, { type: 'turnEnd', turnId, reason: 'endTurn' }]);
}

/* The newest turn of the demo's rollout, as its copy has it. */
function lastTurn(t) {
  const files = [];
  const walk = (d) => { for (const n of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, n.name); if (n.isDirectory()) walk(p); else if (/^rollout-/.test(n.name)) files.push(p); } };
  walk(path.join(t.demo.home, '.codex', 'sessions'));
  let id = '';
  let commands = 0;
  for (const l of fs.readFileSync(files[0], 'utf8').split('\n')) {
    if (!l) continue;
    const r = JSON.parse(l);
    const p = r.payload || {};
    if (p.type === 'task_started') { id = p.turn_id; commands = 0; }
    if (p.type === 'item_completed' && p.item && p.item.type === 'CommandExecution') commands++;
  }
  return { id, commands };
}

/* ---- the boxes taken ---- */

/* The page box down to `pad` px under the lowest element frame `f` draws in `within`. */
async function toContent(t, f, within, pad = 48) {
  const p = await pageBox(t);
  const origin = await t.box(f, 'body');
  const bottom = await f.evaluate((sel) => Math.max(0, ...[...document.querySelectorAll(sel.split(',').map((x) => `${x.trim()} *`).join(', '))]
    .filter((e) => e.offsetHeight && getComputedStyle(e).visibility !== 'hidden').map((e) => e.getBoundingClientRect().bottom)), within);
  if (!origin || !bottom) return p;
  return { x: p.x, y: p.y, width: p.width, height: Math.min(p.y + p.height, origin.y + bottom + pad) - p.y };
}

/* The page's part of the editor area: the area less the tabs over it. */
async function pageBox(t) {
  const e = await t.editor();
  const top = await t.page.evaluate(() => {
    const g = [...document.querySelectorAll('.part.editor .editor-group-container')].find((x) => x.offsetWidth);
    const title = g && g.querySelector('.title');
    return title ? title.getBoundingClientRect().bottom : null;
  });
  return top ? { x: e.x, y: top, width: e.width, height: e.y + e.height - top } : e;
}
/* The page from `pad` pixels over the highest of `sels` in frame `f` down to its foot, across its width; the top edge
   higher still where it would cut a line of text in half (t.edgeClear). */
async function from(t, f, sels, pad = 24) {
  const p = await pageBox(t);
  let y = p.y + p.height;
  for (const s of sels) { const b = await t.box(f, s); if (b && b.height) y = Math.min(y, b.y); }
  y = Math.max(p.y, await t.edgeClear(f, Math.max(p.y, y - pad), 'up'));
  return { x: p.x, y, width: p.width, height: p.y + p.height - y };
}
/* The page from its top down to `pad` pixels under the lowest of `sels`; the bottom edge lower still where it would cut a
   line of text in half. */
async function upTo(t, f, sels, pad = 24) {
  const p = await pageBox(t);
  let y = p.y;
  for (const s of sels) { const b = await t.box(f, s); if (b && b.height) y = Math.max(y, b.y + b.height); }
  y = Math.min(p.y + p.height, await t.edgeClear(f, Math.min(p.y + p.height, y + pad), 'down'));
  return { x: p.x, y: p.y, width: p.width, height: y - p.y };
}

/* Drags the secondary side bar's sash until it is `to` px wide. */
async function auxTo(t, to) {
  const aux = await t.part('workbench.parts.auxiliarybar');
  if (!aux || Math.abs(aux.width - to) < 4) return;
  const sash = await t.page.evaluate((edge) => {
    const b = [...document.querySelectorAll('.monaco-sash.vertical')].map((e) => e.getBoundingClientRect()).find((r) => r.height > 200 && Math.abs(r.left + r.width / 2 - edge) < 6);
    return b ? { x: b.left + b.width / 2, y: b.top + b.height / 2 } : null;
  }, aux.x);
  if (!sash) return;
  await t.page.mouse.move(sash.x, sash.y);
  await t.sleep(200);
  await t.page.mouse.down();
  await t.page.mouse.move(sash.x - (to - aux.width), sash.y, { steps: 10 });
  await t.page.mouse.up();
  await t.sleep(500);
}

/* Empties the message box of page `f` with the keys, as the user would, and waits until the page has kept the empty draft
   (300 ms after the last key, chat.js saveDraftSoon): the window keeps a conversation's draft for its next page, so text
   left in the box would come back in the next pictures' message box. */
async function emptyBox(t, f, what) {
  if (!f) return;
  await f.click('#input').catch(() => {});
  await f.press('#input', 'Control+A').catch(() => {});
  await f.press('#input', 'Backspace').catch(() => {});
  if (await f.evaluate(() => !!(document.getElementById('input') || {}).value).catch(() => false)) await f.fill('#input', '').catch(() => {});
  await t.sleep(900);
  const left = await f.evaluate(() => (document.getElementById('input') || {}).value || '').catch(() => '');
  if (left) t.log(`${what}: the message box still holds ${JSON.stringify(left)}`);
}

/* The last element `sel` finds in frame `f` marked as `name`, for a box around it: data-shot="<name>". */
const mark = (f, sel, name) => f.evaluate(([s, n]) => {
  for (const e of document.querySelectorAll(`[data-shot="${n}"]`)) delete e.dataset.shot;
  const all = document.querySelectorAll(s);
  if (all.length) all[all.length - 1].dataset.shot = n;
  return all.length;
}, [sel, name]);

/* ---- made-up turns ---- */

/* The wake-up the work plan plugin's set_wakeup writes for the demo conversation (src/engines/codex/wakeup.js): every
   30 minutes, the next one due 5 minutes from now, well after the pictures are taken. */
const wakeupFile = (t) => path.join(t.demo.home, '.codex', 'plugins', 'data', 'agent-work-plan-agent-tower', `${t.demo.codex[0]}.wakeup`);
function setWakeup(t) {
  const now = Math.floor(Date.now() / 1000);
  fs.mkdirSync(path.dirname(wakeupFile(t)), { recursive: true });
  fs.writeFileSync(wakeupFile(t), JSON.stringify({ thread: t.demo.codex[0], everyMinutes: 30, prompt: 'Check whether the import tests pass, then go on with the plan.',
    setAt: now - 25 * 60, expiresAt: now + 6 * 86400 }));
}
/* The demo conversation's goal, as thread/goal/get gives one. */
function goalOf(th) {
  const now = Math.floor(Date.now() / 1000);
  return { threadId: th, objective: 'Finish the bank statement import: --dry-run, duplicate detection and their tests', status: 'active', tokenBudget: null,
    tokensUsed: 184000, timeUsedSeconds: 754, createdAt: now - 1500, updatedAt: now - 60 };
}

const WAKEUP = '[Wake-up set in this conversation: sent by its timer, not by the user, and not an answer to anything waiting for one.]\n';
const shell = (id, line, output) => [{ type: 'toolCall', id, name: 'shell', input: { command: line, commandActions: [{ type: 'unknown', command: line }] } },
  { type: 'toolResult', id, content: output, isError: false }];

const shots = [
  {
    /* The demo conversation in its tab, at the end of its log: the chart its last reply looked at. The tab bar, which the
       picture leaves out, is hidden (CHART_ROOM). */
    name: 'codex-conversation',
    async arrange(t) {
      makeRepo(t.demo.folder, t.demo.home);
      await closeTabs(t);
      await t.tabBar(false);
      const f = await page(t);
      await t.unpin(f, true, LOOSE);
    },
    area: (t) => pageBox(t),
    restore: async (t) => { await t.unpin(await t.chat(t.demo.codex[0]), false); await t.tabBar(true); },
  },
  {
    /* The card of the last turn that changed files: Undo and View changes, which a project in git has. */
    name: 'codex-undo',
    async arrange(t) {
      makeRepo(t.demo.folder, t.demo.home);
      const f = await page(t);
      await mark(f, '#log .changes-card', 'card');
      await f.evaluate(() => { const c = document.querySelector('[data-shot="card"]'); if (c) c.scrollIntoView({ block: 'center' }); });
      await t.sleep(700);
    },
    async area(t) {
      const f = await t.chat(t.demo.codex[0]);
      const p = await pageBox(t);
      const b = await t.box(f, '[data-shot="card"]');
      if (!b) return null;
      /* Below the pinned copy of the message and the fade under it, and off a line the edge would cut. */
      const o = await t.box(f, 'body');
      const pin = await f.evaluate(() => { const e = document.getElementById('pinned'); if (!e || !e.checkVisibility()) return 0;
        return e.getBoundingClientRect().bottom + (parseFloat(getComputedStyle(e, '::after').height) || 0); });
      const floor = pin && o ? o.y + pin : p.y;
      const y = Math.min(b.y, Math.max(p.y, floor, await t.edgeClear(f, Math.max(p.y, floor, b.y - 150), 'down')));
      return { x: p.x, y, width: p.width, height: Math.min(p.y + p.height, b.y + b.height + 10) - y };
    },
  },
  {
    /* The header's Settings menu with a ChatGPT sign-in, over the top of the page at its end (CHART_ROOM). */
    name: 'codex-header-menus',
    async arrange(t) {
      await t.tabBar(false);
      const f = await page(t);
      await t.unpin(f, true, LOOSE);
      await sayTwice(t, { answers: chatgpt(), notes: [SIGNED_IN] });
      /* The menu's first row is the email once Codex has said who is signed in. */
      const told = await t.until(async () => {
        await f.click('[data-act="settings"]', { timeout: 8000 });
        await t.sleep(500);
        if (await f.evaluate((e) => [...document.querySelectorAll('.cx-pop .cx-pop-item')].some((x) => x.textContent.includes(e)), EMAIL)) return true;
        await t.page.keyboard.press('Escape');
        await t.sleep(700);
        return null;
      }, 20000);
      if (!told) t.log('codex-header-menus: the Settings menu does not name the account');
    },
    area: async (t) => { const f = await t.chat(t.demo.codex[0]); return upTo(t, f, ['.cx-pop'], 40); },
    restore: async (t) => { unsay(t, [BACK_TO_KEY]); await t.unpin(await t.chat(t.demo.codex[0]), false); await t.tabBar(true); await t.sleep(1500); },
  },
  {
    /* A reply's More actions, its turn's auto-review having let its commands run. */
    name: 'codex-reply-more',
    async arrange(t) {
      const f = await page(t);
      await toEnd(t, f);
      const last = lastTurn(t);
      await post(f, { type: 'cxChromeTurnExtras', turns: [{ turnId: last.id, autoReview: { acceptedCount: last.commands, rejectedCount: 0, commands: [] } }] });
      await t.sleep(500);
      const more = (await f.$$('#log .msg.reply .reply-more')).pop();
      if (!more) throw new Error('no More actions under a reply');
      await more.click();
      await t.sleep(800);
    },
    area: async (t) => { const f = await t.chat(t.demo.codex[0]); await mark(f, '#log .msg.reply .reply-acts', 'acts'); return from(t, f, ['.cx-pop', '[data-shot="acts"]'], 140); },
  },
  {
    name: 'codex-work-locally',
    async arrange(t) {
      const f = await page(t);
      await toEnd(t, f);
      /* The host reads the branch through VS Code's git, which the pictures' window turns off: the page is told it as the
         host tells it. */
      await post(f, { type: 'cxChromeWhere', git: true, branch: 'csv-import' });
      await f.click('.cx-where-btn', { timeout: 8000 });
      await t.sleep(400);
      /* Taking the picture tells the page the pointer left, which puts Local's hover away: the page does not hear it
         from before the pointer is put on Local until the picture is taken. */
      await f.evaluate(() => {
        window.shotHold = (e) => e.stopImmediatePropagation();
        for (const k of ['pointerleave', 'mouseleave', 'pointerout', 'mouseout']) window.addEventListener(k, window.shotHold, true);
      });
      const tip = await t.until(async () => {
        await t.page.mouse.move(2, 2);
        await f.hover('.cx-pop .cx-pop-item', { timeout: 5000 });
        await t.sleep(900);
        return (await f.evaluate(() => !!document.querySelector('.cx-tip'))) || null;
      }, 15000, 200);
      if (!tip) t.log("codex-work-locally: Local's hover did not show");
    },
    area: async (t) => { const f = await t.chat(t.demo.codex[0]); return from(t, f, ['.cx-pop'], 40); },
    async restore(t) {
      const f = await t.chat(t.demo.codex[0]);
      if (f) await f.evaluate(() => { for (const k of ['pointerleave', 'mouseleave', 'pointerout', 'mouseout']) window.removeEventListener(k, window.shotHold, true); }).catch(() => {});
    },
  },
  {
    name: 'codex-context-ring',
    async arrange(t) {
      await t.tabBar(false);
      const f = await page(t);
      await t.unpin(f, true, LOOSE);
      await t.page.mouse.move(2, 2);
      await f.hover('#ring', { timeout: 8000 });
      await t.sleep(1200);
    },
    /* 36 px over the box: the edge falls between two rows of the chart behind it. */
    area: async (t) => { const f = await t.chat(t.demo.codex[0]); return from(t, f, ['#ctxBox'], 36); },
    restore: async (t) => { await t.unpin(await t.chat(t.demo.codex[0]), false); await t.tabBar(true); },
  },
  {
    name: 'codex-model-list',
    async arrange(t) {
      /* Codex offers its speeds with a ChatGPT sign-in; the page reads them as it opens. */
      say(t, { answers: chatgpt(), notes: [SIGNED_IN] });
      await t.sleep(1500);
      await closeTabs(t);
      const f = await page(t);
      await toEnd(t, f);
      await f.click('#model', { timeout: 8000 });
      await t.sleep(900);
    },
    area: async (t) => { const f = await t.chat(t.demo.codex[0]); return from(t, f, ['#modelMenu'], 40); },
    restore: async (t) => { unsay(t, [BACK_TO_KEY]); await closeTabs(t); await t.sleep(1500); },
  },
  {
    /* Codex's suggestion of Approve for me after three approvals by hand. */
    name: 'codex-approve-nudge',
    async arrange(t) {
      const f = await page(t);
      await addTurn(t, f, [
        { type: 'userMessage', text: 'Run the import against the three sample statements and tell me how many rows each one adds.' },
        { type: 'turnStart', turnId: 'shot-nudge' },
        ...shell('sn1', 'python -m expenses import samples/statement-checking.csv --dry-run', 'Would add 41 expenses (3 uncategorized)'),
        ...shell('sn2', 'python -m expenses import samples/statement-savings.csv --dry-run', 'Would add 6 expenses (0 uncategorized)'),
        ...shell('sn3', 'python -m expenses import samples/statement-card.csv --dry-run', 'Would add 58 expenses (7 uncategorized)'),
        { type: 'other', kind: 'autoReviewNudge', id: 'autoReviewNudge:shot', status: 'done', title: 'Want fewer approval prompts?',
          text: 'Codex can automatically approve eligible actions while it works. This may use more credits. Approve for me is in the approval mode menu.' },
        { type: 'text', delta: 'Checking adds 41 rows, savings 6 and the card 58; 10 of them have no category yet.' },
      ], 'shot-nudge');
    },
    area: async (t) => { const f = await t.chat(t.demo.codex[0]); return from(t, f, ['.cx-nudge-card'], 200); },
    restore: (t) => closeTabs(t),
  },
  {
    name: 'codex-open-elsewhere',
    async arrange(t) {
      const f = await page(t);
      await toEnd(t, f);
      await post(f, { type: 'readOnly', text: 'This is open in another app\nClose it there to continue here.', retry: true });
      await t.sleep(800);
    },
    /* The banner takes the message box's place, at the foot of the page: the picture is the end of the log over it. */
    area: async (t) => { const f = await t.chat(t.demo.codex[0]); return from(t, f, ['#heldBar'], 200); },
    restore: (t) => closeTabs(t),
  },
  {
    /* A proposed plan in plan mode: its row, its tab beside the conversation and Implement this plan? */
    name: 'codex-plan',
    async arrange(t) {
      /* The plan's tab takes half the editor area: without the side bar each half is as wide as a page in a tab often is. */
      await t.exec('workbench.action.closeSidebar').catch(() => {});
      await t.sleep(600);
      const f = await page(t);
      await toEnd(t, f);
      const on = await t.until(() => f.evaluate(() => { const b = document.getElementById('planToggle'); return b && !b.hidden ? true : null; }), 15000);
      if (!on) t.log('codex-plan: the page offers no plan mode');
      await f.evaluate(() => { const b = document.getElementById('planToggle'); if (b && b.getAttribute('aria-pressed') !== 'true') b.click(); });
      await t.sleep(600);
      const plan = '# Add --dry-run to import\n\n1. Parse `--dry-run` in the `import` command\n2. Run the import without saving the expenses file\n3. Print what would be added and the uncategorized count\n4. Add tests for a dry run and a real run';
      const working = [
        { type: 'userMessage', text: 'Plan the `--dry-run` flag for `import` before changing any code.' },
        { type: 'turnStart', turnId: 'shot-plan' },
        { type: 'text', delta: 'Here is how I would add it.' },
        { type: 'other', kind: 'plan', title: 'Proposed plan', id: 'plan:shot-plan', status: 'done', text: plan },
      ];
      await addTurn(t, f, working, 'shot-plan');
      await t.sleep(2500);
      await t.unpin(f, true, LOOSE);
      /* The pointer off Work locally, whose hover would cover the plan bar. */
      await t.away();
      await t.sleep(1200);
    },
    area: (t) => pageBox(t),
    async restore(t) {
      const f = await t.chat(t.demo.codex[0]);
      if (f) await f.evaluate(() => { const b = document.getElementById('planToggle'); if (b && b.getAttribute('aria-pressed') === 'true') b.click(); }).catch(() => {});
      await closeTabs(t);
      await t.exec('workbench.action.joinAllGroups').catch(() => {});
      await t.list();
      await t.sleep(800);
      await t.sideTo(460);
    },
  },
  {
    /* A turn Codex stopped for a biology request: its banner and the safer suggestions. */
    name: 'codex-safety',
    async arrange(t) {
      const f = await page(t);
      const approvals = require(path.join(REPO, 'src', 'engines', 'codex', 'approvals.js'));
      const mapper = require(path.join(REPO, 'src', 'engines', 'codex', 'mapper.js'));
      const th = t.demo.codex[0];
      const turn = 'shot-safety';
      const rows = [];
      const part = approvals.create({ open: new Map([[th, { _emit: (ev) => rows.push(ev) }]]) });
      const err = { message: 'This content was flagged for possible biological risk.', codexErrorInfo: 'bioPolicy' };
      for (const [method, params] of [
        ['turn/started', { threadId: th, turn: { id: turn, status: 'inProgress', items: [] } }],
        ['error', { threadId: th, turnId: turn, willRetry: false, error: { message: err.message, codexErrorInfo: 'bioPolicy', additionalDetails: null } }],
        ['turn/moderationMetadata', { threadId: th, turnId: turn, metadata: { safety_block: { domain: 'bio', schema_version: 1, status: 'loading' } } }],
        ['turn/moderationMetadata', { threadId: th, turnId: turn, metadata: { safety_recourse: { schema_version: 1, domain: 'bio', topic: 'biological_agent_growth_or_production', source: 'user_request',
          source_message: { id: `msg-${turn}`, kind: 'ordinary_message', role: 'user' }, suggestions: [
            { label: 'Explain lab biosafety levels', prompt_text: 'Give me an overview of biosafety levels and what each requires.' },
            { label: 'Summarize the research ethics', prompt_text: 'Summarize the ethics and oversight of this kind of research.' },
            { label: 'Point me to safety resources', prompt_text: 'Where can I learn about laboratory safety practices?' }] } } }],
        ['turn/completed', { threadId: th, turn: { id: turn, status: 'failed', items: [] } }],
      ]) part.onNotification(method, params);
      const asked = [{ type: 'userMessage', text: 'How do I grow this culture faster?' }, { type: 'turnStart', turnId: turn }, ...rows];
      await add(t, f, asked);
      await t.sleep(800);
      await add(t, f, [...asked, { type: 'turnEnd', turnId: turn, reason: 'error', error: mapper.errorOf(err) }]);
    },
    area: async (t) => { const f = await t.chat(t.demo.codex[0]); await mark(f, '#log .msg.user', 'user'); return from(t, f, ['[data-shot="user"]'], 40); },
    restore: (t) => closeTabs(t),
  },
  {
    /* The goal bar, and Edit goal open over it. The status bar, which the picture leaves out, is hidden, so that the
       page is taller by as much and the chart in the last reply shows from its title down under the pinned copy of the
       message it answers. */
    name: 'codex-goal',
    async arrange(t) {
      const th = t.demo.codex[0];
      const goal = goalOf(th);
      say(t, { answers: { 'thread/goal/get': { goal } }, notes: [{ method: 'thread/goal/updated', params: { threadId: th, turnId: null, goal } }] });
      await t.statusBar(false);
      await t.tabBar(false);
      const f = await page(t);
      await toEnd(t, f);
      await t.until(() => f.evaluate(() => { const g = document.querySelector('.goal-bar'); return g && !g.hidden ? true : null; }), 15000);
      await t.sleep(600);
      await t.unpin(f, true, LOOSE);
      await f.evaluate(() => { const b = [...document.querySelectorAll('.goal-bar button')].find((x) => (x.title || x.getAttribute('aria-label')) === 'Edit goal'); if (b) b.click(); });
      await t.sleep(900);
    },
    area: (t) => pageBox(t),
    async restore(t) {
      unsay(t, [{ method: 'thread/goal/cleared', params: { threadId: t.demo.codex[0] } }]);
      await closeTabs(t);
      await t.statusBar(true);
      await t.tabBar(true);
    },
  },
  {
    /* A wake-up's message with its badge, and its timer on the pill under the message box. */
    name: 'codex-wakeup',
    async arrange(t) {
      setWakeup(t);
      const f = await page(t);
      await addTurn(t, f, [
        { type: 'userMessage', text: `${WAKEUP}Check whether the import tests pass, then go on with the plan.` },
        { type: 'turnStart', turnId: 'shot-wake' },
        ...shell('sw1', 'python -m pytest -q', '24 passed in 0.41s'),
        { type: 'text', delta: 'All 24 tests pass. Next in the plan is duplicate detection, which waits for your pick of how to match rows.' },
      ], 'shot-wake');
      await t.sleep(2500);
    },
    /* From just above the wake-up's one-line row, which leaves the reply before it out. */
    area: async (t) => { const f = await t.chat(t.demo.codex[0]); await mark(f, '#log .msg.user', 'user'); return from(t, f, ['[data-shot="user"]'], 16); },
    async restore(t) {
      fs.rmSync(wakeupFile(t), { force: true });
      await closeTabs(t);
    },
  },
  {
    /* The agent map with the conversation's wake-up and its goal. */
    name: 'codex-agent-map',
    async arrange(t) {
      const th = t.demo.codex[0];
      setWakeup(t);
      const goal = goalOf(th);
      say(t, { answers: { 'thread/goal/get': { goal } }, notes: [{ method: 'thread/goal/updated', params: { threadId: th, turnId: null, goal } }] });
      const f = await page(t);
      await toEnd(t, f);
      await t.until(() => f.evaluate(() => { const d = document.getElementById('background'); return d && !d.hidden ? true : null; }), 15000);
      await t.sleep(1500);
      await f.evaluate(() => { const d = document.getElementById('background'); if (d && !d.hidden) d.open = true; });
      await t.sleep(900);
      /* The open map makes the box taller: nothing half under the pinned copy of the message. */
      await t.unpin(f, true, { past: 40, into: 30 });
    },
    area: (t) => pageBox(t),
    async restore(t) {
      fs.rmSync(wakeupFile(t), { force: true });
      unsay(t, [{ method: 'thread/goal/cleared', params: { threadId: t.demo.codex[0] } }]);
      await closeTabs(t);
    },
  },
  {
    /* /review's menu, which a project in git has. */
    name: 'codex-review',
    async arrange(t) {
      makeRepo(t.demo.folder, t.demo.home);
      const f = await page(t);
      await toEnd(t, f);
      await f.fill('#input', '');
      await f.click('#input');
      await f.type('#input', '/rev');
      await t.sleep(900);
      const names = await f.evaluate(() => [...document.querySelectorAll('#menu .menu-item')].map((r) => (r.querySelector('.menu-name') || r).textContent.trim()));
      const i = names.indexOf('Code review');
      if (i >= 0) await f.click(`#menu .menu-item >> nth=${i}`);
      else t.log(`codex-review: the / menu has no Code review: ${JSON.stringify(names)}`);
      await t.sleep(2000);
    },
    area: async (t) => { const f = await t.chat(t.demo.codex[0]); return clearTop(t, f, await from(t, f, ['#menu'], 40), '#menu'); },
    restore: async (t) => emptyBox(t, await t.chat(t.demo.codex[0]), 'codex-review'),
  },
  {
    name: 'codex-skills',
    async arrange(t) {
      const f = await page(t);
      await toEnd(t, f);
      await f.fill('#input', '');
      await f.click('#input');
      await f.type('#input', '$');
      await t.sleep(1500);
      await underTop(t, f, '#menu');
    },
    area: async (t) => { const f = await t.chat(t.demo.codex[0]); return clearTop(t, f, await offPicture(t, f, await from(t, f, ['#menu'], 40), '#menu'), '#menu'); },
    restore: async (t) => { const f = await t.chat(t.demo.codex[0]); await emptyBox(t, f, 'codex-skills'); if (f) await toEnd(t, f); },
  },
  {
    /* Two channels: the conversation's under its message box. */
    name: 'codex-channels',
    async arrange(t) {
      const was = await settingNow(t, 'agentTower.chat.codex.channels');
      t.channelsWere = was;
      const list = Array.isArray(was.v) ? was.v : [];
      if (list.length) await setting(t, 'agentTower.chat.codex.channels', [list[0], { ...list[0], name: 'Work' }]);
      await closeTabs(t);
      await t.sleep(2500);
      const f = await page(t);
      await toEnd(t, f);
      const shown = await t.until(() => f.evaluate(() => { const c = document.getElementById('channel'); return (!!c && !c.hidden) || null; }), 10000, 500);
      if (!shown) t.log('codex-channels: no channel button under the message box');
      await f.hover('.channel-pick', { timeout: 5000 }).catch(() => {});
      await t.sleep(1200);
    },
    area: async (t) => { const f = await t.chat(t.demo.codex[0]); return from(t, f, ['#composer'], 60); },
    async restore(t) {
      if (t.channelsWere) await setting(t, 'agentTower.chat.codex.channels', t.channelsWere.v);
      await closeTabs(t);
      await t.sleep(1500);
    },
  },
  {
    /* The chat sidebar's sign-in page while Codex has no credentials. */
    name: 'codex-signin',
    async arrange(t) {
      await t.exec('agentTower.chat.closeSidebarConversation').catch(() => {});
      t.engineWas = await settingNow(t, 'agentTower.chat.engine');
      /* Codex signed out first: once New Conversation starts Codex, the empty view makes a Codex conversation for its
         page unless Codex wants a sign-in as it makes it, and that page stays after a later sign-out. */
      await sayTwice(t, { answers: { 'account/read': { account: null, requiresOpenaiAuth: true } }, notes: [{ method: 'account/updated', params: { authMode: null, planType: null } }] });
      await setting(t, 'agentTower.chat.engine', 'codex');
      await t.sleep(1500);
      await t.exec('agentTower.chat.sidebarSecondary.focus').catch(() => t.exec('agentTower.chat.sidebar.focus')).catch((e) => t.log(`codex-signin: ${e.message}`));
      await t.sleep(4000);
      const shown = () => !!document.querySelector('#cxSignIn:not([hidden])');
      let f = await t.frame(shown, 20000);
      if (!f) {
        /* Away from Codex and back, which draws the empty view again. */
        t.log('codex-signin: no sign-in page yet; New Conversation set to OpenCode and back to Codex');
        await setting(t, 'agentTower.chat.engine', 'opencode');
        await t.sleep(2500);
        await setting(t, 'agentTower.chat.engine', 'codex');
        await t.sleep(4000);
        f = await t.frame(shown, 20000);
      }
      if (!f) t.log('codex-signin: the chat sidebar shows no sign-in page');
    },
    async area(t) {
      const part = (await t.part('workbench.parts.auxiliarybar')) || await t.sidebar();
      const f = await t.frame(() => !!document.querySelector('#cxSignIn:not([hidden])'), 5000);
      if (f) await mark(f, '#cxSignIn .signin-method', 'way');
      const b = f && await t.box(f, '[data-shot="way"]');
      return b ? { ...part, height: Math.min(part.height, b.y + b.height + 48 - part.y) } : part;
    },
    async restore(t) {
      unsay(t, [BACK_TO_KEY]);
      await setting(t, 'agentTower.chat.engine', t.engineWas ? t.engineWas.v : undefined);
      await t.exec('workbench.action.closeAuxiliaryBar').catch(() => {});
      await t.list();
    },
  },
  {
    /* Codex Settings with a ChatGPT sign-in: General, Hooks, Usage & billing. */
    name: 'codex-settings',
    async arrange(t) {
      say(t, { answers: settingsOf(t.demo), notes: [SIGNED_IN] });
      await closeTabs(t);
      await t.sleep(1500);
      await t.exec('agentTower.chat.openCodexSettings');
      await t.sleep(3500);
      await t.exec('workbench.action.joinAllGroups').catch(() => {});
      await t.sleep(1500);
    },
    area: async (t) => toContent(t, await t.frame(() => !!document.querySelector('.nav-fold'), 15000), 'main, .main'),
  },
  {
    name: 'codex-hooks',
    async arrange(t) {
      const f = await t.frame(() => !!document.querySelector('.nav-fold'), 15000);
      if (!f) throw new Error('Codex Settings is not open');
      await f.evaluate(() => { const b = [...document.querySelectorAll('.nav-item')].find((x) => x.getAttribute('aria-label') === 'Hooks'); if (b) b.click(); });
      await t.sleep(2000);
      /* The plugin's row, which opens its hooks. */
      await f.evaluate(() => {
        const hit = [...document.querySelectorAll('main *, .main *')].filter((e) => e.children.length === 0 && e.textContent.trim() === 'agent-work-plan@agent-tower').pop();
        const row = hit && (hit.closest('button, [role=button], .row, li, a') || hit);
        if (row) row.click();
      });
      await t.sleep(2000);
    },
    /* The page down to the last hook whose row shows whole: each command, the launcher's path and the script, takes two
       lines, and the list goes on under the page's foot. */
    async area(t) {
      const p = await pageBox(t);
      const f = await t.frame(() => !!document.querySelector('.nav-fold'), 15000);
      const o = f && await t.box(f, 'body');
      if (!o) return p;
      const end = await f.evaluate((foot) => {
        let at = 0;
        for (const r of document.querySelectorAll('.row')) {
          const b = r.getBoundingClientRect();
          if (r.querySelector('.mono') && b.bottom <= foot) at = Math.max(at, b.bottom);
        }
        return at;
      }, p.y + p.height - o.y);
      return end ? { ...p, height: Math.min(p.height, o.y + end + 12 - p.y) } : p;
    },
  },
  {
    name: 'codex-usage',
    async arrange(t) {
      const f = await t.frame(() => !!document.querySelector('.nav-fold'), 15000);
      if (!f) throw new Error('Codex Settings is not open');
      await f.evaluate(() => { const b = [...document.querySelectorAll('.nav-item')].find((x) => x.getAttribute('aria-label') === 'Usage & billing'); if (b) b.click(); });
      await t.sleep(2500);
    },
    area: async (t) => toContent(t, await t.frame(() => !!document.querySelector('.nav-fold'), 15000), 'main, .main'),
    async restore(t) {
      unsay(t, [BACK_TO_KEY]);
      await closeTabs(t);
    },
  },
  {
    /* Account & usage in the Conversations side bar, its Codex block. */
    name: 'codex-account-usage',
    async arrange(t) {
      say(t, { answers: settingsOf(t.demo), notes: [SIGNED_IN] });
      const sl = await t.list();
      await t.sleep(2500);
      await sl.evaluate(() => {
        const h = [...document.querySelectorAll('.sl-head')].find((x) => /account/i.test(x.textContent));
        if (h && !h.parentElement.classList.contains('sl-open')) h.click();
      });
      /* The Codex block has the email and the limits once Codex has been read again. A notification reads it at once only
         ten seconds after the last reading (src/engines/codex/account.js DIRTY_MS): when the first came sooner, a second
         one comes after that. */
      const named = () => t.until(() => sl.evaluate((e) => (document.body.textContent.includes(e) ? true : null), EMAIL), 15000);
      let read = await named();
      if (!read) {
        say(t, { answers: settingsOf(t.demo), notes: [SIGNED_IN] });
        read = await named();
      }
      if (!read) t.log('codex-account-usage: Account & usage does not name the account');
      await t.sleep(800);
      /* The smallest block of the section that has Codex's name and its rows. */
      await sl.evaluate(() => {
        const h = [...document.querySelectorAll('.sl-head')].find((x) => /account/i.test(x.textContent));
        const sec = h && h.parentElement;
        if (!sec) return;
        const all = [...sec.querySelectorAll('*')].filter((e) => /^\W*Codex/.test(e.textContent.trim()) && e.textContent.includes('Email') && !e.textContent.includes('Claude Code'));
        const block = all.sort((a, b) => a.textContent.length - b.textContent.length)[0] || sec;
        block.dataset.shot = 'account';
      });
    },
    area: async (t) => { const sl = await t.list(); const b = await t.box(sl, '[data-shot="account"]'); const s = await t.sidebar(); return b ? { x: s.x, y: Math.max(s.y, b.y - 8), width: s.width, height: b.height + 16 } : s; },
    async restore(t) {
      unsay(t, [BACK_TO_KEY]);
      const sl = await t.list();
      await sl.evaluate(() => { const h = [...document.querySelectorAll('.sl-head')].find((x) => /account/i.test(x.textContent)); if (h && h.parentElement.classList.contains('sl-open')) h.click(); }).catch(() => {});
    },
  },
  {
    /* The demo conversation in the chat sidebar, from its row's Open in Sidebar. */
    name: 'codex-sidebar',
    async arrange(t) {
      await closeTabs(t);
      const sl = await t.list();
      const row = sl.locator('.sl-row:visible').filter({ hasText: 'Add an `import` command' }).first();
      await row.click({ button: 'right' });
      await t.sleep(600);
      await sl.locator('.sl-ctx:not(.sl-ctx-sub) .sl-ctx-item').filter({ hasText: 'Open in Sidebar' }).first().click({ timeout: 5000 });
      await t.sleep(5000);
      await auxTo(t, 620);
      await t.sleep(2000);
    },
    area: async (t) => (await t.part('workbench.parts.auxiliarybar')) || t.body(),
    async restore(t) {
      await t.exec('agentTower.chat.closeSidebarConversation').catch(() => {});
      await t.list();
    },
  },
  {
    /* The approval modes, Approve for me picked. Last of the Codex pictures, so that the mode it picks, which the
       conversation keeps, is not in the others. */
    name: 'codex-permissions',
    async arrange(t) {
      /* In a tab as wide as the others, not in the chat sidebar the picture before this one used. */
      await t.exec('agentTower.chat.closeSidebarConversation').catch(() => {});
      await t.exec('workbench.action.closeAuxiliaryBar').catch(() => {});
      await closeTabs(t);
      await t.sleep(1000);
      const f = await page(t);
      await toEnd(t, f);
      await f.click('.cx-mode', { timeout: 8000 });
      await t.sleep(500);
      await f.evaluate(() => { const r = [...document.querySelectorAll('.cx-pop .cx-pop-item')].find((x) => /Approve for me/.test(x.textContent)); if (r) r.click(); });
      await t.sleep(1200);
      await f.click('.cx-mode', { timeout: 8000 });
      await t.sleep(800);
    },
    area: async (t) => { const f = await t.chat(t.demo.codex[0]); return from(t, f, ['.cx-pop'], 40); },
  },
];

module.exports = {
  shots,
  item,
  hooksOf,
  prepare(demo) {
    demoOf = demo;
    say({ demo });
    return null;
  },
};
