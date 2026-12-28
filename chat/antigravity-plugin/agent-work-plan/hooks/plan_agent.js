// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.
// Source: agent-tower shared/plugin/antigravity/plan_agent.js; sync-shared.js copies it, so edit it there.

'use strict';
/*
 * Antigravity's side of the work plan hooks in the plugin Agent Tower puts in ~/.gemini/config/plugins/: where the
 * plans are, how the plugin's turn record is read, its MCP server, and what it calls things. plan_common requires this
 * module, which requires nothing from the plugin at load but pycompat and pyextra.
 *
 * Antigravity runs a plugin's hooks.json commands with the plugin's folder as the working directory and the event, in
 * its own camelCase fields, on standard input. The plugin's hooks/run-event turns that event into the fields the shared
 * scripts read (session_id, prompt, tool_name, tool_input, turn_id) and runs them. Antigravity's transcript.jsonl has no
 * documented format, so run-event keeps a short turn record of its own for each conversation and passes it as
 * transcript_path, one JSON object per line, in the shape fixture_* below write:
 *
 *   {"type": "user_message", "timestamp": TIME, "text": TEXT}
 *   {"type": "tool_call", "timestamp": TIME, "name": TOOL, "input": {...}}
 *
 * The model changes rows through the plugin's MCP server, whose tools take the plan file's path, and with the row
 * command from a shell where the server is not there.
 */
const fs = require('fs');
const os = require('os');
const nodePath = require('path');
const { json_dumps, json_loads, match, search } = require('./pycompat');
const { truthy, get, or_empty, str, strip, join, user_home, realpath } = require('./pyextra');

const WIN = process.platform === 'win32';

const AGENT = 'Antigravity';
const SETTING_PREFIX = 'agentTower.chat';
/* The id its conversations are registered under in Agent Tower (messaging names the sender with it). */
const SOURCE_ID = 'antigravity';

/* The plans folder is named as Claude Code's and Codex's are, in Antigravity's folder. Antigravity also gives a plugin a
   data folder of its own (PLUGIN_DATA), but that is not where the plans go: its place is not documented, and
   Antigravity clears plugin data it no longer recognizes. */
const PLUGIN_DIR_NAME = 'agent-work-plan-agent-tower';
const DATA_ENV = [];

/* Said after a write a command of the model's was refused (plan_common.refused_write): agy's terminal sandbox lets a
   command write only in the workspace, temporary folders and the folders its permissions allow, and the plans and Agent
   Tower's requests are in none of them (https://antigravity.google/docs/sandbox). The other agents' plan_agent do not
   set it. */
const WRITE_REFUSED = 'agy runs commands in its terminal sandbox (with --sandbox in the channel\'s args in '
  + 'agentTower.chat.antigravity.channels, or in Auto mode), which does not let them write here: run this '
  + 'command again outside the sandbox, or take --sandbox out of the channel\'s args and try again.';

/* Antigravity's folder: the one this copy of the plugin is installed in (<folder>/config/plugins/<plugin>/hooks/), else
   ~/.gemini. */
function gemini_home() {
  const here = nodePath.dirname(realpath(nodePath.resolve(__filename)));
  const plugin = nodePath.dirname(here);
  const plugins = nodePath.dirname(plugin);
  const config = nodePath.dirname(plugins);
  if (nodePath.basename(here) === 'hooks' && nodePath.basename(plugins) === 'plugins' && nodePath.basename(config) === 'config') {
    return nodePath.dirname(config);
  }
  return join(user_home(), '.gemini');
}

const FALLBACK = join(gemini_home(), 'plugins', 'data', PLUGIN_DIR_NAME);

/* The folder of Agent Tower's chat pages: AGENT_TOWER_CHAT_HOME, else ~/.agent-tower-chat. */
function chat_home() {
  return process.env.AGENT_TOWER_CHAT_HOME || join(user_home(), '.agent-tower-chat');
}

const EXTRA_DEFAULTS = {
  /* True while Agent Tower's token mode is Interface features, which turns the plugin off. A conversation that started
     before goes on running the hooks it loaded, so the notes with no setting of their own read this to add nothing
     (run-event), as the other hooks do through the settings the mode turns off. */
  unloaded: false,
};

/* A conversation id is a UUID, in hex with hyphens. plan_common reads plans by this pattern, so it must not match any
   other file in the data directory. Kept as the text of a pattern, as Python keeps it, for plan_common to build on. */
const SESSION_ID = '[0-9A-Fa-f][0-9A-Fa-f-]{7,}';
/* The hooks' self-tests name their conversations with ids made from this one. */
const EXAMPLE_SESSION_ID = 'a9000000-0000-4000-8000-000000000000';

