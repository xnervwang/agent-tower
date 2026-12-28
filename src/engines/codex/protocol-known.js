// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What Codex's app-server can send that the Codex engine has to know about, in lists that each new Codex release is
 * checked against (test/codex-against-latest.js): the requests it sends its client, its notifications, the types of
 * its thread items, the states a thread or a turn reports, and the tools of the model that can ask the user something.
 * Every entry is one of
 *   { in, handled }   the engine handles it, in src/engines/codex/<in>
 *   { ignored }       the engine leaves it alone, and why that is right
 *   { todo }          the engine should handle it and does not yet
 * An ignored entry may also name the file that skips it on purpose. The lists were taken from Codex 0.177.4, with
 * experimental methods and fields, as app-server.js asks for them.
 *
 * Codex changes its app-server most weeks, and the engine does not see a change: a method under a new name is never
 * routed, an item of a new type is drawn as nothing, a new flag that a thread waits for the user is not read. So a name
 * in no list fails the check, and so does one the engine handles that a build no longer has. A name that is gone and
 * was left alone only prints a note.
 */
const fs = require('fs');
const path = require('path');

/* Notifications that answer a request of the client's own, which this engine never makes. */
const answersUnused = (request) => ({ ignored: `answers ${request}, which this engine does not call` });
const NOT_SHOWN = 'nothing in the conversation or the conversation list shows it';

const SERVER_REQUESTS = Object.freeze({
  'item/commandExecution/requestApproval': { in: 'conversation.js', handled: 'a permission event for the command, or for network access when it carries networkApprovalContext; respondPermission() answers it' },
  'item/fileChange/requestApproval': { in: 'conversation.js', handled: 'a permission event for the edit, with its diff when it changes one file' },
  'item/permissions/requestApproval': { in: 'conversation.js', handled: 'a permission event for the network or file system access it asks for; one asking for none is answered at once with nothing granted' },
  execCommandApproval: { in: 'conversation.js', handled: 'a permission event for the command, in the first protocol, which some builds still use' },
  applyPatchApproval: { in: 'conversation.js', handled: 'a permission event for the edit, in the first protocol, which some builds still use' },
  'item/tool/requestUserInput': { in: 'conversation.js', handled: 'a question event built from its questions; respondQuestion() answers it' },
  'mcpServer/elicitation/request': { in: 'conversation.js', handled: 'a question event with the MCP server\'s form, or its link when it asks for a URL to be opened' },
  'item/tool/call': { ignored: 'a call of a dynamic tool, which only a client that gives dynamicTools in thread/start receives; this engine gives none, and conversation.js answers one with method-not-found' },
  'account/chatgptAuthTokens/refresh': { ignored: 'sent to a client that keeps the ChatGPT sign-in tokens itself; this engine leaves signing in to Codex (codex login)' },
  'attestation/generate': { ignored: 'sent only to a client that sets requestAttestation in initialize, which app-server.js does not' },
});

