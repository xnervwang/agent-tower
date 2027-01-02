// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Turns what OpenCode sends over ACP for one session into contracts.js AgentEvents. Pure: no I/O, the clock comes in.
 *
 * A live turn is one session/prompt: the caller says when it starts and passes the prompt's result to end it. While
 * replaying session/load, a user message (chunks sharing a messageId) starts the next turn instead.
 *
 * Text a plugin adds for the model only (a work-plan line, a turn-end note) arrives as a user chunk annotated with
 * `audience: ["assistant"]` (1.x); it becomes a userMessage with `synthetic: true` and never starts a turn. The work plan
 * plugin on 2.x wraps its turn-end reminder in a <system-update> block; 2.4.1 neither streams nor replays it over ACP,
 * and a user chunk that starts with one is taken the same way, in case a later OpenCode sends it.
 *
 * usage_update reports the session's running cost, while an AgentEvent usage holds the cost of one call, so each usage
 * event gets the difference from the last total seen.
 *
 * OpenCode says nothing of how long the model thought. Live, a thought runs from its first chunk until an event of
 * another kind comes, or a chunk of another reply's thinking, or the turn ends: then a reasoning event without words
 * carries its `durationMs`, the way Claude Code's engine reports a thinking block that streamed, so that a page drawn
 * again from the conversation's events still writes "Thought for Ns". A replay's comes from the export (times.js).
 *
 * Nor does OpenCode say when a part of the reply's text is whole: ACP has text chunks and no end of one. Live, the text
 * a reply is writing is whole once something other than its next chunk comes: a call, the first sign of which is the
 * pending tool_call OpenCode sends as the model starts writing the call's input, long before the call can run; the
 * model's thinking; a permission request; a compaction; a note for the model; text of another reply; or the turn's
 * end, unless it failed or was stopped. A `textEnd` with the reply's `replyId` then goes before it
 * (src/engines/contract.js), so that a page holding back the end of the text draws it at once rather than when the
 * call's row comes. A usage, title or retry update ends nothing, and neither does a replay, whose text is whole.
 *
 * OpenCode 2.x reports a retry it has scheduled as a session_info_update whose _meta["opencode/retry"] holds the next
 * attempt, and clears it with null when that attempt starts. Each becomes a `retry` event; the clearing one has
 * attempt 0. A retry carries its reason in the Claude Code panel's terms (retryReason()), or else the error's message.
 *
 * With the client capability session.compaction, 2.x reports compacting as compaction_update (in_progress, then
 * completed with the summary, failed or cancelled) and streams the summary in compaction_summary_chunk; these become
 * `compaction` events, the chunks kept only for a completed update that carries no summary. A replay holds the
 * completed update where the compaction happened; it ends the replayed turn before it.
 *
 * The userMessage event of a replayed user message has the `messageId` OpenCode gave it; a live one has none, since
 * session/prompt answers with no id. A notice Agent Tower sent the conversation on its own (tower-turns.js NOTICE_HEAD),
 * live or replayed, is `synthetic` too: the user did not write it, and the chat page draws it as Agent Tower's.
 *
 * A user message's images and files come back in a replay as image and resource_link chunks of the same messageId, and
 * a PDF or a text file sent with it (index.js documentBlocks()) as a resource chunk of its data under a file:// name; a
 * file whose text was sent along comes back as part of the text, the way OpenCode wrote it for the model: a line
 * `[<absolute path>:<first line>]` and the text after it. Such parts are taken off the replayed text and named as
 * selections again.
 *
 * A replay has no elicitation/create for the question tool's questions, only the call: its input holds the
 * questions and its result the answers (rawOutput.metadata.answers), or the error that says the user dismissed the
 * form. Such a call gets back its `question` event, already settled, between its toolCall and toolResult, so the
 * conversation shows the same answered card as before.
 *
 * Nor does a replay hold the permission requests and their answers. A call the user denied on its card failed with
 * OpenCode's words for that (DECLINED_ERRORS), which the replay gives as its rawOutput.error and its last content; its
 * toolResult gets `outcome: 'declined'`, so that it is drawn as when its turn ran, where the request's answer marked it
 * (view-model.js).
 *
 * The mapper keeps the newest TOOLS_KEPT calls, letting go of the oldest finished one when another comes, and a
 * finished call's input only while it is short (keptInput()), so that a long conversation's calls do not pile up in
 * memory. snapshot() gives the mapper's state as JSON and restore() takes it back, for a conversation host that takes
 * the program on after another (index.js adopt()).
 *
 * `dialect` names the agent: 'opencode' (the default), or 'antigravity' for agy acp (src/antigravity/), which speaks
 * plain ACP. Everything above that comes from OpenCode alone is left out in the latter: the retry in
 * _meta["opencode/retry"], the placeholder titles, the question tool and its form, the <system-update> note, the
 * inline lines of a selection, the names bash and shell, the declined words, and rawOutput.metadata.
 */
const { fileURLToPath } = require('url');
const { isTowerNotice } = require('./tower-turns');

const STOP = Object.freeze({
  end_turn: 'endTurn',
  max_tokens: 'maxTokens',
  max_turn_requests: 'maxTokens',
  refusal: 'refused',
  cancelled: 'aborted',
});

const DEFAULT_TITLE = /^(New session|Child session) - \d{4}-\d\d-\d\dT[\d:.]+Z$/;
const TOOLS_KEPT = 2000;
const INPUT_KEPT = 2000;
/* A finished call's input as the mapper keeps it: whole while its JSON is at most INPUT_KEPT characters, else {}. */
const keptInput = (input) => { try { return JSON.stringify(input || {}).length <= INPUT_KEPT ? input || {} : {}; } catch (_) { return {}; } };
const RETRY_META = 'opencode/retry';
/* The kinds of event that end the thought the model is writing (timeThoughts()). */
const ENDS_THOUGHT = new Set(['text', 'toolCall', 'toolResult', 'userMessage', 'compaction', 'permission', 'turnEnd']);
/* The kinds of event that end the text a reply is writing (endText()); a reasoning event ends it only with words. */
const ENDS_TEXT = new Set(['toolCall', 'toolResult', 'question', 'userMessage', 'compaction', 'permission', 'turnEnd']);

function normalizeTitle(t) {
  const s = typeof t === 'string' ? t.trim() : '';
  return DEFAULT_TITLE.test(s) ? '' : s;
}