/* The field of a hook's input that names the turn: run-event gives each turn an id from its first model call until the
   loop stops. */
const TURN_FIELD = 'turn_id';

/* Antigravity names the conversation running a shell command in this variable of the command's environment, which
   message and the supervisor's scripts read. */
const SELF_ENV = 'ANTIGRAVITY_CONVERSATION_ID';
/* Antigravity offers no way to rename a conversation over ACP, so the plugin has neither the retitle skill nor retitle
   (shared/copies.json), and the injection does not remind the conversation of its title (inject-work-plan title_due).
   The other agents' plan_agent do not set it. */
const RENAMES = false;
/* agy cannot delete a conversation (src/engines/registry.js deletes), so none can be temporary: steward-relay refuses
   --open --temp, since a supervisor opens a conversation of its own agent. The other agents' plan_agent do not set it. */
const TEMPORARY = false;
const NO_GROUPING = 'its conversations are kept by id, not by project';

/* The MCP server in the plugin's mcp_config.json, and its name to the model: Antigravity puts the plugin's name in front
   of a plugin's server. */
const MCP_SERVER = 'work_plan';
const MCP_NAME = `agent-work-plan_${MCP_SERVER}`;
const MCP_TOOLS = `the \`set_row\` and \`add_row\` tools of the \`${MCP_NAME}\` MCP server`;
const PLAN_TOOLS = ['set_row', 'add_row', 'set_summary', 'set_status'];

function row(line, kind) {
  if (!line.includes(`"${kind}"`)) return null;
  let got;
  try {
    got = json_loads(line);
  } catch (_) {
    return null;
  }
  return got !== null && typeof got === 'object' && !Array.isArray(got) && get(got, 'type') === kind ? got : null;
}

/* The text of an assistant reply on a turn record line, or null. The record keeps none: no event gives the reply. */
function reply_text(line) {
  const r = row(line, 'assistant_text');
  return r ? str(or_empty(get(r, 'text'))) : null;
}

function usage_of(line) {
  const r = row(line, 'usage');
  const value = r ? get(r, 'tokens') : null;
  return Number.isInteger(value) ? value : null;
}

function window_of(line) {
  const r = row(line, 'usage');
  const value = r ? get(r, 'window') : null;
  return Number.isInteger(value) && value > 0 ? value : null;
}

/* The injected block and the reminders tell the model to change rows through the MCP server's tools, whose arguments
   are named this way; the row command is the fallback from a shell. */
const WAITING_ON_WORD = 'waiting_on';
const QUESTION_WORD = 'question';
const AWAITS_WORD = 'awaits';
const AWAITS_TITLE_WORD = 'awaits_title';
const NOTE_WORD = 'note';
/* The waiting_on value that takes who a row waits on off it. Gemini refuses a function declaration whose enum has an
   empty value, which is how the other agents say it, so the row tools and the row command take this word instead. */
const WAITING_ON_NONE = 'none';
const SESSION_HINT = 'If a subagent you started is working on it, set the row to doing.';
const READ_HINT = 'Read it with a tool (read_file is enough)';

/* A word that Windows PowerShell, PowerShell 7 and cmd.exe all pass on to the program as it is, unquoted. Python ends it
   with \Z, the end of the text, which $ is in JavaScript without the m flag. */
const WINDOWS_BARE = new RegExp('[A-Za-z0-9_.:\\\\/+-]+$');
/* What PowerShell reads inside double quotes: a variable or subexpression after $, an escape after a backquote, and the
   end of the string at a double quote, which it also reads in the typographic ones (no Windows path holds the plain
   one). */
const POWERSHELL_ONLY = new RegExp('[$`"\u201c\u201d\u201e]');
/* The characters PowerShell takes as a single quote; inside single quotes each is written twice. */
const POWERSHELL_SINGLE = new RegExp("(['\u2018\u2019\u201a\u201b])");
const POWERSHELL_SINGLE_ALL = new RegExp(POWERSHELL_SINGLE.source, 'g');

/*
 * `words`, the program and its arguments, as one command line for run_command on Windows, whose shell this plugin does
 * not know: Windows PowerShell, PowerShell 7 and cmd.exe each read it as these words.
 *
 * A word of WINDOWS_BARE characters is left bare, and any other is put in double quotes, which all three read alike. The
 * program's word is quoted from its second character on: PowerShell reads a line that starts with a quote as a string,
 * and cmd.exe /c without /s drops the first and the last quote of such a line, while both read C"..." as one word.
 * cmd.exe still puts the value of a variable it has in place of %NAME% inside double quotes, and of !NAME! with delayed
 * expansion on.
 *
 * A word that holds $, a backquote or a double quote cannot be written for all three: the line is then the one Windows
 * PowerShell and PowerShell 7 read, the shell run_command uses on Windows, with each word that needs it in single quotes
 * and & in front of a quoted program.
 */