const NOTIFICATIONS = Object.freeze({
  error: { in: 'mapper.js', handled: 'a retry event when Codex tries again; the error that ends a turn comes with turn/completed' },
  'thread/started': { in: 'index.js', handled: 'the conversation list is read again' },
  'thread/status/changed': { in: 'index.js', handled: 'the conversation list is read again; conversation.js keeps a running turn going through a status other than active' },
  'thread/archived': { in: 'index.js', handled: 'the conversation list is read again' },
  'thread/deleted': { in: 'index.js', handled: 'the conversation list is read again' },
  'thread/name/updated': { in: 'mapper.js', handled: 'the conversation\'s title; index.js reads the conversation list again' },
  'thread/tokenUsage/updated': { in: 'mapper.js', handled: 'a usage event: tokens and how full the context is' },
  'turn/started': { in: 'mapper.js', handled: 'a turnStart event' },
  'turn/completed': { in: 'mapper.js', handled: 'a turnEnd event with why it ended and its error; index.js reads the conversation list again' },
  'turn/plan/updated': { in: 'mapper.js', handled: 'a todowrite call with the plan\'s steps' },
  'item/started': { in: 'mapper.js', handled: 'the item begins (ITEM_TYPES); conversation.js keeps a file change for its approval request' },
  'item/completed': { in: 'mapper.js', handled: 'the item ends: a tool\'s result, or the text of a reply that was not streamed' },
  'item/agentMessage/delta': { in: 'mapper.js', handled: 'reply text as it streams' },
  'item/reasoning/summaryTextDelta': { in: 'mapper.js', handled: 'reasoning text as it streams' },
  'item/reasoning/textDelta': { in: 'mapper.js', handled: 'reasoning text as it streams' },
  'item/reasoning/summaryPartAdded': { in: 'mapper.js', handled: 'a break between two parts of a streamed reasoning summary' },
  'thread/compacted': { in: 'mapper.js', handled: 'a finished compaction, as builds before the contextCompaction item report one' },
  'serverRequest/resolved': { in: 'conversation.js', handled: 'a request answered elsewhere, or no longer asked, stops waiting' },

  'thread/readState/changed': { in: 'session-list.js', handled: 'Codex\'s read receipt of a conversation: the listed row\'s unread mark follows it' },
  'thread/unarchived': { in: 'index.js', handled: 'the conversation list is read again, as for one archived' },
  'thread/closed': { ignored: 'Codex unloads a thread once no client is subscribed to it, which for this engine follows its own thread/unsubscribe' },
  'thread/reverted': answersUnused('thread/rollback'),
  'skills/changed': { in: 'skill-list.js', handled: 'the skill list beside each open conversation\'s plan is written again' },
  'thread/section/changed': { ignored: 'sections of Codex\'s own conversation list, which Agent Tower\'s list does not have' },
  'thread/attachment/updated': answersUnused('thread/attachment/add'),
  'thread/goal/updated': { in: 'goals.js', handled: 'the conversation\'s goal and its listed row are updated' },
  'thread/goal/cleared': { in: 'goals.js', handled: 'the conversation\'s goal and its listed row are cleared' },
  'thread/prediction/updated': { ignored: NOT_SHOWN },
  'thread/queue/changed': { in: 'conversation.js', handled: 'Codex\'s queue of follow-up messages is read again and sent as a queue event; each message comes as its own item once its turn starts' },
  'project/changed': { ignored: 'Codex\'s projects, which Agent Tower\'s list does not group by' },
  'thread/project/updated': { ignored: 'Codex\'s projects, which Agent Tower\'s list does not group by' },
  'thread/environment/connected': answersUnused('thread/environment/attach'),
  'thread/environment/disconnected': answersUnused('thread/environment/attach'),
  'thread/settings/updated': { in: 'conversation.js', handled: 'a model or effort changed by another client becomes the conversation\'s own, and its options are sent again' },
  'thread/sample/textDelta': { in: 'native.js', handled: 'left off the page on purpose: a delta' },
  'hook/started': { in: 'native.js', handled: 'left off the page on purpose: hook/completed gives the row' },
  'hook/completed': { in: 'native.js', handled: 'an `other` row for a hook that said something, failed, blocked or stopped; a prompt blocked by a UserPromptSubmit hook becomes a promptBlocked row' },
  'turn/diff/updated': { in: 'native.js', handled: 'an `other` row with the turn\'s whole diff, one per turn, replaced as it changes' },
  'item/autoApprovalReview/started': { in: 'native.js', handled: 'an `other` row for Codex\'s automatic review of an action, replaced by its outcome' },
  'item/autoApprovalReview/completed': { in: 'native.js', handled: 'the outcome of Codex\'s automatic review, in the row its start made' },
  'autoApprovalReview/strictReviewRequired': { in: 'native.js', handled: 'an `other` row saying Codex reviews every command of the turn before it runs' },
  'item/plan/delta': { in: 'native.js', handled: 'left off the page on purpose: a delta of a plan item, which comes whole once completed' },
  'command/exec/outputDelta': answersUnused('command/exec'),
  'process/outputDelta': answersUnused('process/spawn'),
  'process/exited': answersUnused('process/spawn'),
  'thread/search/partial': answersUnused('thread/search/stream'),
  'item/commandExecution/outputDelta': { in: 'conversation.js', handled: 'a toolOutput event of the running command\'s call, its pieces merged and passed on after a wait of 50 ms, then of a second once 20000 characters went, then of five seconds past a million, each event the last 20000 characters of its wait with skipped for the rest, up to four million (live-output.js); a replay gives none, its result gives all of the output' },
  'item/commandExecution/terminalInteraction': { in: 'native.js', handled: 'left off the page on purpose: the input written to a running command' },
  'item/fileChange/outputDelta': { in: 'native.js', handled: 'left off the page on purpose: a delta of a file change, which comes whole once completed' },
  'item/fileChange/patchUpdated': { in: 'native.js', handled: 'left off the page on purpose: a file change in progress, which comes whole once completed' },
  'item/mcpToolCall/progress': { in: 'mapper.js', handled: 'a toolProgress event of the running MCP call\'s row, the newest status of the task Codex waits on, on one line, a repeat or one for a call with no row running in the turn giving none; the page shows it on the call\'s row after its words until the call\'s result comes or its turn ends, as Codex\'s terminal shows it; each is passed on as it comes, the page being sent the newest state once a frame at most; a replay gives none, Codex keeping no progress with the call' },
  'mcpServer/oauthLogin/completed': { in: 'mcp-reauth.js', handled: 'ends the prompt to reconnect an MCP server whose sign-in expired, or says that sign-in did not finish' },
  'mcpServer/startupStatus/updated': { in: 'native.js', handled: 'no row, as on Codex\'s page; the MCP lists read it (settings.js, items.js), and a server that wants a new sign-in is prompted for (mcp-reauth.js)' },
  'mcpServer/event/stream/notification': { ignored: 'events of an MCP server stream a client subscribed to, which this engine does not do' },
  'account/updated': { in: 'account.js', handled: 'Account & usage changes its sign-in line and reads the account again' },
  'account/gatewayOAuth/changed': { in: 'account.js', handled: 'Account & usage reads the account again once the sign-in succeeded or failed' },
  'account/login/completed': { in: 'account.js', handled: 'Account & usage reads the account again, and a sign-in begun on the home page ends (sign-in.js)' },
  'account/rateLimits/updated': { in: 'account.js', handled: 'merged into the limits Account & usage shows for the channel that sent it' },
  'app/list/updated': { ignored: NOT_SHOWN },
  'remoteControl/status/changed': { ignored: NOT_SHOWN },
  'externalAgentConfig/import/progress': answersUnused('externalAgentConfig/import'),
  'externalAgentConfig/import/completed': answersUnused('externalAgentConfig/import'),
  'fs/changed': answersUnused('fs/watch'),
  'model/rerouted': { in: 'native.js', handled: 'an `other` row saying the request was routed to the model Codex switched to, with Codex\'s warning for a cyber-abuse risk' },
  'model/verification': { in: 'approvals.js', handled: 'for trustedAccessForCyber, an `other` row the page draws only as the banner over the message box that Codex\'s panel draws for repeated cybersecurity flags, at most once a day' },
  'modelProvider/authRecoveryStarted': { in: 'native.js', handled: 'an `other` row while Codex signs in to the model provider again' },
  'modelProvider/authRecoveryCompleted': { in: 'native.js', handled: 'the end of that sign-in, in the row its start made' },
  'turn/moderationMetadata': { in: 'approvals.js', handled: 'safety_block and safety_recourse: an `other` row of kind safetyRecourse the page draws as the safer suggestions Codex\'s panel shows under a refused request (a status line while they are made, then the explanation and three choices that each start a new chat from before that turn), and the stop banner of its domain' },
  'model/safetyBuffering/updated': { in: 'native.js', handled: 'an `other` row while Codex holds a reply for a safety check, when it asks for that to be shown' },
  warning: { ignored: 'the conversation shows only what its turns say' },
  guardianWarning: { in: 'native.js', handled: 'an `other` row with the warning, once for each text' },
  deprecationNotice: { in: 'native.js', handled: 'a line of Show Status for the channel, once for each text: it is about the app-server, not a conversation' },
  configWarning: { in: 'native.js', handled: 'a line of Show Status for the channel, once for each text: it is about config.toml, not a conversation' },
  'windows/worldWritableWarning': { ignored: 'the conversation shows only what its turns say' },
  'windowsSandbox/setupCompleted': { in: 'windows-sandbox.js', handled: 'ends the Windows sandbox setup the page\'s Continue started (windowsSandbox/setupStart): the banner says it is set up, or why it failed' },
  'fuzzyFileSearch/sessionUpdated': answersUnused('fuzzyFileSearch/sessionStart'),
  'fuzzyFileSearch/sessionCompleted': answersUnused('fuzzyFileSearch/sessionStart'),
  'thread/realtime/started': answersUnused('thread/realtime/start'),
  'thread/realtime/itemAdded': answersUnused('thread/realtime/start'),
  'thread/realtime/item/started': answersUnused('thread/realtime/start'),
  'thread/realtime/item/transcript/delta': answersUnused('thread/realtime/start'),
  'thread/realtime/item/completed': answersUnused('thread/realtime/start'),
  'thread/realtime/transcript/delta': answersUnused('thread/realtime/start'),
  'thread/realtime/transcript/done': answersUnused('thread/realtime/start'),
  'thread/realtime/outputAudio/delta': answersUnused('thread/realtime/start'),
  'thread/realtime/sdp': answersUnused('thread/realtime/start'),
  'thread/realtime/error': answersUnused('thread/realtime/start'),
  'thread/realtime/closed': answersUnused('thread/realtime/start'),
});

