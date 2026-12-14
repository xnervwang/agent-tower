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
 * The same file holds the choices a Codex approval offers (commandChoicesOf) and, as a part of the engine
 * (src/engines/codex/features.js), keeps what an app-server warns about itself rather than about a conversation, such as
 * its configuration or a deprecated call, for Show Status.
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

const HOOK_STATUS = { completed: 'done', stopped: 'done', failed: 'failed', blocked: 'failed', running: 'running' };
/* Output a hook gives on every turn: context it adds for the model, and a Stop hook's feedback, which Codex also
   gives as a hookPrompt item the page shows already. */
const QUIET_HOOK_ENTRIES = new Set(['context', 'feedback']);

const REVIEW_ACTION = {
  command: (a) => a.command,
  execve: (a) => [a.program, ...(Array.isArray(a.argv) ? a.argv.slice(1) : [])].join(' '),
  writeStdin: () => 'input to a running command',
  applyPatch: (a) => `edit ${(a.files || []).length === 1 ? a.files[0] : `${(a.files || []).length} files`}`,
  networkAccess: (a) => `network access to ${a.host}${a.port ? `:${a.port}` : ''}`,
  mcpToolCall: (a) => [a.server, a.tool].filter(Boolean).join(' '),
  requestPermissions: () => 'more permissions',
};
const REVIEW_OUTCOME = { inProgress: 'running', approved: 'done', denied: 'failed', timedOut: 'failed', aborted: 'failed' };
const reviewActionText = (a) => (a && REVIEW_ACTION[a.type] ? String(REVIEW_ACTION[a.type](a) || a.type) : words((a && a.type) || 'action'));

/*
 * Turn-level notifications that show nothing: deltas and progress, and what other parts of the engine already handle
 * (goals, settings, status, a command's input). Any other notification that names a turn and that the mapper does not
 * handle becomes a row with its method.
 */
const QUIET_NOTICES = new Set([
  'item/plan/delta', 'item/commandExecution/outputDelta', 'item/commandExecution/terminalInteraction', 'item/fileChange/outputDelta',
  'item/fileChange/patchUpdated', 'item/mcpToolCall/progress', 'thread/sample/textDelta', 'turn/moderationMetadata',
  'thread/goal/updated', 'thread/goal/cleared', 'thread/status/changed', 'thread/settings/updated', 'thread/queue/changed',
  'thread/readState/changed', 'serverRequest/resolved', 'hook/started',
]);

/*
 * The tracker for one conversation's events or one replay. item(item, phase, at) answers for an item type the mapper
 * has no handling of, notice(method, p, at) for a notification; each returns the events to give, [] for none, or null
 * when the call is not one it handles.
 */
