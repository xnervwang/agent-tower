// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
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
 *   speeds       with a sign-in that has them, a slash command for each speed the model offers (Fast, Ultrafast:
 *                serviceTiers), which turns it on, or off again when it is on, and the Speed rows of the model popup
 *   /persistent  Persistent mode, while a model Codex offers takes the "persistent" effort (persistentModels): the
 *                conversation's own model when it does, else the list of those that do, from which the page picks one.
 *                Meanwhile the page's Goal row stands for it (goalCommand), as Codex's composer has its Goal command
 *                take Persistent mode's action then, worded "Now uses Persistent mode for long-running tasks": /goal
 *                with no words puts Persistent mode on, and the message sent next is the task. Not where the
 *                conversation is on a Cyber or Daybreak model that does not take the effort, where Codex keeps Goal.
 *                The rule is the engine's (src/engines/codex/model-offers.js standsForGoal), by which a new thread
 *                starts with Codex's goal tools off, so that the page and the thread never disagree.
 *   the banners  of a model Codex is retiring, when its replacement is one the account can use (modelUpgrade), read
 *                again each time the conversation's model changes, its × and Switch now kept for every conversation in
 *                the extension's global state; and of the account's usage, as Codex's backend words it (rateLimitUpsell)
 *   /approve     in Approve for me mode while the conversation has actions automatic review denied (deniedReviews),
 *                the list of them; the one picked is approved for one retry (approveDenied)
 *   /memories    while Codex's memories feature is on, the Chat memories box: Generate memories is set for the
 *                conversation (setMemoryMode)
 *   held replies Retry of a reply Codex holds back for a safety check sends its message again with the faster model
 *                (retrySafetyBuffered) once the user says yes; Don’t show again is kept in the global state
 *   Reasoning    the slash menu's row of the efforts, as Codex's composer lists it where the model provider takes an
 *                OpenAI sign-in and it is not Copilot's (the engine's authState), whose list the page draws; the page
 *                then has Codex's Model row too (media/codex-chrome.js)
 *   approvals    Open in browser on a server's request to open a link opens its https page in the browser; Keep manual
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
 *   first message  a new conversation's page holds its first message back while Codex has not given the requirements
 *                and permission profiles of its folder (the conversation's holdsFirstMessage()), as Codex's composer
 *                holds a new chat's: the host tells the page again each time holdsFirstMessage() may have changed
 *
 * The page says 'codexReady' once it has loaded, asks with 'codexSkills', 'codexPlugins', 'codexFeedback',
 * 'codexSpeed', 'codexOpenUrl', 'codexNudgeOff', 'codexApproveDenied', 'codexStopAll', 'codexUpgradeDecided',
 * 'codexUsePersistent', 'codexRetryBuffered', 'codexBufferingOff' and 'codexMemoryMode', and hears 'codexSkills',
 * 'codexPlugins', 'codexStatus', 'codexFeedbackOpen', 'codexFeedbackDone', 'codexStale' (Codex's skills or plugins
 * changed, so a list it holds is to be read again), 'codexSpeeds', 'codexUpgrade', 'codexUpsell', 'codexNudge',
 * 'codexBuffering', 'codexDenials', 'codexApproveDone', 'codexPersistent', 'codexPersistentModels', 'codexMemoriesOpen',
 * 'codexMemoriesDone', 'codexToast', 'codexStopAllDone' and 'codexFirstHold' { on }. src/host/codex-mcp-reauth.js
 * handles the prompt to reconnect an MCP server whose sign-in expired, src/host/codex-winsandbox.js the banner of
 * Codex's Windows sandbox setup, and src/host/codex-spend.js the banner of a model provider's monthly spend near or at
 * its limit. /status shows that spend in place of the rate limits.
 */
const fs = require('fs');
const path = require('path');
const brand = require('../brand');
const { createCodexChrome } = require('./codex-chrome');
const { createCodexMcpReauth } = require('./codex-mcp-reauth');
const { createCodexWinSandbox } = require('./codex-winsandbox');
const { createCodexSpend } = require('./codex-spend');
const { createCodexAgents } = require('./codex-agents');
const { createCodexHooks } = require('./codex-hooks');
const { standsForGoal } = require('../../../src/engines/codex/model-offers');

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
const TAKEN = new Set(['new', 'history', 'rename', 'fork', 'archive', 'goal', 'mcp', 'settings', 'status', 'feedback', 'persistent', 'compact', 'approve', 'memories', 'model', 'reasoning']);
/* The page's own slash commands, in Codex's composer's words (chat/media/codex-chrome.js titles the rows). */
const STATUS = Object.freeze({ name: 'status', description: 'Show chat ID, context usage, and rate limits', icon: 'pulse' });
const FEEDBACK = Object.freeze({ name: 'feedback', description: 'Send feedback about this chat', icon: 'feedback' });
const PERSISTENT = Object.freeze({ name: 'persistent', description: 'Keep working on long-running tasks', icon: 'sync' });
/* The Goal row's words while Persistent mode stands for it, as Codex's composer words its Goal command then. */
const PERSISTENT_GOAL = 'Now uses Persistent mode for long-running tasks';
/* /approve, as Codex's composer offers it in Approve for me mode while the conversation has an action automatic review
   denied. */
const APPROVE = Object.freeze({ name: 'approve', description: 'Approve a recent auto-review denial', icon: 'shield' });
/* /memories, as Codex's composer offers it while Codex's memories feature is on; it has no description there. */
const MEMORIES = Object.freeze({ name: 'memories', description: '', icon: 'book' });
const DENIALS_MAX = 10;
/* What /approve's pick says once Codex has answered, as Codex's composer's toasts say it. */
const APPROVED = 'Approval recorded';
const NOT_APPROVED = 'Could not record auto-review approval';
/* What the retry of a reply Codex holds back for a safety check asks and says, in Codex's words. */
const RETRY_WORDS = Object.freeze({ title: 'Stop this attempt and retry?', confirm: 'Stop and retry',
  model: (name) => `Your message will be sent again using ${name}, which may be less capable on complex tasks.`,
  history: 'This will replace the current attempt in the conversation. Any file changes or other actions already taken will remain.',
  failed: 'Couldn’t retry with the faster model' });
/* Reasoning, as Codex's composer offers it; the page words its description with the effort in use. */
const REASONING = Object.freeze({ name: 'reasoning', description: 'Change the reasoning effort', icon: 'lightbulb' });
/* Whether Codex's composer lists Model and Reasoning for the sign-in authState() gives: a model provider that takes an
   OpenAI sign-in (requiresAuth), and not Copilot's. */
const takesModelRows = (auth) => !!auth && auth.requiresAuth === true && auth.authMethod !== 'copilot';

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
    alert: alertForPage(s.alert),
    spend: spendForPage(s.spend),
  };
}

