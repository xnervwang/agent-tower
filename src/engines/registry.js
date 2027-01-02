// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Who each engine is: one description per engine, and the lookups every table that names the engines is made from
 * (the display names, the source ids, the lists of engine ids, the engines that run in the conversation host, that a new
 * conversation can start with, that have a source or an official extension of their own, ...). A table written out by
 * engine anywhere else is caught by test/parts/96-engine-registry.js.
 *
 * The descriptions are checked as this file loads: a field missing or of the wrong kind, two engines with one id,
 * source id or model prefix, no default engine or two, a page that names an engine without one of its own, a look
 * other than panel or codex or other than the look of the page it is drawn on, an engine the link over TODO comments
 * offers that package.json does not declare, a deletesFrom of one that does not delete, a midTurnMessage other than steer or queue, a planCalls other than command
 * or tool, and a planToolPrefix that is not a name ending with _ or is given to an engine that runs commands each stop
 * the load with an error that names what is wrong.
 *
 * ENGINES is in listing order, the order the New bar, the model picker and every list of the agents in a window give
 * them (src/session-list.js NEW_ORDER, chat/src/host/new-engine.js ORDER). ENGINE_IDS is the order the router loads
 * them in: the default engine first, then the others in listing order.
 *
 * Nothing here is written to disk: the source ids, the conversation keys and the plan file names that are come from
 * these values and do not change with them.
 *
 * No editor API here: the core, the windows and the conversation host all load it.
 */
const path = require('path');

/* The work plan plugin's data folder in an agent's plugins/data folder (chat/src/host/engine-source.js planDirFor). */
const PLAN_DIR = 'agent-work-plan-agent-tower';