const num = (v) => (typeof v === 'number' && isFinite(v) && v > 0 ? v : 0);

/* The assistant message a chunk's messageId names, 2.x's `:<kind>:<n>` after a reasoning chunk's taken off; '' for none
   and for a part's id, which 1.x may give instead. */
const replyIdOf = (mid) => {
  const id = typeof mid === 'string' ? mid.split(':')[0] : '';
  return /^msg_/.test(id) ? id : '';
};

/* The types OpenCode gives a limit of the account's, which waiting does not lift (packages/core/src/session/
   to-session-error.ts): a failed prompt carries its type in its error's data.errorName, an export in the error's
   `type`. OpenCode's ACP fails a prompt of type provider.quota with the code QUOTA_CODE (packages/cli/src/acp/error.ts). */
const LIMIT_TYPES = new Set(['provider.quota', 'provider.chatgpt-limit', 'provider.chatgpt-workspace-limit', 'provider.go-limit', 'provider.free-limit',
  'provider.budget-limit', 'provider.model-budget-limit']);
const QUOTA_CODE = -32003;
/* The words of such a limit, for an error that names no type: a quota, a plan's or a workspace's usage limit, a spend
   limit or cap, credits run out. */
const LIMIT_WORDS = /\bquota\b|\busage limits?\b|\bspend(?:ing)? (?:limit|cap)\b|\bcredit balance\b|\bexhausted your capacity\b/i;
const SIGN_IN_WORDS = /authenticat|credential|not authorized|unauthori[sz]ed|security token|expired token|sign in|login/i;
/* A rate limit is told before a conversation too long: Bedrock words its ThrottlingException "Too many tokens[ per day],
   please wait before trying again.", which also holds the words of an overflow. */
const THROTTLED = /throttl|rate.?limit|too many requests|too many tokens(?: per day)?, please wait|\b429\b/i;
/* A model the account may not use, that the provider does not serve so, or that does not exist; Bedrock's base model
   ID of a model it serves only through an inference profile ("… with on-demand throughput isn’t supported"). */
const MODEL_NOT_ENABLED = /model access|don'?t have access to the model|not enabled|use case details|model identifier is invalid|model.*not.*(available|found|supported)|on-demand throughput isn[’']t supported|\bmodel\b[^.\n]*\bdoes not exist|model_not_found/i;

/* Whether an error says OpenCode's ACP has stopped reading the events of its own server (packages/cli/src/acp/catalog.ts
   and sessions.ts, in 2.4.1 and 2.6.7 alike), and why: an event was larger than the 10485760 bytes its stream reader
   takes (effect's Sse), which fails the turn it came in with an error named SseError, or the stream is gone
   (ServerUnavailable). OpenCode opens neither stream again, so its model list and the model chosen stop following it
   until it starts again, which its engine then does (index.js). The model is not at fault. */
const STREAM_LOST = { SseError: 'one of its events was larger than the 10 MB OpenCode reads', ServerUnavailable: '' };
const STREAM_LOST_WORDS = /Pending SSE event exceeded|OpenCode server is unavailable/i;
function streamLost(message, data) {
  const type = data && typeof data === 'object' && typeof data.errorName === 'string' ? data.errorName : '';
  if (Object.prototype.hasOwnProperty.call(STREAM_LOST, type)) return { why: STREAM_LOST[type] };
  return STREAM_LOST_WORDS.test(String(message || '')) ? { why: /Pending SSE/i.test(String(message)) ? STREAM_LOST.SseError : '' } : null;
}

/* ProviderError from an error message OpenCode or the model API gave. `code` 'stuck' marks a turn the extension ended
   after OpenCode failed to stop it (index.js watchStop), 'notStarted' one whose OpenCode did not start (index.js
   finish); `notInstalled` names the engine of one that did not start because its program is not installed
   (notInstalledOf), which is an error of kind 'notInstalled' with notInstalled true and that engine. `data` is what
   OpenCode said of the error besides its words: { errorName, status }, its type and the provider's HTTP status, which
   tell a limit of the account's, a rate limit and a refused sign-in before the words do. A refused sign-in whose words
   say the model is not open to the account is a model not enabled (Bedrock answers that with a 403). */
function toProviderError(message, code, notInstalled = '', data = null) {
  const m = String(message || 'OpenCode reported an error');
  if (code === 'notStarted' && notInstalled) return { kind: 'notInstalled', message: m, notInstalled: true, engine: notInstalled };
  if (code === 'stuck') return { kind: 'stuck', message: m };
  if (code === 'notStarted') return { kind: 'notStarted', message: m };
  const lost = streamLost(m, data);
  if (lost) {
    return { kind: 'disconnected', message: `OpenCode lost the connection to its own server${lost.why ? `: ${lost.why}` : ''}. Agent Tower starts OpenCode again once no turn is running; then send your message again.` };
  }
  const d = data && typeof data === 'object' ? data : {};
  const type = typeof d.errorName === 'string' ? d.errorName : '';
  const status = Number(d.status) || 0;
  const signIn = type === 'ProviderAuthError' || /\bauth/i.test(type) || SIGN_IN_WORDS.test(m);
  const kind =
    /aborted|cancel/i.test(m) ? 'aborted'
      : LIMIT_TYPES.has(type) || code === QUOTA_CODE || LIMIT_WORDS.test(m) ? 'usageLimit'
        : signIn ? (MODEL_NOT_ENABLED.test(m) ? 'modelNotEnabled' : 'auth')
          : type === 'provider.rate-limit' || status === 429 || THROTTLED.test(m) ? 'throttled'
            : MODEL_NOT_ENABLED.test(m) ? 'modelNotEnabled'
              : /context|too long|too many tokens|prompt is too long|input.*length/i.test(m) ? 'contextTooLong'
                : /access ?denied|forbidden|\b403\b|permission/i.test(m) ? 'permission'
                  : /content filter|refus|safety/i.test(m) ? 'refused'
                    : /invalid|validation|bad request|\b400\b/i.test(m) || code === -32602 ? 'badRequest'
                      : 'unavailable';
  return { kind, message: m };
}

/* What a turn's error keeps of the EngineError or OpenCodeError its program's start failed with: notInstalled and the
   engine, where the engine's own search found no program (chat/src/antigravity/program.js, chat/src/opencode/server.js). */
