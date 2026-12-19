// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What Codex reports in a conversation that the chat page has no event of its own for, given as `other` events:
 *
 *   { type: 'other', kind, title, text?, detail?, id?, status?: 'running' | 'done' | 'failed', at }
 *
 * `kind` is Codex's own name for it, the item type or the notification's method; `title` is the one line the page
 * shows, `text` and `detail` what opening the row shows. A later event with the same id takes the place of the earlier
 * one, so something that runs and then ends stays one row.
 *
 * The mapper (src/engines/codex/mapper.js) hands each item and turn-level notification it has no handling of its own
 * for to a tracker made here, one per conversation or replay. An item type nobody here knows becomes a row naming the
 * type with the text it carries, so nothing Codex puts in a conversation goes without a trace; deltas, progress and
 * Codex's bookkeeping give nothing, and what repeats every turn (the same warning, hooks that only add context) is
 * shown once or not at all.
 *
 * The same file holds the choices a Codex approval offers (commandChoicesOf) and the words of its card
 * (permissionWords), and, as a part of the engine (src/engines/codex/features.js), keeps what an app-server warns about
 * itself rather than about a conversation, such as its configuration or a deprecated call, for Show Status.
 */

const TITLE_MAX = 160;
const TEXT_MAX = 200000;
const DETAIL_MAX = 20000;
const STATUS_WARNINGS = 8;

const lineOf = (s) => String(s == null ? '' : s).split('\n').map((l) => l.trim()).find(Boolean) || '';
const short = (s, n = TITLE_MAX) => { const t = lineOf(s); return t.length > n ? `${t.slice(0, n)}…` : t; };
const clip = (s, n = TEXT_MAX) => { const t = String(s == null ? '' : s); return t.length > n ? `${t.slice(0, n)}…` : t; };

/* 'worktreeInit' and 'model/rerouted' read as 'Worktree init' and 'Model rerouted'. */
function words(name) {
  const w = String(name || '').split('/').join(' ').replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/[_-]+/g, ' ').trim().toLowerCase();
  return w ? w[0].toUpperCase() + w.slice(1) : 'Codex';
}

/* What opening a row shows of Codex's own object: the object while it is small, else its start as text. */
function detailOf(v) {
  if (v == null) return undefined;
  let s;
  try { s = JSON.stringify(v); } catch (_) { return undefined; }
  if (s === undefined) return undefined;
  return s.length > DETAIL_MAX ? `${s.slice(0, DETAIL_MAX)}…` : v;
}

function other(kind, title, at, more = {}) {
  const ev = { type: 'other', kind: String(kind), title: short(title) || words(kind), at: at || 0 };
  for (const [k, v] of Object.entries(more)) if (v !== undefined && v !== null && v !== '') ev[k] = v;
  return ev;
}

/* The text an item carries, for an item type the mapper does not know. */
const TEXT_FIELDS = ['text', 'message', 'summary', 'review', 'title', 'query', 'prompt', 'description', 'path', 'name'];
function textOf(item) {
  for (const k of TEXT_FIELDS) {
    const v = item[k];
    if (typeof v === 'string' && v.trim()) return v;
    if (Array.isArray(v) && v.length && v.every((x) => typeof x === 'string')) return v.join('\n');
  }
  return '';
}

/* The questions of an agent message, as the model asked them with request_user_input_async: [{ title, options }], []
   for a message without any. */
function questionsOf(item) {
  const qs = item && Array.isArray(item.questions) ? item.questions : [];
  return qs.filter((q) => q && typeof q.title === 'string' && q.title.trim())
    .map((q) => ({ title: q.title, options: Array.isArray(q.options) ? q.options.filter((o) => o != null && String(o).trim()).map(String) : [] }));
}
/* A question's own-answer box sits in the form as a string property named after the question with this suffix, the
   way the page draws a choice's box of the user's own (chat/src/ui/view-model.js formFields). Its description is the
   box's placeholder, Codex's panel's words for an answer of the user's own. */
const OWN_ANSWER = '_custom';
const OWN_ANSWER_WORDS = 'No, and tell Codex what to do differently';

/* The form of request_user_input's questions, as item/tool/requestUserInput gives them ([{ id, header, question,
   options, isOther }]): { questions (those with an id), schema, message (the questions, a line each), own (a Map of a
   question's id to its own-answer box) }. A question's options, each with its description, as Codex's panel lists them;
   with isOther (Codex sets it by default) a box for an answer of the user's own as well, as that panel draws one under
   the options. No question is required: Codex's panel lets each one be skipped and sends the answers of the others. */
function userInputFormOf(list) {
  const questions = (Array.isArray(list) ? list : []).filter((q) => q && q.id);
  const properties = {};
  for (const q of questions) {
    const options = Array.isArray(q.options) ? q.options.filter((o) => o && o.label) : [];
    const title = q.header || q.question;
    properties[q.id] = options.length
      ? { type: 'string', title, description: q.question, oneOf: options.map((o) => ({ const: String(o.label), title: String(o.label),
        ...(typeof o.description === 'string' && o.description.trim() ? { description: o.description } : {}) })) }
      : { type: 'string', title, description: q.question };
  }
  const own = new Map();
  for (const q of questions) {
    const box = `${q.id}${OWN_ANSWER}`;
    if (!q.isOther || !properties[q.id].oneOf || properties[box]) continue;
    properties[box] = { type: 'string', title: properties[q.id].title, description: OWN_ANSWER_WORDS };
    own.set(q.id, box);
  }
  const schema = { type: 'object', properties };
  const message = questions.map((q) => q.question).filter(Boolean).join('\n');
  return { questions, schema, message, own };
}

