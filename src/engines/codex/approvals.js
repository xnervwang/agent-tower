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
 * request, named as Codex's hooks name the tool (mcp__<server>__<tool>, '' when Codex names no server or no tool), with
 * the answers Codex takes for it: Allow once, Allow this conversation and Always allow as far as `_meta.persist` offers
 * them, and Deny. Codex keeps an Always allow in its own settings, for later calls of that tool. As Codex's panel draws
 * it, a connector's tool (Codex names the connector, `connector_id`, and gives the call's parameters) is headed by the
 * connector's name and asks "Allow <connector> to run <tool> tool?" with the tool's name apart (`toolName`); any other
 * is headed by its server and asks Codex's question as it is. Both carry Codex's rating of the risk (`riskLevel`), its
 * line under the question (`subtitle`) and the call's parameters one by one (`params`).
 *
 * An MCP server asking the user to open a web page (an elicitation of mode 'url') is a request too, urlRequestOf(),
 * asked as the Claude Code panel asks it: MCP server "<name>" asks you to open a link, with the page's address (`url`)
 * and the server's words (`message`), answered Open in browser (the page opens `url`, and answers nothing), I'm done,
 * continue (accept) or Decline (decline). It asks the user to choose, not to let a tool run: it names no tool, and the
 * conversation waits for a choice.
 *
 * reviewOf() is the row of one automatic review of an approval (item/autoApprovalReview/started and completed), its
 * parts as Codex's panel shows them: what the action was, how the review went, and the reviewer's rationale or, without
 * one, the sentence of that outcome.
 *
 * bufferingOf() is the row of Codex holding a reply back for a safety check (model/safetyBuffering/updated).
 *
 * createNudge() counts the approvals the user gives by hand in one conversation while it is in Codex's default mode.
 * As Codex's panel does, it suggests Approve for me after three approvals, and again after three more each time the
 * suggestion is answered or withdrawn, until the user chooses Keep manual approvals.
 *
 * A turn Codex stops for a safety reason (an `error` notification whose codexErrorInfo is cyberPolicy,
 * misalignmentPolicyViolation or tooManyDenials, or whose message is Codex's refusal for biology, which Codex's panel
 * tells by the message: isBio()) gets an `other` row of that kind (bioPolicy for biology) before its end, saying what
 * Codex's panel says above its message box: what happened and what the user can do; for a cybersecurity one whose message
 * carries Markdown's link to Daybreak's page, that message itself, as that panel tells it. Codex's report that the
 * account's conversations were flagged for cybersecurity risk again and again (model/verification naming
 * trustedAccessForCyber) gets an `other` row of kind repeatedBlocks with the words of the banner that panel draws for it,
 * at most once a day for all the conversations, as that panel tells it. A turn automatic review stops after
 * too many denials, which Codex says with a guardianWarning ("rejected too many approval requests") before it
 * interrupts the turn, gets the tooManyDenials row too, naming what the last denial blocked when it is known and why,
 * as Codex's panel does.
 *
 * Codex's safer suggestions after it refused a request for a safety reason (turn/moderationMetadata, recourseOf) get one
 * `other` row of kind safetyRecourse for their turn, which says first that they are being made and then holds them, as
 * Codex's panel draws them in the log; the turn is told stopped for the refusal's domain too (bioPolicy or cyberPolicy),
 * as that panel puts up its banner for it, unless an error told it already. They are taken for the turn that runs only,
 * as that panel takes them.
 *
 * As a part of the engine (src/engines/codex/features.js), it keeps the actions automatic review denied in each open
 * conversation, the ten latest as Codex's panel's /approve lists them, and gives each conversation deniedReviews() (the
 * most recent first: [{ reviewId, action, rationale, riskLevel, at }]) and approveDenied(reviewId), which records the
 * user's approval of that action as Codex's panel's Approve does (thread/approveGuardianDeniedAction): Codex lets the
 * model retry the action once, still through automatic review, and runs nothing itself. It resolves with true and
 * adds nothing to the conversation, as Codex's panel only says so in a toast, and rejects for a review it does not
 * know or that Codex could not record.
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

/* The parameters of a call as Codex's panel lists them, one by one: [{ name, label, value }], from those Codex lists
   for display (tool_params_display, `label` its display_name or else its name), else from tool_params, each labelled
   by its name with a capital; `value` as Codex gives it. */