/* The `type` of a ThreadItem: mapper.js draws an item live (createLiveMapper) and replayed (historyEvents). */
const ITEM_TYPES = Object.freeze({
  userMessage: { in: 'mapper.js', handled: 'the user\'s message when a stored thread is replayed; live, it is drawn when sent (conversation.js send())' },
  hookPrompt: { in: 'mapper.js', handled: 'what a hook added, as a user message marked synthetic' },
  agentMessage: { in: 'mapper.js', handled: 'reply text' },
  reasoning: { in: 'mapper.js', handled: 'reasoning text' },
  commandExecution: { in: 'mapper.js', handled: 'a shell call with its command, and its output and exit code' },
  fileChange: { in: 'mapper.js', handled: 'an apply_patch call with the change as patch text' },
  mcpToolCall: { in: 'mapper.js', handled: 'a <server>_<tool> call with its arguments and result' },
  dynamicToolCall: { in: 'mapper.js', handled: 'a call named by its namespace and tool, with its arguments and result' },
  collabAgentToolCall: { in: 'mapper.js', handled: 'a task call, and subagent events for the sub-agents it started or acted on' },
  subAgentActivity: { in: 'mapper.js', handled: 'subagent events: a sub-agent started, was given input, was stopped or finished' },
  webSearch: { in: 'mapper.js', handled: 'a websearch call with its query and results' },
  imageView: { in: 'mapper.js', handled: 'a read call with the image\'s path' },
  sleep: { in: 'mapper.js', handled: 'a call of that name' },
  imageGeneration: { in: 'mapper.js', handled: 'a call of that name' },
  contextCompaction: { in: 'mapper.js', handled: 'a compaction event, running and then completed' },
  functionCallOutput: { in: 'mapper.js', ignored: 'a function\'s output on its own, with no call of its own for the page to put it under' },
  plan: { in: 'mapper.js', ignored: 'the plan Codex proposes in plan mode, which this engine never starts a turn in' },
  enteredReviewMode: { in: 'mapper.js', ignored: 'the start of a review, which review/start begins and this engine never calls' },
  exitedReviewMode: { in: 'mapper.js', ignored: 'the end of a review, which review/start begins and this engine never calls' },
});

