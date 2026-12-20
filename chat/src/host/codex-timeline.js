// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The host's side of a Codex page's log drawn as Codex's own page draws it (chat/media/codex-timeline.js): the row of a
 * plan Codex proposed, which opens the plan in the page's plan tab, as the Claude Code panel's new look opens a plan
 * (detailPage; showPlan, the plan rendered in the editor, where a host has no plan tab; openPlan opens its Markdown as
 * it is, for the other pages); and View changes on a turn's change card, which opens the turn's files in the editor's diff of
 * several files, as Codex's page opens its own: titled as that page heads it ("2 files changed +5 -1", diffTitle), each
 * file side by side, the lines it left alone folded, the editor's own buttons switching to one column. The editor puts
 * the count of files after the title itself.
 *
 * A turn's diff (the change card's text, git's unified diff of each file) gives the lines around each change, not the
 * whole files. A file the turn changed is shown as it is on disk against what it was before the turn, which the diff
 * undoes from it; once the file has changed since, so that the diff no longer fits it, both sides are the diff's own
 * lines.
 *
 * And a new chat from a safer suggestion after a request Codex refused, as Codex's page starts one (recoursePage).
 *
 * And the conversation detail mode the page draws its log in: agentTower.chat.codex.conversationDetailMode, as Codex
 * keeps its own in its setting conversationDetailMode, with the same three values and default (detailMode). A Codex
 * page that says it is there ('cxTimelineReady') is sent it ('cxTimelineDetail' { mode }), and sent it again whenever
 * the setting changes (detailPage).
 */
const fs = require('fs');
const path = require('path');
const brand = require('../brand');
const noticeTime = require('../../../src/notice-time');

const PLAN_MAX = 200000;
const SCHEME = 'agent-tower-codex-diff';
const KEPT = 400;

/* Opens `text`, a proposed plan, as an untitled Markdown document in the editor; false when there is nothing to open
   or the editor cannot. */
async function openPlan(vscode, text) {
  const body = typeof text === 'string' ? text.slice(0, PLAN_MAX) : '';
  const ws = vscode && vscode.workspace;
  const w = vscode && vscode.window;
  if (!body.trim() || !ws || !w || typeof ws.openTextDocument !== 'function' || typeof w.showTextDocument !== 'function') return false;
  const doc = await ws.openTextDocument({ language: 'markdown', content: body });
  await w.showTextDocument(doc, { preview: true });
  return true;
}
/* Shows `text`, a plan Codex proposed, rendered in a tab of its own, as Codex's page opens it from its Open (a tab of
   the plan's card drawn as Markdown): the editor's Markdown preview of an untitled document that holds it, or where the
   editor has no preview, that document itself (openPlan). The tab's title is the preview's, not Codex's page's "Codex
   Plan". False when there is nothing to show or the editor cannot. */
async function showPlan(vscode, text) {
  const body = typeof text === 'string' ? text.slice(0, PLAN_MAX) : '';
  const ws = vscode && vscode.workspace;
  const run = vscode && vscode.commands && typeof vscode.commands.executeCommand === 'function' ? vscode.commands.executeCommand.bind(vscode.commands) : null;
  if (!body.trim() || !ws || typeof ws.openTextDocument !== 'function') return false;
  if (run) {
    const doc = await ws.openTextDocument({ language: 'markdown', content: body });
    try { await run('markdown.showPreview', doc.uri); return true; } catch (_) { /* the document itself, below */ }
  }
  return openPlan(vscode, body);
}

/*
 * A unified diff by file: [{ from, to, kind: 'add' | 'delete' | 'update', hunks: [{ oldStart, newStart, lines }] }],
 * `lines` each with its sign (' ', '-' or '+'). Paths are as the diff writes them, without git's a/ and b/.
 */
