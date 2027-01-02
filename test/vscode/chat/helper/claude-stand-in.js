// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A stand-in for the claude program, for the Claude Code conversation of the chat window test (lib/claude-bash.js) and
 * its unit test (claude-stand-in.test.js): a channel of agentTower.chat.claude.channels starts it with Node, the
 * engine's arguments after its path. It speaks Claude Code's stream-json protocol the way Claude Code 2.1.346 does with
 * those arguments (src/engines/claude/launch.js STREAM_ARGS: partial messages, user messages replayed), and calls no
 * model and reads no sign-in.
 *
 * It answers initialize as that version does, but with no account, so the page has no sign-in card for it; it answers
 * get_settings and the few requests a conversation sends as it starts, and every other request with an error, as the
 * program answers one it does not know. Started without --allow-dangerously-skip-permissions (or
 * --dangerously-skip-permissions), or with CLAUDE_STAND_IN_REFUSE_BYPASS=1, it refuses to switch to Bypass permissions
 * with the program's error (BYPASS_REFUSED), whatever its profile says. Each message it reads plays one turn, TURN below: the model's first answer says
 * what it is about to do and then calls Bash; the next one calls Read on the folder's README.md; the next calls Agent,
 * whose subagent replies once; each call's result comes in a user message, as the program sends it, and a last answer
 * ends the turn with its result. Messages that come while a turn runs wait for the next one. A message that asks for
 * [[quiet]], or for "the single word" <WORD>, gets a turn of one answer with that reply alone and no call (shortReply),
 * its answer and its result each coming SHORT_MS after the step before, as the program's come apart in time.
 *
 * CLAUDE_STAND_IN_TRANSCRIPT=1 has it write the conversation's transcript where Claude Code writes it (projects/ under
 * CLAUDE_CONFIG_DIR, else ~/.claude, in the folder named after its working folder): each message it reads, each answer
 * of the model whole and each call's result, a record each, with the time it was written; and for a rename
 * (rename_session) a custom-title record, as Claude Code's rename writes one. Each record is parented to the one this
 * process wrote before it. With CLAUDE_STAND_IN_CHAIN=1 the first one is parented to the transcript's last record with
 * a uuid, whatever key its JSON starts with (chainEnd()), since a resumed program continues from that record, and a
 * message read from stdin is recorded under the uuid it came with. A program started with neither --resume nor
 * --session-id, as Claude Code's panel starts one for a new conversation, takes its session's id from
 * CLAUDE_STAND_IN_SESSION when that is set, else the id of zeros.
 *
 * A message whose words begin with `[turn:<name>]` plays the turn of stand-in-turns/<name>.js instead: the module's
 * `play(ctx, words)` gets the words after the tag and a context with what TURN uses (`answer`, `result`, `out`, `id`,
 * `base`, `usage`, `cwd`, `model`), `keep(record)`, which adds a record to the transcript as the others are added
 * (under the record's own `uuid` when it has one, as the program keeps a message it printed), `retitle(title)`, which
 * adds the custom-title record a rename writes (as for rename_session), `ask(request)`, which sends a control request to the engine and resolves with the
 * `response` of its control_response (a can_use_tool request, as the program asks the engine to approve a call, with
 * what it suggests keeping as withSuggestions() gives it), or with { cancelled: true } once an interrupt request (not
 * one that sends a queued message now) withdraws it with a control_cancel_request, as the program does when its turn
 * is interrupted, and
 * `end(text, extra)`, which ends the turn with its result;
 * `takeWaiting()`, which hands the turn the messages sent while it ran, as the program does after a call's result,
 * and returns their texts (a skill's slash command among them stays queued for a turn of its own, as the program keeps
 * one); `hooks(event, tool)`, the callback ids of the hooks the engine's initialize request gave for
 * that hook event whose matcher takes the tool's name, which the turn calls with hook_callback requests through `ask`,
 * as the program calls them around a call; `mode()`, the permission mode the session is in; and `sessionId`.
 * Several steps can use it at once, each with its own module. CLAUDE_STAND_IN_PROFILE, when set, names a module of
 * stand-in-profiles/ whose `control(request, defaults)` answers a control request before the defaults do (initialize
 * with an account or other models, get_context_usage, set_model, and the like): it returns the response, or undefined
 * to leave the request to the defaults, which it can also call (`defaults(request)` gives the response they would).
 * With a profile that exports `lifecycle: true`, the stand-in also reports what becomes of each message
 * (command_lifecycle) and can take a queued one back (cancel_async_message), as the program does. A profile that
 * exports `model()` names the model the program applies at that moment ('' for MODEL), and each turn's init, each
 * answer of the model and each result name that model, as the program's do after a set_model switches it.
 *
 * Started without --input-format (as `claude --version` or `claude plugin list` run it), it prints the version line for
 * --version and exits at once in either case, reading nothing from its input. With CLAUDE_STAND_IN_PLUGINS, the JSON of
 * an array of installed plugins as `claude plugin list --json` lists them, it answers that command with them (and no
 * plugin to install), `claude plugin marketplace list --json` with no marketplace, and `claude plugin enable` or
 * `disable` with the result line the program prints for one that went (pluginAnswer), changing nothing. With it,
 * CLAUDE_STAND_IN_AVAILABLE, the JSON of an array of plugins to install as `--available` lists them ({ pluginId, name,
 * marketplaceName, ... }), gives those instead of none, and CLAUDE_STAND_IN_MARKETPLACES, the JSON of an array of
 * marketplaces as `claude plugin marketplace list --json` lists them ({ name, source, repo | url | path }), those.
 * `claude auth status --json` prints the status of the profile CLAUDE_STAND_IN_PROFILE names, when it exports
 * `authStatus()`, else that of no sign-in, as the program prints it with an empty config folder (authAnswer).
 *
 * CLAUDE_STAND_IN_LOG, when set, names a file it appends a JSON line to as it starts ({ pid, args, cwd }) and for each
 * message it reads ({ pid, received, at }, `at` the time it read it). Beside it, in that file's name with `.answers` after
 * it, it appends a JSON line for each control_response it reads ({ pid, request, asked, outcome, behavior, interrupt,
 * message, updatedInput, error, at }: the id of the request it answers, what that request asked as { subtype, tool,
 * toolUseId } or null for one it did not send, 'success' or 'error', the answer's behavior, interrupt and message, true
 * in updatedInput when the answer changes the call's input, the error of one that failed, and the time it read it), and
 * a line with outcome 'withdrawn' for a request an interrupt withdrew with no answer; a file of its own, so that what
 * reads the log sees only the lines above. CLAUDE_STAND_IN_START_MS, when set, has it read nothing for that many
 * milliseconds after it starts, as a program slow to start. CLAUDE_STAND_IN_TAKE_AFTER, when set, names a file: the
 * messages written to it wait, neither recorded nor played, until that file exists, as a program slow to take them.
 * CLAUDE_STAND_IN_HOLD, when set to <subtype>=<file>, has the control requests of that subtype wait, in the order
 * written, until that file exists, the others answered meanwhile, as a program slow to answer one kind of request.
 * CLAUDE_STAND_IN_CHAIN=1 also gives each transcript record that has no uuid of its own a random one (keptUuid()), as
 * the program does, instead of one numbered from the start of the process, which the next process would reuse for its
 * own records.
 * CLAUDE_STAND_IN_CRON_LIST, when set, names a JSON file. While the file exists, the answer to initialize reports its
 * contents as work_in_flight.session_cron_list, regardless of the transcript (cronListField()). Claude Code 2.1.351
 * and later list there the session's scheduled prompts that the program picked up at startup
 * ([{ id, schedule, recurring, prompt, next_fire_at }]). If the variable is unset or the file is missing, the answer
 * has no work_in_flight.
 *
 * A declined call's result, alone in its user message, goes with the program's word for why the call did not run
 * (withDenialKind), as the program sends it and writes it in the transcript, unless the turn gives its own.
 *
 * A message whose words begin with the slash command of a skill of its working folder (/<skill>, a folder of
 * .claude/skills with a SKILL.md) is taken as the program takes such a command (typedSkillOf()): each turn's init
 * lists the folder's skills (`skills`), the message is replayed and recorded as the command (<command-message>,
 * <command-name>, <command-args>), its record under the message's uuid, and the transcript then gets the model-only
 * record that gives the skill's folder and its SKILL.md's words, which the program does not print; the words after the
 * command are the turn's, a `[turn:<name>]` tag among them. Sent while a turn runs, such a command is not handed to that
 * turn (takeWaiting()): it waits, queued, and is played as the next turn once that one has ended.
 *
 * Each call a subagent makes (a turn's answer with its `parent`) comes after the task_progress message the program
 * sends as the call begins: its words as the program writes them (activityWords), its tool and the count of the
 * subagent's calls so far. The message gives the task from the turn's task_started, or failing that a task named after
 * the Agent call.
 *
 * Required as a module it starts nothing and gives TURN and VERSION, which its checks read.
 */
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');

const VERSION = '2.1.346';
/* How long apart a short turn's steps come: the message taken, the answer, the result. */
const SHORT_MS = 300;
/* The program's error for a switch to Bypass permissions it was not started allowing. */
const BYPASS_REFUSED = 'Cannot set permission mode to bypassPermissions because the session was not launched with --dangerously-skip-permissions';
/* The permission_suggestions of a can_use_tool request a turn sends without any: what the program names to keep for
   such a call (namedSuggestions()), so that its card has the second answer, the one that keeps it, in the words Claude
   Code's panel gives what the program's requests name ("Yes, allow ls * for this project (just you)"). A request for
   one of the tools in UNSUGGESTED goes without them instead, as the program asks its questions with none, so that a
   question card has no second answer (media/claude-ask-always.js) unless its turn gives a list of its own; one for
   ExitPlanMode goes with UNNAMED, an update that names nothing, whose answer the plan's card words as the panel words
   an update it cannot name. A turn that wants such an update on another card gives UNNAMED itself. A request a turn
   sends with `permission_suggestions: null` goes without them, as the program sends one for a long chain of commands,
   and its card has no second answer. */
const UNNAMED = Object.freeze([Object.freeze({ type: 'addRules', rules: Object.freeze([]), behavior: 'allow', destination: 'session' })]);
const UNSUGGESTED = Object.freeze(['AskUserQuestion']);
const EDITS = Object.freeze(['Edit', 'Write', 'MultiEdit', 'NotebookEdit']);
/* What Claude Code 2.1.346 suggests keeping for a call of `tool` with `input`: a shell command's prefix (its first word,
   `<word>:*`) kept for this project, for this user; for an edit, accepting edits for the session; for a fetch, its
   domain; for a read of a file or folder, reading from that folder for the session; for any other tool, the whole
   tool, kept for this project. */
function namedSuggestions(tool, input) {
  const i = input && typeof input === 'object' ? input : {};
  const keep = (content, destination = 'localSettings') => [{ type: 'addRules', rules: [{ toolName: tool, ...(content ? { ruleContent: content } : {}) }], behavior: 'allow', destination }];
  if (tool === 'Bash' || tool === 'PowerShell') {
    const word = String(i.command || '').trim().split(/\s+/)[0] || '';
    return keep(word ? `${word}:*` : '');
  }
  if (EDITS.includes(tool)) return [{ type: 'setMode', mode: 'acceptEdits', destination: 'session' }];
  if (tool === 'WebFetch') {
    let host = '';
    try { host = new URL(String(i.url || '')).hostname; } catch (_) { host = ''; }
    return keep(host ? `domain:${host}` : '');
  }
  const at = ['Read', 'Glob', 'Grep'].includes(tool) ? String(i.file_path || i.path || '') : '';
  if (at && path.isAbsolute(at)) {
    const dir = tool === 'Read' ? path.dirname(at) : at;
    return [{ type: 'addRules', rules: [{ toolName: 'Read', ruleContent: `/${dir}/**` }], behavior: 'allow', destination: 'session' }];
  }
  return keep('');
}
function withSuggestions(request) {
  if (!request || request.subtype !== 'can_use_tool') return request;
  if (!('permission_suggestions' in request)) {
    if (UNSUGGESTED.includes(request.tool_name)) return request;
    return { ...request, permission_suggestions: request.tool_name === 'ExitPlanMode' ? UNNAMED : namedSuggestions(String(request.tool_name || ''), request.input) };
  }
  if (request.permission_suggestions !== null) return request;
  const { permission_suggestions: none, ...rest } = request;
  return rest;
}

/* How the result of a call the program was told not to run starts (after a can_use_tool request answered with deny). */
const DECLINED_HEAD = "The user doesn't want to proceed with this tool use.";
/* The whole result the program gives a call the user declined with no words of their own, which a turn gives such a
   call: Claude Code's panel marks its row Declined and shows nothing of it in the row's box. */
const DECLINED = `${DECLINED_HEAD} The tool use was rejected (eg. if it was a file edit, the new_string was NOT written to the file). `
  + 'STOP what you are doing and wait for the user to tell you how to proceed.';
/* The id of the call whose declined result is the only content of user message `message`, given as an error; '' for
   any other message. */
function declinedAlone(message) {
  const content = message && Array.isArray(message.content) ? message.content : [];
  const results = content.filter((b) => b && b.type === 'tool_result');
  const r = results.length === 1 ? results[0] : null;
  return r && r.is_error === true && typeof r.content === 'string' && r.content.startsWith(DECLINED_HEAD) ? String(r.tool_use_id || '') : '';
}
/* User message `m` of the conversation's own (not a subagent's) as the program sends it: a declined call's result with
   the program's entry saying why the call did not run (tool_result_meta, non_execution_kind 'user-rejected'), unless
   the turn gives entries of its own. With `transcript` set, it is the record the transcript keeps instead, where the
   program writes that entry as toolDenialKind together with the user's reject decision (permissionDecision); Claude
   Code's panel reads these to know that the call never ran. */
function withDenialKind(m, transcript = false) {
  if (!m || m.type !== 'user' || m.parent_tool_use_id) return m;
  const id = declinedAlone(m.message);
  if (!id) return m;
  if (transcript) return m.toolDenialKind === undefined ? { ...m, toolDenialKind: 'user-rejected', permissionDecision: { decision: 'reject', source: 'user_reject' } } : m;
  return m.tool_result_meta === undefined ? { ...m, tool_result_meta: [{ id, non_execution_kind: 'user-rejected' }] } : m;
}

/* The reply alone of a message that asks for a quiet reply or for one word, or null for the full turn. */
function shortReply(text) {
  const s = String(text == null ? '' : text);
  if (s.includes('[[quiet]]')) return '[[quiet]]';
  const word = /\bthe single word ([A-Za-z][A-Za-z0-9-]*)/.exec(s);
  return word ? word[1] : null;
}

/* The text the program's task_progress message shows for a subagent's call when it begins (2.1.352): "Reading",
   "Writing" or "Editing" and the file (as a relative path when it lies inside the working folder); "Running" and a
   command's description, else the command; "Searching for" and a search's pattern; "Finding" and a glob's; '' for any
   other call, whose message then names the subagent's task instead. */
function activityWords(name, input, cwd) {
  const i = input && typeof input === 'object' ? input : {};
  const at = (p) => {
    const r = path.relative(cwd, String(p));
    return r && !r.startsWith('..') && !path.isAbsolute(r) ? r : String(p);
  };
  const verb = { Read: 'Reading', Write: 'Writing', Edit: 'Editing' }[name];
  if (verb && typeof i.file_path === 'string' && i.file_path) return `${verb} ${at(i.file_path)}`;
  if ((name === 'Bash' || name === 'PowerShell') && (i.description || i.command)) return `Running ${String(i.description || i.command)}`;
  if (name === 'Grep' && typeof i.pattern === 'string' && i.pattern) return `Searching for ${i.pattern}`;
  if (name === 'Glob' && typeof i.pattern === 'string' && i.pattern) return `Finding ${i.pattern}`;
  return '';
}

/* Where Claude Code keeps the transcript of conversation `sessionId` started in `cwd`. */
function transcriptOf(sessionId, cwd, env = process.env) {
  const root = env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude');
  return path.join(root, 'projects', String(cwd).replace(/[^a-zA-Z0-9]/g, '-'), `${sessionId}.jsonl`);
}
/* The uuid of the record in transcript `text` that a resumed program continues from: the last record with a uuid,
   whatever key its JSON starts with. Claude Code 2.1.352 continues this way from a copy written by the engine
   (src/engines/claude/fork.js), whose last records (a session_cron_carry attachment, a plan-mode one) start with
   "type". Records without a uuid (a title, a summary) are skipped. Null if no record has one. */
function chainEnd(text) {
  const lines = String(text).split('\n');
  for (let i = lines.length - 1; i >= 0; i--) {
    if (!lines[i].trim()) continue;
    let r = null;
    try { r = JSON.parse(lines[i]); } catch (_) { continue; }
    if (r && typeof r.uuid === 'string' && r.uuid) return r.uuid;
  }
  return null;
}
/* The uuid for the `n`th record (counted from the start of the process) that this process writes without a uuid of
   its own. With CLAUDE_STAND_IN_CHAIN=1 it is random, as the program's are, so processes that take turns on one
   transcript never reuse a uuid; otherwise it is built from `n`. */
function keptUuid(n, env = process.env) {
  return env.CLAUDE_STAND_IN_CHAIN === '1' ? crypto.randomUUID() : `00000000-0000-4000-9000-${String(n).padStart(12, '0')}`;
}
/* The work_in_flight field for the answer to initialize when CLAUDE_STAND_IN_CRON_LIST names an existing file: the
   file's contents as session_cron_list, next to the counts the program reports. {} otherwise. */
function cronListField(env = process.env) {
  const file = env.CLAUDE_STAND_IN_CRON_LIST || '';
  if (!file) return {};
  let list;
  try { list = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (_) { return {}; }
  return { work_in_flight: { background_tasks: 0, session_crons: Array.isArray(list) ? list.length : 0, session_cron_list: list, busy: false } };
}
/* What each turn says and calls. The Read call reads README.md in the folder the program runs in. */
const TURN = Object.freeze({
  opening: 'I will list the source folder, read the README and ask a subagent to look around.',
  bash: Object.freeze({ command: 'ls src', description: 'List the source folder', output: 'sum.js' }),
  read: Object.freeze({ file: 'README.md', content: '# Demo project' }),
  agent: Object.freeze({ description: 'Look around', prompt: 'Name the files in this folder.', type: 'general-purpose',
    reply: 'The folder holds README.md and src.', result: 'README.md and src.' }),
  closing: 'All three calls ran.',
});
const MODEL = 'claude-stand-in-1';
/* The turns a message can name, and the profiles CLAUDE_STAND_IN_PROFILE can name, one module each. */
const TURNS_DIR = path.join(__dirname, 'stand-in-turns');
const PROFILES_DIR = path.join(__dirname, 'stand-in-profiles');
const NAME = /^[a-z0-9][a-z0-9-]*$/;

/* What a `claude plugin <verb> …` command prints with CLAUDE_STAND_IN_PLUGINS set: the plugins listed, no marketplace,
   or a turn on or off that went, as its --json result line with the nonce it was given (CLAUDE_CODE_RESULT_NONCE). */
function pluginAnswer(args) {
  if (args[1] === 'list') {
    let installed = [];
    try { installed = JSON.parse(process.env.CLAUDE_STAND_IN_PLUGINS); } catch (_) { installed = []; }
    const listed = (name) => { try { const v = JSON.parse(process.env[name] || '[]'); return Array.isArray(v) ? v : []; } catch (_) { return []; } };
    return `${JSON.stringify({ installed: Array.isArray(installed) ? installed : [], available: args.includes('--available') ? listed('CLAUDE_STAND_IN_AVAILABLE') : [] })}\n`;
  }
  if (args[1] === 'marketplace' && args[2] === 'list') {
    try { const m = JSON.parse(process.env.CLAUDE_STAND_IN_MARKETPLACES || '[]'); return `${JSON.stringify(Array.isArray(m) ? m : [])}\n`; } catch (_) { return '[]\n'; }
  }
  if (args[1] === 'enable' || args[1] === 'disable') {
    const plugin = String(args[args.indexOf('--') + 1] || '');
    return `${JSON.stringify({ command: args[1], plugin, outcome: 'ok', nonce: process.env.CLAUDE_CODE_RESULT_NONCE || '' })}\n`;
  }
  return '';
}

/* What `claude auth status --json` prints: the profile's `authStatus()`, else no sign-in. */
function authAnswer() {
  const name = process.env.CLAUDE_STAND_IN_PROFILE || '';
  let status = null;
  try {
    const file = path.join(PROFILES_DIR, `${name}.js`);
    const p = NAME.test(name) && fs.existsSync(file) ? require(file) : null;
    if (p && typeof p.authStatus === 'function') status = p.authStatus();
  } catch (_) { status = null; }
  return `${JSON.stringify(status && typeof status === 'object' ? status : { loggedIn: false, authMethod: 'none', apiProvider: 'firstParty', loginExpiresAt: null })}\n`;
}

function main() {
  const args = process.argv.slice(2);
  /* An option's value from `--name value`, or from `--name=value` as Claude Code's extension passes it. */
  const opt = (name) => {
    const i = args.indexOf(name);
    if (i >= 0) return String(args[i + 1] || '');
    const joined = args.find((a) => a.startsWith(`${name}=`));
    return joined ? joined.slice(name.length + 1) : '';
  };
  const record = (line) => {
    if (!process.env.CLAUDE_STAND_IN_LOG) return;
    try { fs.appendFileSync(process.env.CLAUDE_STAND_IN_LOG, `${JSON.stringify({ pid: process.pid, ...line })}\n`); } catch (_) { /* no log */ }
  };
  record({ args, cwd: process.cwd() });
  if (!args.includes('--input-format')) {
    if (args.includes('--version')) process.stdout.write(`${VERSION} (Claude Code)\n`);
    else if (args[0] === 'plugin' && process.env.CLAUDE_STAND_IN_PLUGINS) { process.stdout.write(pluginAnswer(args), () => process.exit(0)); return; }
    else if (args[0] === 'auth' && args[1] === 'status') { process.stdout.write(authAnswer(), () => process.exit(0)); return; }
    process.exit(0);
  }

  const sessionId = opt('--resume') || opt('--session-id') || process.env.CLAUDE_STAND_IN_SESSION || '00000000-0000-4000-8000-000000000000';
  let permissionMode = opt('--permission-mode') || 'default';
  /* Whether it was started allowing Bypass permissions, without which the program refuses to switch to it; a program
     told to refuse it (CLAUDE_STAND_IN_REFUSE_BYPASS) refuses it however it was started. */
  const allowsBypass = (args.includes('--allow-dangerously-skip-permissions') || args.includes('--dangerously-skip-permissions'))
    && process.env.CLAUDE_STAND_IN_REFUSE_BYPASS !== '1';
  let seq = 0;
  const id = (prefix) => `${prefix}_stand_in_${++seq}`;
  /* The subagents' tasks, { taskId, description, uses }, by the id of the call that started each; `uses` counts the
     subagent's calls so far. */
  const tasks = new Map();
  const agentCalls = new Map();
  const out = (m) => {
    if (m && m.type === 'system' && m.subtype === 'task_started' && m.task_type === 'local_agent' && m.tool_use_id) {
      const had = tasks.get(m.tool_use_id);
      tasks.set(m.tool_use_id, { taskId: String(m.task_id || ''), description: String(m.description || ''), uses: had ? had.uses : 0 });
    }
    process.stdout.write(`${JSON.stringify(withDenialKind(m))}\n`);
  };
  const base = () => ({ session_id: sessionId, uuid: `00000000-0000-4000-8000-${String(++seq).padStart(12, '0')}` });
  /* Sends the program's task_progress message for call `b`, made by the subagent that call `parent` started, just
     before `b` runs: its words (activityWords, else the task's description), its tool and the calls so far; no tokens
     are counted. */
  const progress = (parent, b) => {
    let t = tasks.get(parent);
    if (!t) { t = { taskId: `task_${parent}`, description: agentCalls.get(parent) || '', uses: 0 }; tasks.set(parent, t); }
    t.uses += 1;
    out({ type: 'system', subtype: 'task_progress', task_id: t.taskId, tool_use_id: parent, description: activityWords(b.name, b.input, process.cwd()) || t.description,
      usage: { total_tokens: 0, tool_uses: t.uses, duration_ms: 0 }, last_tool_name: b.name, ...base() });
  };
  const textOf = (m) => (m.message && Array.isArray(m.message.content) ? m.message.content : [])
    .filter((b) => b && b.type === 'text').map((b) => b.text).join('');
  const usage = { input_tokens: 10, output_tokens: 5, cache_read_input_tokens: 100, cache_creation_input_tokens: 20 };
  const modelNow = () => {
    try { return (profile && typeof profile.model === 'function' && profile.model()) || MODEL; } catch (_) { return MODEL; }
  };
  /* The transcript, with CLAUDE_STAND_IN_TRANSCRIPT=1: each record after the one before it. */
  const transcript = process.env.CLAUDE_STAND_IN_TRANSCRIPT === '1' ? transcriptOf(sessionId, process.cwd()) : '';
  let parentUuid = null;
  if (transcript && process.env.CLAUDE_STAND_IN_CHAIN === '1') {
    try { parentUuid = chainEnd(fs.readFileSync(transcript, 'utf8')); } catch (_) { /* a new transcript */ }
  }
  const keep = (given) => {
    if (!transcript) return;
    const rec = withDenialKind(given, true);
    const uuid = typeof rec.uuid === 'string' && rec.uuid ? rec.uuid : keptUuid(++seq);
    const line = { parentUuid, isSidechain: false, userType: 'external', cwd: process.cwd(), sessionId, version: VERSION, ...rec, uuid, timestamp: rec.timestamp || new Date().toISOString() };
    parentUuid = uuid;
    try { fs.mkdirSync(path.dirname(transcript), { recursive: true }); fs.appendFileSync(transcript, `${JSON.stringify(line)}\n`); } catch (_) { /* no transcript */ }
  };
  /* A rename, with CLAUDE_STAND_IN_TRANSCRIPT=1: its custom-title record, a line of its own. */
  const retitle = (title) => {
    const t = String(title || '').trim();
    if (!transcript || !t) return;
    try { fs.mkdirSync(path.dirname(transcript), { recursive: true }); fs.appendFileSync(transcript, `${JSON.stringify({ type: 'custom-title', customTitle: t, sessionId })}\n`); } catch (_) { /* no transcript */ }
  };

  /* One answer of the model, `blocks` its text and tool_use blocks in order, each streamed and then sent whole, as the
     program sends them, and kept in the transcript a record each, the message's id on each and its stop reason on the
     last, as the program writes them; `stop` its stop reason. A subagent's (`parent`, the id of the call that started
     it) is sent whole only, each of its calls after its task_progress message (progress()). */
  const answer = (blocks, stop, parent = null) => {
    const msgId = id('msg');
    const stream = (event) => out({ type: 'stream_event', event, parent_tool_use_id: parent, api_message_id: msgId, ...base() });
    const model = modelNow();
    const whole = (block) => out({ type: 'assistant', message: { model, id: msgId, type: 'message', role: 'assistant', content: [block] }, parent_tool_use_id: parent, ...base() });
    for (const b of blocks) {
      if (b && b.type === 'tool_use' && (b.name === 'Agent' || b.name === 'Task') && b.input) agentCalls.set(b.id, String(b.input.description || ''));
    }
    if (parent) {
      for (const b of blocks) {
        if (b && b.type === 'tool_use') progress(parent, b);
        whole(b);
      }
      return;
    }
    stream({ type: 'message_start', message: { model, id: msgId, type: 'message', role: 'assistant', content: [], usage } });
    blocks.forEach((b, index) => {
      if (b.type === 'text') {
        stream({ type: 'content_block_start', index, content_block: { type: 'text', text: '' } });
        const half = Math.ceil(b.text.length / 2);
        for (const part of [b.text.slice(0, half), b.text.slice(half)]) if (part) stream({ type: 'content_block_delta', index, delta: { type: 'text_delta', text: part } });
      } else {
        stream({ type: 'content_block_start', index, content_block: { type: 'tool_use', id: b.id, name: b.name, input: {} } });
        stream({ type: 'content_block_delta', index, delta: { type: 'input_json_delta', partial_json: JSON.stringify(b.input) } });
      }
      whole(b);
      stream({ type: 'content_block_stop', index });
    });
    stream({ type: 'message_delta', delta: { stop_reason: stop, stop_sequence: null }, usage });
    stream({ type: 'message_stop' });
    blocks.forEach((b, i) => keep({ type: 'assistant', message: { model, id: msgId, type: 'message', role: 'assistant', content: [b],
      stop_reason: i === blocks.length - 1 ? stop : null, stop_sequence: null, usage } }));
  };
  /* The result of call `toolId`, as the user message the program sends with it. */
  const result = (toolId, content, toolUseResult) => {
    const message = { role: 'user', content: [{ type: 'tool_result', tool_use_id: toolId, content, is_error: false }] };
    out({ type: 'user', message, parent_tool_use_id: null, ...base(), tool_use_result: toolUseResult });
    keep({ type: 'user', message, toolUseResult });
  };

  let cost = 0;
  /* Ends a turn with its result, `text` its words. */
  const end = (text = '', extra = {}) => {
    cost += 0.01;
    out({ type: 'result', subtype: 'success', is_error: false, stop_reason: 'end_turn', terminal_reason: 'completed', total_cost_usd: Number(cost.toFixed(4)),
      usage, modelUsage: { [modelNow()]: { contextWindow: 200000, costUSD: cost } }, num_turns: 1, result: text, ...base(), ...extra });
  };
  /* Control requests the stand-in sends the engine, by request_id, until their control_response comes. */
  const asked = new Map();
  /* The engine's initialize request, whose hooks a turn calls. */
  let initRequest = null;
  const hooksFor = (event, tool) => {
    const list = initRequest && initRequest.hooks && Array.isArray(initRequest.hooks[event]) ? initRequest.hooks[event] : [];
    const takes = (m) => { try { return new RegExp(`^(?:${m || '.*'})$`).test(tool); } catch (_) { return false; } };
    return list.filter((h) => h && takes(h.matcher)).flatMap((h) => (Array.isArray(h.hookCallbackIds) ? h.hookCallbackIds : []));
  };
  /* What each request in `asked` asked, for the answers file (CLAUDE_STAND_IN_LOG with .answers after it). */
  const askedWhat = new Map();
  const answersFile = process.env.CLAUDE_STAND_IN_LOG ? `${process.env.CLAUDE_STAND_IN_LOG}.answers` : '';
  const noteAnswer = (line) => {
    if (!answersFile) return;
    try { fs.appendFileSync(answersFile, `${JSON.stringify({ pid: process.pid, ...line })}\n`); } catch (_) { /* no log */ }
  };
  /* The line for control_response `r` read, `what` what its request asked (null for one the stand-in did not send). */
  const answerLine = (r, what) => {
    const res = r.subtype === 'success' && r.response && typeof r.response === 'object' ? r.response : {};
    const words = (v) => String(v).slice(0, 500);
    return { request: String(r.request_id || ''), asked: what || null, outcome: r.subtype === 'success' ? 'success' : 'error',
      ...(typeof res.behavior === 'string' ? { behavior: res.behavior } : {}), ...(typeof res.interrupt === 'boolean' ? { interrupt: res.interrupt } : {}),
      ...(typeof res.message === 'string' ? { message: words(res.message) } : {}), ...(res.updatedInput !== undefined ? { updatedInput: true } : {}),
      ...(r.subtype === 'success' ? {} : { error: words(r.error || '') }), at: Date.now() };
  };
  const ask = (request) => new Promise((resolve) => {
    const requestId = id('req');
    asked.set(requestId, resolve);
    askedWhat.set(requestId, { subtype: String(request && request.subtype || ''), ...(request && request.tool_name ? { tool: String(request.tool_name) } : {}),
      ...(request && request.tool_use_id ? { toolUseId: String(request.tool_use_id) } : {}) });
    out({ type: 'control_request', request_id: requestId, request: withSuggestions(request) });
  });
  /* The skills of the working folder: the folders of .claude/skills that have a SKILL.md. */
  const skillsHere = () => {
    const dir = path.join(process.cwd(), '.claude', 'skills');
    try { return fs.readdirSync(dir).filter((n) => NAME.test(n) && fs.existsSync(path.join(dir, n, 'SKILL.md'))); } catch (_) { return []; }
  };
  /* The skill whose slash command words `words` begin with, { name, args, dir }, or null. */
  const typedSkillOf = (words) => {
    const m = /^\/([a-z0-9][a-z0-9-]*)(?:\s+([\s\S]*))?$/.exec(String(words || '').trim());
    return m && skillsHere().includes(m[1]) ? { name: m[1], args: (m[2] || '').trim(), dir: path.join(process.cwd(), '.claude', 'skills', m[1]) } : null;
  };
  /* The turn a message names, `[turn:<name>] words`, or null for TURN. */
  const named = (words) => {
    const m = /^\[turn:([^\]]+)\]\s*/.exec(words);
    if (!m || !NAME.test(m[1])) return null;
    const file = path.join(TURNS_DIR, `${m[1]}.js`);
    return fs.existsSync(file) ? { module: require(file), words: words.slice(m[0].length) } : null;
  };
  const turn = () => {
    const cwd = process.cwd();
    const bash = id('toolu'), read = id('toolu'), agent = id('toolu');
    answer([{ type: 'text', text: TURN.opening },
      { type: 'tool_use', id: bash, name: 'Bash', input: { command: TURN.bash.command, description: TURN.bash.description } }], 'tool_use');
    result(bash, TURN.bash.output, { stdout: TURN.bash.output, stderr: '', interrupted: false, isImage: false });
    const file = path.join(cwd, TURN.read.file);
    answer([{ type: 'tool_use', id: read, name: 'Read', input: { file_path: file } }], 'tool_use');
    result(read, `     1\t${TURN.read.content}\n`, { type: 'text', file: { filePath: file, content: `${TURN.read.content}\n`, numLines: 1, startLine: 1, totalLines: 1 } });
    answer([{ type: 'tool_use', id: agent, name: 'Agent', input: { description: TURN.agent.description, prompt: TURN.agent.prompt, subagent_type: TURN.agent.type } }], 'tool_use');
    answer([{ type: 'text', text: TURN.agent.reply }], 'end_turn', agent);
    result(agent, [{ type: 'text', text: TURN.agent.result }], { status: 'completed', prompt: TURN.agent.prompt, content: [{ type: 'text', text: TURN.agent.result }] });
    answer([{ type: 'text', text: TURN.closing }], 'end_turn');
    end(TURN.closing, { num_turns: 4 });
  };
  /* Plays the turn of message `m`: the one its words name, else TURN. */
  const play = async (m) => {
    const which = named(textOf(m));
    if (!which) { turn(); return; }
    let ended = false;
    const taken = [];
    const takeWaiting = () => {
      const got = waiting.filter((x) => !typedSkillOf(textOf(x)));
      waiting.splice(0, waiting.length, ...waiting.filter((x) => !got.includes(x)));
      for (const x of got) {
        const at = new Date().toISOString();
        out({ type: 'user', message: { role: 'user', content: x.message.content }, parent_tool_use_id: null, ...base(), ...(x.uuid ? { uuid: x.uuid } : {}), timestamp: at, isReplay: true });
        said(x, 'started');
        keep({ type: 'attachment', attachment: { type: 'queued_command', prompt: x.message.content, commandMode: 'prompt', ...(x.uuid ? { source_uuid: x.uuid } : {}), timestamp: at }, timestamp: at });
        taken.push(x);
      }
      return got.map(textOf);
    };
    const ctx = { answer, result, out, id, base, usage, ask, keep, retitle, takeWaiting, cwd: process.cwd(), model: modelNow(),
      hooks: hooksFor, mode: () => permissionMode, sessionId,
      end: (text, extra) => { ended = true; for (const x of taken.splice(0)) said(x, 'completed'); end(text, extra); } };
    try { await which.module.play(ctx, which.words); } catch (e) { record({ failed: String((e && e.stack) || e) }); }
    if (!ended) end('');
  };

  /* A turn of one answer, `reply` alone, each step SHORT_MS after the one before by the clock that stamps the
     transcript's records. A timer counts from the time its loop last read, which can be earlier than when it was set,
     so it is set again until that clock has moved on SHORT_MS. */
  const after = async (since) => {
    for (let left = since + SHORT_MS - Date.now(); left > 0; left = since + SHORT_MS - Date.now()) {
      await new Promise((resolve) => setTimeout(resolve, left));
    }
  };
  const short = async (reply) => {
    await after(Date.now());
    answer([{ type: 'text', text: reply }], 'end_turn');
    /* Read after answer() has stamped the answer's record, so the result comes SHORT_MS after that record at the earliest. */
    await after(Date.now());
    cost += 0.01;
    out({ type: 'result', subtype: 'success', is_error: false, stop_reason: 'end_turn', terminal_reason: 'completed', total_cost_usd: Number(cost.toFixed(4)),
      usage, modelUsage: { [modelNow()]: { contextWindow: 200000, costUSD: cost } }, num_turns: 1, result: reply, ...base() });
  };

  /* The turns of the messages that came, one after the other; each message is replayed with its uuid and the time it is
     recorded at before its turn. */
  const waiting = [];
  let running = false, ended = false;
  /* With a profile that sets `lifecycle: true`, the stand-in reports what becomes of each message it is sent, as the
     real program does: its init lists the lifecycle and send-now interrupt capabilities, and each message is reported
     as queued if it arrives while a turn runs, then started, then completed, or cancelled if it is taken back. */
  const lifecycle = () => !!profile && profile.lifecycle === true;
  const said = (m, state) => { if (lifecycle() && m.uuid) out({ type: 'command_lifecycle', command_uuid: m.uuid, state, ...base() }); };
  const pump = async () => {
    running = true;
    while (waiting.length) {
      const sent = waiting.shift();
      const skills = skillsHere();
      /* A profile that sets `productFeedbackDisabled: true` says on each turn that the organization refuses feedback. */
      out({ type: 'system', subtype: 'init', model: modelNow(), permissionMode, tools: ['Bash', 'Read', 'Agent'], cwd: process.cwd(), claude_code_version: VERSION,
        ...(skills.length ? { skills } : {}),
        ...(lifecycle() ? { capabilities: ['lifecycle_idle_v1', 'interrupt_send_now_v1'] } : {}),
        ...(profile && profile.productFeedbackDisabled === true ? { product_feedback_disabled: true } : {}), ...base() });
      said(sent, 'started');
      /* A skill's slash command is replayed and recorded as the command, then the record of the skill's folder; the
         turn plays the words after it. */
      const typed = typedSkillOf(textOf(sent));
      const content = typed ? `<command-message>${typed.name}</command-message>\n<command-name>/${typed.name}</command-name>${typed.args ? `\n<command-args>${typed.args}</command-args>` : ''}` : sent.message.content;
      const m = typed ? { ...sent, message: { ...sent.message, content: [{ type: 'text', text: typed.args }] } } : sent;
      /* The replay carries the time the message is recorded at, the one its transcript record keeps, as the program's does. */
      const recordedAt = new Date().toISOString();
      out({ type: 'user', message: { role: 'user', content }, parent_tool_use_id: null, ...base(), ...(sent.uuid ? { uuid: sent.uuid } : {}), timestamp: recordedAt, isReplay: true });
      keep({ type: 'user', message: { role: 'user', content }, timestamp: recordedAt, ...((process.env.CLAUDE_STAND_IN_CHAIN === '1' || typed) && sent.uuid ? { uuid: sent.uuid } : {}) });
      if (typed) {
        let body = '';
        try { body = fs.readFileSync(path.join(typed.dir, 'SKILL.md'), 'utf8'); } catch (_) { body = ''; }
        keep({ type: 'user', isMeta: true, message: { role: 'user', content: [{ type: 'text', text: `Base directory for this skill: ${typed.dir}\n\n${body}${typed.args ? `\n\nARGUMENTS: ${typed.args}` : ''}` }] } });
      }
      const reply = named(textOf(m)) ? null : shortReply(textOf(m));
      if (reply === null) await play(m); else await short(reply);
      said(sent, 'completed');
    }
    running = false;
    if (ended) process.exit(0);
  };

  /* The answer of the defaults to control request `req`: a response, or undefined for one they do not know. */
  const defaults = (req) => {
    if (req.subtype === 'initialize') {
      return { commands: [], models: [{ value: 'default', resolvedModel: MODEL, displayName: 'Default', description: 'The stand-in model', supportsEffort: false }],
        current_permission_mode: permissionMode, claude_code_version: VERSION, pid: process.pid, ...cronListField() };
    }
    if (req.subtype === 'get_settings') return { effective: {}, sources: [], applied: { model: MODEL } };
    if (req.subtype === 'set_permission_mode') { permissionMode = req.mode || permissionMode; return {}; }
    if (req.subtype === 'rename_session') { retitle(req.title); return {}; }
    if (req.subtype === 'apply_flag_settings' || req.subtype === 'set_prompt_suggestions_paused') return {};
    if (req.subtype === 'interrupt') return { still_queued: [] };
    if (req.subtype === 'cancel_async_message' && lifecycle()) {
      const i = waiting.findIndex((x) => x.uuid === req.message_uuid);
      if (i < 0) return { cancelled: false };
      said(waiting.splice(i, 1)[0], 'cancelled');
      return { cancelled: true };
    }
    return undefined;
  };
  const profileName = process.env.CLAUDE_STAND_IN_PROFILE || '';
  const profile = NAME.test(profileName) && fs.existsSync(path.join(PROFILES_DIR, `${profileName}.js`)) ? require(path.join(PROFILES_DIR, `${profileName}.js`)) : null;
  /* CLAUDE_STAND_IN_HOLD: the control requests of one subtype held until a file exists, then answered in order. */
  const hold = /^([a-z_]+)=(.+)$/.exec(process.env.CLAUDE_STAND_IN_HOLD || '');
  const held = [];
  const holdControl = (m) => {
    held.push(m);
    if (held.length > 1) return;
    const timer = setInterval(() => {
      if (!fs.existsSync(hold[2])) return;
      clearInterval(timer);
      for (const x of held.splice(0)) onControl(x, true);
    }, 50);
  };
  const onControl = (m, released = false) => {
    const req = m.request || {};
    if (req.subtype === 'initialize') initRequest = req;
    if (!released && hold && req.subtype === hold[1] && (held.length || !fs.existsSync(hold[2]))) { holdControl(m); return; }
    if (req.subtype === 'set_permission_mode' && req.mode === 'bypassPermissions' && !allowsBypass) {
      out({ type: 'control_response', response: { subtype: 'error', request_id: m.request_id, error: BYPASS_REFUSED } });
      return;
    }
    let response;
    try { response = profile && typeof profile.control === 'function' ? profile.control(req, defaults) : undefined; } catch (_) { response = undefined; }
    if (response === undefined) response = defaults(req);
    if (response !== undefined) out({ type: 'control_response', response: { subtype: 'success', request_id: m.request_id, response } });
    else out({ type: 'control_response', response: { subtype: 'error', request_id: m.request_id, error: `Unsupported: ${req.subtype}` } });
    if (req.subtype === 'interrupt' && !req.send_now) withdrawAsked();
  };
  /* What the program does with the requests its turn waits on once the turn is interrupted: it withdraws each with a
     control_cancel_request, which gets no answer, and the turn gets { cancelled: true } instead. */
  const withdrawAsked = () => {
    for (const [requestId, resolve] of [...asked]) {
      asked.delete(requestId);
      noteAnswer({ request: requestId, asked: askedWhat.get(requestId) || null, outcome: 'withdrawn', at: Date.now() });
      askedWhat.delete(requestId);
      out({ type: 'control_cancel_request', request_id: requestId });
      resolve({ cancelled: true });
    }
  };

  /* A message read: recorded, then played once the turns before it are. */
  const take = (m) => {
    record({ received: textOf(m), at: Date.now() });
    waiting.push(m);
    if (running) said(m, 'queued');
    if (!running) pump().catch(() => process.exit(1));
  };
  /* CLAUDE_STAND_IN_TAKE_AFTER: a program that takes the messages written to it late, once that file exists, in the
     order written; until then they are neither recorded nor played. */
  const takeAfter = process.env.CLAUDE_STAND_IN_TAKE_AFTER || '';
  const late = [];
  const takeLate = (m) => {
    late.push(m);
    if (late.length > 1) return;
    const timer = setInterval(() => {
      if (!fs.existsSync(takeAfter)) return;
      clearInterval(timer);
      for (const x of late.splice(0)) take(x);
    }, 50);
  };

  let buf = '';
  process.stdin.setEncoding('utf8');
  const listen = () => process.stdin.on('data', (d) => {
    buf += d;
    let i;
    while ((i = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, i);
      buf = buf.slice(i + 1);
      if (!line.trim()) continue;
      let m;
      try { m = JSON.parse(line); } catch (_) { continue; }
      if (m.type === 'control_request') onControl(m);
      else if (m.type === 'control_response') {
        const r = m.response || {};
        const resolve = asked.get(r.request_id);
        noteAnswer(answerLine(r, resolve ? askedWhat.get(r.request_id) : null));
        askedWhat.delete(r.request_id);
        if (resolve) { asked.delete(r.request_id); resolve(r.subtype === 'success' ? r.response : { error: r.error }); }
      } else if (m.type === 'user') {
        if (takeAfter && (late.length || !fs.existsSync(takeAfter))) takeLate(m);
        else take(m);
      }
    }
  });
  /* CLAUDE_STAND_IN_START_MS: a program slow to start, which reads nothing, initialize included, for that long; what
     the engine writes meanwhile waits in the pipe. */
  const startMs = Math.max(0, Math.min(60000, Number(process.env.CLAUDE_STAND_IN_START_MS) || 0));
  if (startMs) setTimeout(listen, startMs); else listen();
  process.stdin.on('end', () => { ended = true; if (!running) process.exit(0); });
}

if (require.main === module) main();

module.exports = { TURN, VERSION, MODEL, SHORT_MS, TURNS_DIR, PROFILES_DIR, UNNAMED, DECLINED, shortReply, transcriptOf, withSuggestions, withDenialKind };