/* Questions as Codex lists them in the text it gives their message: each title with its options under it. */
const listingOf = (qs) => qs.map((q) => [q.title, ...q.options.map((o) => `- ${o}`)].join('\n')).join('\n\n');
/* Whether an agent message's text is only Codex's listing of its questions, which their row shows. */
const textListsQuestions = (item) => { const qs = questionsOf(item); return qs.length > 0 && String((item && item.text) || '').trim() === listingOf(qs).trim(); };

const FAILED = new Set(['failed', 'declined', 'errored', 'error', 'denied', 'cancelled', 'aborted', 'timedOut']);
const itemStatus = (item, phase) => (phase === 'started' ? 'running' : FAILED.has(String(item.status || '')) ? 'failed' : 'done');

function unknownItem(item, phase, at) {
  const kind = String(item.type || 'item');
  const text = textOf(item);
  return other(kind, text ? `${words(kind)}: ${lineOf(text)}` : words(kind), at,
    { id: `${kind}:${item.id}`, status: itemStatus(item, phase), text: text ? clip(text) : undefined, detail: detailOf(item) });
}

/* A function call's output that is not part of another item: Codex's own page reads a message out of it, as input
   that came from an automation rather than from the user. update_plan's output repeats the plan the page shows. */
const QUIET_OUTPUTS = new Set(['update_plan']);
function outputText(output) {
  if (typeof output === 'string') {
    try { const o = JSON.parse(output); if (o && typeof o.message === 'string') return o.message; } catch (_) { /* plain text */ }
    return output;
  }
  return (Array.isArray(output) ? output : []).map((c) => (c && typeof c.text === 'string' ? c.text : c && c.type ? `[${c.type}]` : '')).filter(Boolean).join('\n');
}

/* Codex's reasoning has a summary, which its page shows, and the model's own text, which only some models give. With
   both, the summary is the reasoning and the text a row of its own. */
const partsOf = (v) => (Array.isArray(v) ? v.filter((p) => typeof p === 'string' && p).join('\n\n') : '');
const rawReasoningOf = (item) => (item && partsOf(item.summary) ? partsOf(item.content) : '');
const rawReasoningEvent = (item, at) => {
  const text = rawReasoningOf(item);
  return text ? other('reasoning', 'Raw reasoning', at, { id: `reasoning:${item.id}`, status: 'done', text: clip(text) }) : null;
};

/* The files a git diff touches, each as { path, kind: 'add' | 'delete' | 'update', added, removed }: the shape a
   replay gives from the turn's file changes (src/engines/codex/items.js turnChangesOf). */
function diffFiles(diff) {
  const files = [];
  let cur = null;
  let inHunk = false;
  for (const line of String(diff || '').split('\n')) {
    const head = /^diff --git a\/(.+?) b\/(.+)$/.exec(line);
    if (head) { cur = { path: head[2], kind: 'update', added: 0, removed: 0 }; files.push(cur); inHunk = false; continue; }
    if (!cur) continue;
    if (line.startsWith('@@')) { inHunk = true; continue; }
    if (!inHunk) {
      if (line.startsWith('new file mode')) cur.kind = 'add';
      else if (line.startsWith('deleted file mode')) cur.kind = 'delete';
      continue;
    }
    if (line.startsWith('+')) cur.added++;
    else if (line.startsWith('-')) cur.removed++;
  }
  return files;
}

const { diffTitleOf: diffTitle } = require('./items');
const approvals = require('./approvals');

const HOOK_STATUS = { completed: 'done', stopped: 'done', failed: 'failed', blocked: 'failed', running: 'running' };
/* Output a hook gives on every turn: context it adds for the model, and a Stop hook's feedback, which Codex also
   gives as a hookPrompt item the page shows already. A run that blocked keeps its feedback: that is why it blocked,
   and the command it stopped has no item of its own. */
const QUIET_HOOK_ENTRIES = new Set(['context', 'feedback']);
/* A hook's event as Codex's own page names it: preToolUse reads as PreToolUse. */
const hookEventName = (name) => { const s = String(name || '').trim(); return s ? s[0].toUpperCase() + s.slice(1) : 'Hook'; };
/* A hook run as a turn's hookRuns lists it (createTracker's hookRuns). */
function hookRunOf(run) {
  const entries = (Array.isArray(run.entries) ? run.entries : []).filter((e) => e && typeof e.kind === 'string')
    .map((e) => ({ kind: e.kind, text: clip(String(e.text == null ? '' : e.text), DETAIL_MAX) }));
  return { id: String(run.id || ''), eventName: String(run.eventName || ''), source: String(run.source || 'unknown'), status: String(run.status || ''),
    statusMessage: typeof run.statusMessage === 'string' && run.statusMessage.trim() ? run.statusMessage.trim() : null, entries,
    durationMs: Number.isFinite(Number(run.durationMs)) && run.durationMs !== null ? Number(run.durationMs) : null };
}
/* The most hook runs a turn keeps for its end. */
const HOOK_RUNS_KEPT = 200;
/* The most reviews, memory citations and skills a turn keeps for its end. */
const FIGURES_KEPT = 200;

/* The command a review's row in Codex's panel's Auto-review stats names: a command or a program's call as it is, the
   address of a network access; null for another action, which those stats leave out. */