const notInstalledOf = (e) => (e && e.notInstalled === true && typeof e.engine === 'string' && e.engine ? { notInstalled: true, engine: e.engine } : {});

function contentText(content) {
  if (!Array.isArray(content)) return '';
  const out = [];
  for (const c of content) {
    if (!c || typeof c !== 'object') continue;
    if (c.type === 'content' && c.content && c.content.type === 'text') out.push(String(c.content.text || ''));
    else if (c.type === 'diff') out.push(`Edited ${c.path || ''}`.trim());
    else if (c.type === 'terminal') out.push(`[terminal ${c.terminalId || ''}]`);
  }
  return out.join('\n');
}

function diffOf(content) {
  if (!Array.isArray(content)) return null;
  const d = content.find((c) => c && c.type === 'diff' && typeof c.path === 'string');
  if (!d) return null;
  return { path: d.path, before: typeof d.oldText === 'string' ? d.oldText : '', after: typeof d.newText === 'string' ? d.newText : '' };
}

const firstLine = (s) => String(s || '').split('\n')[0].slice(0, 200);

function forModelOnly(content) {
  const a = content && content.annotations && content.annotations.audience;
  return Array.isArray(a) && a.length > 0 && !a.includes('user');
}

const PLUGIN_NOTE = /^\s*<system-update>/;

const KIND_TOOL = Object.freeze({ execute: 'bash', edit: 'edit', delete: 'delete', move: 'move', read: 'read', search: 'search', fetch: 'webfetch', think: 'think' });

/* 2.x names the tool; 1.x puts the name in the first title of a live call but a human title (`ls -la`) in replays. */
/* Whether call `t` runs a shell command: OpenCode 1's bash, OpenCode 2's shell, or any call of kind 'execute'. */
const SHELL_TOOLS = new Set(['bash', 'shell']);
const isShell = (t) => SHELL_TOOLS.has(t.name) || t.kind === 'execute';

/*
 * The skill OpenCode's skill tool loaded in call `t`, from its result's metadata `meta` and words `text`: { name, file },
 * `file` the skill's SKILL.md ('' when not known). The metadata names the skill and the folder of its SKILL.md (`dir`,
 * `directory` in OpenCode's newer tool), and the words end with that folder after "Base directory for this skill: ". A
 * call is the skill tool's by its name, or, where a replay names it by its title, by metadata that names a skill and a
 * folder. null for any other call.
 */
