// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The host's side of what a Codex conversation's chat page adds to its message box, as Codex's own page has them
 * (chat/media/codex-composer.js draws them):
 *
 *   `$`          the skills Codex has on (the engine's skillList), each with where it comes from; a skill picked goes
 *                with the message as its `mention`
 *   "+" menu     the Plugins group: the plugins that load (pluginList), whose mention goes with the message
 *   /status      Codex's /status box: the conversation, its context and the account's rate limits (statusInfo)
 *   /feedback    Codex's Share feedback dialog, as Codex's own has it in VS Code: no copy of the report kept on this
 *                machine. Sending puts the report, the conversation and maybe Codex's logs on OpenAI's servers, so the
 *                host asks the user once more before sendFeedback
 *   speeds       with a ChatGPT or Amazon Bedrock sign-in, a slash command for each speed the model offers (/fast,
 *                /ultrafast: serviceTiers), which turns it on, or off again when it is on, and the Speed rows of the
 *                model popup
 *   /persistent  Persistent mode, while a model Codex offers takes the "persistent" effort (persistentModels): the
 *                conversation's own model when it does, or the only one, else the one the user picks
 *   the banner   of a model Codex is retiring, when its replacement is one the account can use (modelUpgrade), read
 *                again each time the conversation's model changes
 *   /approve     while the conversation has actions automatic review denied (deniedReviews), the list of them; the one
 *                picked is approved for one retry (approveDenied)
 *   approvals    Open link of a server's Action required card opens its https page in the browser; Keep manual
 *                approvals on the suggestion of Approve for me is kept in the extension's global state, for every
 *                conversation
 *   stop all     Stop all background terminals on the agent map stops every command Codex still runs after its turn
 *                (stopAllBackground); a failure is said on the page in Codex's words, and why goes into the log
 *   `$` apps     the apps Codex can use (the engine's appList), after the skills, each picked going with the message
 *                as its app:// mention
 *   agents       the conversation's sub-agents, for the "@" menu's Agents and the background agents panel over the
 *                message box (src/host/codex-agents.js)
 *   hooks        Review hooks in the message box's tools, while the folder has hooks waiting for the user's trust
 *                (src/host/codex-hooks.js)
 *
 * The page says 'codexReady' once it has loaded, asks with 'codexSkills', 'codexPlugins', 'codexFeedback',
 * 'codexSpeed', 'codexOpenUrl', 'codexNudgeOff', 'codexApproveDenied' and 'codexStopAll', and hears 'codexSkills',
 * 'codexPlugins', 'codexStatus', 'codexFeedbackOpen', 'codexFeedbackDone', 'codexStale' (Codex's skills or plugins
 * changed, so a list it holds is to be read again), 'codexSpeeds', 'codexUpgrade', 'codexNudge', 'codexDenials' and
 * 'codexStopAllDone'; the prompt to reconnect an MCP server whose sign-in expired is src/host/codex-mcp-reauth.js's.
 */
const fs = require('fs');
const path = require('path');
const brand = require('../brand');
const { createCodexChrome } = require('./codex-chrome');
const { createCodexMcpReauth } = require('./codex-mcp-reauth');
const { createCodexAgents } = require('./codex-agents');
const { createCodexHooks } = require('./codex-hooks');

const MAX_SKILLS = 500;
const MAX_PLUGINS = 100;
const MAX_TEXT = 400;
const MAX_REASON = 20000;
/* The six kinds of Codex's Share feedback dialog in VS Code, as the engine names them when it is not reachable. */
const FEEDBACK_KINDS = Object.freeze([
  { id: 'bug', label: 'Bug' }, { id: 'bad-result', label: 'Bad result' }, { id: 'good-result', label: 'Good result' },
  { id: 'safety_check', label: 'Safety check' }, { id: 'research-failure', label: 'Research failure' }, { id: 'other', label: 'Other' },
]);
const SEND = 'Send to OpenAI';
/* The page's own command names, which a speed does not take. */
const TAKEN = new Set(['new', 'history', 'rename', 'fork', 'archive', 'goal', 'mcp', 'settings', 'status', 'feedback', 'persistent', 'compact', 'approve']);
const PERSISTENT = Object.freeze({ name: 'persistent', description: 'Persistent mode: keep working on long-running tasks', icon: 'sync' });
/* /approve, as Codex's composer offers it while the conversation has an action automatic review denied. */
const APPROVE = Object.freeze({ name: 'approve', description: 'Approve a recent auto-review denial', icon: 'shield' });
const DENIALS_MAX = 20;

/* The denied actions the page lists for /approve, from the conversation's deniedReviews(), the most recent first. */
function denialsForPage(list) {
  return (Array.isArray(list) ? list : []).filter((d) => d && str(d.reviewId, 200)).slice(0, DENIALS_MAX)
    .map((d) => ({ reviewId: str(d.reviewId, 200), action: str(d.action, 2000).replace(/\s+/g, ' ').trim(), rationale: str(d.rationale, 2000).trim(),
      riskLevel: str(d.riskLevel, 40), at: Number(d.at) || 0 }));
}

const str = (v, max = MAX_TEXT) => (typeof v === 'string' ? v.slice(0, max) : '');
const oneLine = (v) => str(v, 2000).replace(/\s+/g, ' ').trim().slice(0, MAX_TEXT);
const messageOf = (e) => String((e && e.message) || e || 'unknown error');

/* A skill's name as Codex's `$` list shows it: its display name, else its name with each word capitalised and a
   plugin's part before the colon set off as "Plugin Name: Skill". */
function skillTitle(s) {
  const name = str(s && s.name);
  const shown = str(s && s.displayName);
  if (shown && shown !== name) return shown;
  const words = (part) => part.replace(/[-_]+/g, ' ').replace(/\b\p{L}/gu, (c) => c.toLocaleUpperCase()).trim();
  return name.split(':').map(words).filter(Boolean).join(': ') || name;
}

/* The skills of skillList() as the page lists them: { name, title, description, source, mention }. */
function skillsForPage(list) {
  const out = [];
  for (const s of Array.isArray(list) ? list : []) {
    const m = s && s.mention;
    if (!s || !str(s.name) || !m || !str(m.path, 4096)) continue;
    out.push({ name: str(s.name), title: skillTitle(s), description: oneLine(s.description), source: str(s.source && s.source.label, 80),
      mention: { kind: 'skill', name: str(m.name) || str(s.name), path: str(m.path, 4096) } });
    if (out.length >= MAX_SKILLS) break;
  }
  return out;
}

/* A plugin's own icon (pluginList()'s icon.path, a file of the plugin) as a data: URL the page can draw, or '' for none,
   one that is not an image of a kind a page shows, or one larger than MAX_ICON_BYTES. Read once per file and change. */
const MAX_ICON_BYTES = 256 * 1024;
const ICON_TYPES = Object.freeze({ '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp', '.svg': 'image/svg+xml' });
const icons = new Map();
function iconData(file) {
  const p = str(file, 4096);
  const type = p && path.isAbsolute(p) ? ICON_TYPES[path.extname(p).toLowerCase()] : '';
  if (!type) return '';
  let st = null;
  try { st = fs.statSync(p); } catch (_) { return ''; }
  if (!st.isFile() || st.size > MAX_ICON_BYTES) return '';
  const key = `${p}\n${st.size}\n${st.mtimeMs}`;
  if (icons.has(key)) return icons.get(key);
  let url = '';
  try { url = `data:${type};base64,${fs.readFileSync(p).toString('base64')}`; } catch (_) { url = ''; }
  if (icons.size > MAX_PLUGINS * 2) icons.clear();
  icons.set(key, url);
  return url;
}

/* The plugins of pluginList() the "+" menu offers, those with a mention: { id, name, description, mention, icon?,
   keywords? }, `icon` the plugin's own as a data: URL (iconOf). Plugins of one name are told apart by their ids where
   they have no description. */
function pluginsForPage(list, iconOf = iconData) {
  const out = [];
  const all = (Array.isArray(list) ? list : []).filter((p) => p && p.mention);
  const named = (n) => all.filter((p) => str(p.mention.name) === n).length;
  for (const p of all) {
    const m = p.mention;
    if (!str(m.name) || !/^plugin:\/\//.test(str(m.path, 4096))) continue;
    const description = oneLine(p.description) || (named(str(m.name)) > 1 ? str(p.id, 200).split('@')[0] : '');
    const icon = p.icon && typeof p.icon === 'object' && p.icon.path ? iconOf(p.icon.path) : '';
    const keywords = (Array.isArray(p.keywords) ? p.keywords : []).filter((k) => typeof k === 'string' && k).slice(0, 20).map((k) => k.slice(0, 80));
    out.push({ id: str(p.id, 200), name: str(m.name), description, mention: { kind: 'plugin', name: str(m.name), path: str(m.path, 4096) },
      ...(icon ? { icon } : {}), ...(keywords.length ? { keywords } : {}) });
    if (out.length >= MAX_PLUGINS) break;
  }
  return out;
}

/* The apps of appList() the `$` list offers after the skills: { name, description, developer, mention }, each with an
   app:// mention. */
const MAX_APPS = 200;
function appsForPage(list) {
  const out = [];
  for (const a of Array.isArray(list) ? list : []) {
    const m = a && a.mention;
    if (!a || !str(a.name) || !m || !/^app:\/\/\S+$/.test(str(m.path, 4096))) continue;
    out.push({ name: str(a.name), description: oneLine(a.description), developer: str(a.developer, 200), mention: { kind: 'app', name: str(m.name) || str(a.name), path: str(m.path, 4096) } });
    if (out.length >= MAX_APPS) break;
  }
  return out;
}

/* statusInfo()'s answer for the page, every field checked. */
function statusForPage(st) {
  const s = st && typeof st === 'object' ? st : {};
  const num = (v) => (Number.isFinite(v) ? v : null);
  const c = s.context && typeof s.context === 'object' ? s.context : null;
  return {
    sessionId: str(s.sessionId, 200),
    threadIds: (Array.isArray(s.threadIds) ? s.threadIds : []).filter((t) => typeof t === 'string' && t).slice(0, 50).map((t) => t.slice(0, 200)),
    context: c && num(c.used) !== null && num(c.window) ? { used: c.used, window: c.window, percentLeft: num(c.percentLeft) ?? Math.max(0, 100 - Math.round(c.used / c.window * 100)) } : null,
    limits: (Array.isArray(s.limits) ? s.limits : []).filter((l) => l && typeof l === 'object').slice(0, 12).map((l) => ({
      section: str(l.section, 80), label: str(l.label, 80) || 'Rate limit', usedPercent: num(l.usedPercent) ?? 0,
      remainingPercent: num(l.remainingPercent) ?? Math.max(0, 100 - (num(l.usedPercent) ?? 0)), resetsAt: num(l.resetsAt) || 0,
    })),
    reached: str(s.reached, 80),
    spendCapReached: s.spendCapReached === true,
    why: str(s.why),
  };
}

/* The slash commands for the speeds of serviceTiers()'s answer `st`, as Codex's composer offers them: each named by its
   id, its description saying how to turn it off while it is the one in use. */
function speedCommands(st) {
  if (!st || st.available !== true || !Array.isArray(st.tiers)) return [];
  return st.tiers.filter((t) => t && /^[a-z][a-z0-9_-]{0,31}$/i.test(String(t.id || '')) && !TAKEN.has(String(t.id).toLowerCase())).map((t) => ({
    name: String(t.id).toLowerCase(), icon: 'zap',
    description: t.id === st.selected ? `Turn off ${str(t.name, 80) || t.id} and return to standard speed` : str(t.description, 200) || `${str(t.name, 80) || t.id} speed`,
  }));
}

/* What the page's Speed rows show: Standard, then each speed, and which is in use. */
function speedsForPage(st) {
  if (!st || st.available !== true || !Array.isArray(st.tiers) || !st.tiers.length) return { available: false, tiers: [], selected: null };
  return { available: true, selected: str(st.selected, 80) || null,
    tiers: st.tiers.filter((t) => t && str(t.id, 80)).map((t) => ({ id: str(t.id, 80), name: str(t.name, 80) || str(t.id, 80), description: str(t.description, 200) })) };
}

/* modelUpgrade()'s answer for the page's banner, every field checked; null for none. */
function upgradeForPage(u) {
  if (!u || typeof u !== 'object' || !u.replacement || !str(u.replacement.model, 200)) return null;
  return { model: str(u.model, 200), modelName: str(u.modelName, 200) || str(u.model, 200), replacement: { model: str(u.replacement.model, 200),
    displayName: str(u.replacement.displayName, 200) || str(u.replacement.model, 200) }, retirementAt: Number.isFinite(u.retirementAt) ? u.retirementAt : null,
  hasRetired: u.hasRetired === true };
}

/* Where the extension keeps the user's Keep manual approvals. */
const NUDGE_OFF_KEY = `${brand.prefix}.codexKeepManualApprovals`;

/* The fields of the page's 'codexFeedback' that the engine takes, or { error } for one it does not. */
function feedbackOf(msg, kinds = FEEDBACK_KINDS) {
  const classification = str(msg && msg.classification, 40);
  if (!kinds.some((k) => k.id === classification)) return { error: 'Choose what kind of feedback this is.' };
  const reason = str(msg && msg.reason, MAX_REASON).trim();
  if (!reason) return { error: 'Share the details: Codex sends no feedback without them.' };
  return { classification, reason, includeLogs: !!(msg && msg.includeLogs === true) };
}


/*
 * The part for one chat page. `conversation` is the page's Codex conversation; `engine()` the Codex engine (or null
 * while it has not started); `undo` the Undo of a turn's change card (src/host/codex-undo.js), which hears the page's
 * messages first; `post(msg)` posts to the page; `vscode` gives the confirmation and the save dialog;
 * `memo` (the extension's global state) keeps the user's Keep manual approvals for every conversation.
 * Returns { pageCommands(), runs(name), run(name), onMessage(msg), dispose() }.
 */
function createCodexComposer({ conversation, engine, post, vscode, log = () => {}, now = Date.now, onCommands = () => {}, memo = null, undo = null } = {}) {
  const sid = () => String((conversation && conversation.id) || '');
  const cwd = () => String((conversation && conversation.cwd) || '');
  const codex = () => { try { const e = engine(); return e && typeof e === 'object' ? e : null; } catch (_) { return null; } };
  const has = (name) => { const e = codex(); return !!(e && typeof e[name] === 'function'); };
  const say = (msg) => { try { post(msg); } catch (_) { /* the page has gone */ } };
  let disposed = false;
  /* The header's Copy deeplink and Keyboard shortcuts, the "+" menu's Files and folders, the slash menu's MCP
     submenu (src/host/codex-chrome.js). */
  const chrome = createCodexChrome({ conversation, engine, post: say, vscode, log });
  /* The prompt to reconnect an MCP server whose sign-in expired (src/host/codex-mcp-reauth.js). */
  const reauth = createCodexMcpReauth({ conversation, engine, post: say, vscode, log });
  /* The conversation's sub-agents for the "@" menu and the background agents panel (src/host/codex-agents.js), and
     Review hooks (src/host/codex-hooks.js). */
  const agents = createCodexAgents({ conversation, engine, post: say, log });
  const hookReview = createCodexHooks({ conversation, engine, post: say, vscode, log });
  const nudgeOff = () => !!(memo && typeof memo.get === 'function' && memo.get(NUDGE_OFF_KEY, false) === true);

  /* Codex says its skills changed, or a plugin was switched: the page reads its list again when it next shows it. A
     speed or the account changed: the speeds and Persistent mode are read again. */
  let off = null;
  let offAccount = null;
  const follow = () => {
    if (off || disposed) return;
    const e = codex();
    if (!e || typeof e.onDidChangeCodexSettings !== 'function') return;
    try {
      off = e.onDidChangeCodexSettings((ev) => {
        const what = ev && ev.what;
        if (what === 'skills' || what === 'plugins') say({ type: 'codexStale', what });
        if (what === 'serviceTier' || what === 'account') readOffers();
      });
    } catch (_) { off = null; }
    try { if (typeof e.onDidChangeAccountInfo === 'function') offAccount = e.onDidChangeAccountInfo(() => readOffers()); } catch (_) { offAccount = null; }
  };

  /* What only some sign-ins and models have: the speeds, the models of Persistent mode, the retiring model's banner. */
  let speeds = null;
  let persistent = [];
  let reading = null;
  let again = false;
  const commandsKey = () => JSON.stringify([speedCommands(speeds), persistent.length > 0]);
  async function readOffers() {
    if (disposed) return;
    if (reading) { again = true; return; }
    const e = codex();
    if (!e) return;
    const before = commandsKey();
    reading = (async () => {
      const o = { sessionId: sid() };
      if (typeof e.serviceTiers === 'function') speeds = await e.serviceTiers(o).catch((err) => { log(`speeds of ${sid()}: ${messageOf(err)}`); return null; });
      if (typeof e.persistentModels === 'function') {
        const r = await e.persistentModels(o).catch(() => null);
        persistent = r && Array.isArray(r.models) ? r.models.filter((m) => m && str(m.model, 200)) : [];
      }
      say({ type: 'codexSpeeds', ...speedsForPage(speeds) });
    })();
    try { await reading; } finally { reading = null; }
    if (!disposed && commandsKey() !== before) { try { onCommands(); } catch (_) { /* the page has gone */ } }
    if (again) { again = false; readOffers(); }
  }
  let upgradeOf = null;
  async function readUpgrade() {
    const e = codex();
    const model = String((conversation && typeof conversation.getModel === 'function' && conversation.getModel()) || '');
    if (disposed || !e || typeof e.modelUpgrade !== 'function' || model === upgradeOf) return;
    upgradeOf = model;
    const u = await e.modelUpgrade({ sessionId: sid() }).catch(() => null);
    if (!disposed && upgradeOf === model) say({ type: 'codexUpgrade', upgrade: upgradeForPage(u) });
  }
  /* The actions automatic review denied in the conversation, for /approve: read again when a review ends, an approval
     is recorded or a turn ends; the page's commands change when the conversation comes to have some or none. */
  let denials = [];
  let readingDenials = null;
  let denialsAgain = false;
  /* A read asked for while one is under way is made once that one is over, so the last change is not missed. */
  async function readDenials() {
    if (disposed || typeof conversation.deniedReviews !== 'function') return denials;
    if (readingDenials) { denialsAgain = true; return readingDenials; }
    const had = denials.length > 0;
    readingDenials = (async () => {
      try { denials = denialsForPage(await conversation.deniedReviews()); } catch (err) { log(`denied reviews of ${sid()}: ${messageOf(err)}`); }
      return denials;
    })();
    try { await readingDenials; } finally { readingDenials = null; }
    if (!disposed && had !== denials.length > 0) { try { onCommands(); } catch (_) { /* the page has gone */ } }
    if (denialsAgain) { denialsAgain = false; return readDenials(); }
    return denials;
  }
  async function showDenials() {
    const list = await readDenials();
    if (!list.length) { say({ type: 'note', text: 'No recent auto-review denial to approve.' }); return; }
    say({ type: 'codexDenials', denials: list });
  }
  async function approveDenied(reviewId) {
    if (typeof conversation.approveDenied !== 'function') return;
    try {
      await conversation.approveDenied(reviewId);
    } catch (err) {
      say({ type: 'note', text: `Could not record auto-review approval: ${messageOf(err)}` });
    }
    await readDenials();
  }

  async function stopAll() {
    let r;
    try {
      r = typeof conversation.stopAllBackground === 'function' ? await conversation.stopAllBackground()
        : { ok: false, said: 'This Codex cannot stop the commands it left running.' };
    } catch (err) { r = { ok: false, said: messageOf(err) }; }
    const ok = !!(r && r.ok === true);
    /* The page says only that they could not be stopped, as Codex's does; why goes into the log. */
    if (!ok) log(`stopping the background terminals of ${sid()}: ${str(r && r.said, MAX_TEXT) || 'unknown error'}`);
    say({ type: 'codexStopAllDone', ok, said: str(r && r.said, MAX_TEXT) });
  }

  /* The conversation's model changed: its banner and its place in Persistent mode are read again. */
  let offConv = null;
  if (conversation && typeof conversation.on === 'function') {
    try {
      const o = conversation.on((ev) => {
        if (ev && (ev.type === 'ui.model' || ev.type === 'turnStart' || ev.type === 'options')) {
          const model = String((typeof conversation.getModel === 'function' && conversation.getModel()) || '');
          if (model !== upgradeOf) { readUpgrade(); readOffers(); }
        }
        /* After the event's own turn of the engine, which notes the denial once it has sent the review's row. */
        if (ev && (ev.type === 'turnEnd' || (ev.type === 'other' && (ev.kind === 'item/autoApprovalReview/completed' || ev.kind === 'autoReviewApproval')))) setTimeout(readDenials, 0);
      });
      offConv = typeof o === 'function' ? o : o && typeof o.dispose === 'function' ? () => o.dispose() : null;
    } catch (_) { offConv = null; }
  }

  async function setSpeed(tier) {
    const e = codex();
    if (!e || typeof e.setServiceTier !== 'function') return;
    const st = speeds && Array.isArray(speeds.tiers) ? speeds.tiers.find((t) => t.id === tier) : null;
    try {
      await e.setServiceTier({ sessionId: sid(), tier: tier || null });
      say({ type: 'note', text: tier ? `${(st && st.name) || tier} speed is on for Codex: its conversations use it from their next turn.` : 'Codex is back to standard speed.' });
    } catch (err) {
      say({ type: 'note', text: `Codex did not change its speed: ${messageOf(err)}` });
    }
    await readOffers();
  }

  async function usePersistent() {
    if (typeof conversation.usePersistent !== 'function') return;
    const list = persistent;
    let model;
    if (list.length > 1 && !list.some((m) => m.current)) {
      const pick = await vscode.window.showQuickPick(list.map((m) => ({ label: str(m.displayName, 200) || m.model, description: m.model, model: m.model })),
        { placeHolder: 'The model to put this conversation on for Persistent mode' });
      if (!pick) return;
      model = pick.model;
    }
    try {
      const on = await (model ? conversation.usePersistent(model) : conversation.usePersistent());
      say({ type: 'note', text: `Persistent mode is on: ${on}, with the persistent effort.` });
    } catch (err) {
      say({ type: 'note', text: messageOf(err) });
    }
  }

  /* The apps Codex can use, for the `$` list after its skills; none from an engine without appList or when it fails. */
  async function listApps(e) {
    if (!e || typeof e.appList !== 'function') return [];
    try { const r = await e.appList({ sessionId: sid(), cwd: cwd() }); return appsForPage(r && r.apps); } catch (err) { log(`apps of ${sid()}: ${messageOf(err)}`); return []; }
  }

  async function listSkills(seq) {
    follow();
    const e = codex();
    if (!e || typeof e.skillList !== 'function') { say({ type: 'codexSkills', seq, skills: [], apps: [], error: 'Codex has not started yet.' }); return; }
    const apps = listApps(e);
    try {
      const r = await e.skillList({ sessionId: sid(), cwd: cwd() });
      say({ type: 'codexSkills', seq, skills: skillsForPage(r && r.skills), apps: await apps });
    } catch (err) {
      log(`skills of ${sid()}: ${messageOf(err)}`);
      say({ type: 'codexSkills', seq, skills: [], apps: await apps, error: messageOf(err).slice(0, MAX_TEXT) });
    }
  }

  async function listPlugins(seq) {
    follow();
    const e = codex();
    if (!e || typeof e.pluginList !== 'function') { say({ type: 'codexPlugins', seq, plugins: [] }); return; }
    try {
      const r = await e.pluginList({ sessionId: sid(), cwd: cwd() });
      say({ type: 'codexPlugins', seq, plugins: pluginsForPage(r && r.plugins) });
    } catch (err) {
      log(`plugins of ${sid()}: ${messageOf(err)}`);
      say({ type: 'codexPlugins', seq, plugins: [], error: messageOf(err).slice(0, MAX_TEXT) });
    }
  }

  async function showStatus() {
    const e = codex();
    if (!e || typeof e.statusInfo !== 'function') { say({ type: 'codexStatus', error: 'Codex has not started yet.' }); return; }
    try {
      say({ type: 'codexStatus', status: statusForPage(await e.statusInfo(sid())), now: now() });
    } catch (err) {
      say({ type: 'codexStatus', error: messageOf(err).slice(0, MAX_TEXT) });
    }
  }

  async function kindsOf() {
    const e = codex();
    try {
      const list = e && typeof e.feedbackKinds === 'function' ? await e.feedbackKinds() : null;
      const kinds = (Array.isArray(list) ? list : []).filter((k) => k && str(k.id, 40) && str(k.label, 80)).map((k) => ({ id: str(k.id, 40), label: str(k.label, 80) }));
      return kinds.length ? kinds : FEEDBACK_KINDS.map((k) => ({ ...k }));
    } catch (_) { return FEEDBACK_KINDS.map((k) => ({ ...k })); }
  }

  async function openFeedback() {
    say({ type: 'codexFeedbackOpen', kinds: await kindsOf() });
  }

  /* Sends the report after the user says yes to sending it to OpenAI; nothing goes without that yes. */
  async function sendFeedback(fields) {
    const e = codex();
    if (!e || typeof e.sendFeedback !== 'function') return { ok: false, error: 'Codex has not started yet.' };
    const what = fields.includeLogs ? 'your report, this conversation and Codex\'s diagnostic logs' : 'your report and this conversation';
    const detail = `Codex sends ${what} to OpenAI, where they can be used to improve Codex.`;
    const yes = await vscode.window.showWarningMessage('Send this feedback to OpenAI?', { modal: true, detail }, SEND);
    if (yes !== SEND) return { ok: false, cancelled: true };
    const r = await e.sendFeedback({ sessionId: sid(), ...fields });
    const id = str(r && r.feedbackId, 200);
    return { ok: true, said: id ? `Feedback sent to OpenAI. Its ID is ${id}.` : 'Feedback sent to OpenAI.' };
  }

  async function feedback(msg) {
    /* The dialog only sends; a page asking anything else is answered as if the user had said no. */
    if (msg.action !== undefined && msg.action !== 'send') { say({ type: 'codexFeedbackDone', ok: false, cancelled: true }); return; }
    const fields = feedbackOf(msg, await kindsOf());
    if (fields.error) { say({ type: 'codexFeedbackDone', ok: false, error: fields.error }); return; }
    try {
      say({ type: 'codexFeedbackDone', ...(await sendFeedback(fields)) });
    } catch (err) {
      log(`feedback of ${sid()}: ${messageOf(err)}`);
      say({ type: 'codexFeedbackDone', ok: false, error: messageOf(err).slice(0, MAX_TEXT) });
    }
  }

  return {
    /* The slash commands this part adds to the page's own. */
    pageCommands() {
      const list = [];
      if (has('statusInfo')) list.push({ name: 'status', description: 'Show the conversation ID, context usage and rate limits', icon: 'pulse' });
      if (has('sendFeedback')) list.push({ name: 'feedback', description: 'Share feedback with OpenAI about this conversation', icon: 'feedback' });
      list.push(...speedCommands(speeds));
      if (persistent.length && typeof conversation.usePersistent === 'function') list.push({ ...PERSISTENT });
      if (denials.length && typeof conversation.approveDenied === 'function') list.push({ ...APPROVE });
      return list;
    },
    runs: (name) => name === 'status' || name === 'feedback' || name === PERSISTENT.name || name === APPROVE.name || speedCommands(speeds).some((c) => c.name === name),
    run(name) {
      if (name === 'status') return showStatus();
      if (name === APPROVE.name) return showDenials();
      if (name === 'feedback') return openFeedback();
      if (name === PERSISTENT.name) return usePersistent();
      const tier = speeds && Array.isArray(speeds.tiers) ? speeds.tiers.find((t) => String(t.id).toLowerCase() === name) : null;
      if (tier) return setSpeed(speeds.selected === tier.id ? null : tier.id);
      return undefined;
    },
    /* True for a message of this part's, which it takes. */
    onMessage(msg) {
      if (!msg || typeof msg.type !== 'string' || disposed) return false;
      if (undo && undo.onMessage(msg)) return true;
      if (reauth.onMessage(msg)) return true;
      if (agents.onMessage(msg)) return true;
      if (hookReview.onMessage(msg)) return true;
      const seq = Number(msg.seq) || 0;
      /* The page has loaded: what the sign-in and the model offer is read, and sent to it. */
      if (msg.type === 'codexReady') {
        follow(); readOffers(); upgradeOf = undefined; readUpgrade(); chrome.ready(); reauth.ready(); agents.ready(); hookReview.ready();
        say({ type: 'codexNudge', off: nudgeOff() });
        readDenials();
        return true;
      }
      /* Stop all background terminals on the agent map: every command Codex still runs after its turn is stopped. */
      if (msg.type === 'codexStopAll') { stopAll(); return true; }
      /* An action picked in /approve's list: Codex records the approval, and lets the model retry it once. */
      if (msg.type === 'codexApproveDenied') {
        const id = str(msg.reviewId, 200);
        if (id) approveDenied(id);
        return true;
      }
      /* Keep manual approvals: Codex's suggestion of Approve for me is not shown again, in any conversation. */
      if (msg.type === 'codexNudgeOff') {
        if (memo && typeof memo.update === 'function') Promise.resolve(memo.update(NUDGE_OFF_KEY, true)).catch(() => {});
        say({ type: 'codexNudge', off: true });
        return true;
      }
      if (msg.type === 'codexSkills') { listSkills(seq); return true; }
      if (msg.type === 'codexPlugins') { listPlugins(seq); return true; }
      if (msg.type === 'codexFeedback') { feedback(msg); return true; }
      /* Open link of a server's Action required card: only an https page goes to the browser. */
      if (msg.type === 'codexOpenUrl') {
        const url = typeof msg.url === 'string' ? msg.url.trim() : '';
        if (/^https:\/\/\S+$/i.test(url) && url.length <= 4096) Promise.resolve(vscode.env.openExternal(vscode.Uri.parse(url))).catch((err) => log(`open ${url}: ${messageOf(err)}`));
        return true;
      }
      if (msg.type === 'codexSpeed') {
        const tier = typeof msg.tier === 'string' && msg.tier ? msg.tier : null;
        if (!tier || (speeds && Array.isArray(speeds.tiers) && speeds.tiers.some((t) => t.id === tier))) setSpeed(tier);
        return true;
      }
      return chrome.onMessage(msg);
    },
    dispose() {
      disposed = true;
      if (off) { try { off.dispose(); } catch (_) { /* gone */ } off = null; }
      if (offAccount) { try { offAccount.dispose(); } catch (_) { /* gone */ } offAccount = null; }
      if (offConv) { try { offConv(); } catch (_) { /* gone */ } offConv = null; }
      reauth.dispose();
      agents.dispose();
      hookReview.dispose();
      chrome.dispose();
    },
  };
}

/* The mentions of the page's 'send' the engine takes: [{ kind: 'skill' | 'plugin' | 'app', name, path }], each once: a
   plugin by its plugin:// path, an app by its app:// path. */
function mentionsOf(list) {
  const out = [];
  for (const m of Array.isArray(list) ? list : []) {
    if (!m || (m.kind !== 'skill' && m.kind !== 'plugin' && m.kind !== 'app') || !str(m.name) || !str(m.path, 4096)) continue;
    if (m.kind === 'plugin' && !/^plugin:\/\//.test(m.path)) continue;
    if (m.kind === 'app' && !/^app:\/\//.test(m.path)) continue;
    if (out.some((x) => x.kind === m.kind && x.path === m.path)) continue;
    out.push({ kind: m.kind, name: str(m.name), path: str(m.path, 4096) });
    if (out.length >= 50) break;
  }
  return out;
}

module.exports = { createCodexComposer, skillsForPage, pluginsForPage, appsForPage, iconData, statusForPage, feedbackOf, skillTitle, mentionsOf, speedCommands,
  speedsForPage, upgradeForPage, denialsForPage, FEEDBACK_KINDS, SEND, PERSISTENT, APPROVE, NUDGE_OFF_KEY, MAX_ICON_BYTES };