function windows_line(words) {
  const first = words[0];
  if (!words.some((w) => search(POWERSHELL_ONLY, w)) && (match(WINDOWS_BARE, first) || match(/[A-Za-z]/, first))) {
    const program = match(WINDOWS_BARE, first) ? first : `${first[0]}"${first.slice(1)}"`;
    return [program, ...words.slice(1).map((w) => (match(WINDOWS_BARE, w) ? w : `"${w}"`))].join(' ');
  }
  const quoted = words.map((w) => (match(WINDOWS_BARE, w) ? w : `'${w.replace(POWERSHELL_SINGLE_ALL, '$1$1')}'`));
  return (quoted[0] !== first ? '& ' : '') + quoted.join(' ');
}

/*
 * The Node that Agent Tower's launcher runs the scripts with on this machine, as the launcher records it
 * (src/node-launcher.js): <home>\.agent-tower\bin\nodes\win32-<COMPUTERNAME in lower case>, two lines, the program and
 * then "electron" for VS Code's own program run as Node, or "node". { program, electron }, or null when there is no
 * record or its program is gone.
 */
function recorded_node() {
  const name = `win32-${String(process.env.COMPUTERNAME || os.hostname() || '').toLowerCase()}`.replace(/:/g, '-').replace(/[^A-Za-z0-9._-]/g, '_');
  let lines;
  try {
    lines = fs.readFileSync(join(user_home(), '.agent-tower', 'bin', 'nodes', name), 'utf8').split(/\r?\n/);
  } catch (_) {
    return null;
  }
  const program = lines[0] || '';
  if (!program || !fs.existsSync(program)) return null;
  return { program, electron: lines[1] === 'electron' };
}

/* `words` as a line for PowerShell alone that runs VS Code's program as Node: it does so only with ELECTRON_RUN_AS_NODE
   set, and no way of setting it for one command reads alike in PowerShell and cmd.exe. The arguments a caller adds go
   on at the end. */
function electron_line(words) {
  return `$env:ELECTRON_RUN_AS_NODE='1'; & ${words.map((w) => `'${w.replace(POWERSHELL_SINGLE_ALL, '$1$1')}'`).join(' ')}`;
}

/* What starts a supervisor script on Windows in place of ~/.agent-tower/bin/run-node, as PowerShell runs it:
   `& '<program>'`, for the Node the row command starts (recorded_node()), else for the one running this script, which
   Agent Tower's launcher started; run-node.cmd would hand the script's arguments to cmd.exe. '' off Windows, where the
   launcher is run as it is; `windows` is for a check off Windows. */
function script_launch({ windows = WIN } = {}) {
  if (!windows) return '';
  const node = recorded_node();
  const program = node ? node.program : process.execPath;
  return `& '${program.replace(POWERSHELL_SINGLE_ALL, '$1$1')}'`;
}

/* The row command for the plan at `path`. On Windows it starts the Node the launcher recorded for this machine itself
   (recorded_node()): the launcher is a .cmd, and cmd.exe would read &, |, <, >, ^ and %NAME% in the arguments the
   model adds to the line, which PowerShell hands it unquoted. Without a record it starts what plan_common.launcher()
   gives. plan_common is required here and not at load, as Python imports it in the function: plan_common requires this
   module. */
function rowCommand(path) {
  const { ROW_TOOL, launcher, row_command } = require('./plan_common');
  if (WIN) {
    const node = recorded_node();
    if (node) return node.electron ? electron_line([node.program, ROW_TOOL, path]) : windows_line([node.program, ROW_TOOL, path]);
    return windows_line([...launcher(), ROW_TOOL, path]);
  }
  return row_command(path);
}

/* Whether the row command needs & in front in PowerShell, which a line of windows_line() carries itself. */
function needsAmpersand() {
  const { launcher_quoted } = require('./plan_common');
  return !WIN && launcher_quoted();
}

/* The injected block's lines on how to change a row of the plan at `path`; `command` is the row command for it and
   `quoted` whether it needs & in front in PowerShell, as plan_common gives them. On Windows the command is
   windows_line()'s instead (rowCommand()). */