function statsCommandOf(action) {
  const a = action && typeof action === 'object' ? action : {};
  if (a.type === 'command') return typeof a.command === 'string' ? a.command : null;
  if (a.type === 'execve') return [a.program, ...(Array.isArray(a.argv) ? a.argv : [])].filter((x) => x != null).join(' ');
  if (a.type === 'networkAccess') return typeof a.target === 'string' && a.target ? a.target : null;
  return null;
}
/* A skill's folder and name from a path Codex reads or a message names: the folder of its SKILL.md. */
function skillOf(p) {
  const where = String(p || '').replace(/[\\/]+$/, '');
  if (!where) return null;
  const root = /[\\/]SKILL\.md$/.test(where) ? where.replace(/[\\/]SKILL\.md$/, '') : where;
  const name = root.split(/[\\/]/).pop();
  return root && name ? { name, path: root } : null;
}

/*
 * Turn-level notifications that show nothing: deltas and progress, and what other parts of the engine already handle
 * (goals, settings, status, a command's input, and what a command prints, conversation.js). Any other notification that
 * names a turn and that the mapper does not handle becomes a row with its method.
 */
const QUIET_NOTICES = new Set([
  'item/plan/delta', 'item/commandExecution/terminalInteraction', 'item/fileChange/outputDelta',
  'item/fileChange/patchUpdated', 'item/mcpToolCall/progress', 'thread/sample/textDelta', 'turn/moderationMetadata',
  'thread/goal/updated', 'thread/goal/cleared', 'thread/status/changed', 'thread/settings/updated', 'thread/queue/changed',
  'thread/readState/changed', 'serverRequest/resolved', 'hook/started',
]);

/*
 * The tracker for one conversation's events or one replay. item(item, phase, at) answers for an item type the mapper
 * has no handling of, notice(method, p, at) for a notification; each returns the events to give, [] for none, or null
 * when the call is not one it handles. hookRuns(turnId) gives the hook runs that finished in a turn, for its end:
 * [{ id, eventName, source, status, statusMessage, entries: [{ kind, text }], durationMs }], Codex's own names for the
 * event, source, status and output kinds (status 'completed', 'blocked', 'failed' or 'stopped'; kind 'warning', 'stop',
 * 'feedback', 'context' or 'error'), statusMessage null when the hook gives none.
 *
 * noteItem(item, turnId) hears each item a turn completed, and figures(turnId) gives, for its end, what Codex's panel
 * lists beside the reply: `autoReviewStats`, the turn's reviewed commands as that panel counts them ({ acceptedCount,
 * rejectedCount, totalDurationMs, commands: [{ command, decision: 'accepted' | 'rejected', durationMs, rationale }] },
 * each review with its start and end and a command it can name); `memoryCitations`, the memories its replies cited
 * ([{ path, lineStart, lineEnd, note }]); `skills`, the skills it used, picked in a message or read by a command
 * ([{ name, path }], by folder). Each is left out when the turn has none.
 */