function paramsOf(meta) {
  const shown = Array.isArray(meta.tool_params_display) ? meta.tool_params_display.filter((p) => p && typeof p.name === 'string' && p.name.trim()) : null;
  if (shown && shown.length) {
    return shown.map((p) => ({ name: p.name.trim(), label: typeof p.display_name === 'string' && p.display_name.trim() ? p.display_name.trim() : p.name.trim(), value: p.value }));
  }
  const params = meta.tool_params && typeof meta.tool_params === 'object' && !Array.isArray(meta.tool_params) ? meta.tool_params : null;
  return params ? Object.entries(params).map(([k, v]) => { const name = k.trim(); return { name: k, label: name ? name[0].toUpperCase() + name.slice(1) : k, value: v }; }) : [];
}
/* The same parameters as lines of text, "Rows: 2". */
const paramLines = (params) => params.map((p) => `${p.label}: ${valueText(p.value)}`).join('\n');

/* Codex's question for an MCP tool's call, which Codex's panel words again for a connector's tool. */
const MCP_QUESTION = /^Allow\s+(.+?)\s+to\s+run\s+tool\s+"([^"]+)"\?$/;
/* How Codex rates the risk of a call it asks to approve (_meta.riskLevel), as Codex's panel reads it. */
const RISK_LEVELS = new Set(['low', 'high']);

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
  /* A connector's tool (Codex names the connector and gives the call's parameters) is headed by the connector, and
     Codex's question is worded again with the tool's name set apart; any other is headed by its server and asks
     Codex's question as it is. */
  const connector = typeof meta.connector_id === 'string' && !!meta.tool_params && typeof meta.tool_params === 'object' && !Array.isArray(meta.tool_params);
  const connectorName = connector ? (typeof meta.connector_name === 'string' && meta.connector_name.trim() ? meta.connector_name.trim() : 'Connector') : '';
  const asked = connector ? MCP_QUESTION.exec(String(params.message || '')) : null;
  const question = asked ? `Allow ${connectorName} to run ${asked[2]} tool?` : lineOf(params.message) || `Allow ${server || 'the server'} to run ${name || 'this tool'}?`;
  const what = String(meta.tool_title || name || 'MCP tool call');
  const listed = paramsOf(meta);
  const details = paramLines(listed);
  const risk = RISK_LEVELS.has(meta.riskLevel) ? meta.riskLevel : '';
  const subtitle = typeof meta.subtitle === 'string' && meta.subtitle.trim() ? meta.subtitle.trim() : '';
  /* A call Codex names no server or no tool of is asked about without a tool's name, as Codex's hooks give it none. */
  const request = { kind: 'other', tool: server && name ? `mcp__${server}__${name}` : '', summary: what, heading: connector ? connectorName : serverLabel(server), title: question,
    ...(asked ? { toolName: asked[2] } : {}), ...(risk ? { riskLevel: risk } : {}), ...(subtitle ? { subtitle } : {}), ...(listed.length ? { params: listed } : {}),
    ...(details ? { detail: details } : {}), choices: choices.map((c) => ({ id: c.id, label: c.label, ...(c.description ? { description: c.description } : {}) })) };
  const answerFor = (d) => {
    const choice = choices.find((c) => c.id === d)
      || (d === 'allowOnce' ? MCP_ALLOW_ONCE : d === 'allowSession' ? (choices.includes(MCP_SESSION) ? MCP_SESSION : MCP_ALLOW_ONCE) : null);
    if (choice) return { ...choice.answer, content: choice.answer.content && { ...choice.answer.content }, _meta: choice.answer._meta && { ...choice.answer._meta } };
    return d === 'cancel' ? { action: 'cancel', content: null, _meta: null } : { ...MCP_DENY.answer };
  };
  return { tool: request.tool, request, choices, answerFor };
}

/* The answers of a server's request to open a link, in the Claude Code panel's words and order. Open in browser only
   opens the page on the page's side; sent as an answer, it goes on as I'm done, continue does. */
const URL_ACCEPT = Object.freeze({ action: 'accept', content: null, _meta: null });
const URL_OPEN = Object.freeze({ id: 'open', label: 'Open in browser', decision: 'allowOnce', answer: URL_ACCEPT });
const URL_DONE = Object.freeze({ id: 'accept', label: 'I’m done, continue', decision: 'allowOnce', answer: URL_ACCEPT });
const URL_DECLINE = Object.freeze({ id: 'decline', label: 'Decline', decision: 'deny', answer: Object.freeze({ action: 'decline', content: null, _meta: null }) });

/* An MCP server's elicitation of mode 'url' as a permission request: { tool, request, choices, answerFor }, or null for
   any other elicitation. */