function createTracker() {
  let review = null;
  const exited = new Set();
  const warned = new Set();
  const diffs = new Map();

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
     and `options` [] for one answered in words alone. */
  function questions(it, at) {
    const qs = questionsOf(it);
    if (!qs.length) return [];
    const text = listingOf(qs);
    return [other('agentMessage', qs.length === 1 ? `Codex asks: ${qs[0].title}` : `Codex asks ${qs.length} questions`, at,
      { id: `questions:${it.id}`, status: 'done', text, detail: { questions: qs.map((q, i) => ({ id: `q${i}`, title: q.title, options: q.options })) } })];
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
        return [other(method, diffTitle(files), at, { id: `diff:${turnId}`, status: 'done', text: clip(diff), detail: { files } })];
      }
      case 'hook/completed': {
        const run = p.run || {};
        const entries = (Array.isArray(run.entries) ? run.entries : []).filter((e) => e && e.text && !QUIET_HOOK_ENTRIES.has(e.kind));
        const status = HOOK_STATUS[run.status] || 'done';
        if (!entries.length && run.status !== 'failed' && run.status !== 'blocked' && run.status !== 'stopped') return [];
        const what = `${words(run.eventName || 'hook')} hook`;
        const word = run.status === 'completed' ? '' : ` ${run.status}`;
        const said = run.statusMessage || (entries[0] && entries[0].text) || '';
        return [other(method, `${what}${word}${said ? `: ${lineOf(said)}` : ''}`, at, { id: `hook:${run.id || turnId}`, status,
          text: entries.length ? clip(entries.map((e) => `${e.kind}: ${e.text}`).join('\n')) : undefined,
          detail: detailOf({ eventName: run.eventName, status: run.status, source: run.source, sourcePath: run.sourcePath, durationMs: run.durationMs }) })];
      }
      case 'item/autoApprovalReview/started':
      case 'item/autoApprovalReview/completed': {
        const r = p.review || {};
        const done = method.endsWith('completed');
        const outcome = done ? (r.status === 'approved' ? 'approved' : r.status ? words(r.status).toLowerCase() : 'done') : '';
        const risk = r.riskLevel ? `, ${r.riskLevel} risk` : '';
        return [other(method, `Auto-review of ${reviewActionText(p.action)}${outcome ? `: ${outcome}${risk}` : ''}`, at,
          { id: `autoReview:${p.reviewId || p.targetItemId || turnId}`, status: done ? (REVIEW_OUTCOME[r.status] || 'done') : 'running',
            text: r.rationale ? clip(r.rationale) : undefined, detail: detailOf({ action: p.action, review: r, decisionSource: p.decisionSource }) })];
      }
      case 'autoApprovalReview/strictReviewRequired':
        return [other(method, 'Codex reviews every command in this turn before it runs', at, { id: `strictReview:${turnId}`, status: 'done' })];
      case 'model/rerouted':
        return [other(method, `Codex switched from ${p.fromModel} to ${p.toModel}${p.reason ? `: ${words(p.reason).toLowerCase()}` : ''}`, at,
          { id: `rerouted:${turnId}`, status: 'done' })];
      case 'model/verification': {
        const v = (Array.isArray(p.verifications) ? p.verifications : []).map((x) => words(x).toLowerCase());
        return v.length ? [other(method, `Model verification: ${v.join(', ')}`, at, { id: `verification:${turnId}`, status: 'done' })] : [];
      }
      case 'modelProvider/authRecoveryStarted':
      case 'modelProvider/authRecoveryCompleted':
        return [other(method, p.message || `Signing in to ${p.provider} again`, at,
          { id: `authRecovery:${turnId}:${p.provider || ''}`, status: method.endsWith('Started') ? 'running' : 'done' })];
      case 'model/safetyBuffering/updated': {
        const id = `buffering:${turnId}`;
        if (!p.showBufferingUi && !warned.has(id)) return [];
        warned.add(id);
        const why = (Array.isArray(p.reasons) ? p.reasons : []).join(', ');
        return [other(method, `Codex holds ${p.model}'s reply for a safety check${why ? `: ${why}` : ''}`, at,
          { id, status: p.showBufferingUi ? 'running' : 'done', detail: detailOf({ fasterModel: p.fasterModel, useCases: p.useCases }) })];
      }
      case 'warning':
      case 'guardianWarning':
        return p.message ? onceFor(`${method}:${p.message}`, other(method, p.message, at, { id: `${method}:${warned.size}`, status: 'done', text: clip(p.message) })) : [];
      /* Codex starts the conversation's MCP servers itself; one that fails is worth a row, one starting is not. */
      case 'mcpServer/startupStatus/updated':
        if (p.status !== 'failed') return [];
        return [other(method, `MCP server ${p.name} did not start${p.error ? `: ${lineOf(p.error)}` : p.failureReason ? `: ${words(p.failureReason).toLowerCase()}` : ''}`, at,
          { id: `mcp:${p.name}`, status: 'failed', text: p.error ? clip(p.error) : undefined })];
      default:
        if (QUIET_NOTICES.has(method) || /delta$/i.test(method) || !p.turnId) return null;
        return [other(method, words(method), at, { id: `${method}:${turnId}`, detail: detailOf(p) })];
    }
  }

  return { item, questions, notice, reviewPrompt, rawReasoning: rawReasoningEvent };
}

/*
 * The choices a command approval offers, in Codex's order, when Codex lists them or proposes a rule: each one's `id`
 * is what respondPermission() takes, `decision` the PermissionDecision it is closest to, and `answer` the decision
 * Codex is sent. A rule (an exec policy amendment, a network rule) is one Codex keeps in its own settings, so later
 * matching commands run without asking. Without either, null: the three decisions every engine has are all there is.
 */
function commandChoicesOf(p) {
  if (!p || typeof p !== 'object') return null;
  const listed = Array.isArray(p.availableDecisions) && p.availableDecisions.length ? p.availableDecisions : null;
  const prefix = Array.isArray(p.proposedExecpolicyAmendment) && p.proposedExecpolicyAmendment.length ? p.proposedExecpolicyAmendment.map(String) : null;
  const rules = Array.isArray(p.proposedNetworkPolicyAmendments) ? p.proposedNetworkPolicyAmendments.filter((a) => a && a.host && a.action) : [];
  if (!listed && !prefix && !rules.length) return null;
  const decisions = listed || ['accept', 'acceptForSession', ...(prefix ? [{ acceptWithExecpolicyAmendment: { execpolicy_amendment: prefix } }] : []),
    ...rules.map((r) => ({ applyNetworkPolicyAmendment: { network_policy_amendment: r } })), 'decline', 'cancel'];
  const out = [];
  for (const d of decisions) {
    const c = choiceOf(d);
    if (c && !out.some((x) => x.id === c.id)) out.push(c);
  }
  return out.length ? out : null;
}