function createTracker() {
  let review = null;
  const exited = new Set();
  const warned = new Set();
  const diffs = new Map();
  /* Turn id -> its finished hook runs, by run id and start, in the order they finished. */
  const hookRunsByTurn = new Map();
  /* Turn id -> { reviews (by review id), citations (by place), skills (by folder) }. */
  const figuresByTurn = new Map();
  const figuresOf = (turnId) => {
    const key = String(turnId || '');
    if (!figuresByTurn.has(key)) figuresByTurn.set(key, { reviews: new Map(), citations: new Map(), skills: new Map() });
    return figuresByTurn.get(key);
  };
  const keepIn = (map, key, value) => { if (map.has(key) || map.size < FIGURES_KEPT) map.set(key, value); };
  function noteReview(turnId, p) {
    if (!p || !p.reviewId) return;
    const r = p.review && typeof p.review === 'object' ? p.review : {};
    keepIn(figuresOf(turnId).reviews, String(p.reviewId), { status: String(r.status || ''), rationale: typeof r.rationale === 'string' ? r.rationale : null,
      startedAtMs: Number.isFinite(Number(p.startedAtMs)) && p.startedAtMs !== null ? Number(p.startedAtMs) : null,
      completedAtMs: Number.isFinite(Number(p.completedAtMs)) && p.completedAtMs !== null ? Number(p.completedAtMs) : null, command: statsCommandOf(p.action) });
  }
  function noteItem(it, turnId) {
    if (!it || typeof it !== 'object') return;
    const f = figuresOf(turnId);
    if (it.type === 'agentMessage' && it.memoryCitation && Array.isArray(it.memoryCitation.entries)) {
      for (const e of it.memoryCitation.entries) {
        if (!e || typeof e.path !== 'string' || !e.path) continue;
        const c = { path: e.path, lineStart: Number(e.lineStart) || 0, lineEnd: Number(e.lineEnd) || 0, note: String(e.note == null ? '' : e.note) };
        keepIn(f.citations, `${c.path}:${c.lineStart}-${c.lineEnd}:${c.note}`, c);
      }
    } else if (it.type === 'userMessage') {
      for (const c of Array.isArray(it.content) ? it.content : []) {
        const sk = c && c.type === 'skill' ? skillOf(c.path) : null;
        if (sk) keepIn(f.skills, sk.path, sk);
      }
    } else if (it.type === 'commandExecution') {
      for (const a of Array.isArray(it.commandActions) ? it.commandActions : []) {
        const sk = a && a.type === 'read' && /(^|[\\/])SKILL\.md$/.test(String(a.path || '')) ? skillOf(a.path) : null;
        if (sk) keepIn(f.skills, sk.path, sk);
      }
    }
  }
  /* What turn `turnId` gives its end beside the reply, which is then forgotten. */
  function figures(turnId) {
    const key = String(turnId || '');
    const f = figuresByTurn.get(key);
    figuresByTurn.delete(key);
    if (!f) return {};
    const out = {};
    const commands = [];
    let accepted = 0;
    let rejected = 0;
    let total = 0;
    for (const r of f.reviews.values()) {
      if (r.command == null || r.startedAtMs == null || r.completedAtMs == null) continue;
      if (r.status !== 'approved' && r.status !== 'denied') continue;
      const durationMs = Math.max(0, r.completedAtMs - r.startedAtMs);
      if (r.status === 'approved') accepted++; else rejected++;
      total += durationMs;
      commands.push({ command: r.command, decision: r.status === 'approved' ? 'accepted' : 'rejected', durationMs, rationale: r.rationale });
    }
    if (commands.length) out.autoReviewStats = { acceptedCount: accepted, rejectedCount: rejected, totalDurationMs: total, commands };
    if (f.citations.size) out.memoryCitations = [...f.citations.values()];
    if (f.skills.size) out.skills = [...f.skills.values()].sort((x, y) => (x.path < y.path ? -1 : x.path > y.path ? 1 : 0));
    return out;
  }
  function noteHookRun(turnId, run) {
    if (!run || typeof run !== 'object') return;
    let runs = hookRunsByTurn.get(turnId);
    if (!runs) { runs = new Map(); hookRunsByTurn.set(turnId, runs); }
    const key = `${run.id || ''}:${run.startedAt || ''}`;
    if (!runs.has(key) && runs.size >= HOOK_RUNS_KEPT) return;
    runs.set(key, hookRunOf(run));
  }
  /* The hook runs that finished in turn `turnId`, which a turn's end lists: those are then forgotten. */
  function hookRuns(turnId) {
    const key = String(turnId || '');
    const runs = [...((hookRunsByTurn.get(key) || new Map()).values()), ...(key ? (hookRunsByTurn.get('') || new Map()).values() : [])];
    hookRunsByTurn.delete(key);
    hookRunsByTurn.delete('');
    return runs;
  }

  /* A review's one row, its text the prompt Codex wrote for it. */
  const reviewRow = (kind, r, at, status) => other(kind, r.hint ? `Code review: ${r.hint}` : 'Code review', at,
    { id: r.id, status, text: r.prompt ? clip(r.prompt) : undefined });

  /* `more.prompt` is the review's prompt when a replay knows it before the review's start. */
  function item(it, phase, at, more = {}) {
    if (!it || typeof it !== 'object' || !it.id) return [];
    switch (it.type) {
      case 'plan':
        return [other('plan', 'Proposed plan', at, { id: `plan:${it.id}`, status: phase === 'started' ? 'running' : 'done', text: it.text ? clip(it.text) : undefined })];
      /* A review's start and end are items of their own, with different ids, in different turns: Codex runs the review
         as a turn inside the one that asked for it. The review's findings come again as the reply. */
      case 'enteredReviewMode': {
        const id = `review:${it.id}`;
        if (review && review.id === id) return [];
        review = { id, hint: lineOf(it.review), prompt: more && typeof more.prompt === 'string' ? more.prompt.trim() : '' };
        return [reviewRow('enteredReviewMode', review, at, 'running')];
      }
      case 'exitedReviewMode': {
        if (exited.has(String(it.id))) return [];
        exited.add(String(it.id));
        const r = review || { id: `review:${it.id}`, hint: '', prompt: '' };
        review = null;
        return [reviewRow('exitedReviewMode', r, at, 'done')];
      }
      case 'functionCallOutput': {
        const name = [it.namespace, it.name].filter(Boolean).join('_') || 'tool';
        if (QUIET_OUTPUTS.has(name) || phase === 'started') return [];
        const text = outputText(it.output);
        return [other('functionCallOutput', text ? `${name}: ${lineOf(text)}` : `${name} output`, at,
          { id: `functionCallOutput:${it.id}`, status: 'done', text: text ? clip(text) : undefined })];
      }
      default:
        return [unknownItem(it, phase, at)];
    }
  }

  /* The prompt Codex wrote for the review under way, which comes live as the user's message of the review's own turn,
     after the review's start: that row again, with the prompt as its text. Codex's own page shows the prompt as the
     user's message of the review. */
  function reviewPrompt(text, at) {
    const t = String(text || '').trim();
    if (!review || review.prompt || !t) return [];
    review.prompt = t;
    return [reviewRow('enteredReviewMode', review, at, 'running')];
  }

  /* An agent message's questions for the user, answered by writing the next message: `detail.questions` holds each
     one as { id, title, options }, `id` being its place (q0, q1…, as the page keys its answers) since Codex gives none,
     and `options` [] for one answered in words alone; `detail.itemId` is the message's, which their answers name
     (async-answers.js). */
  function questions(it, at) {
    const qs = questionsOf(it);
    if (!qs.length) return [];
    const text = listingOf(qs);
    return [other('agentMessage', qs.length === 1 ? `Codex asks: ${qs[0].title}` : `Codex asks ${qs.length} questions`, at,
      { id: `questions:${it.id}`, status: 'done', text, detail: { itemId: String(it.id), questions: qs.map((q, i) => ({ id: `q${i}`, title: q.title, options: q.options })) } })];
  }

  function onceFor(key, ev) {
    if (warned.has(key)) return [];
    warned.add(key);
    return [ev];
  }

  function notice(method, p, at) {
    const turnId = String(p.turnId || '');
    switch (method) {
      case 'turn/diff/updated': {
        const diff = String(p.diff || '');
        const before = diffs.get(turnId);
        if (before === diff || (before === undefined && !diff.trim())) return [];
        diffs.set(turnId, diff);
        const files = diffFiles(diff);
        return [other(method, diffTitle(files), at, { id: `diff:${turnId}`, turnId, status: 'done', text: clip(diff), detail: { files } })];
      }
      /* A run that blocked, failed or stopped the turn is a row, and so is one with output for the user (a warning, an
         error); every run that finished is kept for the turn's end. */
      case 'hook/completed': {
        const run = p.run || {};
        if (run.status !== 'running') noteHookRun(turnId, run);
        const blocked = run.status === 'blocked';
        /* A message blocked by a UserPromptSubmit hook: Codex keeps no item of it, and the page shows it as sent. The
           message gets the row a Claude Code conversation gives such a message (kind 'promptBlocked',
           src/engines/claude/mapper.js promptBlockedOf), with the run's feedback as its reason, as Codex's own page
           marks the message "Hook blocked this message" with it. */
        if (blocked && run.eventName === 'userPromptSubmit') {
          const said = (Array.isArray(run.entries) ? run.entries : []).filter((e) => e && e.kind === 'feedback' && e.text).map((e) => e.text);
          const reason = lineOf(said[said.length - 1] || run.statusMessage || '');
          return [other('promptBlocked', reason ? `A UserPromptSubmit hook blocked this message: ${short(reason)}` : 'A UserPromptSubmit hook blocked this message.', at,
            { id: `hook:${run.id || turnId}`, status: 'failed', detail: detailOf({ reason, sourcePath: run.sourcePath }) })];
        }
        const entries = (Array.isArray(run.entries) ? run.entries : []).filter((e) => e && e.text && (blocked || !QUIET_HOOK_ENTRIES.has(e.kind)));
        const status = HOOK_STATUS[run.status] || 'done';
        if (!entries.length && run.status !== 'failed' && run.status !== 'blocked' && run.status !== 'stopped') return [];
        const what = `${hookEventName(run.eventName)} hook`;
        const word = run.status === 'completed' ? '' : ` ${run.status}`;
        const said = run.statusMessage || (entries[0] && entries[0].text) || '';
        const summary = hookRunOf(run);
        return [other(method, `${what}${word}${said ? `: ${lineOf(said)}` : ''}`, at, { id: `hook:${run.id || turnId}`, status,
          text: entries.length ? clip(entries.map((e) => `${e.kind}: ${e.text}`).join('\n')) : undefined,
          detail: detailOf({ eventName: summary.eventName, status: summary.status, source: summary.source, sourcePath: run.sourcePath, durationMs: summary.durationMs,
            statusMessage: summary.statusMessage, entries: summary.entries }) })];
      }
      /* As Codex's panel words a review: what the action was, how the review went and why, each apart for the page. */
      case 'item/autoApprovalReview/started':
      case 'item/autoApprovalReview/completed': {
        const r = approvals.reviewOf(method, { ...p, turnId: p.turnId || turnId });
        if (method === 'item/autoApprovalReview/completed') noteReview(turnId, p);
        return [other(method, r.title, at, { id: r.id, status: r.status, text: clip(r.text), detail: detailOf(r.detail), action: r.action, verdict: r.verdict,
          explain: clip(r.explain), authorization: r.authorization, command: r.command })];
      }
      case 'autoApprovalReview/strictReviewRequired':
        return [other(method, 'Codex reviews every command in this turn before it runs', at, { id: `strictReview:${turnId}`, status: 'done' })];
      /* As Codex's panel says it, with its warning for a request routed away from cyber-abuse risk; the warning Codex
         sends with it says the same and is not shown again. */
      case 'model/rerouted':
        return [other(method, `Your request was routed to ${modelLabel(p.toModel)}.`, at,
          { id: `rerouted:${turnId}`, status: 'done', ...(p.reason === 'highRiskCyberActivity' ? { text: REROUTED_WARNING } : {}),
            detail: { fromModel: String(p.fromModel || ''), toModel: String(p.toModel || ''), reason: String(p.reason || '') } })];
      /* Codex's report that the account's conversations were flagged for cybersecurity risk again and again is told in
         the banner over the message box that Codex's panel draws for it (src/engines/codex/approvals.js), with no row
         of its own. */
      case 'model/verification':
        return [];
      case 'modelProvider/authRecoveryStarted':
      case 'modelProvider/authRecoveryCompleted':
        return [other(method, p.message || `Signing in to ${p.provider} again`, at,
          { id: `authRecovery:${turnId}:${p.provider || ''}`, status: method.endsWith('Started') ? 'running' : 'done' })];
      case 'model/safetyBuffering/updated': {
        const id = `buffering:${turnId}`;
        if (!p.showBufferingUi && !warned.has(id)) return [];
        warned.add(id);
        const b = approvals.bufferingOf(p);
        return [other(method, b.title, at, { id, status: b.status, text: b.text, detail: detailOf(b.detail) })];
      }
      /* Of Codex's warnings about a conversation, Codex's panel takes one: that the model
         has no metadata in Codex's catalog, as for a config.toml model that Codex does not list, which it shows as a
         warning toast in Codex's words (openai.chatgpt 26.1215), each time Codex sends it here; a page shows it once
         for each model of the conversation (src/host/codex-chrome.js). The panel draws nothing for the others, such as
         the one about under-development features turned on in config.toml, or the one sent with a rerouted request,
         whose row says it already. */
      case 'warning':
        return METADATA_MISSING.test(String(p.message || '')) ? [{ type: 'toast', level: 'warning', text: String(p.message), at }] : [];
      case 'guardianWarning':
        /* Automatic review's own warnings repeat what its rows say (src/engines/codex/approvals.js). */
        if (/^Automatic approval review\b/.test(String(p.message || ''))) return [];
        return p.message ? onceFor(`${method}:${p.message}`, other(method, p.message, at, { id: `${method}:${warned.size}`, status: 'done', text: clip(p.message) })) : [];
      /* Codex starts the conversation's MCP servers itself. Codex's page draws nothing in the conversation for one
         starting, ready or failing; only the MCP lists follow it (settings.js, items.js). */
      case 'mcpServer/startupStatus/updated':
        return [];
      default:
        if (QUIET_NOTICES.has(method) || /delta$/i.test(method) || !p.turnId) return null;
        return [other(method, words(method), at, { id: `${method}:${turnId}`, detail: detailOf(p) })];
    }
  }

  return { item, questions, notice, reviewPrompt, rawReasoning: rawReasoningEvent, hookRuns, noteItem, figures };
}