function row_help(path, command, quoted) {
  if (WIN) {
    command = rowCommand(path);
    quoted = needsAmpersand();
  }
  return [`To change a row, use ${MCP_TOOLS} with plan=${path}: set_row takes row, state, note, detail, waiting_on, question, awaits `
    + 'and awaits_title; add_row takes state, title, under, note, waiting_on, question, awaits and awaits_title. '
    + 'Both read the clock themselves. Call set_row and add_row through call_mcp_tool when they are missing from your '
    + `tools. If the server is unavailable, use run_command with ${command} set|add ... and pass options as flags such as `
    + `--waiting-on.${truthy(quoted) ? ' In PowerShell, put & and a space in front of that command line.' : ''}`,
  'Send set_row or add_row in the same reply as the tool call it goes with, not in a reply of its own: a reply '
    + 'that holds only a plan call costs a whole model call.'];
}

/* The few words on changing a row that the injected block gives on a turn when it leaves row_help out. */
function row_gist(path, command) {
  return `set_row or add_row of the \`${MCP_NAME}\` MCP server, with plan=${path}`;
}

function fixture_reply(text) {
  return json_dumps({ type: 'assistant_text', timestamp: '2026-01-01T00:00:00Z', text });
}

function fixture_tool_call() {
  return json_dumps({ type: 'tool_call', timestamp: '2026-01-01T00:00:01Z', name: 'run_command', input: {} });
}

/* A call to one of CHANGING_TOOLS always counts as a change; a call to SHELL_TOOLS counts when its command does
   (changes). Antigravity's own names for its file editors and its shell; Bash is the name the shared self-tests give a
   shell call. */
const CHANGING_TOOLS = ['write_file', 'edit_file'];
const SHELL_TOOLS = ['Bash', 'run_command'];

/* The user's time zone (tell-time-zone). Antigravity does not tell the model the user's zone. */
const TOLD_BY = 'antigravity';

function agent_told(tail, zone) {
  return false;
}

function fixture_usage(tokens) {
  return json_dumps({ type: 'usage', timestamp: '2026-01-01T00:00:00Z', tokens, window: 1000000 });
}

function fixture_agent_told(zone) {
  return '';
}

function fixture_compacted() {
  return '';
}

/* Reading a turn back from the turn record, and speaking at its end (nudge-work-plan). */
const MAYBE_CALL = ['"tool_call"'];
const MAYBE_USER = ['"user_message"'];
const AFTER_OFFER = ' Otherwise finish as you were.';
/* The skill the one offer of a plan names for what a row holds and what the states mean. */
const MAINTAIN_SKILL = 'maintain';
/* Antigravity's Stop hook keeps the loop going with a reason the model reads at once, so the Stop that follows comes back
   to the hook (run-event passes Antigravity's continuationActive on as stop_hook_active). */
const STOP_REENTERS = true;

function tool_calls(r) {
  if (get(r, 'type') !== 'tool_call') return [];
  return [[str(or_empty(get(r, 'name'))), get(r, 'input')]];
}

/* Whether the row is a message the user typed. run-event records only the user's own message of each turn. */
function spoke(r) {
  return get(r, 'type') === 'user_message';
}

/* A block with the reason, which run-event turns into Antigravity's {"decision": "continue", "reason"}. */
function stop_output(payload, text) {
  return { decision: 'block', reason: text };
}

/* The offer of a plan comes before any injected block, so it also gives the row command for when the server is
   unavailable, starting Python as plan_common.launcher() finds it. */
function offer_how(path) {
  return `start one now with ${MCP_TOOLS}, plan=${path}; if the server is unavailable, use run_command with ${rowCommand(path)} add <state> TITLE`
    + `${truthy(needsAmpersand()) ? ' (in PowerShell, with & and a space in front)' : ''}`;
}

function settle_how(path) {
  return `Use ${MCP_TOOLS} (plan=${path}).`;
}

function ask_how(path) {
  return `set_row with waiting_on user and question, or add_row for a new row (${MCP_TOOLS}, plan=${path}).`;
}

/* The sentence that says how to write each of `parts`, which holds "summary", "status" or both. */
function brief_how(path, parts) {
  const forms = { summary: 'set_summary with text', status: 'set_status with doing, progress and next' };
  return `Use the \`${MCP_NAME}\` MCP server's ${parts.map((p) => forms[p]).join(' and ')} (plan=${path}).`;
}

/* The Stop hook (nudge-work-plan) asks about the brief only after a turn in which a row of the plan changed state: each
   time it asks, Antigravity runs the model once more before the turn ends. */