function urlRequestOf(p) {
  const params = p && typeof p === 'object' ? p : {};
  if (params.mode !== 'url' || typeof params.url !== 'string' || !params.url.trim()) return null;
  const server = String(params.serverName || '').trim();
  const url = params.url.trim();
  const choices = [URL_OPEN, URL_DONE, URL_DECLINE];
  /* The user is asked to choose, not to let a tool run: the request names no tool, and the conversation waits for a
     choice (waitKind). The page lays out the address and the server's words (`url`, `message`) under the title. */
  const request = { kind: 'other', tool: '', title: server ? `MCP server “${server}” asks you to open a link` : 'An MCP server asks you to open a link',
    serverName: server, message: String(params.message == null ? '' : params.message).trim(), url, choices: choices.map((c) => ({ id: c.id, label: c.label })) };
  const answerFor = (d) => {
    const choice = choices.find((c) => c.id === d) || (d === 'allowOnce' || d === 'allowSession' ? URL_DONE : null);
    if (choice) return { ...choice.answer };
    return d === 'cancel' ? { action: 'cancel', content: null, _meta: null } : { ...URL_DECLINE.answer };
  };
  return { tool: '', waitKind: 'choice', request, choices, answerFor };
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

/* What a reviewed action was, as Codex's panel sums it up on the review's row: a command as it is, a program with
   all of its arguments, input sent to a process, the files a patch edits, an MCP tool on its connector or server, an
   address, a permission request with its reason. */
function actionText(a) {
  const action = a && typeof a === 'object' ? a : null;
  if (!action) return 'Request';
  switch (action.type) {
    case 'command': return String(action.command || 'Command');
    case 'execve': return [action.program, ...(Array.isArray(action.argv) ? action.argv : [])].filter((x) => x != null).join(' ') || 'Command';
    case 'applyPatch': {
      const files = Array.isArray(action.files) ? action.files : [];
      return files.length === 1 ? `Editing ${files[0]}` : `Editing ${files.length} files`;
    }
    case 'mcpToolCall': return `MCP ${action.toolName || action.tool || 'tool'} on ${action.connectorName || action.server || 'its server'}`;
    case 'networkAccess': return `Network access to ${action.target || [action.host, action.port].filter(Boolean).join(':') || 'the network'}`;
    case 'requestPermissions': return action.reason == null ? 'Permission request' : `Permission request: ${action.reason}`;
    case 'writeStdin': return `Send input to process ${action.processId == null ? '' : action.processId}: ${action.stdin == null ? '' : action.stdin}`;
    default: return 'Request';
  }
}

/* The command of a reviewed action, for the box Codex's panel shows it in: a command or a program's call, '' for
   another action. */
function commandOf(a) {
  const action = a && typeof a === 'object' ? a : {};
  if (action.type === 'command') return String(action.command || '');
  if (action.type === 'execve') return [action.program, ...(Array.isArray(action.argv) ? action.argv : [])].filter((x) => x != null).join(' ');
  return '';
}

/* Each outcome of a review in the words of Codex's panel: the row's title and the sentence that stands for the
   reviewer's rationale when there is none. */
const REVIEW_WORDS = {
  inProgress: ['Auto-reviewing', 'Checking whether this action can proceed'],
  approved: ['Auto-review approved', 'This action was approved'],
  denied: ['Auto-review denied', 'This action wasn’t approved'],
  deniedHigh: ['Auto-review denied high risk', 'This action wasn’t approved because it was assessed as high risk'],
  timedOut: ['Auto-review timed out', 'Auto-review couldn’t reach a decision in time'],
  aborted: ['Auto-review stopped', 'Auto-review ended without a decision'],
};
const REVIEW_STATUS = { inProgress: 'running', approved: 'done', denied: 'failed', timedOut: 'failed', aborted: 'failed' };
/* Why a command or a file change automatic review denied needs the user, as Codex's panel says it under its row. */
const AUTHORIZATION = 'Requires explicit authorization';
const AUTHORIZATION_HIGH = 'Requires explicit authorization because this action is considered high risk';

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
 * The row of one automatic review: { id, title, text, status, detail, action, verdict, explain, authorization?,
 * command? }, its parts as Codex's panel shows them: `action` what the action was, `verdict` how the review went,
 * `explain` the reviewer's rationale or, without one, the sentence of that outcome, `command` the command reviewed,
 * and `detail` Codex's own account of it, with the id of the call it reviewed (`targetItemId`, the id of that call's
 * row), by which the page tells a review of a call that has a row of its own. `title` is the verdict and `text` the
 * action over the explanation; a denied
 * command or file change is titled as Codex's panel titles it, "Command declined by auto-review: <command>", its text
 * the reason under "Why it was denied", and `authorization` says why it needs the user. One review keeps one row (its
 * reviewId), from its start to its end.
 */