/* The model provider's spend for the /status box's Monthly spend row: { name, used, limit, unlimited,
   remainingPercent, resetsAt (epoch milliseconds, 0 for none), reached }, the amounts as the engine writes them; null
   for none. */
function spendForPage(p) {
  if (!p || typeof p !== 'object' || !str(p.used, 40)) return null;
  const unlimited = p.unlimited === true;
  if (!unlimited && !str(p.limit, 40)) return null;
  const left = Number.isFinite(p.remainingPercent) ? Math.max(0, Math.min(100, Math.round(p.remainingPercent))) : 0;
  return { name: str(p.name, 200), used: str(p.used, 40), limit: unlimited ? '' : str(p.limit, 40), unlimited, remainingPercent: left,
    resetsAt: Number.isFinite(p.resetsAt) && p.resetsAt > 0 ? p.resetsAt : 0, reached: p.reached === true };
}

/* The limit Codex warns of, for the /status box's Alert: { remainingPercent, window }, or null. */
function alertForPage(a) {
  if (!a || typeof a !== 'object' || !Number.isFinite(a.remainingPercent)) return null;
  return { remainingPercent: Math.max(0, Math.min(100, a.remainingPercent)), window: str(a.window, 80) || 'Rate limit' };
}

/* The icons of the speeds Codex's composer draws one for. */
const SPEED_ICONS = Object.freeze({ fast: 'zap', ultrafast: 'rocket' });

/* The command a speed is typed as: Fast and Ultrafast by their kind (the engine's tiers[].kind, as Codex's composer
   tells them), whatever their id, which the page titles by those names (chat/media/codex-chrome.js); another by its
   id. */
const speedName = (t) => (SPEED_ICONS[t && t.kind] ? t.kind : String((t && t.id) || '').toLowerCase());

/* The slash commands for the speeds of serviceTiers()'s answer `st`, as Codex's composer offers them, with Codex's
   description of each, which says how to turn it off while it is the one in use; the icon of its kind (Fast's,
   Ultrafast's), none for another. The page titles each row by the speed's name (speedsForPage's `command`). */
function speedCommands(st) {
  if (!st || st.available !== true || !Array.isArray(st.tiers)) return [];
  const seen = new Set();
  return st.tiers.filter((t) => t && /^[a-z][a-z0-9_-]{0,31}$/i.test(String(t.id || '')) && !TAKEN.has(speedName(t)) && !seen.has(speedName(t)) && seen.add(speedName(t))).map((t) => {
    const name = speedName(t);
    return { name, icon: SPEED_ICONS[t.kind] || '',
      description: t.id === st.selected ? `Turn off ${str(t.name, 80) || String(t.id)} and return to standard speed` : str(t.description, 200) };
  });
}

/* What the page's Speed rows show: Standard, then each speed, and which is in use; with each speed's kind and the
   slash command it is typed as (speedCommands), whose row the page titles by its name. */