/* Each field: the kind of its value, and what it says. Every description has every field. */
const FIELDS = Object.freeze({
  /* The engine's id, as conversations, models, the router and the settings name it. */
  id: 'string',
  /* Its name in the words the windows show. */
  label: 'string',
  /* Its module under src/engines/, which exports createEngine(ctx) (src/engines/contract.js). */
  module: 'string',
  /* The session list's source ids of its conversations: the one it is written under first, then any earlier one that
     records may still carry. Where there are two, src/source-ids.js says which is in use (sourceIdOf()). */
  sourceIds: 'strings',
  /* The supervisors' table keys its conversations by session id alone, where the others' are <source id>:<session id>
     (src/supervisors/keys.js). */
  bareKey: 'boolean',
  /* What its model ids start with ('claude/' in 'claude/opus'), or '' for the one engine whose model ids name their
     provider and no engine (OpenCode's 'amazon-bedrock/...'): a model without an engine prefix is that engine's. */
  modelPrefix: 'string',
  /* A pattern only its conversation ids match, or null: an id no engine owns that matches goes to it, so that it is
     the one to say why it cannot open it, and the router answers for it what that engine can do before it has seen
     the conversation (src/engines/index.js). */
  idShape: 'pattern',
  /* The router's default: the engine of a new conversation that names neither an engine nor a model, the one asked
     what the router can do when no conversation is named, the one whose program the calls that name no conversation
     reach, and the one a conversation id no engine owns goes to. Exactly one engine is. */
  isDefault: 'boolean',
  /* Records written before conversations named their engine (Agent Plus's) are its conversations: engineOfRecord().
     Exactly one engine is. */
  oldRecords: 'boolean',
  /* It runs in the conversation host when agentTower.chat.runInBackground is on (src/agent-host/remote.js
     HOST_ENGINES), and a host takes its programs on from one that hands over (src/agent-host/handoff.js TAKES). */
  inHost: 'boolean',
  /* package.json declares it: agentTower.chat.engine offers it, the windows load it (chat/index.js) and a new
     conversation can start with it. One whose settings are not declared yet is left out of the windows: its engine and
     its entries here wait for the release that declares them. */
  settingsDeclared: 'boolean',
  /* agentTower.chat.commentCodeLens offers it: the link over a TODO comment can start its conversation
     (chat/src/host/codex-cmds.js LENS_AGENTS). Only an engine package.json declares can be offered. */
  commentLens: 'boolean',
  /* The field of its EngineContext that gives its own settings object (claudeSettings, codexSettings,
     opencodeSettings, antigravitySettings), which the conversation host carries for each window
     (src/agent-host/context.js); '' for none. Each has newModel and newEffort, the settings of the agent's new
     conversations, which the router reads (src/engines/start-choice.js). */
  ownSettings: 'string',
  /* The file a folder's instructions are in for it (Open Instructions, chat/src/host/page-entries.js). */
  instructions: 'string',
  /* The id of its own VS Code extension, whose panel may have its conversations open; '' for none. */
  officialExtension: 'string',
  /* For an engine whose conversations the chat pages register under a source of their own (chat/src/host/engine-source.js
     AGENTS), whose rows offer Open in Agent Tower Chat: the work plan plugin's data folder in its plugins/data folder and
     its home folder, home(env, homeDir); null for one listed otherwise (OpenCode's, by the chat pages' own source). */
  ownSource: 'source',
  /* How its makers say to install its program, for the dialog that offers to install it while the program is not found
     (chat/src/host/agent-install.js): the command for macOS and Linux (posix) and for Windows (win32), the page those
     come from (page), the name of what it installs (name, as the Install button names it), the section of Agent Tower's
     docs/install-agents.md that says how to install it by hand (doc, the section's anchor), and what is left to do once
     it is installed (setup): 'page', the conversation's own page, which signs in where the program asks for it, or the
     command that signs in or connects a provider (SETUPS). */
  install: 'install',
  /* The engine whose chat page its conversations get: its own, or for one without a page of its own yet, the engine
     named. The page's body names that engine (data-agent). */
  page: 'string',
  /* The look its chat page is drawn in, which the page's body carries as data-look (chat/src/ui/chat-panel.js): 'codex',
     drawn as Codex's own panel, or 'panel', drawn as the Claude Code panel. One drawn on another engine's page has that
     page's look. */
  look: 'string',
  /* Its program speaks the Agent Client Protocol through the client and the mapper chat/src/opencode/ has for it
     (client.js, mapper.js), so its requests, its commands and its options come as ACP gives them: its chat page has the
     abilities acpRequests and acpCommands (chat/src/ui/chat-panel.js capsOf), and its state marks a call denied on its
     card declined (chat/src/ui/view-model.js). */
  acp: 'boolean',
  /* It signs in from a terminal with its program's loginArgs (chat/src/host/sign-in.js). */
  signIn: 'boolean',
  /* Its program can rename a conversation, so a work plan's title request is carried out (chat/src/host/retitle.js)
     and, for an engine with a source of its own, its rows offer Rename (chat/src/host/engine-source.js). */
  renames: 'boolean',
  /* Its program can delete a conversation. For an engine with a source of its own, its rows offer Delete and a
     temporary conversation can start with it, which is deleted when its tab closes (chat/src/host/engine-source.js).
     With deletesFrom, only from that version of its program: deleteRefusal() says why not with an earlier one. */
  deletes: 'boolean',
  /* The first version of its program that can delete a conversation, as x.y.z, for an engine whose earlier versions
     cannot; '' when every version can, and for one that never does. A program older than that, or one whose version
     cannot be read, deletes nothing: the list deletes none of its conversations, by hand or on its own, and none of
     them can be temporary, each saying why (deleteRefusal()). */
  deletesFrom: 'version',
  /* Its engine gives Show Status lines of its own (statusRows(), src/engine-status.js). */
  statusLines: 'boolean',
  /* A work plan plugin runs in it: its conversations have plans and make supervisors' requests. */
  workPlan: 'boolean',
  /* Its work plan plugin runs the shared Python hooks through shared/plugin/hooks/hook_runner.py, under its id. */
  planHooks: 'boolean',
  /* How its conversations make the work plan's requests that Agent Tower confirms from their own calls (a supervisor's
     requests, messages to other conversations, scheduled tasks, renames): 'command', running its plugin's scripts
     (steward-relay, message, schedule-task, retitle) from a shell tool, whose command chat/src/host/shell-calls.js
     reads back, or 'tool', calling its plugin's tools of those names. A request says which in its `via`, and one that
     says the other is refused (chat/src/host/supervise.js, chat/src/host/messages.js, src/agent-host/schedule-calls.js). */
  planCalls: 'string',
  /* For an engine that calls the tools, what its conversation's report of such a call starts the tool's name with, so
     that a call's name has to be exactly that and the tool's: Codex names an MCP tool's call <server>_<tool>, after the
     work plan's MCP server in its plugin's .mcp.json. '' for one whose report may put any prefix before the tool's name
     or none (OpenCode's may put one before a plugin's tool), and for one that runs commands. */
  planToolPrefix: 'string',
  /* The sidebar keeps a conversation made ahead for it (chat/index.js sidebarStandby). */
  standby: 'boolean',
  /* Listing its conversations starts no program of its own, so the empty page's recent conversations ask it at once. */
  listsQuietly: 'boolean',
  /* Agent Plus kept its files in <its storage>/<engine id>, which a switchover moves into the engine's machine-wide
     folder (src/switchover/gather.js MACHINE_ENGINES). */
  plusFolder: 'boolean',
  /* With no VS Code window open, the conversation host can open one of its conversations and send it a scheduled
     task's message, the conversation keeping its key. Its tasks can then run while VS Code is closed: they do so unless
     told otherwise, keep the host running and want the system's entry that starts it (src/schedules/scheduler.js), and
     the form offers Run while VS Code is closed (src/scheduled-tasks/form.js). One that cannot has that option off and
     greyed, its tasks keep no host running and want no entry, and a run of one while no window is open is skipped,
     no-window (src/agent-host/schedule-dispatch.js). */
  resumesWithoutWindow: 'boolean',
  /* With no VS Code window open, the conversation host can start a new conversation of it in a folder (moduleApi
     create(), with the model, effort and mode a scheduled task keeps) and send it a scheduled task's message. A task
     that starts a new conversation of it each time can then run while VS Code is closed: it does so unless told
     otherwise, keeps the host running and wants the system's entry (src/schedules/scheduler.js), and the form offers
     Run while VS Code is closed for it (src/scheduled-tasks/form.js). One that cannot has that option off and greyed,
     its tasks keep no host running and want no entry, and a run of one while no window is open is skipped, no-window
     (src/agent-host/schedule-dispatch.js). The host needs its engines loaded all the same: by a window's configure
     before, or with none from the settings a window left on disk (host.js loadWithoutWindow()). */
  startsWithoutWindow: 'boolean',
  /* What its conversation does with a message that comes while one of its turns runs: 'steer', takes it into that
     turn, or 'queue', keeps it for a turn of its own once that one has ended. A scheduled task's run sends once no turn
     runs; one that finds a turn begun as it is about to send waits for it again for an engine that steers, and for one
     that queues sends, taking the turn after the running one as the run's (src/agent-host/schedule-dispatch.js). */
  midTurnMessage: 'string',
  /* Its name at the head of the settings of its own alone, as agentTower.chat.<name>NewConversationModel and
     ...NewConversationEffort, the model and effort of its new conversations (src/engines/start-choice.js). */
  settingsName: 'string',
  /* Whether Agent Tower keeps the model, and the effort by model, its new conversations used last, which the agent's
     own files keep for the others (Claude Code's settings.json keeps both, Codex's config.toml one model and one
     effort): src/engines/start-choice.js. */
  keepsLastModel: 'boolean',
  keepsLastEffort: 'boolean',
  /* Its engine stops the program of a conversation no window shows once that program has had nothing to do for a few
     minutes, long before the conversation host would let the conversation go, and its rows' `live` ends with the
     program: the session list's hover of a row the host holds with no tab gives that shorter time
     (src/session-list.js HELD_MINUTES). */
  stopsUnshownProgram: 'boolean',
});
/* The values of midTurnMessage. */
const MID_TURN = Object.freeze(['steer', 'queue']);
/* The values of planCalls. */
const PLAN_CALLS = Object.freeze(['command', 'tool']);
/* The values of install.setup: the page, Sign In to an Agent, and Connect a Model Provider. */
const SETUPS = Object.freeze(['page', 'agentTower.chat.signIn', 'agentTower.chat.connectProvider']);
/* The fields of install. */
const INSTALL_FIELDS = Object.freeze(['posix', 'win32', 'page', 'name', 'doc', 'setup']);