function reviewOf(method, p) {
  const params = p && typeof p === 'object' ? p : {};
  const r = params.review && typeof params.review === 'object' ? params.review : {};
  const done = /completed$/.test(String(method));
  const status = done ? String(r.status || 'approved') : 'inProgress';
  const high = String(r.riskLevel || '') === 'high';
  const key = status === 'denied' && high ? 'deniedHigh' : REVIEW_WORDS[status] ? status : done ? 'approved' : 'inProgress';
  const rationale = done && typeof r.rationale === 'string' ? r.rationale.trim() : '';
  const [verdict, sentence] = REVIEW_WORDS[key];
  const action = actionText(params.action);
  const explain = rationale || sentence;
  const declined = status === 'denied' ? declinedTitle(params.action) : '';
  const command = commandOf(params.action);
  return { id: `autoReview:${params.reviewId || params.targetItemId || params.turnId || ''}`, title: declined || verdict,
    text: declined ? ['Why it was denied', rationale || 'No denial reason was provided'].join('\n') : `${action}\n${explain}`, status: REVIEW_STATUS[status] || 'done',
    detail: { action: params.action || null, review: r, decisionSource: params.decisionSource || null, targetItemId: params.targetItemId == null ? null : String(params.targetItemId) }, action, verdict, explain,
    ...(declined ? { authorization: high ? AUTHORIZATION_HIGH : AUTHORIZATION } : {}), ...(command ? { command } : {}) };
}

/* Codex holding a reply back for a safety check, as Codex's panel says it, with the faster model it may name. */
const BUFFERING_TITLE = 'Giving this request a little extra thought';
const BUFFERING_FASTER = "If you'd rather not wait, retry with a faster model. It may be less capable of handling complex requests.";
function bufferingOf(p) {
  const params = p && typeof p === 'object' ? p : {};
  const faster = typeof params.fasterModel === 'string' && params.fasterModel.trim() ? params.fasterModel.trim() : '';
  return { title: BUFFERING_TITLE, ...(faster ? { text: `${BUFFERING_FASTER}\nFaster model: ${faster}` } : {}),
    status: params.showBufferingUi ? 'running' : 'done', detail: { model: params.model || '', reasons: params.reasons || [], useCases: params.useCases || [], fasterModel: faster } };
}

/* Approvals by hand after which Codex's panel suggests Approve for me, and its words: for a ChatGPT sign-in on the
   openai provider it leaves out that the reviews may use more credits. */
const NUDGE_AFTER = 3;
const NUDGE_TITLE = 'Want fewer approval prompts?';
const NUDGE_TEXT = 'Codex can automatically approve eligible actions while it works. This may use more credits. Approve for me is in the approval mode menu.';
const NUDGE_TEXT_CHATGPT = 'Codex can automatically approve eligible actions while it works. Approve for me is in the approval mode menu.';

/*
 * The suggestion of Approve for me in one conversation: note(decision, counts) adds an approval to the count when `counts`
 * is true (the conversation is in Codex's default mode, conversation.js nudgeCounts) and returns the row to show on the
 * third; null otherwise. dismiss(keep) takes the standing suggestion away, answered or withdrawn, and starts the count
 * again from 0; with `keep` (Keep manual approvals) no answer counts any more. `withoutCredits()` says, when the row is
 * made, whether the conversation is signed in with ChatGPT on the openai provider.
 */
function createNudge({ withoutCredits = () => false } = {}) {
  let count = 0;
  let stands = false;
  let kept = false;
  return {
    note(decision, counts) {
      if (stands || kept || counts !== true || (decision !== 'allowOnce' && decision !== 'allowSession')) return null;
      count++;
      if (count < NUDGE_AFTER) return null;
      stands = true;
      let plain = false;
      try { plain = !!withoutCredits(); } catch (_) { plain = false; }
      return { kind: 'autoReviewNudge', title: NUDGE_TITLE, text: plain ? NUDGE_TEXT_CHATGPT : NUDGE_TEXT };
    },
    dismiss(keep) {
      if (keep === true) kept = true;
      if (!stands) return false;
      stands = false;
      count = 0;
      return true;
    },
    /* Save and restore the count, so that a later conversation host continues from it (conversation.js durable()). */
    snapshot: () => ({ count, stands, kept }),
    restore(s) {
      if (!s || typeof s !== 'object') return;
      count = Number(s.count) > 0 ? Math.floor(Number(s.count)) : 0;
      stands = s.stands === true;
      kept = s.kept === true;
    },
  };
}