/*
 * The choices a command approval offers, as Codex's panel offers them by the kind of request, whatever Codex lists
 * (availableDecisions, which that panel does not read). A network approval (one with networkApprovalContext): Allow
 * once, Allow this conversation, Always allow for the first rule Codex proposes that allows a host, Deny. Any other
 * command: Allow once, Allow similar commands when Codex proposes a rule for the commands that start as this one does
 * and that start fits on one line, Deny. Then Deny and stop the turn, which this page keeps. Each one's `id` is what
 * respondPermission() takes, `decision` the PermissionDecision it is closest to, and `answer` the decision Codex is
 * sent. A rule (an exec policy amendment, a network rule) is one Codex keeps in its own settings, so later matching
 * commands run without asking. Null for nothing Codex can be answered with.
 */
function commandChoicesOf(p) {
  if (!p || typeof p !== 'object') return null;
  if (p.networkApprovalContext) {
    const rules = Array.isArray(p.proposedNetworkPolicyAmendments) ? p.proposedNetworkPolicyAmendments.filter((a) => a && a.host && a.action) : [];
    const allow = rules.find((r) => r.action === 'allow');
    return ['accept', 'acceptForSession', ...(allow ? [{ applyNetworkPolicyAmendment: { network_policy_amendment: allow } }] : []), 'decline', 'cancel'].map((d) => choiceOf(d));
  }
  const prefix = Array.isArray(p.proposedExecpolicyAmendment) && p.proposedExecpolicyAmendment.length ? p.proposedExecpolicyAmendment.map(String) : null;
  const oneLine = prefix && !/[\n\r]/.test(prefix.join(' '));
  return ['accept', ...(oneLine ? [{ acceptWithExecpolicyAmendment: { execpolicy_amendment: prefix } }] : []), 'decline', 'cancel'].map((d) => choiceOf(d));
}