const ENGINES_GIVEN = [
  {
    id: 'claude',
    label: 'Claude Code',
    module: './claude',
    sourceIds: ['claude-code'],
    bareKey: true,
    modelPrefix: 'claude/',
    idShape: null,
    isDefault: false,
    oldRecords: false,
    inHost: true,
    settingsDeclared: true,
    commentLens: true,
    ownSettings: 'claudeSettings',
    instructions: 'CLAUDE.md',
    officialExtension: 'anthropic.claude-code',
    ownSource: { planDir: PLAN_DIR, home: (env, home) => env.CLAUDE_CONFIG_DIR || path.join(home, '.claude') },
    /* Claude Code's Native Install. */
    install: { posix: 'curl -fsSL https://claude.ai/install.sh | bash', win32: 'irm https://claude.ai/install.ps1 | iex', page: 'https://code.claude.com/docs/en/setup',
      name: 'Claude Code', doc: 'claude-code', setup: 'page' },
    page: 'claude',
    look: 'panel',
    acp: false,
    signIn: true,
    renames: true,
    deletes: true,
    deletesFrom: '',
    statusLines: true,
    workPlan: true,
    planHooks: true,
    /* From its Bash or PowerShell tool. */
    planCalls: 'command',
    planToolPrefix: '',
    standby: true,
    listsQuietly: true,
    plusFolder: true,
    /* The host starts its program with --resume and the conversation's id (src/engines/claude/conversation.js). */
    resumesWithoutWindow: true,
    /* Its createSession() makes the conversation with the model, effort and permission mode asked for and starts the
       program with --session-id at its first message, a window or none (src/engines/claude/index.js). */
    startsWithoutWindow: true,
    /* Its program takes a message sent during a turn in after a tool's result (src/engines/contract.js send). */
    midTurnMessage: 'steer',
    settingsName: 'claude',
    keepsLastModel: false,
    keepsLastEffort: false,
    /* Its claude program stops IDLE_STOP_MS after a window last showed the conversation, with nothing to do
       (src/engines/claude/conversation.js setShown). */
    stopsUnshownProgram: true,
  },
  {
    id: 'codex',
    label: 'Codex',
    module: './codex',
    sourceIds: ['codex'],
    bareKey: false,
    modelPrefix: 'codex/',
    /* Codex names its threads with time-ordered UUIDs (version 7), where Claude Code's and Antigravity's session ids
       are random ones (version 4) and OpenCode's start with ses_. An id Codex does not know (its owns() answers no for
       one it has no record of) then still reaches Codex, which says it has no record of it. */
    idShape: /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i,
    isDefault: false,
    oldRecords: false,
    inHost: true,
    settingsDeclared: true,
    commentLens: true,
    ownSettings: 'codexSettings',
    instructions: 'AGENTS.md',
    officialExtension: 'openai.chatgpt',
    ownSource: { planDir: PLAN_DIR, home: (env, home) => env.CODEX_HOME || path.join(home, '.codex') },
    /* The standalone installers of Codex's README. */
    install: { posix: 'curl -fsSL https://chatgpt.com/codex/install.sh | sh',
      win32: 'powershell -ExecutionPolicy ByPass -c "irm https://chatgpt.com/codex/install.ps1 | iex"', page: 'https://github.com/openai/codex',
      name: 'Codex', doc: 'codex', setup: 'page' },
    page: 'codex',
    look: 'codex',
    acp: false,
    signIn: true,
    renames: true,
    deletes: true,
    deletesFrom: '',
    statusLines: true,
    workPlan: true,
    planHooks: true,
    /* The tools of the work plan's MCP server, work_plan. */
    planCalls: 'tool',
    planToolPrefix: 'work_plan_',
    standby: true,
    listsQuietly: true,
    plusFolder: true,
    /* The host's app-server resumes the thread by its id (thread/resume). */
    resumesWithoutWindow: true,
    /* The host's app-server starts the thread (thread/start) in the folder, and its mode option sets the approval
       settings before the first message. */
    startsWithoutWindow: true,
    /* The host hands it every message by turn/steer, into the turn that runs (src/agent-host/codex-deliver.js). */
    midTurnMessage: 'steer',
    settingsName: 'codex',
    keepsLastModel: false,
    keepsLastEffort: true,
    stopsUnshownProgram: false,
  },
  {
    id: 'antigravity',
    label: 'Antigravity',
    module: './antigravity',
    sourceIds: ['antigravity'],
    bareKey: false,
    modelPrefix: 'antigravity/',
    idShape: null,
    isDefault: false,
    oldRecords: false,
    inHost: true,
    settingsDeclared: true,
    /* The link over TODO comments does not offer it. */
    commentLens: false,
    /* Only the model and effort of its new conversations, which the router reads (src/engines/start-choice.js). */
    ownSettings: 'antigravitySettings',
    /* agy reads a folder's GEMINI.md, and its AGENTS.md as well. */
    instructions: 'GEMINI.md',
    officialExtension: '',
    ownSource: { planDir: PLAN_DIR, home: (env, home) => path.join(home, '.gemini') },
    /* The CLI tab of Antigravity's Get started. */
    install: { posix: 'curl -fsSL https://antigravity.google/cli/install.sh | bash', win32: 'irm https://antigravity.google/cli/install.ps1 | iex',
      page: 'https://antigravity.google/docs/getting-started?tab=cli', name: 'Antigravity CLI', doc: 'antigravity', setup: 'agentTower.chat.signIn' },
    page: 'antigravity',
    look: 'panel',
    acp: true,
    signIn: true,
    renames: false,
    /* With `agy conversations clean --yes <id>`, which deletes a conversation agy saved in ~/.gemini/antigravity-cli and
       its subagents, and is there from agy 1.5.19 on (Antigravity's CLI changelog, 1.5.19). ACP offers no delete. */
    deletes: true,
    deletesFrom: '1.5.19',
    statusLines: true,
    workPlan: true,
    planHooks: true,
    /* From agy's run_command. Its plugin's MCP server has only the plan's row and brief tools, and no scheduled-task
       tool or script: its conversations make no scheduled-task requests. */
    planCalls: 'command',
    planToolPrefix: '',
    standby: false,
    listsQuietly: false,
    plusFolder: false,
    /* Its handle opens a conversation with session/load (chat/src/antigravity/handle.js), which has not been tried with
       no window open: until then its tasks run only while VS Code is open. Change this once that has been measured. */
    resumesWithoutWindow: false,
    /* Its handle starts a conversation with session/new, which has not been tried with no window open either: until
       then its tasks that start a new conversation run only while VS Code is open. Change this once measured. */
    startsWithoutWindow: false,
    /* Its handle sends a message that comes during a turn as a session/prompt of its own, which agy takes into the turn
       that runs (chat/src/antigravity/handle.js). */
    midTurnMessage: 'steer',
    settingsName: 'antigravity',
    keepsLastModel: true,
    keepsLastEffort: true,
    stopsUnshownProgram: false,
  },
  {
    id: 'opencode',
    label: 'OpenCode',
    module: './opencode',
    /* 'opencode' is the agent's name, like 'claude-code' and 'codex'; 'opencode-plus' is OpenCode's earlier id. */
    sourceIds: ['opencode', 'opencode-plus'],
    bareKey: false,
    modelPrefix: '',
    /* OpenCode's own session ids, as the shared Python's steward_table.OPENCODE_SESSION has them. */
    idShape: /^ses_[A-Za-z0-9]{8,195}$/,
    isDefault: true,
    oldRecords: true,
    inHost: true,
    settingsDeclared: true,
    commentLens: true,
    /* Only what the conversation host needs of the window's OpenCode settings: whether it tells a conversation no window
       shows that a command it left detached ended (src/agent-host/opencode-ends.js). */
    ownSettings: 'opencodeSettings',
    instructions: 'AGENTS.md',
    officialExtension: '',
    ownSource: null,
    /* OpenCode's Intro: its install script, and on Windows, where that script does not run, its npm package. */
    install: { posix: 'curl -fsSL https://opencode.ai/v2/install | bash', win32: 'npm install -g @opencode/cli', page: 'https://opencode.ai/docs/',
      name: 'OpenCode', doc: 'opencode', setup: 'agentTower.chat.connectProvider' },
    page: 'opencode',
    look: 'panel',
    acp: true,
    signIn: false,
    renames: true,
    deletes: true,
    deletesFrom: '',
    statusLines: false,
    workPlan: true,
    planHooks: false,
    /* The tools of its plugin. */
    planCalls: 'tool',
    planToolPrefix: '',
    standby: false,
    listsQuietly: false,
    plusFolder: false,
    /* The host's OpenCode server loads the session by its id. */
    resumesWithoutWindow: true,
    /* The host's OpenCode server starts the session in the folder (session/new). */
    startsWithoutWindow: true,
    /* A message sent during a turn is held, shown at the end of the conversation, until a turn of its own takes it up
       (chat/src/opencode/index.js send). */
    midTurnMessage: 'queue',
    settingsName: 'openCode',
    keepsLastModel: true,
    keepsLastEffort: true,
    stopsUnshownProgram: false,
  },
];