/* The `type` of a ThreadStatus, as thread/list and thread/status/changed report it. */
const THREAD_STATUSES = Object.freeze({
  active: { in: 'mapper.js', handled: 'listed as working, or waiting when an active flag says so' },
  idle: { in: 'mapper.js', handled: 'listed as idle' },
  notLoaded: { in: 'mapper.js', handled: 'listed as idle, as every status but active is (sessionInfoOf)' },
  systemError: { ignored: 'listed as idle, as every status but active is' },
});

/* The activeFlags of an active thread. */
const ACTIVE_FLAGS = Object.freeze({
  waitingOnApproval: { in: 'mapper.js', handled: 'a listed conversation waits for a permission' },
  waitingOnUserInput: { in: 'mapper.js', handled: 'a listed conversation waits for an answer' },
});

/* A turn's status, in turn/completed and in a stored thread. */
const TURN_STATUSES = Object.freeze({
  completed: { in: 'mapper.js', handled: 'the turn ended by itself (stopReasonOf: endTurn, as for any status it does not name)' },
  interrupted: { in: 'mapper.js', handled: 'the turn was stopped (aborted)' },
  failed: { in: 'mapper.js', handled: 'the turn ended with an error' },
  inProgress: { in: 'mapper.js', handled: 'a stored turn still running gets no turnEnd when the thread is replayed' },
});