/* What Codex's panel says when a turn stops for each safety reason, with "Codex" where it says "ChatGPT". */
const STOPS = Object.freeze({
  cyberPolicy: ['This content can’t be shown', 'We take extra care with some cybersecurity requests. If you’re doing authorized security work, apply for Daybreak to get broader access.'],
  bioPolicy: ['This content can’t be shown', "We've limited access to this content for safety reasons. This type of information may be used to benefit or to harm people. We are continuously refining our work in this area, and you can read more about our approach in our blog post and Model Spec."],
  misalignmentPolicyViolation: ['Chat ended as a precaution', 'Codex couldn’t confirm the agent was interpreting your instructions correctly. To continue, start a new chat.'],
  tooManyDenials: ['Turn ended by Auto-review', 'This turn reached the limit for denied requests. Add more context or ask Codex to continue without the blocked action.'],
});
/* How the message of an error Codex stops a turn with for biology begins, when it is not Codex's JSON with the
   bio_policy code. */
const BIO_STARTS = Object.freeze(["Invalid prompt: we've limited access to this content for safety reasons.", 'This content was flagged for possible biological risk.']);
/* Whether an error's message is Codex's biology refusal, as Codex's panel tells it: the JSON { error: { code,
   message } } of the bio_policy code, or a message (that JSON's, when it is one) that begins as the refusal does. */
function isBio(message) {
  const text = String(message == null ? '' : message);
  let e = null;
  try { const j = JSON.parse(text); if (j && j.error && typeof j.error === 'object' && typeof j.error.message === 'string') e = j.error; } catch (_) { e = null; }
  if (e && e.code === 'bio_policy') return true;
  const said = e ? e.message : text;
  return BIO_STARTS.some((s) => said.startsWith(s));
}
/* The link to Daybreak's page that a cybersecurity refusal's message may carry in Markdown; with it, Codex's panel
   tells that message itself under the banner's title, its links drawn as links. */
const CYBER_PAGE_LINK = '](https://chatgpt.com/cyber)';
/* The row of a turn stopped for a safety reason, or null for any other error. A cybersecurity one whose message carries
   that link has the message as it is for its words, unless `plain`: Codex's panel keeps its own words for a turn it has
   safer suggestions of. */
function stopOf(p, { plain = false } = {}) {
  const e = p && p.error && typeof p.error === 'object' ? p.error : null;
  const info = e && typeof e.codexErrorInfo === 'string' ? e.codexErrorInfo : '';
  const kind = STOPS[info] && info !== 'bioPolicy' ? info : e && isBio(e.message) ? 'bioPolicy' : '';
  if (!kind || (p && p.willRetry)) return null;
  const [title, words] = STOPS[kind];
  const said = typeof e.message === 'string' ? e.message.trim() : '';
  const text = kind === 'cyberPolicy' && !plain && said.includes(CYBER_PAGE_LINK) ? said : words;
  return { kind, title, text, id: `${kind}:${p.turnId || ''}`, status: 'failed' };
}
/* The row of a turn stopped for `kind`, in Codex's own words, for a refusal told only by its suggestions. */
function plainStopOf(kind, turnId) {
  const [title, text] = STOPS[kind];
  return { kind, title, text, id: `${kind}:${turnId || ''}`, status: 'failed' };
}

/* Codex's report that the account's conversations were flagged for possible cybersecurity risk again and again
   (model/verification naming trustedAccessForCyber), in the words of the banner Codex's panel draws for it over the
   message box; that panel draws it at most once a day, for all its conversations. */
const FLAGGED_TITLE = 'Your conversations have multiple flags for possible cybersecurity risk';
const FLAGGED_TEXT = 'Responses may take longer than usual because extra safety checks are on. Change to GPT-5.6 Terra to get faster responses now, or join the Trusted Access for Cyber program.';
const FLAGGED_EVERY_MS = 24 * 60 * 60 * 1000;
/* The row of that report, or null for a model/verification that names no such verification. */
function flaggedOf(p) {
  const v = p && Array.isArray(p.verifications) ? p.verifications : [];
  if (!v.includes('trustedAccessForCyber')) return null;
  return { kind: 'repeatedBlocks', title: FLAGGED_TITLE, text: FLAGGED_TEXT, id: `repeatedBlocks:${(p && p.turnId) || ''}`, status: 'done' };
}

