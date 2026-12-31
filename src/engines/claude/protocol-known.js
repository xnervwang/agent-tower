// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Lists of the parts of Claude Code's stream-json protocol that the Claude engine needs to know about. Each new
 * release of Claude Code is checked against them (test/claude-against-latest.js). There are three lists: the types of
 * the messages the program writes to its output, the subtypes of its `system` messages, and the subtypes of the
 * control requests that either side sends. The names come from sdk.d.ts in Anthropic's Agent SDK
 * (@anthropic-ai/claude-agent-sdk), whose claudeCodeVersion gives the Claude Code release it describes. In that file,
 * StdoutMessage covers everything the program writes, and SDKControlRequestInner covers every request of the control
 * protocol. Each entry has one of these forms:
 *   { in, handled }   the engine handles it, in src/engines/claude/<in>
 *   { ignored }       the engine leaves it alone, and why that is right
 *   { todo }          the engine should handle it and does not yet
 * An entry that is not handled may also name the file that quotes it for another reason. A control request also says
 * `from`: 'client' for one the engine (the program's client) sends, 'cli' for one the program sends the engine, 'both'
 * for one either side sends. The engine handles a request from the client by sending it, and a request from the
 * program by answering it.
 * The lists were taken from the Agent SDK of Claude Code 2.1.353.
 *
 * Claude Code changes its protocol most weeks, and nothing in the engine notices: a message of a new type is drawn as
 * nothing, a request under a new name is refused, and a field the engine waits for never arrives. So the check fails
 * for a name that is in no list, and for a handled name that a release no longer has. A name that is gone and was
 * left alone only prints a note.
 *
 * NOT_IN_SDK lists the names the engine uses that the Agent SDK does not declare. The check cannot detect changes to
 * those.
 */
const fs = require('fs');

const BOTH_PANELS = 'the Claude Code panel draws nothing for it either';

/* The `type` of each message the program writes to its output (StdoutMessage). */
const MESSAGE_TYPES = Object.freeze({
  assistant: { in: 'mapper.js', handled: 'a reply: its text, thinking and tool calls (onAssistant), with the usage of the model call' },
  user: { in: 'mapper.js', handled: 'tool results, a slash command\'s output (local_command_source), and the replay of a message sent here, which takes it up (conversation.js replayed())' },
  result: { in: 'mapper.js', handled: 'a turnEnd event with why the turn ended, its error, its usage and its cost (onResult)' },
  system: { in: 'mapper.js', handled: 'by its subtype (SYSTEM_SUBTYPES, onSystem)' },
  stream_event: { in: 'mapper.js', handled: 'reply text, thinking and a tool call\'s input as they stream (onStream), and how full the context is' },
  tool_progress: { ignored: 'how long a tool call has run; the Claude Code panel leaves it out of the conversation too' },
  auth_status: { in: 'mapper.js', handled: 'an authStatus event (feed(), program-notes.js authStatusOf()): the awsAuthRefresh command\'s output and error in a box over the message box, and its failure until the model streams again (chat/media/claude-banners.js); the time initialize may take does not count while it runs (conversation.js begin(), createStartClock())' },
  tool_use_summary: { ignored: 'a summary of tool calls that came before; the Claude Code panel leaves it out of the conversation too' },
  rate_limit_event: { in: 'mapper.js', handled: 'a rateLimit event (feed(), program-notes.js rateLimitOf()): the warning over the message box as a window nears or reaches its limit, with its credit offer, its offer to ask the admin and a grace period at the limit (chat/media/claude-banners.js), the notification that credits pay for Fable (conversation.js), and its unifiedWindows, which Account & usage follows while its dialog is open (account.js onEvent, withWindows())' },
  prompt_suggestion: { in: 'mapper.js', handled: 'a promptSuggestion event: the message the program expects the user to type next, in the message box' },
  conversation_reset: { in: 'extras.js', handled: 'whether messages from other sessions are always delivered is asked again, as at init; the page\'s /clear opens a new conversation itself (chat/src/host/claude-clear.js)' },
  active_goal: { ignored: `the state of a /goal, which the terminal shows; ${BOTH_PANELS}` },
  control_response: { in: 'protocol.js', handled: 'settles the request of the engine\'s with its request_id' },
  control_request: { in: 'protocol.js', handled: 'goes to the handler of its subtype (CONTROL_REQUESTS), whose result is the answer; one with no handler is refused' },
  control_cancel_request: { in: 'protocol.js', handled: 'withdraws a request of the program\'s: its handler\'s signal is aborted' },
  keep_alive: { ignored: 'a heartbeat that the Agent SDK says to ignore; mapper.js makes nothing of it' },
});

/* The `subtype` of each system message. */
const SYSTEM_SUBTYPES = Object.freeze({
  init: { in: 'mapper.js', handled: 'the session id, model, tools, folder and permission mode; conversation.js reads its capabilities, extras.js and feedback.js what they need of it' },
  compact_boundary: { in: 'mapper.js', handled: 'a finished compaction, with the summary in the message after it' },
  status: { in: 'mapper.js', handled: 'the permission mode, a compaction that runs or failed, and a model request starting; conversation.js takes up the messages it names (user_message_uuids)' },
  api_retry: { in: 'mapper.js', handled: 'a retry event: the attempt, how long it waits, and why' },
  control_request_progress: { ignored: 'that a side question started or retries; the page shows the question as asked until its answer comes' },
  model_refusal_fallback: { in: 'mapper.js', handled: 'onSystem(): the replies and calls its retracted_message_uuids name leave the page (a retracted event), its words stay as a warning line, and a refusalFallback event has the band over the message box say which model answers and the conversation run on it (conversation.js emit()); history.js withoutRetracted() leaves them out when the transcript is read again, and fork.js marks the record in a forked transcript' },
  model_refusal_no_fallback: { ignored: `a refusal no other model retries; the turn ends with stop_reason refusal, which mapper.js reports as refused, and ${BOTH_PANELS}` },
  local_command_output: { ignored: `a slash command's output arrives on the user message that carries local_command_source, which mapper.js draws; ${BOTH_PANELS}` },
  hook_started: { ignored: 'sent for hooks other than SessionStart and Setup only when hook events are asked for, which the engine does not do; the Claude Code panel shows no hook\'s progress' },
  hook_progress: { ignored: 'sent for hooks other than SessionStart and Setup only when hook events are asked for, which the engine does not do; the Claude Code panel shows no hook\'s progress' },
  hook_response: { ignored: 'sent for hooks other than SessionStart and Setup only when hook events are asked for, which the engine does not do; what a hook said comes in its own messages' },
  plugin_install: { ignored: 'a headless plugin install, which the program reports only to the Claude desktop app or under CLAUDE_CODE_SYNC_PLUGIN_INSTALL, which the engine does not set' },
  task_notification: { in: 'mapper.js', handled: 'a background task or subagent ended: its notice, its report, and the end of its background row (background.js)' },
  task_started: { in: 'mapper.js', handled: 'a task begins: a background row, a call the page can move to the background (foreground), a subagent\'s transcript (subagent-data.js)' },
  task_updated: { in: 'mapper.js', handled: 'a task moved to the background or a change of its status (background.js)' },
  task_progress: { in: 'subagent-data.js', handled: 'a subagent\'s tokens so far and its latest step' },
  background_tasks_changed: { in: 'background.js', handled: 'the whole list of tasks running in the background' },
  thinking_tokens: { in: 'mapper.js', handled: 'the estimate of the tokens a streamed thinking block has used' },
  session_state_changed: { ignored: 'whether the session runs or waits; the engine knows a turn ended from its result and from command_lifecycle, and the Claude Code panel does not draw it' },
  worker_shutting_down: { ignored: 'a remote worker that goes away; the engine runs the program on this machine' },
  commands_changed: { in: 'mapper.js', handled: 'a commands event: the slash commands the menu lists' },
  notification: { in: 'mapper.js', handled: 'a programNotice event (feed(), program-notes.js noticeOf()) for the three keys the Claude Code panel acts on: a model pick the program undid goes back to the model before it, fast mode refused for want of usage credits is turned off, a change of the hybrid connection is said; each in a notification (conversation.js actOnNotice(), chat/src/host/claude-extras.js notify()); the other keys are left alone, as the panel leaves them' },
  files_persisted: { ignored: `files uploaded for a cloud session; ${BOTH_PANELS}` },
  memory_recall: { ignored: `memories a recall surfaced into the turn; ${BOTH_PANELS}` },
  elicitation_complete: { ignored: 'an MCP server says a link it asked to open is done with; the card waits for the user\'s "I\'m done, continue" (program-dialogs.js mcpFormOf), as the Claude Code panel\'s does' },
  permission_denied: { ignored: 'a call refused without asking; its tool result says so, and the call is drawn with it' },
  mirror_error: { ignored: 'written by the Agent SDK\'s own session store, which the engine does not use' },
  informational: { in: 'mapper.js', handled: 'a notice event, a prompt a hook blocked, and the model the organization\'s settings refused (conversation.js); one that says prompt caching is off is the warning over the message box (extras.js promptCachingOff)' },
  session_writes_lost: { ignored: 'the disk was full as the program exited; the Agent SDK says it is safe to ignore' },
});

/* The `subtype` of each control request (SDKControlRequestInner), with the side that sends it. */
const CONTROL_REQUESTS = Object.freeze({
  interrupt: { from: 'client', in: 'conversation.js', handled: 'Stop, and sending a queued message now (send_now)' },
  can_use_tool: { from: 'cli', in: 'conversation.js', handled: 'a permission event; the user\'s answer is the response (askPermission)' },
  initialize: { from: 'client', in: 'conversation.js', handled: 'starts the program with the engine\'s hooks, its MCP servers (protocol.js) and the folder\'s trust; its answer gives the models, commands and account' },
  set_permission_mode: { from: 'client', in: 'conversation.js', handled: 'the mode picker' },
  set_model: { from: 'client', in: 'conversation.js', handled: 'the model picker' },
  set_max_thinking_tokens: { from: 'client', in: 'conversation.js', handled: 'thinking turned on or off' },
  rename_session: { from: 'client', in: 'conversation.js', handled: 'a conversation renamed on the page' },
  set_color: { from: 'client', ignored: 'the accent color of a session, which the chat page does not draw; the Claude Code panel does not send it' },
  mcp_status: { from: 'client', in: 'extras.js', handled: 'the MCP servers dialog and the settings read for it' },
  get_context_usage: { from: 'client', in: 'conversation.js', handled: 'how full the context is, and the Context dialog' },
  get_session_cost: { from: 'client', ignored: 'the cost text of a remote session\'s /usage; get_usage gives this one\'s' },
  list_models: { from: 'client', ignored: 'the models a remote worker can run; initialize\'s answer lists the models of a program on this machine' },
  get_usage: { from: 'client', in: 'conversation.js', handled: 'Account & usage, and a turn\'s cost while it runs' },
  get_binary_version: { from: 'client', ignored: 'the program\'s version, which the engine reads from initialize\'s answer and from --version (program.js)' },
  mcp_call: { from: 'client', ignored: 'calls an MCP tool without a turn, which nothing on the chat page does' },
  file_suggestions: { from: 'client', ignored: 'files for an @-mention, which the chat page finds itself' },
  hook_callback: { from: 'cli', in: 'conversation.js', handled: 'a hook of the engine\'s own MCP servers (ide-tools.js: the problems an edit brings)' },
  mcp_message: { from: 'both', in: 'protocol.js', handled: 'a message for one of the engine\'s own MCP servers, answered with its response (serveMcp); the editor\'s server sends one of its own, admin_limit_request, when the usage banner\'s offer to ask the admin is taken (extras.js requestAdminLimitIncrease, program-notes.js adminAskRequest()), not waited on' },
  rewind_files: { from: 'client', in: 'conversation.js', handled: 'rewinding the files to a message, and the dry run that says what it would change' },
  cancel_async_message: { from: 'client', in: 'conversation.js', handled: 'taking back a message that waits in the queue' },
  read_file: { from: 'client', ignored: 'reads a file of a remote session; the program runs on this machine, whose files the page opens itself' },
  seed_read_state: { from: 'client', ignored: 'tells the program of a Read taken out of the context, which the engine never takes out' },
  mcp_set_servers: { from: 'client', in: 'chrome.js', handled: 'the Chrome browser tools turned on or off' },
  register_repo_root: { from: 'client', ignored: 'adds a folder to a running session, which the chat page does not do' },
  reload_plugins: { from: 'client', in: 'plugin-ops.js', handled: 'after a plugin is installed, removed, turned on or off' },
  reload_skills: { from: 'client', ignored: 'reads the skills again; nothing on the chat page writes a skill' },
  reload_output_styles: { from: 'client', in: 'conversation.js', handled: 'after an output style is saved' },
  mcp_reconnect: { from: 'client', in: 'extras.js', handled: 'Reconnect in the MCP servers dialog' },
  mcp_toggle: { from: 'client', in: 'extras.js', handled: 'turning a server on or off in the MCP servers dialog' },
  set_has_subscribers: { from: 'client', ignored: 'matters only to a program started with CLAUDE_CODE_STREAM_EVENT_HOLD_MS, which the engine does not set' },
  stop_task: { from: 'client', in: 'stop.js', handled: 'stopping one background task' },
  background_tasks: { from: 'client', in: 'conversation.js', handled: 'moving a running call to the background' },
  get_task_output: { from: 'client', in: 'conversation.js', handled: 'the output of a background command' },
  apply_flag_settings: { from: 'client', in: 'conversation.js', handled: 'the effort level, ultracode, and switching models on a flag' },
  get_settings: { from: 'client', in: 'conversation.js', handled: 'the effective settings the options and dialogs read' },
  get_hooks_listing: { from: 'client', in: 'config-dialogs.js', handled: 'the Hooks dialog' },
  update_settings: { from: 'client', in: 'conversation.js', handled: 'the output style picked for the folder' },
  elicitation: { from: 'cli', in: 'extras.js', handled: 'an MCP server\'s form or link as a card (program-dialogs.js mcpFormOf); the user\'s answer is the response' },
  request_user_dialog: { from: 'cli', in: 'extras.js', handled: 'a tool\'s dialog as a card (program-dialogs.js); one of a kind the engine did not declare is not answered' },
  list_permission_rules: { from: 'client', in: 'config-dialogs.js', handled: 'the Permissions dialog' },
  mcp_read_resource: { from: 'client', ignored: 'reads an MCP server\'s resource, which nothing on the chat page shows' },
});

/*
 * Messages and requests that the engine sends or reads but the Agent SDK does not declare, each with the file that
 * uses it. They come from the protocol of Claude Code's own panel, which the program also answers. A release's
 * sdk.d.ts does not list them, so they are not checked against it.
 */
const NOT_IN_SDK = Object.freeze({
  messages: Object.freeze({ command_lifecycle: 'conversation.js' }),
  system: Object.freeze({ peer_message_hold: 'mapper.js' }),
  control: Object.freeze({
    decide_held_peer_message: 'extras.js', export_conversation: 'extras.js', generate_session_title: 'conversation.js', get_chrome_browsers: 'chrome.js', get_memory_dialog: 'config-dialogs.js',
    get_plan: 'conversation.js', get_sandbox_dialog: 'config-dialogs.js', get_skills_dialog: 'extras.js', get_spend_tags: 'conversation.js', get_status: 'extras.js',
    mcp_authenticate: 'extras.js', mcp_clear_auth: 'extras.js', mcp_oauth_callback_url: 'extras.js', select_chrome_browser: 'chrome.js',
    set_mcp_permission_mode_override: 'chrome.js', set_peer_delivery: 'extras.js', set_prompt_suggestions_paused: 'conversation.js', set_spend_tags: 'conversation.js',
    side_question: 'conversation.js', submit_feedback: 'feedback.js',
  }),
});

/* [key in readSdk()'s result, what the report calls it, the list]. */
const SECTIONS = Object.freeze([
  ['messages', 'message types', MESSAGE_TYPES],
  ['system', 'system subtypes', SYSTEM_SUBTYPES],
  ['control', 'control requests', CONTROL_REQUESTS],
]);

/* The two types of sdk.d.ts the names are read from. */
const ROOTS = Object.freeze({ messages: 'StdoutMessage', control: 'SDKControlRequestInner' });

/* Returns `src` with every comment replaced by spaces, keeping newlines and leaving string literals unchanged. */
function blankComments(src) {
  let out = '';
  for (let i = 0; i < src.length;) {
    const c = src[i], n = src[i + 1];
    if (c === '/' && (n === '*' || n === '/')) {
      let end = n === '*' ? src.indexOf('*/', i + 2) : src.indexOf('\n', i);
      end = end < 0 ? src.length : n === '*' ? end + 2 : end;
      out += src.slice(i, end).replace(/[^\n]/g, ' ');
      i = end;
    } else if (c === '\'' || c === '"' || c === '`') {
      const end = stringEnd(src, i);
      out += src.slice(i, end);
      i = end;
    } else { out += c; i++; }
  }
  return out;
}

/* The index after the string literal that starts at `i`. */
function stringEnd(text, i) {
  let j = i + 1;
  while (j < text.length && text[j] !== text[i]) j += text[j] === '\\' ? 2 : 1;
  return Math.min(text.length, j + 1);
}

const CLOSE = Object.freeze({ '{': '}', '(': ')', '[': ']', '<': '>' });
/* Returns the index of the first character at or after `i`, outside brackets and strings, for which `stop` returns
   true, or text.length if there is none. */
function scan(text, i, stop) {
  const open = [];
  for (; i < text.length; i++) {
    const c = text[i];
    if (c === '\'' || c === '"' || c === '`') { i = stringEnd(text, i) - 1; continue; }
    if (c === '=' && text[i + 1] === '>') { i++; continue; }
    if (!open.length && stop(c)) return i;
    if (CLOSE[c]) open.push(CLOSE[c]);
    else if (open.length && c === open[open.length - 1]) open.pop();
  }
  return text.length;
}

/* Splits `text` at each `sep` that is outside brackets and strings, trims the parts and drops empty ones. */
function splitTop(text, sep) {
  const parts = [];
  for (let from = 0; from <= text.length;) {
    const at = scan(text, from, (c) => c === sep);
    parts.push(text.slice(from, at).trim());
    from = at + 1;
  }
  return parts.filter(Boolean);
}

/* Maps the name of each type alias and interface in the declaration file `src` to its definition. For an alias,
   that is the text after `=`; for an interface, it is the types it extends and its body, joined with &. When a name is
   declared more than once, the first declaration wins. */
function declarations(src) {
  const text = blankComments(src);
  const decls = new Map();
  const head = /^[ \t]*(?:export[ \t]+)?(?:declare[ \t]+)?(type|interface)[ \t]+([A-Za-z_$][\w$]*)/gm;
  for (let m; (m = head.exec(text));) {
    let i = m.index + m[0].length;
    const skipSpace = () => { while (i < text.length && /\s/.test(text[i])) i++; };
    skipSpace();
    if (text[i] === '<') i = scan(text, i + 1, (c) => c === '>') + 1;
    skipSpace();
    if (m[1] === 'type') {
      if (text[i] !== '=') continue;
      const end = scan(text, i + 1, (c) => c === ';');
      if (!decls.has(m[2])) decls.set(m[2], text.slice(i + 1, end).trim());
    } else {
      const open = scan(text, i, (c) => c === '{');
      if (open >= text.length) continue;
      const end = scan(text, open + 1, (c) => c === '}');
      const bases = splitTop(text.slice(i, open).replace(/^extends\b/, ''), ',');
      if (!decls.has(m[2])) decls.set(m[2], [...bases, text.slice(open, end + 1)].join(' & '));
    }
  }
  return decls;
}

/* The string literals of a union such as 'a' | "b", in order. */
const literalsOf = (v) => splitTop(String(v), '|').map((p) => /^(['"])(.*)\1$/s.exec(p)).filter(Boolean).map((x) => x[2]);

/* Maps the name of each top-level member of the object type `obj` ({ … }) to the text after its colon. */
function membersOf(obj) {
  const out = {};
  for (const part of splitTop(obj.slice(1, -1), ';').flatMap((p) => splitTop(p, ','))) {
    const m = /^(?:readonly\s+)?(['"]?)([A-Za-z_$][\w$]*)\1\??\s*:([\s\S]*)$/.exec(part);
    if (m && !(m[2] in out)) out[m[2]] = m[3].trim();
  }
  return out;
}

/* Types that keep the members of their first argument. */
const KEEPS_FIRST = new Set(['Omit', 'Pick', 'Partial', 'Required', 'Readonly']);

/*
 * Lists the object types a type is made of, each as { name, type, subtype }. `name` is the declaration the
 * object is written in. `type` and `subtype` hold the string literals of those members, and are [] when the member is
 * missing or its type is not made of literals. A member's type may also be the name of a declared union of literals.
 * A union yields each of its members, and an intersection yields one object that combines its parts. `ctx.used`
 * collects the name of every declaration read, and `ctx.unread` every reference that matches no declaration.
 */
function objectsOf(decls, typeText, name, ctx, seen = new Set()) {
  const t = String(typeText).trim();
  const union = splitTop(t, '|');
  if (union.length > 1) return union.flatMap((u) => objectsOf(decls, u, name, ctx, seen));
  const parts = splitTop(t, '&');
  if (parts.length > 1) {
    let acc = [{ name, type: [], subtype: [] }];
    for (const p of parts) {
      const objs = objectsOf(decls, p, name, ctx, seen);
      if (!objs.length) continue;
      acc = acc.flatMap((a) => objs.map((o) => ({ name, type: o.type.length ? o.type : a.type, subtype: o.subtype.length ? o.subtype : a.subtype })));
    }
    return acc;
  }
  /* A whole type wrapped in brackets, such as (A | B): the first ) outside strings and inner brackets is its last
     character. */
  if (t.startsWith('(') && scan(t, 1, (c) => c === ')') === t.length - 1) return objectsOf(decls, t.slice(1, -1), name, ctx, seen);
  if (t.startsWith('{')) {
    const m = membersOf(t);
    const lits = (k) => {
      if (!(k in m)) return [];
      const own = literalsOf(m[k]);
      if (own.length || !/^[A-Za-z_$][\w$]*$/.test(m[k]) || !decls.has(m[k])) return own;
      ctx.used.add(m[k]);
      return literalsOf(decls.get(m[k]));
    };
    return [{ name, type: lits('type'), subtype: lits('subtype') }];
  }
  const ref = /^(?:[A-Za-z_$][\w$]*\.)*([A-Za-z_$][\w$]*)\s*(?:<([\s\S]*)>)?$/.exec(t);
  if (ref && KEEPS_FIRST.has(ref[1]) && ref[2]) return objectsOf(decls, splitTop(ref[2], ',')[0] || '', name, ctx, seen);
  if (ref && decls.has(ref[1])) {
    if (seen.has(ref[1])) return [];
    ctx.used.add(ref[1]);
    return objectsOf(decls, decls.get(ref[1]), ref[1], ctx, new Set([...seen, ref[1]]));
  }
  ctx.unread.push(`${t.replace(/\s+/g, ' ').slice(0, 60)} (in ${name})`);
  return [];
}

/* Returns the object types of each declaration in ROOTS, keyed like ROOTS ([] when it is not declared), together with
   the context objectsOf() filled in. */
function rootsOf(decls) {
  const ctx = { used: new Set(), unread: [] };
  const objs = {};
  for (const [key, root] of Object.entries(ROOTS)) {
    if (decls.has(root)) ctx.used.add(root);
    objs[key] = decls.has(root) ? objectsOf(decls, decls.get(root), root, ctx, new Set([root])) : [];
  }
  return { objs, ctx };
}

const once = (list) => [...new Set(list)];

/*
 * Returns the names in the declaration file `src` (an Agent SDK's sdk.d.ts) for each list, keyed like SECTIONS. It
 * also returns `problems`, one sentence for each thing that kept a list from being read in full.
 */
function readSdk(src) {
  const decls = declarations(src);
  const problems = [];
  for (const root of Object.values(ROOTS)) if (!decls.has(root)) problems.push(`sdk.d.ts declares no ${root}, which a list is read from`);
  const { objs, ctx } = rootsOf(decls);
  for (const u of once(ctx.unread)) problems.push(`the type ${u} could not be read`);
  const out = objs.messages;
  for (const o of out.filter((x) => !x.type.length)) problems.push(`${ROOTS.messages}: ${o.name} has no type that is a string literal`);
  const system = out.filter((o) => o.type.includes('system'));
  for (const o of system.filter((x) => !x.subtype.length)) problems.push(`${ROOTS.messages}: ${o.name} is a system message with no subtype that is a string literal`);
  const requests = objs.control;
  for (const o of requests.filter((x) => !x.subtype.length)) problems.push(`${ROOTS.control}: ${o.name} has no subtype that is a string literal`);
  return {
    messages: once(out.flatMap((o) => o.type)),
    system: once(system.flatMap((o) => o.subtype)),
    control: once(requests.flatMap((o) => o.subtype)),
    problems: once(problems),
  };
}

/** readSdk() of the file `file`. */
const readSdkFile = (file) => readSdk(fs.readFileSync(file, 'utf8'));

/*
 * Builds the cut-down copy of `src` that the unit test reads. It keeps only the declarations readSdk() uses
 * (StdoutMessage, SDKControlRequestInner, and every declaration they reach through unions, intersections and literal
 * members) in their original order, and cuts each object type down to its type and subtype members. `title` becomes
 * the first line, as a comment.
 */
function sampleOf(src, title) {
  const decls = declarations(src);
  const { ctx } = rootsOf(decls);
  const cut = (body) => {
    const union = splitTop(body, '|');
    if (union.length > 1) return union.map(cut).join(' | ');
    const parts = splitTop(body, '&');
    if (parts.length > 1) return parts.map(cut).join(' & ');
    if (!body.startsWith('{')) return body.replace(/\s+/g, ' ');
    const m = membersOf(body);
    const value = (v) => (literalsOf(v).length ? literalsOf(v).map((l) => `'${l}'`).join(' | ') : ctx.used.has(v) ? v : '');
    const lines = ['type', 'subtype'].filter((k) => k in m && value(m[k])).map((k) => `    ${k}: ${value(m[k])};`);
    return lines.length ? `{\n${lines.join('\n')}\n}` : '{}';
  };
  const out = [`// ${String(title).replace(/\s+/g, ' ')}`];
  for (const [name, body] of decls) if (ctx.used.has(name)) out.push(`declare type ${name} = ${cut(body)};`);
  return `${out.join('\n')}\n`;
}

/** The report of what `found` (readSdk()'s result) has against the lists. */
function report(found) {
  const lines = [];
  const say = (level, text) => lines.push({ level, text });
  for (const [key, label, list] of SECTIONS) {
    const names = found[key] || [];
    if (!names.length) { say('FAIL', `${label}: this release lists none, so the list could not be checked`); continue; }
    const has = (n) => Object.prototype.hasOwnProperty.call(list, n);
    const unknown = names.filter((n) => !has(n));
    const gone = Object.keys(list).filter((n) => !names.includes(n));
    const goneHandled = gone.filter((n) => list[n].handled);
    if (unknown.length) say('FAIL', `${label}: this release has ${unknown.join(', ')}, in no entry of src/engines/claude/protocol-known.js`);
    if (goneHandled.length) say('FAIL', `${label}: the engine handles ${goneHandled.join(', ')}, which this release no longer has`);
    if (!unknown.length && !goneHandled.length) say('ok', `${label}: each of the ${names.length} in this release is handled or left alone on purpose`);
    const goneOther = gone.filter((n) => !list[n].handled);
    if (goneOther.length) say('note', `${label}: ${goneOther.join(', ')} ${goneOther.length === 1 ? 'is' : 'are'} not in this release, and the engine does not rely on ${goneOther.length === 1 ? 'it' : 'them'}`);
    const todo = names.filter((n) => has(n) && list[n].todo);
    if (todo.length) say('note', `${label}: not handled yet: ${todo.map((n) => `${n} (${list[n].todo})`).join('; ')}`);
  }
  for (const p of found.problems || []) say('FAIL', p);
  return { lines, failed: lines.some((l) => l.level === 'FAIL') };
}

module.exports = {
  MESSAGE_TYPES, SYSTEM_SUBTYPES, CONTROL_REQUESTS, NOT_IN_SDK, SECTIONS, ROOTS,
  declarations, readSdk, readSdkFile, sampleOf, report,
};