/*
 * The model's tools that can ask the user something, by the name of their handler in Codex's core (questionTools()).
 * A question that arrives as a server request names that request in `via`.
 */
const QUESTION_TOOLS = Object.freeze({
  request_user_input: { via: 'item/tool/requestUserInput', in: 'items.js', handled: 'its questions arrive as that server request; a replay reads them and their answers from the rollout' },
  request_permissions: { via: 'item/permissions/requestApproval', in: 'conversation.js', handled: 'it asks through that server request, and its permission event is named after this tool, as Codex\'s hooks name it' },
  /* By the messages next to its handler in the codex program, it asks through an elicitation. */
  request_plugin_install: { via: 'mcpServer/elicitation/request', handled: 'it asks through an elicitation, which arrives as that server request' },
  request_user_input_async: { in: 'async-answers.js', handled: 'its questions come on an agentMessage item with delivery "async" and questions, a row of kind agentMessage; answerQuestions() steers their answers into the turn as Codex\'s panel sends them' },
  send_message_to_user_async: { ignored: 'it tells the user something without waiting, on an agentMessage item drawn as reply text' },
});

/* [key in readSchema()'s result, what the report calls it, the list]. */
const SECTIONS = Object.freeze([
  ['requests', 'server requests', SERVER_REQUESTS],
  ['notifications', 'notifications', NOTIFICATIONS],
  ['items', 'item types', ITEM_TYPES],
  ['threadStatus', 'thread statuses', THREAD_STATUSES],
  ['activeFlags', 'active flags', ACTIVE_FLAGS],
  ['turnStatus', 'turn statuses', TURN_STATUSES],
  ['tools', 'question tools', QUESTION_TOOLS],
]);

/* The values of `key` in each variant of a oneOf or anyOf, from its enum or const, once each. */
function variantValues(def, key) {
  const out = [];
  for (const v of (def && (def.oneOf || def.anyOf)) || []) {
    const p = (v && v.properties && v.properties[key]) || {};
    for (const name of p.enum || (p.const !== undefined ? [p.const] : [])) if (!out.includes(name)) out.push(name);
  }
  return out;
}

/** What the schema `codex app-server generate-json-schema` wrote in `dir` names, by SECTIONS key, tools apart. */
function readSchema(dir) {
  const read = (f) => JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
  const requests = read('ServerRequest.json');
  const notifications = read('ServerNotification.json');
  const defs = notifications.definitions || {};
  return {
    requests: variantValues(requests, 'method'),
    notifications: variantValues(notifications, 'method'),
    items: variantValues(defs.ThreadItem, 'type'),
    threadStatus: variantValues(defs.ThreadStatus, 'type'),
    activeFlags: [...new Set((defs.ThreadActiveFlag && defs.ThreadActiveFlag.enum) || [])],
    turnStatus: [...new Set((defs.TurnStatus && defs.TurnStatus.enum) || [])],
  };
}