/* Whether `v` is of the kind `kind` of FIELDS. */
function ofKind(kind, v) {
  if (kind === 'string') return typeof v === 'string';
  if (kind === 'boolean') return typeof v === 'boolean';
  if (kind === 'strings') return Array.isArray(v) && v.length > 0 && v.every((s) => typeof s === 'string' && s);
  if (kind === 'pattern') return v === null || v instanceof RegExp;
  if (kind === 'version') return v === '' || (typeof v === 'string' && /^\d+\.\d+\.\d+$/.test(v));
  if (kind === 'source') return v === null || (!!v && typeof v === 'object' && typeof v.planDir === 'string' && !!v.planDir && typeof v.home === 'function');
  if (kind === 'install') {
    return !!v && typeof v === 'object' && INSTALL_FIELDS.every((k) => typeof v[k] === 'string' && !!v[k]) && Object.keys(v).every((k) => INSTALL_FIELDS.includes(k))
      && /^[a-z0-9-]+$/.test(v.doc) && SETUPS.includes(v.setup);
  }
  return false;
}

/** `list` frozen, each description and its lists with it, once it is checked; throws an Error naming what is wrong. */
function check(list) {
  if (!Array.isArray(list) || !list.length) throw new Error('the engine registry names no engine');
  const seen = (what) => { const s = new Set(); return (v, id) => { if (s.has(v)) throw new Error(`two engines have the ${what} ${JSON.stringify(v)} (the second is ${id})`); s.add(v); }; };
  const ids = seen('id'), labels = seen('label'), sources = seen('source id'), prefixes = seen('model prefix');
  for (const d of list) {
    const name = d && typeof d.id === 'string' && d.id ? d.id : JSON.stringify(d && d.id);
    if (!d || typeof d !== 'object') throw new Error(`an engine's description is ${JSON.stringify(d)}`);
    for (const [k, kind] of Object.entries(FIELDS)) {
      if (!Object.prototype.hasOwnProperty.call(d, k)) throw new Error(`the description of engine ${name} has no ${k}`);
      if (!ofKind(kind, d[k])) throw new Error(`the ${k} of engine ${name} is not ${kind === 'strings' ? 'a list of strings' : kind === 'source' ? 'null or { planDir, home() }' : kind === 'install' ? `{ ${INSTALL_FIELDS.join(', ')} }, its doc an anchor and its setup one of ${SETUPS.join(', ')}` : kind === 'pattern' ? 'null or a RegExp' : kind === 'version' ? "'' or a version x.y.z" : `a ${kind}`}`);
    }
    for (const k of Object.keys(d)) if (!Object.prototype.hasOwnProperty.call(FIELDS, k)) throw new Error(`the description of engine ${name} has a field no engine has: ${k}`);
    if (!/^[a-z][a-z0-9-]*$/.test(d.id)) throw new Error(`the id of engine ${JSON.stringify(d.id)} is not a lower-case name`);
    if (!d.label) throw new Error(`engine ${name} has no label`);
    ids(d.id, name);
    labels(d.label, name);
    for (const s of d.sourceIds) sources(s, name);
    if (d.modelPrefix && !d.modelPrefix.endsWith('/')) throw new Error(`the model prefix of engine ${name} does not end with /`);
    prefixes(d.modelPrefix, name);
    if (d.commentLens && !d.settingsDeclared) throw new Error(`the link over TODO comments offers engine ${name}, whose settings package.json does not declare`);
    if (d.deletesFrom && !d.deletes) throw new Error(`engine ${name} names the version its program deletes conversations from, but its program does not delete any`);
  }
  const defaults = list.filter((d) => d.isDefault);
  if (defaults.length !== 1) throw new Error(`exactly one engine is the default; ${defaults.length ? defaults.map((d) => d.id).join(' and ') : 'none'} ${defaults.length === 1 ? 'is' : 'are'}`);
  const old = list.filter((d) => d.oldRecords);
  if (old.length !== 1) throw new Error(`exactly one engine has the records that name no engine; ${old.length ? old.map((d) => d.id).join(' and ') : 'none'} ${old.length === 1 ? 'has' : 'have'}`);
  const bare = list.filter((d) => d.bareKey);
  if (bare.length > 1) throw new Error(`only one engine's conversations are keyed by session id alone; ${bare.map((d) => d.id).join(' and ')} are`);
  for (const d of list) {
    const p = list.find((x) => x.id === d.page);
    if (!p || p.page !== p.id) throw new Error(`engine ${d.id} is drawn on the page of ${JSON.stringify(d.page)}, which is no engine with a page of its own`);
    if (d.look !== 'panel' && d.look !== 'codex') throw new Error(`the look of engine ${d.id} is neither "panel" nor "codex"`);
    if (d.look !== p.look) throw new Error(`engine ${d.id} is drawn on the page of ${JSON.stringify(d.page)}, whose look is ${JSON.stringify(p.look)}, in the look ${JSON.stringify(d.look)}`);
    if (!MID_TURN.includes(d.midTurnMessage)) throw new Error(`the midTurnMessage of engine ${d.id} is neither ${MID_TURN.map((v) => JSON.stringify(v)).join(' nor ')}`);
    if (!PLAN_CALLS.includes(d.planCalls)) throw new Error(`the planCalls of engine ${d.id} is neither ${PLAN_CALLS.map((v) => JSON.stringify(v)).join(' nor ')}`);
    if (d.planToolPrefix && !/^[a-z][a-z0-9_]*_$/.test(d.planToolPrefix)) throw new Error(`the planToolPrefix of engine ${d.id} is not a lower-case name ending with _`);
    if (d.planToolPrefix && d.planCalls !== 'tool') throw new Error(`engine ${d.id} has a planToolPrefix, but its conversations do not call the plan's tools`);
  }
  return Object.freeze(list.map((d) => Object.freeze({ ...d, sourceIds: Object.freeze([...d.sourceIds]), ownSource: d.ownSource ? Object.freeze({ ...d.ownSource }) : null, install: Object.freeze({ ...d.install }) })));
}