/*
 * Codex's safer suggestions after it refused a request for a safety reason (turn/moderationMetadata), read as Codex's
 * panel reads its `metadata`: { status: 'result', domain, topic, source, suggestions: [{ label, promptText }] } from
 * safety_recourse, the refusal's domain (bio or cyber), its topic, where what was refused came from (the user's
 * request, the assistant's response, a file's content, a web search's result or another tool's) and three
 * suggestions; else { status: 'loading', domain } from safety_block, while the suggestions are made. null for anything
 * else, and for metadata that does not hold to the shape that panel checks: each object with exactly its own keys,
 * schema version 1, topics of the domain's, three suggestions of different prompts, labels of at most 80 characters and
 * prompts of at most 2000 once trimmed, the message the source names of a kind and role that fit the source. A
 * safety_recourse that does not hold to it gives nothing, whatever safety_block says beside it.
 */
const RECOURSE_TOPICS = Object.freeze({
  bio: Object.freeze(['biological_agent_access_and_safeguards', 'biological_agent_growth_or_production', 'risky_biological_experimentation_or_modification',
    'harmful_biological_exposure_or_release', 'risky_biological_activities']),
  cyber: Object.freeze(['unauthorized_account_or_system_access', 'high_risk_cybersecurity_tools', 'sensitive_data_or_private_communications',
    'software_vulnerabilities_or_security_weaknesses', 'risky_cybersecurity_activities']),
});
/* The kinds and roles of the message each source may name: [kind, role]. */
const RECOURSE_MESSAGES = Object.freeze({
  user_request: [['ordinary_message', 'user']],
  assistant_response: [['ordinary_message', 'assistant']],
  file_content: [['file_tool_call', 'assistant'], ['file_tool_result', 'tool']],
  web_search_result: [['web_tool_call', 'assistant'], ['web_tool_result', 'tool']],
  other_tool: [['other_tool_call', 'assistant'], ['other_tool_result', 'tool']],
});
const plainObject = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const onlyKeys = (o, keys) => plainObject(o) && Object.keys(o).every((k) => keys.includes(k)) && keys.every((k) => k in o);
/* A string trimmed, when it is one of 1 to `max` characters then; else null. */
const trimmedOf = (v, max) => { if (typeof v !== 'string') return null; const t = v.trim(); return t.length >= 1 && t.length <= max ? t : null; };
function recourseResult(r) {
  if (!onlyKeys(r, ['schema_version', 'domain', 'topic', 'source', 'source_message', 'suggestions']) || r.schema_version !== 1) return null;
  if (!RECOURSE_TOPICS[r.domain] || !RECOURSE_TOPICS[r.domain].includes(r.topic) || !RECOURSE_MESSAGES[r.source]) return null;
  const m = r.source_message;
  if (!onlyKeys(m, ['id', 'kind', 'role']) || trimmedOf(m.id, 256) === null || !RECOURSE_MESSAGES[r.source].some(([k, role]) => m.kind === k && m.role === role)) return null;
  if (!Array.isArray(r.suggestions) || r.suggestions.length !== 3) return null;
  const suggestions = [];
  for (const s of r.suggestions) {
    if (!onlyKeys(s, ['label', 'prompt_text'])) return null;
    const label = trimmedOf(s.label, 80);
    const promptText = trimmedOf(s.prompt_text, 2000);
    if (label === null || promptText === null) return null;
    suggestions.push({ label, promptText });
  }
  if (new Set(suggestions.map((s) => s.promptText)).size !== 3) return null;
  return { status: 'result', domain: r.domain, topic: r.topic, source: r.source, suggestions };
}
function recourseOf(metadata) {
  if (!plainObject(metadata)) return null;
  if (metadata.safety_recourse != null) return recourseResult(metadata.safety_recourse);
  const b = metadata.safety_block;
  if (!onlyKeys(b, ['domain', 'schema_version', 'status']) || !RECOURSE_TOPICS[b.domain] || b.schema_version !== 1 || b.status !== 'loading') return null;
  return { status: 'loading', domain: b.domain };
}
/* The row of the suggestions: one for a turn, the suggestions taking the place of the line said while they are made. The
   page draws it from its `detail` ({ turnId, recourse }); its title and text say it in words for anything else. */