/* The command a command approval asks about, as Codex's panel names it: the commands Codex parsed out of the shell's
   line (commandActions), joined as the panel joins them; the line itself when Codex parsed none. */
function approvalCommandOf(p) {
  const parsed = (p && Array.isArray(p.commandActions) ? p.commandActions : []).map((a) => String((a && a.command) || '').trim()).filter(Boolean);
  return parsed.length ? parsed.join(' && ') : String((p && p.command) || '');
}

/* The choices of a file change approval: Codex takes the same four answers for it as for a command, and lists none.
   Its acceptForSession is Codex's panel's Allow all edits. */
function fileChoicesOf() {
  return ['accept', 'acceptForSession', 'decline', 'cancel'].map((d) => (d === 'acceptForSession'
    ? { id: d, label: 'Allow all edits', description: 'Allow this and future file edits in this conversation without asking again', decision: 'allowSession', answer: d }
    : choiceOf(d)));
}

/* The answers of a permissions request: Codex takes a grant for the turn or for the conversation, or none. */
const PERMISSION_CHOICES = Object.freeze([
  Object.freeze({ id: 'allowOnce', label: 'Allow once', decision: 'allowOnce' }),
  Object.freeze({ id: 'allowSession', label: 'Allow this conversation', decision: 'allowSession' }),
  Object.freeze({ id: 'deny', label: 'Deny', decision: 'deny' }),
]);

/* Who a card asks for: Codex, or the sub-agent the request came from, as Codex's panel names its child agent. */
const actorOf = (from) => (from && String(from.title || '').trim()) || '';

/* A list as English writes one: "a", "a and b", "a, b, and c". */
function listWords(items) {
  const list = items.filter(Boolean);
  if (list.length < 3) return list.join(' and ');
  return `${list.slice(0, -1).join(', ')}, and ${list[list.length - 1]}`;
}

/*
 * What a permissions request (item/permissions/requestApproval) asks for, as Codex's panel reads it: connecting to the
 * internet when it names network access, then the paths it would view and edit, only view, and only edit, each as a
 * phrase ("view and edit the contents of /w/docs"). Codex writes a path as an entry with an access mode; the read and
 * write lists it is replacing say the same.
 */
function permissionActionsOf(asked) {
  const a = asked && typeof asked === 'object' ? asked : {};
  const out = [];
  if (a.network != null) out.push('connect to the internet');
  const fsAsked = a.fileSystem && typeof a.fileSystem === 'object' ? a.fileSystem : null;
  if (!fsAsked) return out;
  const read = new Set();
  const write = new Set();
  for (const e of Array.isArray(fsAsked.entries) ? fsAsked.entries : []) {
    const where = e && pathOfEntry(e.path);
    if (!where) continue;
    if (e.access === 'read') read.add(where);
    else if (e.access === 'write') write.add(where);
  }
  for (const r of Array.isArray(fsAsked.read) ? fsAsked.read : []) if (r) read.add(String(r));
  for (const w of Array.isArray(fsAsked.write) ? fsAsked.write : []) if (w) write.add(String(w));
  const both = [...read].filter((x) => write.has(x));
  const onlyRead = [...read].filter((x) => !write.has(x));
  const onlyWrite = [...write].filter((x) => !read.has(x));
  if (both.length) out.push(`view and edit the contents of ${listWords(both)}`);
  if (onlyRead.length) out.push(`view the contents of ${listWords(onlyRead)}`);
  if (onlyWrite.length) out.push(`edit the contents of ${listWords(onlyWrite)}`);
  return out;
}