/*
 * The tool handlers of a codex program `file`, by the path of each one's source below core/src/tools/handlers/, which
 * the program keeps for its error messages. The names of the tools themselves are stored run together with other text,
 * with nothing between them to tell where one ends. Read `chunk` bytes at a time.
 */
const HANDLER = /core[\\/]src[\\/]tools[\\/]handlers[\\/]([a-z0-9_\\/]+)\.rs/g;
const HANDLER_MAX = 256;
function toolHandlersOfFile(file, chunk = 8 * 1024 * 1024) {
  const names = new Set();
  const fd = fs.openSync(file, 'r');
  try {
    const buf = Buffer.alloc(chunk + HANDLER_MAX);
    let carry = 0;
    for (;;) {
      const n = fs.readSync(fd, buf, carry, chunk, null);
      const text = buf.toString('latin1', 0, carry + n);
      for (const m of text.matchAll(HANDLER)) names.add(m[1].replace(/\\/g, '/'));
      if (!n) break;
      /* The end of this chunk is read again with the next one, so that a path the boundary cuts is still found. */
      carry = Math.min(HANDLER_MAX, carry + n);
      buf.copy(buf, 0, text.length - carry, text.length);
    }
  } finally { fs.closeSync(fd); }
  return [...names].sort();
}

/** The handlers of `handlers` whose tool can ask the user: named request_… or naming the user. */
function questionTools(handlers) {
  return [...new Set(handlers)].filter((h) => {
    const last = String(h).split('/').pop();
    return last.startsWith('request_') || last.includes('user');
  }).sort();
}

/** The report of what `found` (readSchema()'s result and `tools`, questionTools() or null) has against the lists. */
function report(found) {
  const lines = [];
  const say = (level, text) => lines.push({ level, text });
  for (const [key, label, list] of SECTIONS) {
    const names = found[key];
    if (names == null) { say('note', `${label}: no codex program was read, so they were not listed`); continue; }
    if (!names.length) { say('FAIL', `${label}: this build lists none, so the list could not be checked`); continue; }
    const has = (n) => Object.prototype.hasOwnProperty.call(list, n);
    const unknown = names.filter((n) => !has(n));
    const gone = Object.keys(list).filter((n) => !names.includes(n));
    const goneHandled = gone.filter((n) => list[n].handled);
    if (unknown.length) say('FAIL', `${label}: this build has ${unknown.join(', ')}, in no entry of src/engines/codex/protocol-known.js`);
    if (goneHandled.length) say('FAIL', `${label}: the engine handles ${goneHandled.join(', ')}, which this build no longer has`);
    if (!unknown.length && !goneHandled.length) say('ok', `${label}: each of the ${names.length} in this build is handled or left alone on purpose`);
    const goneOther = gone.filter((n) => !list[n].handled);
    if (goneOther.length) say('note', `${label}: ${goneOther.join(', ')} ${goneOther.length === 1 ? 'is' : 'are'} not in this build, and the engine does not rely on ${goneOther.length === 1 ? 'it' : 'them'}`);
    const todo = names.filter((n) => has(n) && list[n].todo);
    if (todo.length) say('note', `${label}: not handled yet: ${todo.map((n) => `${n} (${list[n].todo})`).join('; ')}`);
  }
  return { lines, failed: lines.some((l) => l.level === 'FAIL') };
}

module.exports = {
  SERVER_REQUESTS, NOTIFICATIONS, ITEM_TYPES, THREAD_STATUSES, ACTIVE_FLAGS, TURN_STATUSES, QUESTION_TOOLS, SECTIONS,
  readSchema, toolHandlersOfFile, questionTools, report,
};