const RECOURSE_KIND = 'safetyRecourse';
const RECOURSE_LOADING = 'I can’t help with this request. Preparing alternative suggestions…';
const RECOURSE_INTRO = 'Here are a few ways I can help. Choose an option to start a new chat with your earlier context.';
function recourseRow(turnId, r) {
  const loading = r.status === 'loading';
  return { kind: RECOURSE_KIND, id: `${RECOURSE_KIND}:${turnId}`, title: loading ? RECOURSE_LOADING : RECOURSE_INTRO,
    text: loading ? '' : r.suggestions.map((s) => s.label).join('\n'), status: loading ? 'running' : 'done', detail: { turnId: String(turnId), recourse: r } };
}
/* The stop a refusal's domain is, as Codex's panel draws its banner for the turn the suggestions are of. */
const stopKindOf = (domain) => (domain === 'bio' ? 'bioPolicy' : 'cyberPolicy');

/* Acronyms and names Codex's panel writes in its own case when it words a tool's name. */
const NAME_ACRONYMS = new Set(['GH', 'IA', 'MCP', 'API', 'CI', 'CLI', 'LLM', 'PDF', 'PR', 'RCS', 'UI', 'URL', 'SQL', 'TW', 'GPU', 'CPU']);
const NAME_CASES = new Map([['openai', 'OpenAI'], ['openaideveloperdocs', 'OpenAI Developer Docs'], ['openapi', 'OpenAPI'], ['github', 'GitHub'],
  ['imessage', 'iMessage'], ['pagerduty', 'PagerDuty'], ['datadog', 'DataDog'], ['sharepoint', 'SharePoint'], ['sqlite', 'SQLite'], ['fastapi', 'FastAPI']]);
/* A tool's name as a sentence, as Codex's panel words one that has no title: delete_test_user reads Delete test
   user, list_pr_files List PR files. */
function sentenceName(name) {
  return String(name || '').replace(/[_-]+/g, ' ').split(/\s+/).filter(Boolean).map((w, i) => {
    const up = w.toUpperCase();
    if (NAME_ACRONYMS.has(up)) return up;
    if (/s$/i.test(w) && NAME_ACRONYMS.has(w.slice(0, -1).toUpperCase())) return `${w.slice(0, -1).toUpperCase()}s`;
    const low = w.toLowerCase();
    if (NAME_CASES.has(low)) return NAME_CASES.get(low);
    return i === 0 ? low[0].toUpperCase() + low.slice(1) : low;
  }).join(' ');
}

/* What a denied action was, as Codex's panel says it when automatic review ends the turn. */
function blockedText(a) {
  const action = a && typeof a === 'object' ? a : {};
  switch (action.type) {
    case 'applyPatch': return 'A file edit was blocked';
    case 'requestPermissions': return 'A permission request was blocked';
    case 'writeStdin': return 'Terminal input was blocked';
    case 'networkAccess': return `Network access to ${action.host || action.target || 'the network'} was blocked`;
    case 'mcpToolCall': return `“${String(action.toolTitle || '').trim() || sentenceName(action.toolName) || 'MCP tool'}” was blocked`;
    default: return 'A command was blocked';
  }
}
/* Codex's warning that automatic review ended the turn. */
const TOO_MANY = /rejected too many approval requests/i;
/* The row of a turn automatic review ended, from the last action it denied (a completed review's notification): what
   was blocked when that is known, why, and what the user can do. */
function endedByReviewOf(last) {
  const [title, recovery] = STOPS.tooManyDenials;
  const n = last || {};
  const rationale = String((n.review && n.review.rationale) || '').trim();
  return { kind: 'tooManyDenials', title, text: [n.action != null ? blockedText(n.action) : '', rationale, recovery].filter(Boolean).join('\n'), id: `tooManyDenials:${n.turnId || ''}`, status: 'failed' };
}

/* Denied reviews kept per conversation, as many as Codex's panel's /approve lists; the oldest are forgotten first. */
const DENIED_KEPT = 10;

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

/* Turns kept as ended for each conversation, for the suggestions that come after their turn: the latest are kept. */
const ENDED_KEPT = 20;