/* The paths a permissions request asks about, in the order permissionActionsOf() names them: those to view and edit,
   to view, then to edit. */
function permissionPathsOf(asked) {
  const fsAsked = asked && typeof asked === 'object' && asked.fileSystem && typeof asked.fileSystem === 'object' ? asked.fileSystem : null;
  if (!fsAsked) return [];
  const read = new Set();
  const write = new Set();
  for (const e of Array.isArray(fsAsked.entries) ? fsAsked.entries : []) {
    const where = e && pathOfEntry(e.path);
    if (!where) continue;
    if (e.access === 'read') read.add(where);
    else if (e.access === 'write') write.add(where);
  }
  for (const r of Array.isArray(fsAsked.read) ? fsAsked.read : []) if (r) read.add(String(r));
  for (const w of Array.isArray(fsAsked.write) ? fsAsked.write : []) if (w) write.add(String(w));
  return [...[...read].filter((x) => write.has(x)), ...[...read].filter((x) => !write.has(x)), ...[...write].filter((x) => !read.has(x))];
}

/* A file system entry's path as Codex's panel writes it: the path, the glob, or the special place by its name. */
function pathOfEntry(p) {
  if (!p || typeof p !== 'object') return '';
  if (p.type === 'path') return String(p.path || '');
  if (p.type === 'glob_pattern') return String(p.pattern || '');
  if (p.type !== 'special' || !p.value) return '';
  const v = p.value;
  if (v.kind === 'root') return '/';
  if (v.kind === 'minimal') return ':minimal';
  if (v.kind === 'project_roots') return v.subpath == null ? ':project_roots' : `:project_roots/${v.subpath}`;
  if (v.kind === 'tmpdir') return ':tmpdir';
  if (v.kind === 'slash_tmp') return '/tmp';
  if (v.kind === 'unknown') return v.subpath == null ? String(v.path || '') : `${v.path}/${v.subpath}`;
  return '';
}

/*
 * The words of an approval's card, as Codex's own panel words it, with "Codex" where that panel says "ChatGPT" (this
 * page names the agent Codex throughout): `heading` the line that names the kind of request, and `title` the question
 * it asks, naming the sub-agent `from` when the request is a sub-agent's. `kind` is 'command' ({ reason }), 'edit'
 * ({ count } files), 'network' ({ destination }) or 'permissions' ({ actions }, from permissionActionsOf).
 */
function permissionWords(kind, facts = {}, from = null) {
  const actor = actorOf(from);
  const who = actor || 'Codex';
  if (kind === 'command') {
    const reason = String(facts.reason || '').trim();
    return { heading: 'Terminal', title: reason || (actor ? `Do you want ${actor} to run this command?` : 'Allow Codex to run this command?') };
  }
  if (kind === 'edit') return { heading: 'Edit files', title: `Allow ${who} to edit ${facts.count === 1 ? 'the following file' : 'the following files'}?` };
  if (kind === 'network') return { heading: 'Internet access', title: `Allow ${who} to connect to ${facts.destination}?` };
  const actions = Array.isArray(facts.actions) ? facts.actions : [];
  const networkOnly = actions.length === 1 && actions[0] === 'connect to the internet';
  return { heading: networkOnly ? 'Internet access' : 'Permissions', title: `Allow ${who} to ${listWords(actions)}?` };
}

/* Bounds of the countdown an elicitation's _meta gives, as Codex's panel takes it; outside them, or without one, the
   request waits for the user. */
const COUNTDOWN_MS = Object.freeze({ min: 5000, max: 5 * 60 * 1000 });
/* How long Codex's panel waits before it answers an input request that is not isBlocking with no answers. */
const INPUT_AUTO_MS = 90 * 1000;
/* The prefix of a question's id that makes it Codex asking to approve an MCP tool call (mcp_tool_call.rs). */
const MCP_APPROVAL_QUESTION = 'mcp_tool_call_approval';

/*
 * How a question request waits, as { blocking, autoResolveMs, timeout, approval }: `blocking` false for one that is
 * answered without the user when nobody does, an input request that does not say isBlocking or an elicitation with a
 * countdown. Codex's panel answers those itself, and so does the engine (`timeout`: { ms, answer } to send then): an
 * input request with no answers after INPUT_AUTO_MS, and an elicitation with a decline when its countdown ends.
 * `autoResolveMs`, the countdown the page draws, is there only when Codex gives one (autoResolutionMs): an input
 * request without one says only that Codex answers it itself. `approval` ({ tool? }) marks Codex asking to approve an
 * MCP tool's call through a question.
 */