const SKILL_BASE = /^Base directory for this skill: (.+)$/m;
function skillOf(t, meta, text) {
  const m = meta && typeof meta === 'object' ? meta : {};
  const dirOf = (v) => (typeof v === 'string' && v.trim() ? v.trim() : '');
  const said = SKILL_BASE.exec(String(text || ''));
  const dir = dirOf(m.dir) || dirOf(m.directory) || (said ? dirOf(said[1].replace(/^file:\/\//, '')) : '');
  const input = t.input && typeof t.input === 'object' ? t.input : {};
  const name = [m.name, input.name, input.id].find((v) => typeof v === 'string' && v.trim());
  if (!name || (t.name !== 'skill' && !(dirOf(m.name) && (dirOf(m.dir) || dirOf(m.directory))))) return null;
  const folder = dir.replace(/[\\/]+$/, '');
  return { name: name.trim(), file: folder ? `${folder}${folder.includes('\\') && !folder.includes('/') ? '\\' : '/'}SKILL.md` : '' };
}

/* A title that is a tool's name, not words about the call. */
const OWN_NAME = /^[A-Za-z_][\w.-]{0,40}$/;
/* Whether call `tc` is named only by its kind: it has no name and its title is words about it, as agy's calls are. */
function namedByKind(tc) {
  const title = tc && typeof tc.title === 'string' ? tc.title : '';
  return !(tc && typeof tc.name === 'string' && tc.name) && !OWN_NAME.test(title);
}
/* The name of call `tc` by its kind: an edit whose diff makes a file, with no text before it, is a write, as its
   request's card calls it (permissionRequest). */
function kindName(tc) {
  const name = (tc && KIND_TOOL[tc.kind]) || '';
  if (name !== 'edit') return name;
  const diff = diffOf(tc.content);
  return diff && diff.before === '' ? 'write' : name;
}

function toolNameOf(tc) {
  if (tc && typeof tc.name === 'string' && tc.name) return tc.name;
  const title = tc && typeof tc.title === 'string' ? tc.title : '';
  if (OWN_NAME.test(title)) return title;
  return kindName(tc) || title || 'tool';
}

/* contracts.js PermissionRequest from session/request_permission's toolCall. `toolName` is the name the call was first
   seen with; without it the name is read from `toolCall`. */
function permissionRequest(toolCall, toolName) {
  const tc = toolCall || {};
  const raw = tc.rawInput && typeof tc.rawInput === 'object' ? tc.rawInput : {};
  const loc = Array.isArray(tc.locations) && tc.locations[0] && tc.locations[0].path;
  const tool = toolName || toolNameOf(tc);
  const title = typeof tc.title === 'string' ? tc.title : '';
  switch (tc.kind) {
    case 'execute': {
      const command = typeof raw.command === 'string' ? raw.command : title;
      const out = { kind: 'command', tool, summary: `Run ${firstLine(command)}`, command };
      if (typeof raw.description === 'string' && raw.description) out.detail = raw.description;
      return out;
    }
    case 'edit':
    case 'delete':
    case 'move': {
      const diff = diffOf(tc.content);
      const p = (diff && diff.path) || raw.filepath || raw.filePath || loc || title;
      const write = tool === 'write' || (diff && diff.before === '');
      const out = { kind: write ? 'write' : 'edit', tool, summary: `${write ? 'Write' : 'Edit'} ${p}`, path: p };
      if (diff) out.diff = diff; else if (typeof raw.diff === 'string') out.detail = raw.diff;
      return out;
    }
    case 'read':
    case 'search': {
      const p = raw.filePath || raw.filepath || raw.path || loc || title;
      return { kind: 'read-outside', tool, summary: `${tc.kind === 'read' ? 'Read' : 'Search'} ${p}`, path: p };
    }
    default: {
      const out = { kind: 'other', tool, summary: title || tool };
      const detail = Object.keys(raw).length ? JSON.stringify(raw) : '';
      if (detail) out.detail = detail.slice(0, 2000);
      if (loc) out.path = loc;
      return out;
    }
  }
}

/* { models: contracts.js ModelInfo[], current } from ACP's model config option. The catalog numbers are not in ACP: a
 * context window is filled in once a usage_update has reported it for that model, prices never are (OpenCode reports
 * the cost). */
function modelsFromConfig(configOptions, contextWindows = {}) {
  const opt = Array.isArray(configOptions) ? configOptions.find((o) => o && (o.id === 'model' || o.category === 'model')) : null;
  if (!opt || !Array.isArray(opt.options)) return { models: [], current: '' };
  const flat = [];
  for (const o of opt.options) {
    if (o && Array.isArray(o.options)) flat.push(...o.options); else if (o) flat.push(o);
  }
  const models = flat.filter((o) => typeof o.value === 'string' && o.value).map((o) => {
    const value = o.value;
    const slash = value.indexOf('/');
    const providerId = slash > 0 ? value.slice(0, slash) : '';
    const invokeId = slash > 0 ? value.slice(slash + 1) : value;
    const label = String(o.name || value);
    const ls = label.indexOf('/');
    const vendor = ls > 0 ? label.slice(0, ls) : providerId;
    const name = ls > 0 ? label.slice(ls + 1) : label;
    const window = num(contextWindows[value]);
    return {
      id: value,
      invokeId,
      name,
      vendor,
      providerId,
      contextWindow: window,
      maxOutputTokens: 0,
      supports: { tools: true, parallelTools: true, images: true, documents: false, temperature: true, promptCache: false, reasoning: 'none' },
      known: false,
    };
  });
  return { models, current: typeof opt.currentValue === 'string' ? opt.currentValue : '' };
}

const COMPACTION = Object.freeze({ in_progress: 'running', completed: 'completed', failed: 'failed', cancelled: 'cancelled' });

function blocksText(blocks) {
  if (!Array.isArray(blocks)) return '';
  return blocks.map((b) => (b && b.type === 'text' && typeof b.text === 'string' ? b.text : '')).join('');
}

/* The path a file:// URI names, or '' for any other URI. */
function pathOfUri(uri) {
  if (typeof uri !== 'string' || !uri.startsWith('file://')) return '';
  try { return fileURLToPath(uri.replace(/#.*$/, '')); } catch (_) { return ''; }
}

/* OpenCode's lines for a selection sent with its text (2.4.1, `Wh()`): "\n[<absolute path>:<line>]\n<text>". */
const SELECTION_PART = /\n\[((?:[A-Za-z]:)?[\\/][^\]\n]*?)(?::(\d+))?\]\n/g;

/* { text, shown }: the replayed text up to the first selection OpenCode wrote into it, and those selections, each
   with the text that went for it: its "[<path>:<line>]" line and its lines, up to the next one. */
function splitSelections(text) {
  const t = String(text || '');
  const found = [...t.matchAll(SELECTION_PART)];
  if (!found.length) return { text: t, shown: [] };
  const shown = found.map((m, i) => {
    const name = m[1].split(/[\\/]/).pop();
    const sent = t.slice(m.index + 1, i + 1 < found.length ? found[i + 1].index : t.length);
    return { kind: 'selection', name: m[2] ? `${name}:${m[2]}` : name, path: m[1], text: sent };
  });
  return { text: t.slice(0, found[0].index), shown };
}

/* The base64 above which an image attachment goes without its data, as the Claude Code engine's does; the page then
   draws a placeholder of the same size. */
const IMAGE_DATA_MAX = 2 * 1024 * 1024;

/* An image attachment as the chat page draws it: { kind, name, mediaType, data }, the data left out when it is missing
   or too long. */
function imageAttachment(name, mediaType, data) {
  const a = { kind: 'image', name: String(name || 'image') };
  if (typeof mediaType === 'string' && mediaType) a.mediaType = mediaType;
  if (typeof data === 'string' && data && data.length <= IMAGE_DATA_MAX) a.data = data;
  return a;
}

/* A user message's attachment as the chat page names it, from a replayed chunk: a resource of a PDF or of text is a
   document, named by the last part of its name, without its data (src/engines/contract.js Attachment). */
function attachmentOf(content) {
  if (!content || typeof content !== 'object') return null;
  if (content.type === 'image') return imageAttachment('image', content.mimeType, content.data);
  if (content.type === 'resource' && content.resource && typeof content.resource === 'object') {
    const r = content.resource;
    const type = String(r.mimeType || '').toLowerCase();
    if (type !== 'application/pdf' && !type.startsWith('text/')) return null;
    const uri = typeof r.uri === 'string' ? r.uri : '';
    let name = uri.replace(/[?#].*$/, '').split(/[\\/]/).pop() || '';
    try { name = decodeURIComponent(name); } catch (_) { /* as it is */ }
    const size = typeof r.blob === 'string' ? Buffer.byteLength(r.blob, 'base64') : typeof r.text === 'string' ? Buffer.byteLength(r.text, 'utf8') : 0;
    return { kind: 'document', name: name || 'Document', mediaType: type === 'application/pdf' ? type : 'text/plain', size };
  }
  if (content.type === 'resource_link' && typeof content.uri === 'string') {
    const p = pathOfUri(content.uri);
    return { kind: 'file', name: String(content.name || (p ? p.split(/[\\/]/).pop() : content.uri)), path: p };
  }
  return null;
}

/*
 * The reason for an OpenCode retry, as one of those the working line names (media/retry-note.js REASONS), from the
 * ProviderError `pe` of the retry's error `e` ({ type, message, status }): 'overloaded' for a status of 529, Anthropic's
 * overloaded status; 'serverError' for any other status of 500 or above, or an error of no particular kind and no
 * status; '' for any other, such as a rate limit, a failed sign-in, a model not enabled or another status under 500,
 * whose retry then shows the error's own words, as OpenCode's TUI shows a retry's ("Retrying in 3s · attempt 1 ·
 * Too many tokens, please wait before trying again.", packages/tui/src/routes/session/index.tsx AssistantRetry). A
 * provider OpenCode could not reach (2.x's provider.transport) is not a server error, so its words are shown too.
 */
function retryReason(pe, e) {
  const status = e && typeof e === 'object' ? Number(e.status) || 0 : 0;
  if (status === 529) return 'overloaded';
  if (status >= 500) return 'serverError';
  if (status || pe.kind === 'throttled') return '';
  if (pe.kind === 'unavailable' && !(e && typeof e === 'object' && e.type === 'provider.transport')) return 'serverError';
  return '';
}

/* AgentEvent retry from _meta["opencode/retry"]: { attempt, nextRetryAt, error: { type, message, status } }. */
function retryEvent(r, at) {
  if (!r || typeof r !== 'object') return { type: 'retry', attempt: 0, at };
  const e = r.error;
  const pe = toProviderError(typeof e === 'string' ? e : e && e.message, undefined, '', e && typeof e === 'object' ? { errorName: e.type, status: e.status } : null);
  const next = Date.parse(r.nextRetryAt || '');
  const waitMs = Number.isFinite(next) ? Math.max(0, next - at) : num(r.retryAfterMs);
  const reason = retryReason(pe, e);
  return { type: 'retry', attempt: num(r.attempt) || 1, waitMs, error: pe, at, ...(reason ? { reason } : { cause: pe.message }) };
}

const QUESTION_TOOL = 'question';
const DISMISSED = 'The user dismissed this question';
const QUESTION_TITLE = 'Questions';

/* The error OpenCode records for a call the user denied on its permission request: 2.4.1's session processor fails
   such a call with the first, OpenCode 1.x with the second. Its other failures have words of their own, such as 2.4.1's
   "Interaction cancelled because the location shut down". */
const DECLINED_ERRORS = Object.freeze(['The user declined this tool call', 'The user rejected permission to use this specific tool call.']);
/* 'declined' for a call that failed with one of DECLINED_ERRORS, '' for any other error. */
const outcomeOfError = (error) => (typeof error === 'string' && DECLINED_ERRORS.includes(error.trim()) ? 'declined' : '');

/* OpenCode numbers a question tool call's questions by their place, so one that is not an object keeps its place and
   is passed over. */
const questionsOf = (input) => (input && Array.isArray(input.questions) ? input.questions : []);
const asks = (q) => !!q && typeof q === 'object';
const labelsOf = (q) => (Array.isArray(q.options) ? q.options.filter((o) => o && typeof o.label === 'string').map((o) => o.label) : []);
const defined = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined));

/*
 * The form (elicitation/create's requestedSchema) that OpenCode 2.4.1 shows for its question tool, built from the
 * call's input the way OpenCode builds it: for question i a property q<i> titled with the header and described by the
 * question, a string of oneOf for one answer or an array whose items are anyOf for several (`multiple`), and
 * q<i>_custom beside it for an answer of the user's own. Null when the input asks nothing.
 */
function questionSchema(input) {
  const list = questionsOf(input);
  if (!list.some(asks)) return null;
  const properties = {};
  list.forEach((q, i) => {
    if (!asks(q)) return;
    const key = `q${i}`;
    const title = typeof q.header === 'string' ? q.header : undefined;
    const options = (Array.isArray(q.options) ? q.options : []).filter((o) => o && typeof o.label === 'string')
      .map((o) => defined({ const: o.label, title: o.label, description: typeof o.description === 'string' ? o.description : undefined }));
    const head = defined({ title, description: typeof q.question === 'string' ? q.question : undefined });
    const several = q.multiple === true;
    properties[key] = several ? { type: 'array', ...head, items: { anyOf: options } } : { type: 'string', ...head, oneOf: options };
    properties[`${key}_custom`] = { type: 'string', title: `${title === undefined ? key : title} (other)`, description: several ? 'Add your own answer' : 'Type your own answer' };
  });
  return { type: 'object', properties, required: [] };
}

/*
 * The answers OpenCode recorded for its question tool (one list of strings per question) as the content of the form
 * questionSchema() builds: the options picked under q<i>, and any other answer, which the user typed, under
 * q<i>_custom.
 */
function questionContent(input, answers) {
  const content = {};
  const list = questionsOf(input);
  list.forEach((q, i) => {
    if (!asks(q)) return;
    const got = Array.isArray(answers) && Array.isArray(answers[i]) ? answers[i].filter((a) => typeof a === 'string' && a) : [];
    if (!got.length) return;
    const labels = labelsOf(q);
    const key = `q${i}`;
    const picked = got.filter((a) => labels.includes(a));
    const own = got.filter((a) => !labels.includes(a));
    if (q.multiple === true) {
      if (picked.length) content[key] = picked;
      if (own.length) content[`${key}_custom`] = own.join(', ');
    } else if (own.length) {
      content[`${key}_custom`] = own[0];
    } else {
      content[key] = picked[0];
    }
  });
  return content;
}

/*
 * Null for a call that asked nothing, or that failed other than by the user dismissing the form, as when OpenCode
 * could not show the form.
 */
function settledQuestion(toolId, input, ended) {
  const schema = questionSchema(input);
  if (!schema || !ended) return null;
  const ev = { type: 'question', requestId: `history:${toolId}`, toolId, message: QUESTION_TITLE, schema };
  if (Array.isArray(ended.answers)) return { ...ev, settled: 'accept', answer: questionContent(input, ended.answers) };
  if (ended.error === DISMISSED) return { ...ev, settled: 'cancel' };
  return null;
}

const DIALECTS = Object.freeze(['opencode', 'antigravity']);

function createMapper({ now = Date.now, dialect = 'opencode' } = {}) {
  if (!DIALECTS.includes(dialect)) throw new TypeError(`createMapper: no dialect ${String(dialect)}`);
  const oc = dialect === 'opencode';
  const titleOf = oc ? normalizeTitle : (t) => (typeof t === 'string' ? t.trim() : '');
  const shell = oc ? isShell : (t) => t.kind === 'execute';
  let turn = null;
  let replaying = false;
  let replayCount = 0;
  let pendingUser = '';
  let pendingAttachments = [];
  let lastUserMessage = null;
  let noteMessage = null;
  let lastCost = null;
  let lastUsed = 0;
  let contextWindow = 0;
  /* The thought the model is writing live: the reply it is part of and when its first chunk came. */
  let thought = null;
  /* The text a reply is writing live, { reply }, until something ends it (endText()). */
  let texting = null;
  const tools = new Map();
  const summaries = new Map();

  /* Call `t` added as `id`; past TOOLS_KEPT calls, the oldest finished one is let go of (the oldest of all when none
     has finished). A call let go of is one the mapper no longer knows: an update that comes for it later starts it
     anew. */
  function keepTool(id, t) {
    tools.set(id, t);
    if (tools.size <= TOOLS_KEPT) return;
    let oldest = null;
    for (const [k, v] of tools) {
      if (oldest === null) oldest = k;
      if (v.done) { oldest = k; break; }
    }
    tools.delete(oldest);
  }

  /* `out`, with the open thought timed as the top of this file says; live only. A chunk of thinking ends the thought
     when the two name different replies, as a page then starts a new thinking row (view-model.js addDelta). */
  function timeThoughts(out) {
    if (replaying || (!thought && !out.some((e) => e.type === 'reasoning'))) return out;
    const timed = [];
    for (const e of out) {
      const reply = typeof e.replyId === 'string' ? e.replyId : '';
      const other = e.type === 'reasoning' && !!e.delta && !!reply && !!thought && !!thought.reply && reply !== thought.reply;
      if (thought && (ENDS_THOUGHT.has(e.type) || other)) {
        const at = typeof e.at === 'number' ? e.at : now();
        timed.push({ type: 'reasoning', delta: '', durationMs: Math.max(0, Math.round(at - thought.at)), at, ...(thought.reply ? { replyId: thought.reply } : {}) });
        thought = null;
      }
      if (!thought && e.type === 'reasoning' && e.delta) thought = { reply, at: typeof e.at === 'number' ? e.at : now() };
      timed.push(e);
    }
    return timed;
  }

  /* `out`, with a textEnd before the first event that ends the text a reply is writing, as the top of this file says,
     and after them all when `callStarts`, an update that names a call not seen before and so far gives no event of its
     own; live only. */
  function endText(out, callStarts) {
    if (replaying) return out;
    const ended = [];
    const close = () => {
      ended.push({ type: 'textEnd', ...(texting.reply ? { replyId: texting.reply } : {}) });
      texting = null;
    };
    for (const e of out) {
      const reply = typeof e.replyId === 'string' ? e.replyId : '';
      if (texting && (ENDS_TEXT.has(e.type) || (e.type === 'reasoning' && !!e.delta) || (e.type === 'text' && reply !== texting.reply))) close();
      if (e.type === 'text' && e.delta) texting = { reply };
      ended.push(e);
    }
    if (texting && callStarts) close();
    return ended;
  }

  /* `mode`: the mode (OpenCode's agent: build, plan) the turn runs in, where it is known. */
  function turnStart(turnId, t, modelId, effort, mode) {
    thought = null;
    texting = null;
    turn = { id: turnId, startedAt: t, agentOutput: false };
    const start = { type: 'turnStart', turnId, at: t };
    if (modelId) start.modelId = modelId;
    if (effort) start.effort = effort;
    if (mode) start.mode = mode;
    return start;
  }

  /* `attachments`: what went with the text, [{ kind: 'image' | 'file' | 'selection', name, path? }]. */
  function begin(turnId, text, at, modelId, effort, attachments, mode) {
    const t = at || now();
    return [turnStart(turnId, t, modelId, effort, mode), userMessage(text, t, attachments)];
  }

  /* The user's message `text` as a turn shows it at `at`: one begin() gives, and each further message a turn takes up
     with it. */
  function userMessage(text, at, attachments) {
    const msg = { type: 'userMessage', text: String(text || ''), at: at || now() };
    if (isTowerNotice(msg.text)) msg.synthetic = true;
    if (Array.isArray(attachments) && attachments.length) msg.attachments = attachments;
    return msg;
  }

  /* A turn OpenCode began without a prompt, as when a subagent or a background shell it waited for finishes. It has no
     user message. */
  function beginOwn(turnId, at, modelId, effort, mode) {
    const start = turnStart(turnId, at || now(), modelId, effort, mode);
    start.unsolicited = true;
    return [start];
  }

  function flushUser() {
    if (!pendingUser && !pendingAttachments.length) return [];
    const split = replaying && oc ? splitSelections(pendingUser) : { text: pendingUser, shown: [] };
    const ev = { type: 'userMessage', text: split.text, at: turn ? turn.startedAt : now() };
    if (isTowerNotice(ev.text)) ev.synthetic = true;
    /* Rewinding and the export's times look a replayed message up by this id. */
    if (replaying && lastUserMessage) ev.messageId = lastUserMessage;
    const shown = [...pendingAttachments, ...split.shown];
    if (shown.length) ev.attachments = shown;
    pendingUser = '';
    pendingAttachments = [];
    return [ev];
  }

  function agentOutput() {
    const out = flushUser();
    if (turn) turn.agentOutput = true;
    return out;
  }

  /* A call named by its kind before its diff came (agy names a call first, then sends what it changes) takes the name
     that diff gives it, until its row is drawn. */
  function nameByDiff(t, content) {
    if (!t.byKind || t.called || !Array.isArray(content)) return;
    const name = kindName({ kind: t.kind, content });
    if (name) t.name = name;
  }

  function toolCallEvent(id, t, fallbackInput) {
    t.called = true;
    const input = t.input && Object.keys(t.input).length ? t.input : (fallbackInput || t.input || {});
    return { type: 'toolCall', id, name: t.name, input, at: now(), ...(t.reply ? { replyId: t.reply } : {}) };
  }

  /* A text or reasoning chunk of the model's reply (assistant message) `mid` names: its `replyId`, which the turn keeps
     for the calls that follow (turn.reply), and live the time it came, which a page drawn again from the conversation's
     events shows it at (a replay's comes from the export, times.js). A call has no message id of its own over ACP: it
     is the reply's whose chunks came last before OpenCode first named the call (its `reply`), unless a call of the turn
     ended in between, after which OpenCode may be on its next reply. */
  function replyChunk(type, text, mid) {
    const reply = replyIdOf(mid);
    if (turn) turn.reply = reply;
    return { type, delta: text, ...(replaying ? {} : { at: now() }), ...(reply ? { replyId: reply } : {}) };
  }

  function onTool(u, out) {
    const id = u.toolCallId;
    if (typeof id !== 'string') return;
    let t = tools.get(id);
    if (!t) {
      t = { name: toolNameOf(u), input: {}, called: false, done: false, kind: u.kind, reply: turn ? turn.reply || '' : '', byKind: namedByKind(u) };
      keepTool(id, t);
    }
    if (u.kind) t.kind = u.kind;
    if (u.rawInput && typeof u.rawInput === 'object' && Object.keys(u.rawInput).length) t.input = t.done ? keptInput(u.rawInput) : u.rawInput;
    nameByDiff(t, u.content);
    const status = u.status || '';
    out.push(...agentOutput());
    if (!t.called && (status === 'in_progress' || status === 'completed' || status === 'failed')) out.push(toolCallEvent(id, t));
    if (t.done) return;
    const meta = oc ? u.rawOutput && u.rawOutput.metadata : null;
    if (oc && replaying && t.name === QUESTION_TOOL && (status === 'completed' || status === 'failed')) {
      const ended = status === 'completed' ? { answers: meta && meta.answers } : { error: (u.rawOutput && u.rawOutput.error) || contentText(u.content) };
      const asked = settledQuestion(id, t.input, ended);
      if (asked) out.push({ ...asked, at: now() });
    }
    if ((status === 'completed' || status === 'failed') && turn) turn.reply = '';
    if (status === 'completed') {
      t.done = true;
      const display = { title: typeof u.title === 'string' ? u.title : '', kind: t.kind || '' };
      if (meta && typeof meta.sessionID === 'string' && meta.sessionID) display.childId = meta.sessionID;
      const text = contentText(u.content) || (u.rawOutput && typeof u.rawOutput.output === 'string' ? u.rawOutput.output : '');
      /* OpenCode reports a shell command that exited with a non-zero code as completed, the code only in its result's
         metadata: the call failed, and its row names the code. */
      const exit = meta && Number.isInteger(meta.exit) && shell(t) ? meta.exit : null;
      if (exit !== null) display.exitCode = exit;
      /* Its write says in the same metadata whether the file was there before (`exists`): one that was not is a file
         the call created, which Focus view's row says as the Claude Code panel's does (media/focus-view.js). */
      if (meta && meta.exists === false && t.name === 'write') display.created = true;
      const skill = skillOf(t, meta, text);
      if (skill) display.skill = skill;
      out.push({ type: 'toolResult', id, content: text, isError: exit !== null && exit !== 0, display, at: now() });
      t.input = keptInput(t.input);
    } else if (status === 'failed') {
      t.done = true;
      const text = contentText(u.content) || (u.rawOutput && (u.rawOutput.error || u.rawOutput.output)) || 'The tool failed.';
      const ev = { type: 'toolResult', id, content: String(text), isError: true, at: now() };
      if (oc && replaying && outcomeOfError(u.rawOutput && u.rawOutput.error)) ev.outcome = 'declined';
      out.push(ev);
      t.input = keptInput(t.input);
    }
  }

  function endReplayTurn() {
    if (!turn) return [];
    const out = flushUser();
    out.push({ type: 'turnEnd', turnId: turn.id, reason: 'endTurn', at: now() });
    turn = null;
    return out;
  }

  /* One session/update payload. */
  function update(u) {
    const call = !!u && (u.sessionUpdate === 'tool_call' || u.sessionUpdate === 'tool_call_update') && typeof u.toolCallId === 'string';
    const callStarts = call && !tools.has(u.toolCallId);
    return timeThoughts(endText(updateOf(u), callStarts));
  }
  function updateOf(u) {
    const out = [];
    if (!u || typeof u !== 'object') return out;
    switch (u.sessionUpdate) {
      case 'user_message_chunk': {
        const text = u.content && u.content.type === 'text' ? String(u.content.text || '') : '';
        const mid0 = typeof u.messageId === 'string' ? u.messageId : null;
        const note = oc && PLUGIN_NOTE.test(text);
        if (note && mid0) noteMessage = mid0;
        if (forModelOnly(u.content) || note || (mid0 && mid0 === noteMessage)) {
          if (text) out.push(...flushUser(), { type: 'userMessage', text, synthetic: true, at: now() });
          return out;
        }
        if (!replaying) return out;
        const attachment = attachmentOf(u.content);
        if (!text && !attachment) return out;
        const mid = typeof u.messageId === 'string' ? u.messageId : null;
        const next = mid ? mid !== lastUserMessage : !!(turn && turn.agentOutput);
        if (turn && next) out.push(...endReplayTurn());
        if (!turn) {
          replayCount += 1;
          const t = now();
          turn = { id: `replay-${replayCount}`, startedAt: t, agentOutput: false };
          out.push({ type: 'turnStart', turnId: turn.id, at: t });
        }
        lastUserMessage = mid;
        pendingUser += text;
        if (attachment) pendingAttachments.push(attachment);
        return out;
      }
      case 'compaction_update': {
        const status = COMPACTION[u.status];
        if (!status) return out;
        const cid = typeof u.compactionId === 'string' ? u.compactionId : '';
        if (replaying && status === 'completed') out.push(...endReplayTurn());
        else out.push(...flushUser());
        const ev = { type: 'compaction', status };
        if (cid) ev.id = cid;
        if (status === 'completed') {
          const summary = blocksText(u.summary) || summaries.get(cid) || '';
          if (summary) ev.summary = summary;
        }
        if (status === 'failed' && typeof u.error === 'string' && u.error) ev.error = u.error;
        if (status !== 'running') summaries.delete(cid);
        out.push(ev);
        return out;
      }
      case 'compaction_summary_chunk': {
        const cid = typeof u.compactionId === 'string' ? u.compactionId : '';
        const text = u.content && u.content.type === 'text' ? String(u.content.text || '') : '';
        if (text) summaries.set(cid, (summaries.get(cid) || '') + text);
        return out;
      }
      case 'agent_message_chunk':
        if (u.content && u.content.type === 'text' && u.content.text) out.push(...agentOutput(), replyChunk('text', String(u.content.text), u.messageId));
        return out;
      case 'agent_thought_chunk':
        if (u.content && u.content.type === 'text' && u.content.text) out.push(...agentOutput(), replyChunk('reasoning', String(u.content.text), u.messageId));
        return out;
      case 'tool_call':
      case 'tool_call_update':
        onTool(u, out);
        return out;
      case 'usage_update': {
        if (num(u.size)) contextWindow = u.size;
        if (num(u.used)) lastUsed = u.used;
        const amount = u.cost && typeof u.cost.amount === 'number' ? u.cost.amount : null;
        let cost;
        if (amount !== null) {
          cost = lastCost === null || amount < lastCost ? amount : amount - lastCost;
          lastCost = amount;
        }
        const ev = { type: 'usage', input: 0, output: 0, contextUsed: lastUsed };
        if (contextWindow) ev.contextWindow = contextWindow;
        if (cost !== undefined) ev.costUsd = cost;
        out.push(ev);
        return out;
      }
      case 'session_info_update': {
        const meta = u._meta && typeof u._meta === 'object' ? u._meta : null;
        if (oc && meta && Object.prototype.hasOwnProperty.call(meta, RETRY_META)) out.push(retryEvent(meta[RETRY_META], now()));
        const title = titleOf(u.title);
        if (title) out.push({ type: 'title', title });
        return out;
      }
      default:
        return out;
    }
  }

  /* A permission request; returns the events and the PermissionRequest built for it. */
  function permission(requestId, toolCall) {
    const out = [];
    const tc = toolCall || {};
    let t = typeof tc.toolCallId === 'string' ? tools.get(tc.toolCallId) : null;
    if (typeof tc.toolCallId === 'string' && !t) {
      t = { name: toolNameOf(tc), input: {}, called: false, done: false, kind: tc.kind, reply: turn ? turn.reply || '' : '', byKind: namedByKind(tc) };
      keepTool(tc.toolCallId, t);
    }
    if (t) nameByDiff(t, tc.content);
    if (t && !t.called) out.push(...agentOutput(), toolCallEvent(tc.toolCallId, t, tc.rawInput));
    const request = permissionRequest(tc, t ? t.name : '');
    const ev = { type: 'permission', requestId, request };
    if (typeof tc.toolCallId === 'string' && tc.toolCallId) ev.toolId = tc.toolCallId;
    out.push(ev);
    return { events: timeThoughts(endText(out, false)), request, tool: request.tool };
  }

  const settled = (requestId, decision) => [{ type: 'permissionSettled', requestId, decision }];

  /*
   * Ends the live turn with session/prompt's result, or with the error it failed with. Tools still open are left for
   * the UI to mark as stopped.
   */
  function end(result, error) {
    if (!turn) return [];
    const out = flushUser();
    const at = now();
    if (result && result.usage && typeof result.usage === 'object') {
      const us = result.usage;
      const ev = {
        type: 'usage',
        input: num(us.inputTokens),
        output: num(us.outputTokens),
        cacheRead: num(us.cachedReadTokens),
        cacheWrite: num(us.cachedWriteTokens),
        contextUsed: lastUsed,
      };
      if (contextWindow) ev.contextWindow = contextWindow;
      out.push(ev);
    }
    const ev = { type: 'turnEnd', turnId: turn.id, at };
    if (error) {
      const pe = toProviderError(error.message, error.code, error.notInstalled === true && typeof error.engine === 'string' ? error.engine : '', error.data);
      if (pe.kind === 'aborted') ev.reason = 'aborted';
      else { ev.reason = 'error'; ev.error = pe; }
      /* Text a failed or stopped turn was writing did not end: it was cut off. */
      texting = null;
    } else {
      ev.reason = STOP[result && result.stopReason] || 'endTurn';
    }
    out.push(ev);
    turn = null;
    return timeThoughts(endText(out, false));
  }

  return {
    begin,
    userMessage,
    beginOwn,
    update,
    permission,
    settled,
    end,
    /* The session's running cost is taken whole from the next usage_update, as for a session just opened. */
    resetCost() { lastCost = null; },
    replayStart() { replaying = true; replayCount = 0; turn = null; pendingUser = ''; pendingAttachments = []; lastUserMessage = null; noteMessage = null; thought = null; texting = null; },
    replayEnd() { const out = endReplayTurn(); replaying = false; return out; },
    get inTurn() { return !!turn; },
    get turnId() { return turn ? turn.id : null; },
    get contextWindow() { return contextWindow; },
    get contextUsed() { return lastUsed; },
    toolName(id) { const t = tools.get(id); return t ? t.name : ''; },
    snapshot() {
      /* A finished call's input is already short (keptInput()), from when it finished or came. */
      const kept = [...tools].slice(-TOOLS_KEPT).map(([id, t]) => [id, t.done ? { name: t.name, kind: t.kind, called: t.called, done: true, input: t.input } : { ...t }]);
      return { turn, replaying, replayCount, pendingUser, pendingAttachments, lastUserMessage, noteMessage, lastCost, lastUsed, contextWindow, thought, texting, tools: kept, summaries: [...summaries] };
    },
    restore(s) {
      if (!s || typeof s !== 'object') return;
      turn = s.turn && typeof s.turn === 'object' ? { ...s.turn } : null;
      replaying = s.replaying === true;
      replayCount = Number(s.replayCount) || 0;
      pendingUser = String(s.pendingUser || '');
      pendingAttachments = Array.isArray(s.pendingAttachments) ? s.pendingAttachments.slice() : [];
      lastUserMessage = s.lastUserMessage || null;
      noteMessage = s.noteMessage || null;
      lastCost = typeof s.lastCost === 'number' ? s.lastCost : null;
      lastUsed = Number(s.lastUsed) || 0;
      contextWindow = Number(s.contextWindow) || 0;
      thought = s.thought && typeof s.thought === 'object' && Number.isFinite(s.thought.at) ? { reply: String(s.thought.reply || ''), at: s.thought.at } : null;
      texting = s.texting && typeof s.texting === 'object' ? { reply: String(s.texting.reply || '') } : null;
      tools.clear();
      for (const [id, t] of Array.isArray(s.tools) ? s.tools : []) if (typeof id === 'string' && t && typeof t === 'object') tools.set(id, { input: {}, called: false, done: false, ...t });
      summaries.clear();
      for (const [k, v] of Array.isArray(s.summaries) ? s.summaries : []) summaries.set(k, String(v || ''));
    },
    /* The tool calls seen so far, newest last: [{ id, name, input }]. */
    toolCalls() { return [...tools].map(([id, t]) => ({ id, name: t.name, input: t.input })); },
  };
}

module.exports = {
  createMapper, permissionRequest, toolNameOf, skillOf, modelsFromConfig, toProviderError, streamLost, notInstalledOf, normalizeTitle, contentText, retryEvent, retryReason, pathOfUri,
  questionSchema, questionContent, settledQuestion, imageAttachment, STOP, RETRY_META, QUESTION_DISMISSED: DISMISSED,
  DECLINED_ERRORS, outcomeOfError,
};