const BRIEF_AFTER_MOVES = true;

/* The sentence that ends the injected block while the brief is on. It asks for set_status during the turn, so that the
   call goes out with the turn's other tool calls. */
function status_ahead(path, whole) {
  if (!truthy(whole)) return 'If you move a row during this turn, call set_status before your final reply.';
  return `If you move a row to another state during this turn, call set_status (doing, progress and next, plan=${path}) `
    + 'before your final reply, in the same reply as your last other tool call if there is one.';
}

/* The reminder when a turn starts working with nothing `doing` (remind-work-plan). */
const REMIND_EVENT = 'PostToolUse';

/* The one call a PostToolUse event reports, as a list. */
function event_calls(payload) {
  return truthy(get(payload, 'tool_name')) ? [[get(payload, 'tool_name'), get(payload, 'tool_input')]] : [];
}

/* A call that names the plan file, or goes to the plan's own tools, directly or through call_mcp_tool, is the plan
   being kept. */
function keeps_plan(tool, given, plan_name) {
  const said = json_dumps(given, { ensure_ascii: false });
  return str(or_empty(tool)).includes(MCP_NAME) || said.includes(MCP_NAME) || said.includes(plan_name);
}

function remind_how(path) {
  return `with ${MCP_TOOLS} (plan=${path}): set_row with state doing, or add_row with state doing if this is new work the user `
    + 'asked for or something they asked you to look into. ';
}

/* Where a conversation is shown, and the folder it keeps its own files in (tell-reply-images). in_panel() can give a
   conversation a different answer later: one agy process serves the chat page and another the terminal, and either can
   open the same conversation. */
const PANEL_FIXED = false;
/* Set to "1" in the environment of an agy process whose conversations Agent Tower's chat page shows; the hooks agy
   starts inherit it. */
const PANEL_ENV = 'AGENT_TOWER_ANTIGRAVITY_PANEL';

/* run-event puts in_panel in the event: true when the agy process running the hook is one a chat page that draws a
   reply's images started. */
function in_panel(payload) {
  return get(payload, 'in_panel') === true;
}

/* The conversation's own folder: <AGENT_TOWER_CHAT_HOME, else ~/.agent-tower-chat>/scratch/<conversation id>/, outside
   the user's workspace and on the machine agy runs on, which is where the extension reads a reply's images. null unless
   the id has the shape of a conversation id, which keeps a name such as ../x from pointing outside the folder. */
function scratch_dir(payload) {
  const session = strip(str(or_empty(get(payload, 'session_id'))));
  if (!match(new RegExp(`^${SESSION_ID}$`), session)) return null;
  return join(chat_home(), 'scratch', session);
}

function fixture_scratch_suffix(session_id) {
  return `/scratch/${session_id}`;
}

function fixture_session_meta(originator, { cwd = '/work/repo' } = {}) {
  return '';
}

module.exports = {
  AGENT, SETTING_PREFIX, SOURCE_ID, PLUGIN_DIR_NAME, DATA_ENV, WRITE_REFUSED, FALLBACK, EXTRA_DEFAULTS, SESSION_ID,
  EXAMPLE_SESSION_ID, TURN_FIELD, SELF_ENV, RENAMES, TEMPORARY, NO_GROUPING, MCP_SERVER, MCP_NAME, MCP_TOOLS, PLAN_TOOLS,
  WAITING_ON_WORD, QUESTION_WORD, AWAITS_WORD, AWAITS_TITLE_WORD, NOTE_WORD, WAITING_ON_NONE, SESSION_HINT, READ_HINT,
  WINDOWS_BARE, POWERSHELL_ONLY, POWERSHELL_SINGLE, CHANGING_TOOLS, SHELL_TOOLS, TOLD_BY, MAYBE_CALL, MAYBE_USER,
  AFTER_OFFER, MAINTAIN_SKILL, STOP_REENTERS, BRIEF_AFTER_MOVES, REMIND_EVENT, PANEL_FIXED, PANEL_ENV,
  gemini_home, chat_home, reply_text, usage_of, window_of, windows_line, row_help, row_gist, fixture_reply,
  fixture_tool_call, agent_told, fixture_usage, fixture_agent_told, fixture_compacted, tool_calls, spoke, stop_output,
  offer_how, settle_how, ask_how, brief_how, status_ahead, event_calls, keeps_plan, remind_how, in_panel, scratch_dir,
  fixture_scratch_suffix, fixture_session_meta,
  /* Node's own, with no Python form: the row command and the start of a supervisor script on Windows. */
  recorded_node, electron_line, script_launch,
};