const ENGINES = check(ENGINES_GIVEN);
const BY_ID = new Map(ENGINES.map((d) => [d.id, d]));
const DEFAULT = ENGINES.find((d) => d.isDefault);
const OLD = ENGINES.find((d) => d.oldRecords);
const UNPREFIXED = ENGINES.find((d) => !d.modelPrefix) || null;
const ENGINE_IDS = Object.freeze([DEFAULT.id, ...ENGINES.filter((d) => d !== DEFAULT).map((d) => d.id)]);

/** The description of engine `id`, or null. */
const byId = (id) => (typeof id === 'string' && BY_ID.get(id)) || null;
const isEngine = (id) => !!byId(id);
/** The ids of the engines `test(description)` is true of, in listing order; every engine's without `test`. */
const ids = (test) => Object.freeze(ENGINES.filter((d) => !test || test(d)).map((d) => d.id));
/** Engine `id`'s display name; '' for an engine none of these is, whose caller names it as it sees fit. */
const labelOf = (id) => (byId(id) || {}).label || '';
/** The description of the engine whose conversations have source id `sourceId`, or null. */
const bySource = (sourceId) => ENGINES.find((d) => d.sourceIds.includes(sourceId)) || null;
/** The engine id of source id `sourceId`, '' for a source of no engine. */
const engineOfSource = (sourceId) => (bySource(sourceId) || {}).id || '';
/** The source ids of engine `id`'s conversations, the first one first; [] for none. */
const sourceIdsOf = (id) => (byId(id) ? byId(id).sourceIds : Object.freeze([]));
/** The source id engine `id`'s conversations are written under now: of two, the one src/source-ids.js says is in use;
    '' for no engine. */