/* The choices of a file change approval: Codex takes the same four answers for it as for a command, and lists none. */
function fileChoicesOf() {
  return ['accept', 'acceptForSession', 'decline', 'cancel'].map((d) => (d === 'acceptForSession'
    ? { id: d, label: 'Yes, and allow changes to these files for the rest of the conversation', decision: 'allowSession', answer: d }
    : choiceOf(d)));
}

/* Bounds of a countdown Codex takes from an elicitation's _meta; outside them, or without one, it waits for the user. */
const COUNTDOWN_MS = Object.freeze({ min: 5000, max: 5 * 60 * 1000 });
/* The prefix of a question's id that makes it Codex asking to approve an MCP tool call (mcp_tool_call.rs). */
const MCP_APPROVAL_QUESTION = 'mcp_tool_call_approval';

/*
 * How a question request waits, as { blocking, autoResolveMs, approval }: `blocking` false for one Codex answers by
 * itself when nobody does, an input request that is not isBlocking or an elicitation with a countdown, with the
 * countdown in `autoResolveMs` when Codex gives it; `approval` ({ tool? }) for Codex asking to approve an MCP tool's
 * call, which it does through a question.
 */
function questionWaitOf(method, p) {
  const params = p && typeof p === 'object' ? p : {};
  if (method === 'item/tool/requestUserInput') {
    const asks = Array.isArray(params.questions) ? params.questions : [];
    const ms = Number(params.autoResolutionMs);
    const blocking = typeof params.isBlocking === 'boolean' ? params.isBlocking : !(ms > 0);
    return { blocking, ...(!blocking && ms > 0 ? { autoResolveMs: ms } : {}),
      ...(asks.some((q) => q && String(q.id || '').startsWith(MCP_APPROVAL_QUESTION)) ? { approval: {} } : {}) };
  }
  const meta = params._meta && typeof params._meta === 'object' ? params._meta : {};
  const ms = Number(meta.autoResolutionMs);
  const countdown = Number.isInteger(ms) && ms >= COUNTDOWN_MS.min && ms <= COUNTDOWN_MS.max && params.mode !== 'openai/userVerification';
  const server = String(params.serverName || '');
  const tool = String(meta.tool_name || '');
  return { blocking: !countdown, ...(countdown ? { autoResolveMs: ms } : {}),
    ...(meta.codex_approval_kind === 'mcp_tool_call' ? { approval: server && tool ? { tool: `mcp__${server}__${tool}` } : {} } : {}) };
}

function choiceOf(d) {
  if (d === 'accept') return { id: 'accept', label: 'Yes', decision: 'allowOnce', answer: d };
  if (d === 'acceptForSession') return { id: 'acceptForSession', label: 'Yes, and allow this for the rest of the conversation', decision: 'allowSession', answer: d };
  if (d === 'decline') return { id: 'decline', label: 'No, and let Codex carry on', decision: 'deny', answer: d };
  if (d === 'cancel') return { id: 'cancel', label: 'No, and stop the turn', decision: 'deny', answer: d };
  if (d && typeof d === 'object' && d.acceptWithExecpolicyAmendment) {
    const prefix = (d.acceptWithExecpolicyAmendment.execpolicy_amendment || []).map(String);
    return { id: 'acceptWithExecpolicyAmendment', label: `Yes, and don't ask again for commands that start with ${prefix.join(' ')}`,
      description: 'Codex adds this rule to its own settings', decision: 'allowSession', answer: d };
  }
  if (d && typeof d === 'object' && d.applyNetworkPolicyAmendment) {
    const r = d.applyNetworkPolicyAmendment.network_policy_amendment || {};
    const allow = r.action === 'allow';
    return { id: `applyNetworkPolicyAmendment:${r.action}:${r.host}`, label: allow ? `Yes, and always allow ${r.host}` : `No, and always block ${r.host}`,
      description: 'Codex adds this rule to its own settings', decision: allow ? 'allowSession' : 'deny', answer: d };
  }
  return null;
}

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

module.exports = { create, createTracker, commandChoicesOf, fileChoicesOf, questionWaitOf, questionsOf, textListsQuestions, diffFiles, words, rawReasoningOf, other };