function parseDiff(text) {
  const out = [];
  let cur = null;
  let hunk = null;
  const strip = (p) => String(p || '').trim().replace(/^[ab]\//, '');
  for (const line of String(text || '').split('\n')) {
    let m;
    if ((m = /^diff --git a\/(.+) b\/(.+)$/.exec(line))) { cur = { from: m[1], to: m[2], kind: 'update', hunks: [] }; out.push(cur); hunk = null; continue; }
    if (!cur) continue;
    if (/^new file mode/.test(line)) { cur.kind = 'add'; continue; }
    if (/^deleted file mode/.test(line)) { cur.kind = 'delete'; continue; }
    if ((m = /^rename from (.+)$/.exec(line))) { cur.from = m[1]; continue; }
    if ((m = /^rename to (.+)$/.exec(line))) { cur.to = m[1]; continue; }
    if (!hunk && (m = /^--- (.+)$/.exec(line))) { if (m[1].trim() !== '/dev/null') cur.from = strip(m[1]); continue; }
    if (!hunk && (m = /^\+\+\+ (.+)$/.exec(line))) { if (m[1].trim() !== '/dev/null') cur.to = strip(m[1]); continue; }
    if ((m = /^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/.exec(line))) { hunk = { oldStart: Number(m[1]), newStart: Number(m[2]), lines: [] }; cur.hunks.push(hunk); continue; }
    if (hunk && /^[ +-]/.test(line)) hunk.lines.push(line);
    else if (hunk && line === '') hunk.lines.push(' ');
  }
  return out;
}

/* The words Codex's page heads a turn's diff with: "1 file changed" or "N files changed", then the lines added and
   removed in all when there are any ("+5 -1"), counted from the turn's diff, the one its change card counts. */
function diffTitle(diff) {
  const files = parseDiff(diff);
  let added = 0;
  let removed = 0;
  for (const f of files) for (const h of f.hunks) for (const l of h.lines) { if (l[0] === '+') added += 1; else if (l[0] === '-') removed += 1; }
  return `${files.length} file${files.length === 1 ? '' : 's'} changed${added || removed ? ` +${added} -${removed}` : ''}`;
}

/* The file before the turn, from `after` (its lines now) and the turn's hunks, or null when the hunks do not fit it. */
function undo(after, hunks) {
  const before = [];
  let at = 0;
  for (const h of hunks) {
    const start = Math.max(0, h.newStart - (h.newStart > 0 ? 1 : 0));
    if (start < at || start > after.length) return null;
    before.push(...after.slice(at, start));
    at = start;
    for (const l of h.lines) {
      const sign = l[0];
      const t = l.slice(1);
      if (sign === '-') { before.push(t); continue; }
      if (after[at] !== t) return null;
      if (sign === ' ') before.push(t);
      at += 1;
    }
  }
  before.push(...after.slice(at));
  return before;
}
/* Both sides from the hunks alone: the lines kept and removed, and the lines kept and added. */
function sides(hunks) {
  const before = [];
  const after = [];
  hunks.forEach((h, i) => {
    if (i) { before.push('\u22ef'); after.push('\u22ef'); }
    for (const l of h.lines) {
      if (l[0] !== '+') before.push(l.slice(1));
      if (l[0] !== '-') after.push(l.slice(1));
    }
  });
  return { before: before.join('\n'), after: after.join('\n') };
}

/*
 * What the diff of several files is given for a turn's `diff` in folder `cwd`: [{ label, before, after }], `label` the
 * file's path, `before` the text of its left side, and `after` the text of its right side, or null where the right side
 * is the file on disk; `undefined` for the side a file the turn added or deleted does not have. `read(file)` gives a
 * file's text, or null for none.
 */
function changesOf(diff, cwd, read) {
  return parseDiff(diff).map((f) => {
    const file = path.resolve(cwd || '/', f.kind === 'delete' ? f.from : f.to);
    if (f.kind === 'add') return { label: file, before: undefined, after: null, exists: read(file) != null, hunks: f.hunks };
    const now = f.kind === 'delete' ? null : read(file);
    if (f.kind === 'delete') return { label: file, before: sides(f.hunks).before, after: undefined };
    const lines = now == null ? null : now.split('\n');
    const was = lines ? undo(lines, f.hunks) : null;
    if (was) return { label: file, before: was.join('\n'), after: null };
    const s = sides(f.hunks);
    return { label: file, before: s.before, after: s.after };
  }).map((c) => (c.after === null && c.exists === false ? { label: c.label, before: undefined, after: sides(c.hunks).after } : { label: c.label, before: c.before, after: c.after }));
}

/* The texts the diff's sides are read from, by the query of their address, which also has the file's own path so that
   the diff names each file as itself; the latest KEPT are kept. */
const texts = new Map();
let provider = null;
let seq = 0;
function sideUri(vscode, label, text) {
  const id = String(++seq);
  texts.set(id, text);
  while (texts.size > KEPT) texts.delete(texts.keys().next().value);
  return vscode.Uri.from({ scheme: SCHEME, path: String(label), query: id });
}

/* Opens a turn's change card's files in the diff of several files, titled by diffTitle; false when there is nothing to
   show or the editor cannot. `subscriptions`, when given, takes the provider of the diff's sides. */
async function openChanges(vscode, { diff, cwd, subscriptions } = {}) {
  const ws = vscode && vscode.workspace;
  if (!ws || !vscode.commands || typeof vscode.commands.executeCommand !== 'function' || !vscode.Uri) return false;
  const read = (file) => { try { return fs.readFileSync(file, 'utf8'); } catch (_) { return null; } };
  const list = changesOf(diff, cwd, read);
  if (!list.length) return false;
  if (!provider && typeof ws.registerTextDocumentContentProvider === 'function') {
    provider = ws.registerTextDocumentContentProvider(SCHEME, { provideTextDocumentContent: (uri) => texts.get(uri.query) || '' });
    if (Array.isArray(subscriptions)) subscriptions.push(provider);
  }
  const resources = list.map((c) => {
    const file = vscode.Uri.file(c.label);
    const left = c.before === undefined ? undefined : sideUri(vscode, c.label, c.before);
    const right = c.after === undefined ? undefined : c.after === null ? file : sideUri(vscode, c.label, c.after);
    return [file, left, right];
  });
  await vscode.commands.executeCommand('vscode.changes', diffTitle(diff), resources);
  return true;
}

/* The conversation detail mode, under agentTower.chat: STEPS_PROSE (the everyday one), STEPS_COMMANDS (the default)
   or STEPS_EXECUTION, which Codex's page draws as STEPS_COMMANDS; any other value is the default. */
const DETAIL = 'codex.conversationDetailMode';
const DETAIL_MODES = Object.freeze(['STEPS_PROSE', 'STEPS_COMMANDS', 'STEPS_EXECUTION']);
function detailMode(vscode) {
  let v;
  try { v = vscode.workspace.getConfiguration(brand.prefix).get(DETAIL); } catch (_) { v = undefined; }
  return DETAIL_MODES.includes(v) ? v : 'STEPS_COMMANDS';
}

/* How a turn the busy server failed is started again when its Retry is clicked, as Codex's page starts it: a turn with
   nothing typed, that says what started it. */
const CAPACITY_RETRY = 'capacity_retry_manual';
/* Sign In to Claude Code or Codex (src/host/sign-in.js), which Sign in under a turn Codex refused for want of a sign-in runs. */
const SIGN_IN = 'agentTower.chat.signIn';

/* The name of a plan's tab when the plan's first line is no title of one #, as a Claude Code page's tab is named
   Claude’s Plan (src/host/plan-preview.js titleOf). */
const PLAN_UNTITLED = 'Codex’s Plan';

/* What a turn a safer suggestion started says started it (TurnStartParams.turnTrigger), as Codex's page sends it; the
   words Codex's page says when the new chat cannot go on; and how long the new chat has to open before that. */
const RECOURSE_TRIGGER = 'safety_recourse_follow_up';
const RECOURSE_FAILED = 'Couldn’t continue in a new chat';
const RECOURSE_OPEN_MS = 15000;

/*
 * The host's side of a choice among Codex's safer suggestions after a refused request ('cxRecourse' { turnId, prompt },
 * chat/media/codex-timeline.js), as Codex's page goes on from one: a new chat with the conversation's history from
 * before the turn Codex refused (a fork of it from before that turn), opened, and sent the suggestion's prompt once it
 * is open, its turn saying a suggestion started it. A later choice among the same turn's suggestions goes on in that
 * chat, as Codex's page keeps the chat its first choice made. A failure is told in Codex's page's words, and the new
 * chat is opened all the same when there is one. The page is told once it is over ('cxRecourseDone' { turnId }); one
 * choice goes at a time.
 *
 * `recourse` is what the window does for it: fork(turnId) makes the copy ({ id, cwd }), made(copy) notes it, open(id)
 * brings its tab to the front, ready(id) says whether it is open to send to and onChange(fn) when that may have changed
 * (a disposable), send(id, text, extra) sends the message and resolves as the window's sending does ({ taken } or
 * { taken: false, reason, unsure }). Returns follow(turnId, prompt).
 */
function recourseFollow({ vscode, post = () => {}, recourse, log = () => {}, openMs = RECOURSE_OPEN_MS } = {}) {
  const made = new Map();
  let busy = false;
  const whenReady = (id) => new Promise((resolve) => {
    if (recourse.ready(id)) { resolve(true); return; }
    let sub = null;
    let timer = null;
    const end = (ok) => {
      if (timer) clearTimeout(timer);
      if (sub) { try { sub.dispose(); } catch (_) { /* gone */ } }
      timer = null;
      sub = null;
      resolve(ok);
    };
    try { sub = recourse.onChange(() => { if (recourse.ready(id)) end(true); }); } catch (_) { sub = null; }
    timer = setTimeout(() => end(!!recourse.ready(id)), openMs);
  });
  const done = (turnId) => { try { post({ type: 'cxRecourseDone', turnId }); } catch (_) { /* the page is gone */ } };
  return async function follow(turnId, prompt) {
    const turn = String(turnId || '');
    const text = typeof prompt === 'string' ? prompt : '';
    if (busy) return;
    if (!turn || !text.trim()) { done(turn); return; }
    busy = true;
    let id = made.get(turn) || '';
    try {
      if (!id) {
        const f = await recourse.fork(turn);
        if (!f || !f.id) throw new Error('Codex did not return the new conversation.');
        id = String(f.id);
        made.set(turn, id);
        try { recourse.made(f); } catch (_) { /* noted or not, it opens */ }
      }
      await recourse.open(id);
      if (!(await whenReady(id))) throw new Error('the new conversation did not open in time');
      const r = await recourse.send(id, text, { turnTrigger: RECOURSE_TRIGGER });
      if (r && r.taken === false && !r.unsure) throw new Error(r.reason || 'the new conversation did not take the message');
    } catch (e) {
      log(`a safer suggestion of turn ${turn} did not go on in a new chat${id ? ` (${id})` : ''}: ${(e && e.message) || e}`);
      if (id) { try { await recourse.open(id); } catch (_) { /* told below */ } }
      try { Promise.resolve(noticeTime.error(vscode, RECOURSE_FAILED)).catch(() => {}); } catch (_) { /* no window */ }
    } finally {
      busy = false;
      done(turn);
    }
  };
}

/*
 * A Codex page's part (`part`, the page's codex-composer part, as src/host/codex-cmds.js takes it): its onMessage and
 * dispose then take this part's messages first and let it go with the page: the page there ('cxTimelineReady'), and a
 * plan to show ('cxShowPlan' { text, beside }). `post(msg)` sends to the page. The part is returned.
 * `conversation` is the page's conversation, which Retry under a turn the busy server failed ('cxRetryCapacity')
 * starts again through its resumeTurn({ turnTrigger }), when it has that.
 *
 * `planTab()` gives the page's plan tab (src/host/plan-preview.js, ChatPanel planTab), where the plan opens as the
 * Claude Code panel's new look opens a plan: from its row, brought to the front with the focus; with Implement this
 * plan? (`beside`), beside the conversation, the focus left there. Its view(text, { focus, untitled }) takes the plan's
 * words only, with no comments. A host without one opens a plan from its row rendered in the editor (showPlan), and
 * nothing by itself.
 */
function detailPage(part, { vscode, post = () => {}, conversation = null, planTab = null } = {}) {
  if (!part || !vscode || !vscode.workspace) return part;
  const tell = () => { try { post({ type: 'cxTimelineDetail', mode: detailMode(vscode) }); } catch (_) { /* the page is gone */ } };
  let sub = null;
  try {
    sub = vscode.workspace.onDidChangeConfiguration((e) => { if (e && typeof e.affectsConfiguration === 'function' && e.affectsConfiguration(`${brand.prefix}.${DETAIL}`)) tell(); });
  } catch (_) { sub = null; }
  const inner = { onMessage: part.onMessage, dispose: part.dispose };
  const openPlanTab = (text, beside) => {
    const body = typeof text === 'string' ? text.slice(0, PLAN_MAX) : '';
    if (!body.trim()) return;
    let tab = null;
    try { tab = typeof planTab === 'function' ? planTab() : null; } catch (_) { tab = null; }
    if (tab && typeof tab.view === 'function') {
      try { tab.view(body, { focus: !beside, untitled: PLAN_UNTITLED }); } catch (_) { /* the page is gone */ }
      return;
    }
    if (!beside) showPlan(vscode, body).catch(() => {});
  };
  part.onMessage = (msg) => {
    if (msg && msg.type === 'cxTimelineReady') { tell(); return true; }
    if (msg && msg.type === 'cxRetryCapacity') {
      if (conversation && typeof conversation.resumeTurn === 'function') {
        Promise.resolve().then(() => conversation.resumeTurn({ turnTrigger: CAPACITY_RETRY })).catch(() => { /* the turn says why it did not start */ });
      }
      return true;
    }
    if (msg && msg.type === 'cxShowPlan') { openPlanTab(msg.text, msg.beside === true); return true; }
    /* Sign in under a turn Codex refused for want of a sign-in: the sign-in Codex's Account & usage offers. */
    if (msg && msg.type === 'cxSignIn') {
      if (vscode.commands && typeof vscode.commands.executeCommand === 'function') {
        Promise.resolve(vscode.commands.executeCommand(SIGN_IN, 'codex')).catch(() => { /* the sign-in says why */ });
      }
      return true;
    }
    return typeof inner.onMessage === 'function' ? inner.onMessage.call(part, msg) : false;
  };
  part.dispose = () => {
    if (sub) { try { sub.dispose(); } catch (_) { /* gone */ } sub = null; }
    if (typeof inner.dispose === 'function') inner.dispose.call(part);
  };
  return part;
}

/*
 * A Codex page's part (`part`, as detailPage takes it): its onMessage then takes a choice among Codex's safer
 * suggestions after a refused request ('cxRecourse' { turnId, prompt }), which goes on in a new chat through
 * `recourse` (recourseFollow), and lets every other message go on. The part is returned.
 */
function recoursePage(part, { vscode, post = () => {}, recourse = null, log = () => {} } = {}) {
  if (!part || !vscode || !vscode.window || !recourse) return part;
  const follow = recourseFollow({ vscode, post, recourse, log });
  const inner = part.onMessage;
  part.onMessage = (msg) => {
    if (msg && msg.type === 'cxRecourse') { follow(msg.turnId, msg.prompt).catch(() => { /* told by follow */ }); return true; }
    return typeof inner === 'function' ? inner.call(part, msg) : false;
  };
  return part;
}

module.exports = { openPlan, showPlan, PLAN_MAX, PLAN_UNTITLED, parseDiff, diffTitle, undo, changesOf, openChanges, SCHEME, DETAIL, DETAIL_MODES, detailMode, detailPage, CAPACITY_RETRY,
  recourseFollow, recoursePage, RECOURSE_TRIGGER, RECOURSE_FAILED };