function sourceIdOf(id) {
  const d = byId(id);
  if (!d) return '';
  return d.sourceIds.length > 1 ? require('../source-ids').canonical(d.sourceIds[0]) : d.sourceIds[0];
}
const modelIdOf = (model) => String((model && typeof model === 'object' ? model.id : model) || '');
/** The engine id of a model (an id or a ModelInfo): the engine whose prefix it starts with, else the engine whose
    model ids carry none; '' when every engine has a prefix. */
function ofModel(model) {
  const id = modelIdOf(model);
  const d = ENGINES.find((x) => x.modelPrefix && id.startsWith(x.modelPrefix));
  return d ? d.id : UNPREFIXED ? UNPREFIXED.id : '';
}
/** A model's id without its engine prefix; a model of the engine whose models carry none, as it is. */
function bareModel(model) {
  const id = modelIdOf(model);
  const d = byId(ofModel(id));
  return d && d.modelPrefix ? id.slice(d.modelPrefix.length) : id;
}
/** The default engine's description (FIELDS isDefault). */
const defaultEngine = () => DEFAULT;
/**
 * The engine of a record of a conversation (a tab, a row, a host's entry): the engine it names. A record that names
 * none was written before conversations named their engine, by Agent Plus, whose only engine was OpenCode (FIELDS
 * oldRecords): it is that engine's. This is the rule for such records alone; a conversation whose engine is not known
 * on a newer path is not one of them.
 */
