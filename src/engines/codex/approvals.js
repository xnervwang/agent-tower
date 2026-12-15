// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Approvals Codex asks for through MCP elicitations, what its automatic review of an approval says, and the other
 * notices of Codex's own panel around approvals, in that panel's words.
 *
 * Codex asks to approve an MCP tool's call with an elicitation of its own: mcpServer/elicitation/request whose
 * `_meta.codex_approval_kind` is 'mcp_tool_call' and whose form has no fields. mcpApprovalOf() reads it as a permission
 * request: headed by the server's name, asking Codex's question ("Allow the rates MCP server to run tool
 * "delete_rows"?"), with the call's parameters, named as Codex's hooks name the tool (mcp__<server>__<tool>), and with
 * the answers Codex takes for it: Allow once, Allow this conversation and Always allow as far as `_meta.persist` offers
 * them, and Deny. Codex keeps an Always allow in its own settings, for later calls of that tool.
 *
 * An MCP server asking the user to open a web page (an elicitation of mode 'url') is a permission request too,
 * urlRequestOf(): Codex's panel's Action required card, requested by the server, with its message and the page's
 * address (`url`), answered Open link (accept: the page opens `url` in the browser first, as Codex's panel does) or Not
 * now (decline).
 *
 * reviewOf() is the row of one automatic review of an approval (item/autoApprovalReview/started and completed): its
 * title says how the review went and its text what the action was, what that means, and the reviewer's rationale.
 *
 * bufferingOf() is the row of Codex holding a reply back for a safety check (model/safetyBuffering/updated).
 *
 * createNudge() counts the approvals the user gives by hand in one conversation in Ask for approval mode; on the third,
 * as Codex's panel does, it suggests Approve for me, once per conversation.
 *
 * A turn Codex stops for a safety reason (an `error` notification whose codexErrorInfo is cyberPolicy,
 * misalignmentPolicyViolation or tooManyDenials) gets an `other` row of that kind before its end, saying what Codex's
 * panel says above its message box: what happened and what the user can do. Codex's panel shows a bioPolicy stop as the
 * error's own message alone, as the turn's end already does. A turn automatic review stops after too
 * many denials, which Codex says with a guardianWarning ("rejected too many approval requests") before it interrupts
 * the turn, gets the tooManyDenials row too, naming what the last denial blocked and why, as Codex's panel does.
 *
 * As a part of the engine (src/engines/codex/features.js), it keeps the actions automatic review denied in each open
 * conversation, and gives each conversation deniedReviews() (the most recent first: [{ reviewId, action, rationale,
 * riskLevel, at }]) and approveDenied(reviewId), which records the user's approval of that action as Codex's panel's
 * Approve does (thread/approveGuardianDeniedAction): Codex lets the model retry the action once, still through
 * automatic review, and runs nothing itself. It resolves with true, after an `other` row of kind
 * autoReviewApproval says so, and rejects for a review it does not know.
 */

const lineOf = (s) => String(s == null ? '' : s).split('\n').map((l) => l.trim()).find(Boolean) || '';

/* A server's name as Codex's panel heads its card: "connector_" left off, its first letter in capitals. */
function serverLabel(name) {
  const n = String(name || '').trim();
  const bare = n.replace(/^connector[_-]/, '');
  const shown = bare || n;
  return shown ? shown[0].toUpperCase() + shown.slice(1) : 'Server';
}

/* A parameter's value as one line: a string as it is, anything else as JSON. */
function valueText(v) {
  if (typeof v === 'string') return v;
  try { return JSON.stringify(v); } catch (_) { return String(v); }
}

/* The parameters of a call, as Codex lists them for display (tool_params_display), else from tool_params, each on a
   line of its own: "count: 1". */
function paramLines(meta) {
  const shown = Array.isArray(meta.tool_params_display) ? meta.tool_params_display.filter((p) => p && p.name) : null;
  if (shown && shown.length) return shown.map((p) => `${String(p.display_name || p.name)}: ${valueText(p.value)}`).join('\n');
  const params = meta.tool_params && typeof meta.tool_params === 'object' && !Array.isArray(meta.tool_params) ? meta.tool_params : null;
  return params ? Object.entries(params).map(([k, v]) => `${k}: ${valueText(v)}`).join('\n') : '';
}

/* The answers of an MCP tool call's approval, in the order of Codex's panel: Allow once, then what `persist` offers,
   then Deny. `answer` is the elicitation's result Codex is sent. */
const MCP_ALLOW_ONCE = Object.freeze({ id: 'accept', label: 'Allow once', decision: 'allowOnce', answer: Object.freeze({ action: 'accept', content: {}, _meta: null }) });
const MCP_SESSION = Object.freeze({ id: 'session', label: 'Allow this conversation', description: 'Allow this tool without asking again in this conversation',
  decision: 'allowSession', answer: Object.freeze({ action: 'accept', content: {}, _meta: Object.freeze({ persist: 'session' }) }) });
const MCP_ALWAYS = Object.freeze({ id: 'always', label: 'Always allow', description: 'Codex adds this to its own settings, so later calls of this tool run without asking',
  decision: 'allowSession', answer: Object.freeze({ action: 'accept', content: {}, _meta: Object.freeze({ persist: 'always' }) }) });
const MCP_DENY = Object.freeze({ id: 'decline', label: 'Deny', decision: 'deny', answer: Object.freeze({ action: 'decline', content: null, _meta: null }) });

/*
 * An MCP server elicitation as an MCP tool call's approval, or null when it is not one: { tool, request, choices,
 * answerFor(decision) }. `request` is the PermissionRequest the page draws (src/engines/contract.js), `choices` the
 * answers with what Codex is sent for each, and answerFor() what a decision or a choice's id sends: allowSession is the
 * conversation's answer where Codex offers it, else once; 'cancel' (the request ended unanswered) cancels the call.
 */
function mcpApprovalOf(p) {
  const params = p && typeof p === 'object' ? p : {};
  const meta = params._meta && typeof params._meta === 'object' ? params._meta : null;
  if (!meta || meta.codex_approval_kind !== 'mcp_tool_call') return null;
  const schema = params.requestedSchema && typeof params.requestedSchema === 'object' ? params.requestedSchema : {};
  const fields = schema.properties && typeof schema.properties === 'object' ? Object.keys(schema.properties) : [];
  if (fields.length || (Array.isArray(schema.required) && schema.required.length)) return null;
  const server = String(params.serverName || '');
  const name = String(meta.tool_name || '');
  const persist = new Set(Array.isArray(meta.persist) ? meta.persist.map(String) : typeof meta.persist === 'string' ? [meta.persist] : []);
  const choices = [MCP_ALLOW_ONCE, ...(persist.has('session') ? [MCP_SESSION] : []), ...(persist.has('always') ? [MCP_ALWAYS] : []), MCP_DENY];
  const question = lineOf(params.message) || `Allow ${server || 'the server'} to run ${name || 'this tool'}?`;
  const what = String(meta.tool_title || name || 'MCP tool call');
  const details = paramLines(meta);
  const request = { kind: 'other', tool: server && name ? `mcp__${server}__${name}` : name || 'mcp', summary: what, heading: serverLabel(server), title: question,
    ...(details ? { detail: details } : {}), choices: choices.map((c) => ({ id: c.id, label: c.label, ...(c.description ? { description: c.description } : {}) })) };
  const answerFor = (d) => {
    const choice = choices.find((c) => c.id === d)
      || (d === 'allowOnce' ? MCP_ALLOW_ONCE : d === 'allowSession' ? (choices.includes(MCP_SESSION) ? MCP_SESSION : MCP_ALLOW_ONCE) : null);
    if (choice) return { ...choice.answer, content: choice.answer.content && { ...choice.answer.content }, _meta: choice.answer._meta && { ...choice.answer._meta } };
    return d === 'cancel' ? { action: 'cancel', content: null, _meta: null } : { ...MCP_DENY.answer };
  };
  return { tool: request.tool, request, choices, answerFor };
}

const URL_OPEN = Object.freeze({ id: 'open', label: 'Open link', description: 'Open the page in the browser and go on', decision: 'allowOnce', answer: Object.freeze({ action: 'accept', content: null, _meta: null }) });
const URL_NOT_NOW = Object.freeze({ id: 'decline', label: 'Not now', decision: 'deny', answer: Object.freeze({ action: 'decline', content: null, _meta: null }) });

/* An MCP server's elicitation of mode 'url' as a permission request: { tool, request, choices, answerFor }, or null for
   any other elicitation. */
function urlRequestOf(p) {
  const params = p && typeof p === 'object' ? p : {};
  if (params.mode !== 'url' || typeof params.url !== 'string' || !params.url.trim()) return null;
  const server = String(params.serverName || '');
  const url = params.url.trim();
  const choices = [URL_OPEN, URL_NOT_NOW];
  const request = { kind: 'other', tool: server || 'mcp', summary: `Requested by ${serverLabel(server)}`, heading: 'Action required',
    title: lineOf(params.message) || 'Open this page to go on', detail: `URL ${url}`, url, choices: choices.map((c) => ({ id: c.id, label: c.label, ...(c.description ? { description: c.description } : {}) })) };
  const answerFor = (d) => {
    const choice = choices.find((c) => c.id === d) || (d === 'allowOnce' || d === 'allowSession' ? URL_OPEN : null);
    if (choice) return { ...choice.answer };
    return d === 'cancel' ? { action: 'cancel', content: null, _meta: null } : { ...URL_NOT_NOW.answer };
  };
  return { tool: request.tool, request, choices, answerFor };
}

/* Whether two lists hold the same values, in any order. */
const sameSet = (a, b) => Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((x) => b.includes(x));
/* The line of a suggested setting in a settings request's summary, "<title> · <now> → <proposed>": its current value,
   or null when the line is not that one's. */
const nowValueOf = (line, title, proposed) => {
  const head = `${title} · `;
  const tail = ` → ${proposed}`;
  return typeof line === 'string' && line.startsWith(head) && line.endsWith(tail) ? line.slice(head.length, -tail.length) : null;
};

/*
 * Whether an MCP server elicitation is Codex suggesting settings for the task (its skill match-settings-to-the-task
 * calling codex_settings), judged as Codex's panel judges it before it draws its Update settings card: the
 * codex_settings server's form, a message "Update my settings?" with one paragraph of summary, the fields scope (oneOf
 * now and no, and save when the change can be kept) and optionally reasoning_effort and max_concurrent_subagents, each
 * of those with a line "<title> · <now> → <default>" in the summary, in that order, and nothing else.
 */
function settingsAskOf(p) {
  const params = p && typeof p === 'object' ? p : {};
  if (params.serverName !== 'codex_settings' || params.mode === 'url' || typeof params.message !== 'string') return false;
  const parts = params.message.split('\n\n');
  const schema = params.requestedSchema && typeof params.requestedSchema === 'object' ? params.requestedSchema : {};
  const props = schema.properties && typeof schema.properties === 'object' ? schema.properties : {};
  const { scope, reasoning_effort: effort, max_concurrent_subagents: limit, ...rest } = props;
  if (parts[0] !== 'Update my settings?' || !parts[1] || parts.length > 2 || Object.keys(rest).length || !sameSet(schema.required || [], Object.keys(props))) return false;
  if (!scope || scope.type !== 'string' || !Array.isArray(scope.oneOf) || !scope.oneOf.length) return false;
  const scopes = scope.oneOf.map((x) => x && x.const);
  if (!sameSet(scopes, scopes.includes('save') ? ['now', 'save', 'no'] : ['now', 'no'])) return false;
  if (!effort && !limit) return true;
  const lines = parts[1].split('\n');
  if (effort) {
    if (effort.type !== 'string' || !Array.isArray(effort.enum) || !effort.default || !effort.enum.includes(effort.default)) return false;
    if (nowValueOf(lines.shift(), effort.title, effort.default) === null) return false;
  }
  if (limit) {
    if (limit.type !== 'integer' || limit.default == null) return false;
    if (nowValueOf(lines.shift(), limit.title, limit.default) === null) return false;
  }
  return lines.length === 0;
}

/* What a reviewed action was, as Codex's panel sums it up on the review's row. */
function actionText(a) {
  const action = a && typeof a === 'object' ? a : {};
  switch (action.type) {
    case 'command': return String(action.command || 'Command');
    case 'execve': return [action.program, ...(Array.isArray(action.argv) ? action.argv.slice(1) : [])].filter(Boolean).join(' ') || 'Command';
    case 'applyPatch': {
      const files = Array.isArray(action.files) ? action.files : [];
      return files.length === 1 ? `Editing ${files[0]}` : files.length ? `Editing ${files.length} files` : 'Editing a file';
    }
    case 'mcpToolCall': return `MCP ${action.toolName || action.tool || 'tool'} on ${action.connectorName || action.server || 'its server'}`;
    case 'networkAccess': return `Network access to ${action.target || [action.host, action.port].filter(Boolean).join(':') || 'the network'}`;
    case 'requestPermissions': return action.reason ? `Permission request: ${action.reason}` : 'Permission request';
    case 'writeStdin': return `Send input to process ${action.processId || ''}${action.stdin ? `: ${action.stdin}` : ''}`.trim();
    default: return 'Request';
  }
}

const HIGH_RISK = new Set(['high', 'critical']);
/* Each outcome of a review in the words of Codex's panel: the row's title and the sentence under the action. */
const REVIEW_WORDS = {
  inProgress: ['Auto-reviewing', 'Checking whether this action can proceed'],
  approved: ['Auto-review approved', 'This action was approved'],
  denied: ['Auto-review denied', 'This action wasn’t approved'],
  deniedHigh: ['Auto-review denied high risk', 'This action wasn’t approved because it was assessed as high risk'],
  timedOut: ['Auto-review timed out', 'Auto-review couldn’t reach a decision in time'],
  aborted: ['Auto-review stopped', 'Auto-review ended without a decision'],
};
const REVIEW_STATUS = { inProgress: 'running', approved: 'done', denied: 'failed', timedOut: 'failed', aborted: 'failed' };

/* A command or a file change automatic review denied, as Codex's panel titles its row: the denial in its words, then
   what was denied; '' for another action. */
function declinedTitle(a) {
  const action = a && typeof a === 'object' ? a : {};
  if (action.type === 'command' || action.type === 'execve') return `Command declined by auto-review: ${actionText(action)}`;
  if (action.type === 'applyPatch') {
    const files = Array.isArray(action.files) ? action.files : [];
    return files.length === 1 ? `File change declined by auto-review: ${files[0]}` : `File change declined by auto-review: ${files.length} files`;
  }
  return '';
}

/*
 * The row of one automatic review: { id, title, text, status, detail }, `title` how it went, `text` the action, the
 * sentence that says what the outcome means, and the reviewer's rationale, which Codex's panel shows when the row is
 * opened, and `detail` Codex's own account of it. One review keeps one row (its reviewId), from its start to its end. A
 * denied command or file change is titled as Codex's panel titles it, "Command declined by auto-review: <command>", its
 * text the reason under "Why it was denied".
 */
function reviewOf(method, p) {
  const params = p && typeof p === 'object' ? p : {};
  const r = params.review && typeof params.review === 'object' ? params.review : {};
  const done = /completed$/.test(String(method));
  const status = done ? String(r.status || 'approved') : 'inProgress';
  const key = status === 'denied' && HIGH_RISK.has(String(r.riskLevel || '')) ? 'deniedHigh' : REVIEW_WORDS[status] ? status : done ? 'approved' : 'inProgress';
  const rationale = done && typeof r.rationale === 'string' ? r.rationale.trim() : '';
  const declined = status === 'denied' ? declinedTitle(params.action) : '';
  const [title, sentence] = declined ? [declined, ''] : REVIEW_WORDS[key];
  const text = declined ? ['Why it was denied', rationale || 'No denial reason was provided'].join('\n') : [actionText(params.action), sentence, rationale].filter(Boolean).join('\n');
  return { id: `autoReview:${params.reviewId || params.targetItemId || params.turnId || ''}`, title, text, status: REVIEW_STATUS[status] || 'done',
    detail: { action: params.action || null, review: r, decisionSource: params.decisionSource || null } };
}

/* Codex holding a reply back for a safety check, as Codex's panel says it, with the faster model it may name. */
const BUFFERING_TITLE = 'Giving this request a little extra thought';
const BUFFERING_FASTER = 'If you’d rather not wait, retry with a faster model. It may be less capable of handling complex requests.';
function bufferingOf(p) {
  const params = p && typeof p === 'object' ? p : {};
  const faster = typeof params.fasterModel === 'string' && params.fasterModel.trim() ? params.fasterModel.trim() : '';
  return { title: BUFFERING_TITLE, ...(faster ? { text: `${BUFFERING_FASTER}\nFaster model: ${faster}` } : {}),
    status: params.showBufferingUi ? 'running' : 'done', detail: { model: params.model || '', reasons: params.reasons || [], useCases: params.useCases || [], fasterModel: faster } };
}

/* Approvals by hand after which Codex's panel suggests Approve for me, and its words. */
const NUDGE_AFTER = 3;
const NUDGE_TITLE = 'Want fewer approval prompts?';
const NUDGE_TEXT = 'Codex can automatically approve eligible actions while it works. This may use more credits. Approve for me is in the approval mode menu.';

/*
 * The suggestion of Approve for me in one conversation: note(decision, mode) counts an allowing answer given while the
 * conversation is in Ask for approval mode and returns the row to show on the third, once; null otherwise.
 */
function createNudge() {
  let count = 0;
  let shown = false;
  return {
    note(decision, mode) {
      if (shown || mode !== 'ask' || (decision !== 'allowOnce' && decision !== 'allowSession')) return null;
      count++;
      if (count < NUDGE_AFTER) return null;
      shown = true;
      return { kind: 'autoReviewNudge', title: NUDGE_TITLE, text: NUDGE_TEXT };
    },
  };
}

/* What Codex's panel says when a turn stops for each safety reason, with "Codex" where it says "ChatGPT". */
const STOPS = Object.freeze({
  cyberPolicy: ['This content can’t be shown', 'We take extra care with some cybersecurity requests. If you’re doing authorized security work, apply for Daybreak to get broader access.'],
  misalignmentPolicyViolation: ['Chat ended as a precaution', 'Codex couldn’t confirm the agent was interpreting your instructions correctly. To continue, start a new chat.'],
  tooManyDenials: ['Turn ended by Auto-review', 'This turn reached the limit for denied requests. Add more context or ask Codex to continue without the blocked action.'],
});
/* The row of a turn stopped for a safety reason, or null for any other error. */
function stopOf(p) {
  const e = p && p.error && typeof p.error === 'object' ? p.error : null;
  const kind = e && typeof e.codexErrorInfo === 'string' ? e.codexErrorInfo : '';
  if (!STOPS[kind] || (p && p.willRetry)) return null;
  const [title, text] = STOPS[kind];
  return { kind, title, text, id: `${kind}:${p.turnId || ''}`, status: 'failed' };
}

/* What a denied action was, as Codex's panel says it when automatic review ends the turn. */
function blockedText(a) {
  const action = a && typeof a === 'object' ? a : {};
  switch (action.type) {
    case 'applyPatch': return 'A file edit was blocked';
    case 'requestPermissions': return 'A permission request was blocked';
    case 'writeStdin': return 'Terminal input was blocked';
    case 'networkAccess': return `Network access to ${action.host || action.target || 'the network'} was blocked`;
    case 'mcpToolCall': return `“${action.toolTitle || action.toolName || 'MCP tool'}” was blocked`;
    default: return 'A command was blocked';
  }
}
/* Codex's warning that automatic review ended the turn. */
const TOO_MANY = /rejected too many approval requests/i;
/* The row of a turn automatic review ended, from the last action it denied (a completed review's notification). */
function endedByReviewOf(last) {
  const [title, recovery] = STOPS.tooManyDenials;
  const n = last || {};
  const rationale = String((n.review && n.review.rationale) || '').trim();
  return { kind: 'tooManyDenials', title, text: [blockedText(n.action), rationale, recovery].filter(Boolean).join('\n'), id: `tooManyDenials:${n.turnId || ''}`, status: 'failed' };
}

/* Denied reviews kept per conversation; the oldest are forgotten first. */
const DENIED_KEPT = 20;
const APPROVAL_TITLE = 'Approval recorded';
const APPROVAL_TEXT = 'Records approval for this action and allows one retry. It does not run it.';

/* Codex's own protocol writes its names in snake case: the app-server's camelCase keys of an action, and its
   camelCase values of a kind (unifiedExec), as Codex reads them back. A command and its folder stay as they are. */
const snake = (k) => k.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`);
const KEPT_VALUES = new Set(['command', 'cwd', 'program', 'argv', 'files', 'stdin', 'host', 'target', 'reason', 'server', 'toolName', 'toolTitle', 'connectorName', 'connectorId', 'processId', 'approvalId']);
function snakeAction(a) {
  const out = {};
  for (const [k, v] of Object.entries(a && typeof a === 'object' ? a : {})) {
    out[snake(k)] = typeof v === 'string' && !KEPT_VALUES.has(k) && /^[a-z]+[A-Z]/.test(v) ? snake(v) : v;
  }
  return out;
}

/* The event thread/approveGuardianDeniedAction takes for a denied review: Codex's own account of the assessment. */
function deniedEvent(n) {
  const r = n.review || {};
  return { id: String(n.reviewId || ''), target_item_id: n.targetItemId == null ? null : String(n.targetItemId), turn_id: String(n.turnId || ''),
    status: 'denied', risk_level: r.riskLevel || null, user_authorization: r.userAuthorization || null, rationale: r.rationale == null ? null : String(r.rationale),
    action: snakeAction(n.action) };
}

function create(api) {
  const denied = new Map();
  const note = (id, n) => {
    const list = (denied.get(id) || []).filter((x) => x.reviewId !== n.reviewId);
    list.unshift({ reviewId: String(n.reviewId), n, at: Number(n.completedAtMs) || Date.now() });
    denied.set(id, list.slice(0, DENIED_KEPT));
  };
  return {
    onNotification(method, p) {
      const id = String((p && p.threadId) || '');
      if (!id) return;
      if (method === 'item/autoApprovalReview/completed' && p.reviewId && p.review && p.review.status === 'denied') note(id, p);
      else if (method === 'guardianWarning' && TOO_MANY.test(String(p.message || ''))) {
        const conv = api && api.open ? api.open.get(id) : null;
        const last = (denied.get(id) || [])[0];
        if (conv && typeof conv._emit === 'function') conv._emit({ type: 'other', ...endedByReviewOf(last && last.n), at: Date.now() });
      } else if (method === 'error') {
        const row = stopOf(p);
        const conv = row && api && api.open ? api.open.get(id) : null;
        if (conv && typeof conv._emit === 'function') conv._emit({ type: 'other', ...row, at: Date.now() });
      }
      else if (method === 'thread/deleted') denied.delete(id);
    },
    conversation(conv) {
      const id = String(conv.id);
      return {
        deniedReviews: () => (denied.get(id) || []).map((x) => ({ reviewId: x.reviewId, action: actionText(x.n.action), rationale: String((x.n.review || {}).rationale || ''),
          riskLevel: String((x.n.review || {}).riskLevel || ''), at: x.at })),
        async approveDenied(reviewId) {
          const list = denied.get(id) || [];
          const x = list.find((d) => d.reviewId === String(reviewId));
          if (!x) throw new Error('Codex has no denied action of that review in this conversation.');
          await conv._server.request('thread/approveGuardianDeniedAction', { threadId: id, event: deniedEvent(x.n) });
          denied.set(id, list.filter((d) => d !== x));
          if (typeof conv._emit === 'function') {
            conv._emit({ type: 'other', kind: 'autoReviewApproval', title: APPROVAL_TITLE, text: `${actionText(x.n.action)}\n${APPROVAL_TEXT}`, id: `autoReviewApproval:${x.reviewId}`, status: 'done', at: Date.now() });
          }
          return true;
        },
      };
    },
    dispose() { denied.clear(); },
  };
}

module.exports = { create, mcpApprovalOf, urlRequestOf, settingsAskOf, stopOf, endedByReviewOf, blockedText, declinedTitle, reviewOf, actionText, bufferingOf, createNudge, serverLabel, deniedEvent, NUDGE_AFTER, BUFFERING_TITLE, APPROVAL_TITLE };