function questionWaitOf(method, p) {
  const params = p && typeof p === 'object' ? p : {};
  if (method === 'item/tool/requestUserInput') {
    const asks = Array.isArray(params.questions) ? params.questions : [];
    const ms = Number(params.autoResolutionMs);
    /* Only an input request that says isBlocking waits for the user, as Codex's panel takes it. */
    const blocking = params.isBlocking === true;
    return { blocking, ...(!blocking ? { ...(ms > 0 ? { autoResolveMs: ms } : {}), timeout: { ms: INPUT_AUTO_MS, answer: { answers: {} }, action: 'cancel' } } : {}),
      ...(asks.some((q) => q && String(q.id || '').startsWith(MCP_APPROVAL_QUESTION)) ? { approval: {} } : {}) };
  }
  const meta = params._meta && typeof params._meta === 'object' ? params._meta : {};
  const ms = Number(meta.autoResolutionMs);
  const countdown = Number.isInteger(ms) && ms >= COUNTDOWN_MS.min && ms <= COUNTDOWN_MS.max && params.mode !== 'openai/userVerification';
  const server = String(params.serverName || '');
  const tool = String(meta.tool_name || '');
  return { blocking: !countdown, ...(countdown ? { autoResolveMs: ms, timeout: { ms, answer: { action: 'decline', content: null, _meta: null }, action: 'decline' } } : {}),
    ...(meta.codex_approval_kind === 'mcp_tool_call' ? { approval: server && tool ? { tool: `mcp__${server}__${tool}` } : {} } : {}) };
}

/*
 * One answer of a command approval in the words of Codex's own panel: Allow once, Allow this conversation, Allow
 * similar commands for a rule on a command's start and Always allow for a host, and Deny. Codex's panel has no answer
 * that stops the turn; this one keeps it, as Deny and stop the turn. A command rule's description says that it
 * outlives the conversation: Codex writes it to its own rules, where that panel's tooltip says "for this
 * conversation". Always allow has no description, as on Codex's panel.
 */
function choiceOf(d) {
  if (d === 'accept') return { id: 'accept', label: 'Allow once', decision: 'allowOnce', answer: d };
  if (d === 'acceptForSession') return { id: 'acceptForSession', label: 'Allow this conversation', decision: 'allowSession', answer: d };
  if (d === 'decline') return { id: 'decline', label: 'Deny', decision: 'deny', answer: d };
  if (d === 'cancel') return { id: 'cancel', label: 'Deny and stop the turn', decision: 'deny', answer: d };
  if (d && typeof d === 'object' && d.acceptWithExecpolicyAmendment) {
    const prefix = (d.acceptWithExecpolicyAmendment.execpolicy_amendment || []).map(String);
    return { id: 'acceptWithExecpolicyAmendment', label: 'Allow similar commands',
      description: `Allow commands that start with ${prefix.join(' ')}. Codex adds this rule to its own settings, so it holds after this conversation too.`,
      decision: 'allowSession', answer: d };
  }
  if (d && typeof d === 'object' && d.applyNetworkPolicyAmendment) {
    const r = d.applyNetworkPolicyAmendment.network_policy_amendment || {};
    const allow = r.action === 'allow';
    return { id: `applyNetworkPolicyAmendment:${r.action}:${r.host}`, label: allow ? 'Always allow' : 'Always deny', decision: allow ? 'allowSession' : 'deny', answer: d };
  }
  return null;
}

/* Codex's warning that a model has no metadata in its catalog, capturing the model; the text Codex's panel matches. */
const METADATA_MISSING = /^Model metadata for `([^`\r\n]+)` not found\. Defaulting to fallback metadata; this can degrade performance and cause issues\.$/;

/* Warnings an app-server gives about itself, with no conversation named: they go to Show Status, not into a
   conversation, since they repeat for every one (a deprecated call the engine makes is one of them). */
const SELF_WARNINGS = new Set(['configWarning', 'deprecationNotice', 'warning']);

function create() {
  const kept = new Map();
  return {
    onNotification(method, p, channel) {
      if (!SELF_WARNINGS.has(method) || !p || p.threadId) return;
      const text = [p.summary || p.message, p.details, p.path].filter(Boolean).map(String).join(' — ');
      if (!text) return;
      const key = String(channel || '');
      const list = kept.get(key) || [];
      if (list.some((w) => w.text === text)) return;
      list.push({ method, text });
      kept.set(key, list.slice(-STATUS_WARNINGS));
    },
    status() {
      const lines = [];
      for (const [channel, list] of kept) {
        for (const w of list) lines.push(`Codex ${words(w.method).toLowerCase()}${channel ? ` (${channel})` : ''}: ${w.text}`);
      }
      return lines;
    },
    dispose() { kept.clear(); },
  };
}

/* A model's name as Codex's panel writes it: a gpt name with GPT in capitals, its version after a hyphen and the rest
   in words, as "GPT-5.1 Codex" for gpt-5.1-codex; any other name as it is. */
function modelLabel(name) {
  const n = String(name || '').trim();
  if (!/^gpt(?:-|$)/i.test(n)) return n;
  const parts = n.split('-');
  const rest = parts.slice(2).filter(Boolean).map((x) => x.charAt(0).toUpperCase() + x.slice(1));
  return `GPT${parts[1] ? `-${parts[1]}` : ''}${rest.length ? ` ${rest.join(' ')}` : ''}`;
}
const REROUTED_WARNING = 'Heads up, your request was re-routed to reduce cyber-abuse risk.\nThink this is a mistake? Request a review at chatgpt.com/cyber or report via /feedback';

module.exports = { modelLabel, create, createTracker, METADATA_MISSING, commandChoicesOf, approvalCommandOf, fileChoicesOf, PERMISSION_CHOICES, permissionActionsOf, permissionPathsOf, permissionWords,
  questionWaitOf, INPUT_AUTO_MS, questionsOf, textListsQuestions, userInputFormOf, diffFiles, words, rawReasoningOf, other };