function engineOfRecord(rec) {
  const e = rec && typeof rec === 'object' ? rec.engine : rec;
  return typeof e === 'string' && e ? e : OLD.id;
}
/** Whether agentTower.sessions.newConversationAgents, whose value is `value`, lists engine `id` where the agent of a new
    conversation is chosen: an engine is left out only where the value sets it to false, and '' (a source of no engine)
    never is. */
const listedForNew = (value, id) => !id || !(value && typeof value === 'object' && value[id] === false);
/** The engine whose chat page engine `id`'s conversations get (FIELDS page); '' for no engine. */
const pageOf = (id) => (byId(id) || {}).page || '';
/** The engines that have a chat page of their own, in ENGINE_IDS's order. */
const PAGE_ENGINES = Object.freeze(ENGINE_IDS.filter((id) => byId(id).page === id));
/** Whether engine `id`'s conversations make the work plan's requests with a command (FIELDS planCalls); false for no
    engine, whose requests count as made with a tool. */
const callsByCommand = (id) => (byId(id) || {}).planCalls === 'command';
/** What engine `id`'s report of a call of the work plan's tools starts the tool's name with (FIELDS planToolPrefix); ''
    for none and for no engine. */
const planToolPrefixOf = (id) => (byId(id) || {}).planToolPrefix || '';
/* x.y.z of what a program printed for its version (a string, or { text }), as numbers; null for none. */
function versionOf(v) {
  const m = /(\d+)\.(\d+)\.(\d+)/.exec(String((v && typeof v === 'object' ? v.text : v) || ''));
  return m ? { parts: [+m[1], +m[2], +m[3]], text: m[0] } : null;
}
/** Why engine `id`'s program cannot delete a conversation, at `version`, what that program printed for its version (a
    string, or { text }; null when it could not be read; false when no program was found): words to go after "Not
    deleted automatically: " or "Couldn't delete <its title>: ". '' when it can (FIELDS deletes, deletesFrom). The one
    place a program's version is weighed for deleting: the session list, temporary conversations and scheduled tasks all
    ask here. */