function speedsForPage(st) {
  if (!st || st.available !== true || !Array.isArray(st.tiers) || !st.tiers.length) return { available: false, tiers: [], selected: null };
  return { available: true, selected: str(st.selected, 80) || null,
    tiers: st.tiers.filter((t) => t && str(t.id, 80)).map((t) => ({ id: str(t.id, 80), name: str(t.name, 80) || str(t.id, 80), description: str(t.description, 200),
      kind: SPEED_ICONS[t.kind] ? t.kind : null, command: speedName(t) })) };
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
/* The Codex pages open in this window, each as the function it runs when Keep manual approvals is chosen in another
   page. Codex's panel then removes the suggestion from every other conversation that shows it. */
const openParts = new Set();
/* Where it keeps the pairs of a retiring model and its replacement whose banner the user dismissed or switched from,
   as "<model>><replacement>", for every conversation, as Codex keeps that decision in the app's state. */
const UPGRADE_KEY = `${brand.prefix}.codexModelUpgradeDecisions`;
const UPGRADES_KEPT = 50;
/* Where it keeps Don’t show again of the row of a reply Codex holds back for a safety check. */
const BUFFERING_OFF_KEY = `${brand.prefix}.codexSafetyBufferingOff`;
/* Generate memories as each conversation last set it (conversation id -> true | false), while the extension runs, as
   Codex's page keeps it while it is open: Codex gives no way to read it back. */
const MEMORY_MODES = new Map();

/* rateLimitUpsell as the page's banner takes it, every field checked (Codex keeps the backend's snake_case keys):
   { type, title, description, markdown, resetAt (epoch milliseconds) | null, dismissible, scope, policy (whether the
   backend gave a dismissal policy), model, ctas: [{ action, label, url, placement }] }; null for none. */
function upsellForPage(u) {
  if (!u || typeof u !== 'object') return null;
  const title = str(u.title, 400);
  const description = str(u.description, 2000);
  const markdown = str(u.description_markdown, 4000);
  if (!title && !description && !markdown) return null;
  const reset = Number(u.reset_at);
  const ctas = (Array.isArray(u.ctas) ? u.ctas : []).filter((c) => c && typeof c === 'object' && str(c.action, 80) && str(c.label, 200)).slice(0, 6)
    .map((c) => ({ action: str(c.action, 80), label: str(c.label, 200), url: /^https:\/\/\S+$/i.test(str(c.url, 2000)) ? str(c.url, 2000) : '', placement: str(c.placement, 40) }));
  return { type: str(u.banner_type, 80), title, description, markdown, resetAt: Number.isFinite(reset) && reset > 0 ? reset * 1000 : null,
    dismissible: u.presentation === 'dismissible', scope: str(u.dismissal_policy && u.dismissal_policy.scope, 40), model: str(u.model_slug, 200), ctas,
    ...(u.dismissal_policy && typeof u.dismissal_policy === 'object' ? { policy: true } : {}) };
}

/* Whether the usage banner `u` (upsellForPage's) is for the conversation on `model` ('codex/<slug>' or a slug), as
   Codex's composer shows one the backend names a model for only while that model is the one picked. */
const upsellFor = (u, model) => !!u && (!u.model || u.model === String(model || '').replace(/^codex\//, ''));

/* What the usage banner's × puts away, as Codex's composer keys it: with the backend's dismissal policy, the banner's
   kind, model and scope, and for the scope of a thread this conversation, whatever the reset; without one, the
   banner's kind for the reset it names (`resetAt`, which the page matches within a few seconds). */
function upsellDismissal(u, conversationId) {
  if (!u || !u.dismissible) return null;
  if (u.policy) return { key: JSON.stringify(['policy', u.type, u.model || null, u.scope, u.scope === 'thread' ? String(conversationId || '') : null]), resetAt: null };
  return { key: JSON.stringify(['reset', u.type]), resetAt: u.resetAt };
}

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
 * `memo` (the extension's global state) keeps the user's Keep manual approvals for every conversation; `onModel(model)`
 * hears the model Persistent mode put the conversation on, as Codex names it, for the tab's model pill; `prompts()`
 * gives the messages typed in Codex conversations for Up on the page (src/host/codex-chrome.js).
 * Returns { pageCommands(), goalCommand(), runs(name), run(name), onMessage(msg), dispose() }.
 */
function createCodexComposer({ conversation, engine, post, vscode, log = () => {}, now = Date.now, onCommands = () => {}, memo = null, undo = null,
  onModel = () => {}, prompts = null } = {}) {
  const sid = () => String((conversation && conversation.id) || '');
  const cwd = () => String((conversation && conversation.cwd) || '');
  const codex = () => { try { const e = engine(); return e && typeof e === 'object' ? e : null; } catch (_) { return null; } };
  const has = (name) => { const e = codex(); return !!(e && typeof e[name] === 'function'); };
  const say = (msg) => { try { post(msg); } catch (_) { /* the page has gone */ } };
  let disposed = false;
  /* The header's Copy deeplink and Keyboard shortcuts, the "+" menu's Files and folders, the slash menu's MCP
     submenu (src/host/codex-chrome.js). */
  const chrome = createCodexChrome({ conversation, engine, post: say, vscode, log, memo, prompts, tiers: () => speedsForPage(speeds) });
  /* The prompt to reconnect an MCP server whose sign-in expired (src/host/codex-mcp-reauth.js). */
  const reauth = createCodexMcpReauth({ conversation, engine, post: say, vscode, log });
  /* The banner over the message box while Codex's Windows sandbox is not set up (src/host/codex-winsandbox.js). */
  const winSandbox = createCodexWinSandbox({ conversation, engine, post: say, log });
  /* The banner over the message box of the model provider's spend near or at its limit (src/host/codex-spend.js). */
  const spendBanner = createCodexSpend({ conversation, engine, post: say, log });
  /* The conversation's sub-agents for the "@" menu and the background agents panel (src/host/codex-agents.js), and
     Review hooks (src/host/codex-hooks.js). */
  const agents = createCodexAgents({ conversation, engine, post: say, log });
  const hookReview = createCodexHooks({ conversation, engine, post: say, vscode, log });
  const nudgeOff = () => !!(memo && typeof memo.get === 'function' && memo.get(NUDGE_OFF_KEY, false) === true);
  const bufferingOff = () => !!(memo && typeof memo.get === 'function' && memo.get(BUFFERING_OFF_KEY, false) === true);
  const keep = (key, value) => { if (memo && typeof memo.update === 'function') Promise.resolve(memo.update(key, value)).catch(() => {}); };

  /* Codex says its skills changed, or a plugin was switched: the page reads its list again when it next shows it. A
     speed, the memories or the account changed: the speeds, Persistent mode and /memories are read again; the account
     changed: the usage banner too. */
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
        if (what === 'serviceTier' || what === 'account' || what === 'memories') readOffers();
      });
    } catch (_) { off = null; }
    try { if (typeof e.onDidChangeAccountInfo === 'function') offAccount = e.onDidChangeAccountInfo(() => { readOffers(); readUpsell(); }); } catch (_) { offAccount = null; }
  };

  /* The conversation's approval mode, which /approve is offered in. */
  const modeOf = () => {
    try {
      const o = typeof conversation.options === 'function' ? (conversation.options() || []).find((x) => x && x.id === 'mode') : null;
      return o ? String(o.value || '') : '';
    } catch (_) { return ''; }
  };
  const approvable = () => denials.length > 0 && modeOf() === 'auto-review' && typeof conversation.approveDenied === 'function';

  /* What only some sign-ins and models have: the speeds, the models of Persistent mode, the retiring model's banner;
     and Codex's memories feature, which /memories goes with. */
  let speeds = null;
  let persistent = [];
  /* The model the conversation is on now, as Codex names it; '' when it names none. */
  const ownModel = () => {
    try { return String((conversation && typeof conversation.getModel === 'function' && conversation.getModel()) || '').replace(/^codex\//, ''); } catch (_) { return ''; }
  };
  /* Whether `m`, one of Persistent mode's models, is the conversation's own: by the model the conversation is on now,
     which a change of model sets before Persistent mode is read again for it, so that /persistent typed meanwhile goes
     by the new model; by the engine's mark of that read when the conversation names no model. */
  const ownPersistent = (m) => {
    const own = ownModel();
    return own ? m.model === own || m.id === own : !!m.current;
  };
  /* Whether the Goal row stands for Persistent mode: while /persistent is offered, by the engine's rule (standsForGoal),
     the one by which a new thread starts with Codex's goal tools off, each model of Persistent mode marked `current`
     as ownPersistent() takes it. */
  const persistentGoal = () => typeof conversation.usePersistent === 'function'
    && standsForGoal(persistent.map((m) => ({ ...m, current: ownPersistent(m) })), ownModel());
  let memories = null;
  let reading = null;
  let again = false;
  const commandsKey = () => JSON.stringify([speedCommands(speeds), persistent.length > 0, persistentGoal(), !!(memories && memories.featureEnabled === true), approvable(), modelRows()]);
  /* Tells the page its commands changed when what they are made of has. */
  let shownKey = null;
  const tellCommands = () => {
    const k = commandsKey();
    if (disposed || k === shownKey) return;
    shownKey = k;
    try { onCommands(); } catch (_) { /* the page has gone */ }
  };
  /* Whether the page lists Reasoning (and Codex's Model): from the sign-in as Codex last reported it, read with the
     speeds (readOffers). */
  let auth = null;
  const modelRows = () => takesModelRows(auth);
  async function readOffers() {
    if (disposed) return;
    if (reading) { again = true; return; }
    const e = codex();
    if (!e) return;
    if (shownKey === null) shownKey = commandsKey();
    reading = (async () => {
      const o = { sessionId: sid() };
      if (typeof e.authState === 'function') auth = await e.authState(o).catch((err) => { log(`sign-in of ${sid()}: ${messageOf(err)}`); return null; });
      if (typeof e.serviceTiers === 'function') speeds = await e.serviceTiers(o).catch((err) => { log(`speeds of ${sid()}: ${messageOf(err)}`); return null; });
      if (typeof e.persistentModels === 'function') {
        const r = await e.persistentModels(o).catch(() => null);
        persistent = r && Array.isArray(r.models) ? r.models.filter((m) => m && str(m.model, 200)) : [];
      }
      if (typeof e.personalization === 'function') {
        const p = await e.personalization(o).catch(() => null);
        memories = p && p.memories && p.memories.available === true ? p.memories : null;
      }
      say({ type: 'codexSpeeds', ...speedsForPage(speeds) });
      /* Whether /persistent opens its list of models (› on its row), as Codex's composer has it but where the
         conversation's own model takes the persistent effort. */
      say({ type: 'codexPersistent', submenu: persistent.length > 0 && !persistent.some(ownPersistent) });
    })();
    try { await reading; } finally { reading = null; }
    tellCommands();
    if (again) { again = false; readOffers(); }
  }
  const decided = () => { const v = memo && typeof memo.get === 'function' ? memo.get(UPGRADE_KEY, []) : []; return Array.isArray(v) ? v.filter((x) => typeof x === 'string') : []; };
  let upgradeOf = null;
  async function readUpgrade() {
    const e = codex();
    const model = String((conversation && typeof conversation.getModel === 'function' && conversation.getModel()) || '');
    if (disposed || !e || typeof e.modelUpgrade !== 'function' || model === upgradeOf) return;
    upgradeOf = model;
    const u = upgradeForPage(await e.modelUpgrade({ sessionId: sid() }).catch(() => null));
    if (!disposed && upgradeOf === model) say({ type: 'codexUpgrade', upgrade: u && !decided().includes(`${u.model}>${u.replacement.model}`) ? u : null });
  }
  /* The banner's × or Switch now: the decision on this pair of models is kept for every conversation. */
  function decideUpgrade(model, replacement) {
    const pair = `${str(model, 200)}>${str(replacement, 200)}`;
    if (pair === '>' || decided().includes(pair)) return;
    keep(UPGRADE_KEY, [...decided(), pair].slice(-UPGRADES_KEPT));
  }
  /* The usage banner Codex's backend gives with the account's rate limits, shown while it names no model or the
     conversation's (sent again when that changes), with what its × puts away. */
  let upsell = null;
  let upsellShown;
  const sendUpsell = () => {
    const model = typeof conversation.getModel === 'function' ? conversation.getModel() : '';
    const u = upsellFor(upsell, model) ? upsell : null;
    const k = JSON.stringify(u);
    if (disposed || k === upsellShown) return;
    upsellShown = k;
    say({ type: 'codexUpsell', upsell: u && { ...u, dismissal: upsellDismissal(u, sid()) } });
  };
  async function readUpsell() {
    const e = codex();
    if (disposed || !e || typeof e.rateLimitUpsell !== 'function') return;
    const r = await e.rateLimitUpsell({ sessionId: sid() }).catch(() => null);
    upsell = upsellForPage(r && r.upsell);
    upsellShown = undefined;
    sendUpsell();
  }
  /* The actions automatic review denied in the conversation, for /approve: read again when a review ends, an approval
     is recorded or a turn ends; the page's commands change when the conversation comes to have some or none, or goes
     in or out of Approve for me mode. */
  let denials = [];
  let readingDenials = null;
  let denialsAgain = false;
  /* A read asked for while one is under way is made once that one is over, so the last change is not missed. */
  async function readDenials() {
    if (disposed || typeof conversation.deniedReviews !== 'function') return denials;
    if (readingDenials) { denialsAgain = true; return readingDenials; }
    if (shownKey === null) shownKey = commandsKey();
    readingDenials = (async () => {
      try { denials = denialsForPage(await conversation.deniedReviews()); } catch (err) { log(`denied reviews of ${sid()}: ${messageOf(err)}`); }
      return denials;
    })();
    try { await readingDenials; } finally { readingDenials = null; }
    tellCommands();
    if (denialsAgain) { denialsAgain = false; return readDenials(); }
    return denials;
  }
  async function showDenials() {
    const list = await readDenials();
    if (!list.length) { say({ type: 'note', text: 'No recent auto-review denial to approve.' }); return; }
    say({ type: 'codexDenials', denials: list });
  }
  /* The page shows how it went as Codex's composer does, in a toast that names no reason. */
  async function approveDenied(reviewId) {
    if (typeof conversation.approveDenied !== 'function') return;
    let ok = true;
    try {
      await conversation.approveDenied(reviewId);
    } catch (err) {
      ok = false;
      log(`approving the denied review of ${sid()}: ${messageOf(err)}`);
    }
    say({ type: 'codexApproveDone', reviewId, ok, text: ok ? APPROVED : NOT_APPROVED });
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

  /* Resume, which the send button of Codex's panel becomes after an interrupted turn: the page is offered it on its
     'codexReady' ('codexResumeOffer' { on }) when the conversation can resume one (the engine's resumeInterrupted),
     asks with 'codexResume', and hears 'codexResumeEnd' once the resumed turn is over or did not start. A refusal is
     said as Codex's panel says a message it could not submit. */
  const canResume = () => !!conversation && typeof conversation.resumeInterrupted === 'function';
  async function resume() {
    if (!canResume()) return;
    try {
      await conversation.resumeInterrupted();
    } catch (err) {
      log(`resume of ${sid()}: ${messageOf(err)}`);
      if (!disposed) say({ type: 'note', text: `Error submitting message: ${messageOf(err).slice(0, MAX_TEXT)}` });
    }
    if (!disposed) say({ type: 'codexResumeEnd' });
  }

  /* What the page was last told about holding the first message back (holdsFirstMessage()); null until it is first
     told. */
  let holdSaid = null;
  function sayHold() {
    let on = false;
    try { on = typeof conversation.holdsFirstMessage === 'function' && conversation.holdsFirstMessage() === true; } catch (_) { on = false; }
    if (on === holdSaid) return;
    holdSaid = on;
    say({ type: 'codexFirstHold', on });
  }

  /* The conversation's model changed: its banner and its place in Persistent mode are read again. */
  let offConv = null;
  if (conversation && typeof conversation.on === 'function') {
    try {
      const o = conversation.on((ev) => {
        if (ev && (ev.type === 'ui.model' || ev.type === 'turnStart' || ev.type === 'options')) {
          const model = String((typeof conversation.getModel === 'function' && conversation.getModel()) || '');
          if (model !== upgradeOf) { readUpgrade(); readOffers(); }
          if (upsell) sendUpsell();
          /* The approval mode may have changed, which /approve goes with. */
          if (ev.type === 'options' && shownKey !== null) tellCommands();
          /* So may whether the first message is held back. */
          if (ev.type === 'options' && holdSaid !== null) sayHold();
        }
        /* A suggestion of Approve for me can still come after Keep manual approvals was chosen in a page of another
           window. It is dismissed right away, so it does not hold a turn back, the conversation stops counting
           approvals, and the page is told to draw no card for it. Its row marked withdrawn is not a new suggestion. */
        if (ev && ev.type === 'other' && ev.kind === 'autoReviewNudge' && ev.withdrawn !== true && nudgeOff()) { dismissNudge(true); say({ type: 'codexNudge', off: true }); }
        /* After the event's own turn of the engine, which notes the denial once it has sent the review's row. */
        if (ev && (ev.type === 'turnEnd' || (ev.type === 'other' && (ev.kind === 'item/autoApprovalReview/completed' || ev.kind === 'autoReviewApproval')))) setTimeout(readDenials, 0);
      });
      offConv = typeof o === 'function' ? o : o && typeof o.dispose === 'function' ? () => o.dispose() : null;
    } catch (_) { offConv = null; }
  }

  /* A speed put on or off says nothing, as Codex's composer does: the model's button shows it. Only a refusal is said. */
  async function setSpeed(tier) {
    const e = codex();
    if (!e || typeof e.setServiceTier !== 'function') return;
    try {
      await e.setServiceTier({ sessionId: sid(), tier: tier || null });
    } catch (err) {
      say({ type: 'note', text: `Codex did not change its speed: ${messageOf(err)}` });
    }
    await readOffers();
  }

  /* Persistent mode, as Codex's composer has it: straight on when the conversation's own model takes the persistent
     effort, else the page lists the models that do, by their names, in the slash menu's place, and the one picked is
     put on (usePersistent with it). Nothing is said once it is on; only a failure is. The model it is on then is named
     to the tab (onModel), whose model pill names it at once, as Codex's composer shows the model it picks. */
  async function usePersistent(model) {
    if (typeof conversation.usePersistent !== 'function') return;
    const list = persistent;
    if (!model && !list.some(ownPersistent)) {
      say({ type: 'codexPersistentModels', models: list.map((m) => ({ model: str(m.model, 200), name: str(m.displayName, 200) || str(m.model, 200) })) });
      return;
    }
    let on;
    try {
      on = await (model ? conversation.usePersistent(model) : conversation.usePersistent());
    } catch (err) {
      say({ type: 'note', text: messageOf(err) });
      return;
    }
    if (disposed) return;
    try { onModel(str(on, 200) || str(model, 200)); } catch (err) { log(`naming the model of ${sid()}: ${messageOf(err)}`); }
  }

  /* Retry of a reply Codex holds back for a safety check, as Codex's panel has it: once the user says yes, the turn
     is stopped and its message sent again with the faster model Codex named; a failure is said in a toast. */
  async function retryBuffered(turnId, model) {
    if (typeof conversation.retrySafetyBuffered !== 'function' || !turnId || !model) return;
    const detail = `${RETRY_WORDS.model(model)}\n\n${RETRY_WORDS.history}`;
    const yes = await Promise.resolve(vscode.window.showWarningMessage(RETRY_WORDS.title, { modal: true, detail }, RETRY_WORDS.confirm)).catch(() => undefined);
    if (yes !== RETRY_WORDS.confirm || disposed) return;
    try {
      await conversation.retrySafetyBuffered({ turnId, model });
    } catch (err) {
      log(`retrying the held reply of ${sid()}: ${messageOf(err)}`);
      say({ type: 'codexToast', level: 'danger', text: RETRY_WORDS.failed });
    }
  }

  /* Chat memories, as Codex's composer has them for a conversation: its switches as the conversation has them
     (memories(): Use memories only until its first turn), else Use memories as Codex's configuration says, fixed, and
     Generate memories, which Codex sets for this conversation (thread/memoryMode/set) and is kept here once it did. */
  const memoryModes = MEMORY_MODES;
  function memoryState() {
    const m = memories || {};
    let own = null;
    try { own = typeof conversation.memories === 'function' ? conversation.memories() : null; } catch (_) { own = null; }
    if (own && typeof own === 'object') return { use: own.useMemories !== false, generate: own.generateMemories !== false, started: own.started !== false };
    return { use: m.use !== false, generate: memoryModes.has(sid()) ? memoryModes.get(sid()) : m.generate !== false, started: true };
  }
  function openMemories() {
    say({ type: 'codexMemoriesOpen', ...memoryState() });
  }
  async function setMemories(change) {
    const id = sid();
    const before = memoryState();
    try {
      if ('use' in change) {
        if (typeof conversation.setMemories !== 'function' || before.started) throw new Error('Use memories cannot be changed after the conversation has started.');
        await conversation.setMemories({ useMemories: change.use });
      } else {
        if (typeof conversation.setMemoryMode !== 'function') throw new Error('This Codex cannot set the conversation\'s memories.');
        await conversation.setMemoryMode(change.generate ? 'enabled' : 'disabled');
        memoryModes.set(id, change.generate);
      }
    } catch (err) {
      log(`memories of ${id}: ${messageOf(err)}`);
      say({ type: 'codexMemoriesDone', ...before });
      return;
    }
    say({ type: 'codexMemoriesDone', ...memoryState(), ...('use' in change && typeof conversation.memories !== 'function' ? { use: change.use } : {}) });
  }

  /* Tells the engine that the suggestion of Approve for me was answered or is not to be shown: it starts its own turns
     again and counts the approvals toward the next suggestion from 0, or, with `keep` (Keep manual approvals), stops
     counting. */
  const dismissNudge = (keep) => { try { if (typeof conversation.dismissNudge === 'function') conversation.dismissNudge(keep === true); } catch (_) { /* gone */ } };
  if (nudgeOff()) dismissNudge(true);
  /* Keep manual approvals chosen in another page: the suggestion this conversation shows is taken away, and it counts
     no more. */
  const keptElsewhere = () => { if (disposed) return; dismissNudge(true); say({ type: 'codexNudge', off: true }); };
  openParts.add(keptElsewhere);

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

  /* A conversation that waits for its first message has no Codex thread yet (its standsBy()): its id is one Codex does
     not know, and the thread its first message starts has another. Codex's page names no conversation in /status
     before the first message, so neither does this one. */
  const standsBy = () => { try { return typeof conversation.standsBy === 'function' && conversation.standsBy() === true; } catch (_) { return false; } };
  async function showStatus() {
    const e = codex();
    if (!e || typeof e.statusInfo !== 'function') { say({ type: 'codexStatus', error: 'Codex has not started yet.' }); return; }
    try {
      const st = await e.statusInfo(sid());
      say({ type: 'codexStatus', status: statusForPage(standsBy() && st && typeof st === 'object' ? { ...st, sessionId: '', threadIds: [] } : st), now: now() });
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
    /* The dialog turns into Codex's Feedback submitted box, with the report's ID. */
    return { ok: true, feedbackId: id };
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
      if (has('statusInfo')) list.push({ ...STATUS });
      if (has('sendFeedback')) list.push({ ...FEEDBACK });
      list.push(...speedCommands(speeds));
      if (persistent.length && typeof conversation.usePersistent === 'function') list.push({ ...PERSISTENT });
      if (approvable()) list.push({ ...APPROVE });
      if (memories && memories.featureEnabled === true) list.push({ ...MEMORIES });
      if (modelRows()) list.push({ ...REASONING });
      return list;
    },
    /* What the page's Goal row takes while it stands for Persistent mode: Codex's words for it, and `persistent`, by
       which the page runs /persistent for /goal with no words; {} otherwise. */
    goalCommand: () => (persistentGoal() ? { description: PERSISTENT_GOAL, persistent: true } : {}),
    /* Reasoning's list is the page's: the host has nothing to run for it. */
    runs: (name) => name === STATUS.name || name === FEEDBACK.name || name === PERSISTENT.name || name === APPROVE.name || name === MEMORIES.name
      || name === REASONING.name || speedCommands(speeds).some((c) => c.name === name),
    run(name) {
      if (name === REASONING.name) return undefined;
      if (name === STATUS.name) return showStatus();
      if (name === APPROVE.name) return showDenials();
      if (name === FEEDBACK.name) return openFeedback();
      if (name === PERSISTENT.name) return usePersistent();
      if (name === MEMORIES.name) return openMemories();
      const tier = speeds && Array.isArray(speeds.tiers) ? speeds.tiers.find((t) => t && speedName(t) === name) : null;
      if (tier) return setSpeed(speeds.selected === tier.id ? null : tier.id);
      return undefined;
    },
    /* True for a message of this part's, which it takes. */
    onMessage(msg) {
      if (!msg || typeof msg.type !== 'string' || disposed) return false;
      if (undo && undo.onMessage(msg)) return true;
      if (reauth.onMessage(msg)) return true;
      if (winSandbox.onMessage(msg)) return true;
      if (spendBanner.onMessage(msg)) return true;
      if (agents.onMessage(msg)) return true;
      if (hookReview.onMessage(msg)) return true;
      const seq = Number(msg.seq) || 0;
      /* The page has loaded: what the sign-in and the model offer is read, and sent to it. */
      if (msg.type === 'codexReady') {
        follow(); readOffers(); upgradeOf = undefined; readUpgrade(); chrome.ready(); reauth.ready(); winSandbox.ready(); spendBanner.ready(); readUpsell(); agents.ready(); hookReview.ready();
        say({ type: 'codexNudge', off: nudgeOff() });
        say({ type: 'codexBuffering', retry: typeof conversation.retrySafetyBuffered === 'function', off: bufferingOff() });
        readDenials();
        say({ type: 'codexResumeOffer', on: canResume() });
        holdSaid = null;
        sayHold();
        return true;
      }
      /* The retiring model's banner closed by its × or left by Switch now: not shown again for that pair of models. */
      if (msg.type === 'codexUpgradeDecided') { decideUpgrade(msg.model, msg.replacement); return true; }
      /* The model picked in Persistent mode's list. */
      if (msg.type === 'codexUsePersistent') {
        const model = str(msg.model, 200);
        if (model && persistent.some((m) => m.model === model)) usePersistent(model);
        return true;
      }
      /* Retry and Don’t show again of the row of a reply Codex holds back for a safety check. */
      if (msg.type === 'codexRetryBuffered') { retryBuffered(str(msg.turnId, 200), str(msg.model, 200)); return true; }
      if (msg.type === 'codexBufferingOff') {
        keep(BUFFERING_OFF_KEY, true);
        say({ type: 'codexBuffering', retry: typeof conversation.retrySafetyBuffered === 'function', off: true });
        return true;
      }
      /* A switch of the Chat memories box: Generate memories, or Use memories before the conversation's first turn. */
      if (msg.type === 'codexMemoryMode') { setMemories(typeof msg.use === 'boolean' ? { use: msg.use } : { generate: msg.enabled === true }); return true; }
      /* Approve for me picked on the suggestion. */
      if (msg.type === 'codexNudgeDismiss') { dismissNudge(); return true; }
      /* Stop all background terminals on the agent map: every command Codex still runs after its turn is stopped. */
      if (msg.type === 'codexStopAll') { stopAll(); return true; }
      /* Resume on the send button: the interrupted turn goes on, with no new message. */
      if (msg.type === 'codexResume') { resume(); return true; }
      /* An action picked in /approve's list: Codex records the approval, and lets the model retry it once. */
      if (msg.type === 'codexApproveDenied') {
        const id = str(msg.reviewId, 200);
        if (id) approveDenied(id);
        return true;
      }
      /* Keep manual approvals: Codex's suggestion of Approve for me is not shown again in any conversation, and every
         other open conversation removes the one it shows. */
      if (msg.type === 'codexNudgeOff') {
        keep(NUDGE_OFF_KEY, true);
        dismissNudge(true);
        say({ type: 'codexNudge', off: true });
        for (const other of [...openParts]) if (other !== keptElsewhere) other();
        return true;
      }
      if (msg.type === 'codexSkills') { listSkills(seq); return true; }
      if (msg.type === 'codexPlugins') { listPlugins(seq); return true; }
      if (msg.type === 'codexFeedback') { feedback(msg); return true; }
      /* Open in browser on a server's request to open a link: only an https page goes to the browser. */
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
      openParts.delete(keptElsewhere);
      if (off) { try { off.dispose(); } catch (_) { /* gone */ } off = null; }
      if (offAccount) { try { offAccount.dispose(); } catch (_) { /* gone */ } offAccount = null; }
      if (offConv) { try { offConv(); } catch (_) { /* gone */ } offConv = null; }
      reauth.dispose();
      winSandbox.dispose();
      spendBanner.dispose();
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

module.exports = { createCodexComposer, skillsForPage, pluginsForPage, appsForPage, iconData, statusForPage, spendForPage, feedbackOf, skillTitle, mentionsOf, speedCommands,
  speedsForPage, upgradeForPage, denialsForPage, upsellForPage, upsellFor, upsellDismissal, alertForPage, takesModelRows, FEEDBACK_KINDS, SEND, STATUS, FEEDBACK, PERSISTENT, APPROVE,
  MEMORIES, REASONING, NUDGE_OFF_KEY, UPGRADE_KEY, BUFFERING_OFF_KEY, RETRY_WORDS, APPROVED, NOT_APPROVED, MAX_ICON_BYTES, PERSISTENT_GOAL };