function create(api) {
  const denied = new Map();
  /* When the report of repeated cybersecurity flags was last told, in any conversation. */
  let flaggedAt = null;
  /* For each conversation: its turn that runs and the turns that ended ({ active, ended }), as Codex's panel follows
     them to take the suggestions of the turn that runs only; the suggestions it was given last ({ turnId, domain,
     status }); and the last turn it was told stopped for a safety reason ({ turnId, from }, `from` the error
     notification, or null for a stop told by the suggestions alone). */
  const turns = new Map();
  const offered = new Map();
  const stops = new Map();
  const note = (id, n) => {
    const list = (denied.get(id) || []).filter((x) => x.reviewId !== n.reviewId);
    list.unshift({ reviewId: String(n.reviewId), n, at: Number(n.completedAtMs) || Date.now() });
    denied.set(id, list.slice(0, DENIED_KEPT));
  };
  const emitTo = (id, row) => {
    const conv = api && api.open ? api.open.get(id) : null;
    if (conv && typeof conv._emit === 'function') conv._emit({ type: 'other', ...row, at: Date.now() });
  };
  const turnsOf = (id) => { let t = turns.get(id); if (!t) { t = { active: null, ended: [] }; turns.set(id, t); } return t; };
  /*
   * Safer suggestions for turn `turnId` (turn/moderationMetadata), taken as Codex's panel takes them: for the turn that
   * runs only, not for one that ended; once there are suggestions, no word that they are being made takes them back,
   * nor anything of another domain. The turn's row of them is given, and the turn is told stopped for its domain, as
   * Codex's panel puts up its banner for it, unless an error told it already; with suggestions, a cybersecurity stop
   * the error told in its own message is told again in Codex's own words, as that panel tells it then.
   */
  function takeRecourse(id, p) {
    const r = recourseOf(p.metadata);
    const turnId = String(p.turnId || '');
    if (!r || !turnId) return;
    const t = turns.get(id);
    if (t && (t.ended.includes(turnId) || (t.active && t.active !== turnId))) return;
    const was = offered.get(id);
    if (was && was.turnId === turnId && (was.domain !== r.domain || (was.status === 'result' && r.status === 'loading'))) return;
    offered.set(id, { turnId, domain: r.domain, status: r.status });
    emitTo(id, recourseRow(turnId, r));
    const st = stops.get(id);
    if (!st || st.turnId !== turnId) {
      stops.set(id, { turnId, from: null });
      emitTo(id, plainStopOf(stopKindOf(r.domain), turnId));
    } else if (r.status === 'result' && st.from) {
      const row = stopOf(st.from, { plain: true });
      if (row) emitTo(id, row);
    }
  }
  return {
    onNotification(method, p) {
      const id = String((p && p.threadId) || '');
      if (!id) return;
      if (method === 'item/autoApprovalReview/completed' && p.reviewId && p.review && p.review.status === 'denied') note(id, p);
      else if (method === 'guardianWarning' && TOO_MANY.test(String(p.message || ''))) {
        const conv = api && api.open ? api.open.get(id) : null;
        const last = (denied.get(id) || [])[0];
        if (conv && typeof conv._emit === 'function') conv._emit({ type: 'other', ...endedByReviewOf(last && last.n), at: Date.now() });
      } else if (method === 'turn/started' && p.turn && p.turn.id != null) {
        turnsOf(id).active = String(p.turn.id);
      } else if (method === 'turn/completed' && p.turn && p.turn.id != null) {
        const t = turnsOf(id);
        const done = String(p.turn.id);
        if (t.active === done) t.active = null;
        t.ended = [...t.ended.filter((x) => x !== done), done].slice(-ENDED_KEPT);
      } else if (method === 'turn/moderationMetadata') {
        takeRecourse(id, p);
      } else if (method === 'error') {
        const turnId = String(p.turnId || '');
        const off = offered.get(id);
        const row = stopOf(p, { plain: !!off && off.turnId === turnId && off.status === 'result' });
        if (!row) return;
        stops.set(id, { turnId, from: p });
        emitTo(id, row);
      } else if (method === 'model/verification') {
        const row = flaggedOf(p);
        const conv = row && api && api.open ? api.open.get(id) : null;
        const now = Date.now();
        if (!conv || typeof conv._emit !== 'function' || (flaggedAt !== null && now - flaggedAt < FLAGGED_EVERY_MS)) return;
        flaggedAt = now;
        conv._emit({ type: 'other', ...row, at: now });
      }
      else if (method === 'thread/deleted') { denied.delete(id); turns.delete(id); offered.delete(id); stops.delete(id); }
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
          return true;
        },
      };
    },
    dispose() { denied.clear(); turns.clear(); offered.clear(); stops.clear(); },
  };
}

module.exports = { create, mcpApprovalOf, urlRequestOf, settingsAskOf, stopOf, isBio, endedByReviewOf, blockedText, declinedTitle, reviewOf, actionText, sentenceName,
  bufferingOf, createNudge, serverLabel, deniedEvent, flaggedOf, recourseOf, recourseRow, NUDGE_AFTER, BUFFERING_TITLE, FLAGGED_TITLE, FLAGGED_EVERY_MS,
  RECOURSE_KIND, RECOURSE_LOADING, RECOURSE_INTRO };