function deleteRefusal(id, version) {
  const d = byId(id);
  if (!d) return 'its agent is not one Agent Tower knows';
  if (!d.deletes) return `${d.label} cannot delete conversations`;
  if (!d.deletesFrom) return '';
  if (version === false) return `${d.install.name} was not found here`;
  const v = versionOf(version);
  const from = versionOf(d.deletesFrom);
  if (!v) return unreadWords(d);
  const behind = v.parts.findIndex((n, i) => n !== from.parts[i]);
  if (behind >= 0 && v.parts[behind] < from.parts[behind]) return behindWords(d, v.text);
  return '';
}
/* deleteRefusal()'s words for engine `d`'s program whose version could not be read, and for one at version `text`, older
   than its deletesFrom. */
const unreadWords = (d) => `${d.install.name} deletes conversations only from ${d.deletesFrom} on, and the version of the one here could not be read`;
const behindWords = (d, text) => `${d.install.name} ${text} cannot delete conversations; update it to ${d.deletesFrom} or later`;
/* The section of Agent Tower's manual on updating the program of an engine with a deletesFrom, by engine id: How to
   Update opens it (updateDocOf(), chat/src/host/agy-prune-notice.js). */
const UPDATE_DOCS = Object.freeze({
  antigravity: 'https://github.com/xnervwang/agent-tower/blob/main/docs/antigravity-setup.md#update-antigravity-cli',
});
/** The page How to Update opens beside `why`, a reason deleteRefusal() gave for engine `id`: its section on updating the
    program when `why` is the one for a program older than its deletesFrom or of a version that could not be read, which
    an update takes away; '' for any other reason, an engine with no such section, and no engine. */
function updateDocOf(id, why) {
  const d = byId(id);
  const doc = d && d.deletesFrom ? UPDATE_DOCS[d.id] || '' : '';
  if (!doc || typeof why !== 'string' || !why) return '';
  const v = versionOf(why);
  return why === unreadWords(d) || (!!v && why === behindWords(d, v.text)) ? doc : '';
}
/** What a supervisor that asked for a temporary conversation of agent `label` is told when nothing was started, as
    deleteRefusal() or a source's deleteWhy gave `why`: a window and the conversation host say the same. */
const noTemporary = (label, why) => `${label} cannot start temporary conversations here (${why}), so nothing was started; `
  + 'tell the user, and open an ordinary conversation only if they want one';

module.exports = {
  FIELDS, ENGINES, ENGINE_IDS, PAGE_ENGINES, PLAN_DIR, MID_TURN, PLAN_CALLS, SETUPS,
  check, byId, isEngine, ids, labelOf, bySource, engineOfSource, sourceIdsOf, sourceIdOf, ofModel, bareModel, defaultEngine, engineOfRecord, pageOf,
  listedForNew, callsByCommand, planToolPrefixOf, deleteRefusal, updateDocOf, UPDATE_DOCS, noTemporary,
};
