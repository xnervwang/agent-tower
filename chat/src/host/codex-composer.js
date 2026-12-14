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
 *   /feedback    Codex's Share feedback dialog. Sending puts the report, the conversation and maybe Codex's logs on
 *                OpenAI's servers, so the host asks the user once more before sendFeedback; Save locally… keeps the same
 *                report in a ZIP file (saveFeedback)
 *
 * The page asks with 'codexSkills', 'codexPlugins' and 'codexFeedback' and hears 'codexSkills', 'codexPlugins',
 * 'codexStatus', 'codexFeedbackOpen', 'codexFeedbackDone' and 'codexStale' (Codex's skills or plugins changed, so a
 * list it holds is to be read again).
 */
const path = require('path');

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

/* The plugins of pluginList() the "+" menu offers, those with a mention: { id, name, description, mention }. Plugins of
   one name are told apart by their ids where they have no description. */
function pluginsForPage(list) {
  const out = [];
  const all = (Array.isArray(list) ? list : []).filter((p) => p && p.mention);
  const named = (n) => all.filter((p) => str(p.mention.name) === n).length;
  for (const p of all) {
    const m = p.mention;
    if (!str(m.name) || !/^plugin:\/\//.test(str(m.path, 4096))) continue;
    const description = oneLine(p.description) || (named(str(m.name)) > 1 ? str(p.id, 200).split('@')[0] : '');
    out.push({ id: str(p.id, 200), name: str(m.name), description, mention: { kind: 'plugin', name: str(m.name), path: str(m.path, 4096) } });
    if (out.length >= MAX_PLUGINS) break;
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

/* The fields of the page's 'codexFeedback' that the engine takes, or { error } for one it does not. */
function feedbackOf(msg, kinds = FEEDBACK_KINDS) {
  const classification = str(msg && msg.classification, 40);
  if (!kinds.some((k) => k.id === classification)) return { error: 'Choose what kind of feedback this is.' };
  const reason = str(msg && msg.reason, MAX_REASON).trim();
  if (!reason) return { error: 'Share the details: Codex sends no feedback without them.' };
  return { classification, reason, includeLogs: !!(msg && msg.includeLogs === true) };
}

/* The file name Save locally… suggests: codex-feedback-<local date and time>.zip. */
function feedbackFileName(now = Date.now()) {
  const d = new Date(now);
  const two = (n) => String(n).padStart(2, '0');
  return `codex-feedback-${d.getFullYear()}${two(d.getMonth() + 1)}${two(d.getDate())}-${two(d.getHours())}${two(d.getMinutes())}${two(d.getSeconds())}.zip`;
}

/*
 * The part for one chat page. `conversation` is the page's Codex conversation; `engine()` the Codex engine (or null
 * while it has not started); `post(msg)` posts to the page; `vscode` gives the confirmation and the save dialog.
 * Returns { pageCommands(), runs(name), run(name), onMessage(msg), dispose() }.
 */
function createCodexComposer({ conversation, engine, post, vscode, log = () => {}, now = Date.now } = {}) {
  const sid = () => String((conversation && conversation.id) || '');
  const cwd = () => String((conversation && conversation.cwd) || '');
  const codex = () => { try { const e = engine(); return e && typeof e === 'object' ? e : null; } catch (_) { return null; } };
  const has = (name) => { const e = codex(); return !!(e && typeof e[name] === 'function'); };
  const say = (msg) => { try { post(msg); } catch (_) { /* the page has gone */ } };
  let disposed = false;

  /* Codex says its skills changed, or a plugin was switched: the page reads its list again when it next shows it. */
  let off = null;
  const follow = () => {
    if (off || disposed) return;
    const e = codex();
    if (!e || typeof e.onDidChangeCodexSettings !== 'function') return;
    try {
      off = e.onDidChangeCodexSettings((ev) => {
        const what = ev && ev.what;
        if (what === 'skills' || what === 'plugins') say({ type: 'codexStale', what });
      });
    } catch (_) { off = null; }
  };

  async function listSkills(seq) {
    follow();
    const e = codex();
    if (!e || typeof e.skillList !== 'function') { say({ type: 'codexSkills', seq, skills: [], error: 'Codex has not started yet.' }); return; }
    try {
      const r = await e.skillList({ sessionId: sid(), cwd: cwd() });
      say({ type: 'codexSkills', seq, skills: skillsForPage(r && r.skills) });
    } catch (err) {
      log(`skills of ${sid()}: ${messageOf(err)}`);
      say({ type: 'codexSkills', seq, skills: [], error: messageOf(err).slice(0, MAX_TEXT) });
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
    say({ type: 'codexFeedbackOpen', kinds: await kindsOf(), canSave: has('saveFeedback') });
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

  async function saveFeedback(fields) {
    const e = codex();
    if (!e || typeof e.saveFeedback !== 'function') return { ok: false, error: 'This Codex cannot save feedback.' };
    const folder = cwd() && path.isAbsolute(cwd()) ? cwd() : require('os').homedir();
    const uri = await vscode.window.showSaveDialog({ defaultUri: vscode.Uri.file(path.join(folder, feedbackFileName(now()))),
      filters: { 'ZIP files': ['zip'] }, saveLabel: 'Save Feedback', title: 'Save the feedback report locally' });
    if (!uri) return { ok: false, cancelled: true };
    const r = await e.saveFeedback({ sessionId: sid(), ...fields, savePath: uri.fsPath });
    return { ok: true, said: `Feedback saved to ${str(r && r.savedPath, 4096) || uri.fsPath}. Nothing was sent.` };
  }

  async function feedback(msg) {
    const fields = feedbackOf(msg, await kindsOf());
    if (fields.error) { say({ type: 'codexFeedbackDone', ok: false, error: fields.error }); return; }
    try {
      const r = msg.action === 'save' ? await saveFeedback(fields) : await sendFeedback(fields);
      say({ type: 'codexFeedbackDone', ...r });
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
      return list;
    },
    runs: (name) => name === 'status' || name === 'feedback',
    run(name) {
      if (name === 'status') return showStatus();
      if (name === 'feedback') return openFeedback();
      return undefined;
    },
    /* True for a message of this part's, which it takes. */
    onMessage(msg) {
      if (!msg || typeof msg.type !== 'string' || disposed) return false;
      const seq = Number(msg.seq) || 0;
      if (msg.type === 'codexSkills') { listSkills(seq); return true; }
      if (msg.type === 'codexPlugins') { listPlugins(seq); return true; }
      if (msg.type === 'codexFeedback') { feedback(msg); return true; }
      return false;
    },
    dispose() {
      disposed = true;
      if (off) { try { off.dispose(); } catch (_) { /* gone */ } off = null; }
    },
  };
}

/* The mentions of the page's 'send' the engine takes: [{ kind: 'skill' | 'plugin', name, path }], each once. */
function mentionsOf(list) {
  const out = [];
  for (const m of Array.isArray(list) ? list : []) {
    if (!m || (m.kind !== 'skill' && m.kind !== 'plugin') || !str(m.name) || !str(m.path, 4096)) continue;
    if (m.kind === 'plugin' && !/^plugin:\/\//.test(m.path)) continue;
    if (out.some((x) => x.kind === m.kind && x.path === m.path)) continue;
    out.push({ kind: m.kind, name: str(m.name), path: str(m.path, 4096) });
    if (out.length >= 50) break;
  }
  return out;
}

module.exports = { createCodexComposer, skillsForPage, pluginsForPage, statusForPage, feedbackOf, feedbackFileName, skillTitle, mentionsOf, FEEDBACK_KINDS, SEND };
