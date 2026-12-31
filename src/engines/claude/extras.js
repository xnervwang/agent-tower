// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The parts of a Claude Code conversation that Claude Code's own panel shows beside the chat, given as data for a page
 * to draw: the files the conversation changed (session-changes.js), how long its prompt cache stays warm
 * (prompt-cache.js), and what fills the panel's Status, Sandbox, Skills and Plugins dialogs and its auto mode cards
 * (program-dialogs.js). They read the program's messages as they come (the conversation's onMessage) and its control
 * channel (onProtocol), and add to each conversation:
 *
 *   sessionChanges()          the totals of the last count: { count, added, removed, at }, `count` the files changed,
 *                             or null before the first count; a field the conversation host reads after every event,
 *                             so it leaves the files out
 *   readSessionChanges()      Promise of the summary counted now, against the files as they are on disk:
 *                             { files: [{ path, state, added, removed }], added, removed, at }
 *   sessionChangeText(path)   Promise of { path, state, before, now }, the two sides of one file's diff
 *   promptCache()             the prompt cache's record: { anchorAt, ttl, ttlMs, expiresAt, recacheTokens, compactedAt }
 *                             (prompt-cache.js), or null before the first model call
 *   statusInfo()              Promise of { sections, mcpServers, settingsErrors } (get_status, mcp_status and the
 *                             errors get_settings names in the settings files), or { error }
 *   exportConversation()      Promise of { text, filename }, the conversation as the program's own export writes it
 *                             whole, as Claude Code's panel has its Export session write it (export_conversation:
 *                             its turns since the last compaction, and the name its Save to file offers); the program
 *                             is started first. { unavailable: true } from a program that does not know the request,
 *                             else { error }
 *   mcpStatus()               Promise of { mcpServers } as statusInfo() gives them, from the program's mcp_status
 *                             alone, and { mcpServers: [] } while no program runs: it does not start one
 *   sandboxInfo()             Promise of the sandbox's settings and what may be changed in them (get_sandbox_dialog,
 *                             program-dialogs.js sandboxDialogOf), or { error }
 *   skillsInfo({ start })     Promise of { skills } (get_skills_dialog), or { error }; with `start` false it starts
 *                             no program, as Claude Code's panel's Slash commands dialog reads them: { skills: [] }
 *                             while none runs
 *   setSandboxSetting(edit)   Promise of sandboxInfo()'s answer once the sandbox dialog shows `edit`, one of { mode },
 *                             { allowUnsandboxedCommands }, { excludeCommand } (program-dialogs.js); with `pending`,
 *                             `unconfirmed` and the panel's `notice` when it does not show it yet; rejects with the
 *                             panel's or the program's words when the edit is not offered or not saved
 *   setSkillState(name, state)  the same for a skill's state (on, name-only, user-invocable-only, off): Promise of
 *                             skillsInfo()'s answer
 *   restartProgram()          ends the conversation's program and starts it again on the same session, as the panel's
 *                             Restart Claude does, for a program that could not load its plugins again: a turn that runs
 *                             is stopped first, as Stop stops it. The messages sent to it that it has not taken up are
 *                             taken back from it first and go to the new program in the order sent (conversation.js
 *                             restartCarrying()). Refused while the program runs work in the background, which the
 *                             restart would end (workInBackground()), and when the program cannot give those messages
 *                             back, which the restart would leave unanswered
 *   programRun()              how many programs have run the conversation since the engine took it up, one more as each
 *                             starts: a page that sees it change knows its program was started anew
 *   promptCachingOff()        { tag, text } while a variable turns prompt caching off for the program that runs: worded
 *                             from the variables it reads as it starts (the environment, its channel's and the `env` of
 *                             the user, project and local settings, program-notes.js cachingOffFrom()), and in the
 *                             program's words once it says so itself (cachingOffOf()); null when none does
 *   signInExpiresAt()         when the program's sign-in expires, as the last result that said so gave it
 *                             (credential_expires_at, program-notes.js expiresAtOf()); '' before one does
 *   autoMode()                { nudge, noticeSeen, fromDefaultFallback, bypassOffer, available, unavailable,
 *                             bypassSwitch } from the answer to initialize (program-dialogs.js autoModeOf()), or null
 *                             before it
 *   answerAutoDefault(choice) the user's answer to the offer to make auto mode the default: 'accept' switches the
 *                             conversation to auto mode and writes it as permissions.defaultMode of the user settings,
 *                             as Claude Code's panel keeps it; 'accept' and 'decline' are kept in the engine's storage
 *                             folder, so the offer is not made again; 'later' drops it for this conversation
 *   requestAdminLimitIncrease()   asks the organization's admin for more usage, as the usage banner's offer does in
 *                             Claude Code's panel (program-notes.js adminAskRequest()); throws when the program is not
 *                             running
 *   respondDialog(requestId, choice, content)   answers a `dialog` event with one of its choices' ids, an MCP form's
 *                             accept with the form's `content` ({ field: string | number | boolean | string[] }); a
 *                             card that is `closable` (Session paused, an MCP form) is closed with no choice ('');
 *                             false when it is no longer open. While a dialog is open the conversation waits for the
 *                             user to choose (status 'waiting', waitingKind 'choice').
 *   mcpToggle(name, enabled), mcpReconnect(name)   turn an MCP server of the program, started first, on or off, or
 *                             connect it again; Promise of mcpStatus()'s answer after it
 *   mcpServers()              Promise of { mcpServers, connectorsPending } as the MCP servers dialog lists them
 *                             (mcp-servers.js serversOf()), from mcp_status of the program, started first; or { error }
 *   mcpAuthenticate(name), mcpClearAuth(name), mcpSubmitCallback(name, url), mcpRemove(name, scope)
 *                             the dialog's Sign in (mcp_authenticate: { authUrl, requiresUserAction }), Sign out
 *                             (mcp_clear_auth), the sign-in's callback address pasted (mcp_oauth_callback_url; with none,
 *                             { lastSignInFailed }) and Remove (`claude mcp remove`, which the program that runs does not
 *                             see until it starts again)
 *   heldMessages(), answerHeldMessage(holdId, choice, { confirmed }), stopAlwaysDeliver(), alwaysDeliver()
 *                             the messages from other sessions the program holds for the user's review, while a page
 *                             shows them (the engine's showHeldMessages(true)): the open cards, answering one (deliver,
 *                             drop, always-in-session, always-on-computer, the last two confirmed first), turning
 *                             "always deliver" off, and what of it is on ({ scope, paused } or null). While a card is
 *                             open the conversation waits for the user (waitingKind 'heldMessage').
 *   feedback(), submitFeedback(text), feedbackFolder(file)
 *                             Claude Code's Report a problem, /feedback and /bug (feedback.js)
 *   hooksInfo(), editHook(edit), permissionRulesInfo(), addPermissionRules(rules, behavior, destination),
 *   removePermissionRule(rule, behavior, source), memoryInfo(), setMemorySetting(setting, enabled), readMemoryFile(row),
 *   writeMemoryFile(row, content, version), deleteMemoryFile(row, version), memoryFileToOpen(row), memoryFolderToOpen(row)
 *                             what fills and changes the panel's Hooks, Permission rules and Memory dialogs
 *                             (config-dialogs.js)
 *
 * and these events: `sessionChanges` { files, added, removed } whenever the summary changes; `promptCache` with the
 * record's fields whenever a model call changes it; `dialog` { requestId, kind, title, paragraphs, helpUrl, choices }
 * (program-dialogs.js dialogOf() and mcpFormOf()) and `dialogSettled` { requestId, choice }; `autoModeBlock`
 * { toolId, reason } when auto mode's classifier refused a call, as the call's result says; `alwaysDeliver`
 * { scope, paused } when what of "always deliver" is on changes, { scope: '' } once it is off; `promptCachingOff`
 * { tag, text } when the program says prompt caching is off, and { tag: '', text: '' } when the next program starts after
 * one that turned it off; `signInExpiry` { at } when a result gives another time the sign-in expires. An MCP server's request
 * that cannot be put to the user is cancelled with a line saying so. The fields go to a window through the
 * conversation host as remoteFields, the calls as remoteCalls (src/engines/contract.js); the conversation's own calls
 * (conversation.js) that the panel's dialogs and slash commands need are named among them too: answerBypassSwitch,
 * readPlan, spendTags, setSpendTags, outputStyles, setOutputStyle and reloadOutputStyles.
 *
 * The engine adds listPlugins({ cwd, channel, available, dataSizeOf }) (program-dialogs.js), whose row of Agent
 * Tower's own work plan plugin says `workPlan: true`; installPlugin({ id, scope, cwd, channel }),
 * uninstallPlugin({ id, scope, keepData, cwd, channel }) and setPluginEnabled({ id, enabled, scope, cwd, channel })
 * (plugin-ops.js), and addMarketplace({ source, fromLink, cwd, channel }), removeMarketplace({ name, cwd, channel }) and
 * refreshMarketplace({ name, cwd, channel }) for the Marketplaces tab, each resolving to listPlugins()'s answer after it with `reload` { told, failed }: the programs that
 * run were told to load their plugins again, as the panel tells them after each change (reload: false leaves them);
 * signInStatus({ channel, cwd, again }), what `claude auth status --json` says for that channel and folder
 * (program-notes.js signInStatusOf()), read once and kept until asked `again`, null when the program does not answer
 * it, fails or takes longer than SIGN_IN_STATUS_MS;
 * updatePlugin({ id, scope, cwd, channel }), the same with `update`, what the program said of the update;
 * pluginOptions({ id, cwd, channel }) and savePluginOptions({ id, values, cwd, channel }), a plugin's options read and
 * saved (plugin-ops.js); reloadPlugins(), which tells them only; setUserDialogs(kinds): the dialog
 * kinds a page draws, which the programs started after it are told in initialize (supportedDialogKinds, the program's
 * own kinds: mcp_form is the engine's), so that a program never waits on a dialog no page shows; and
 * showHeldMessages(on): whether a page shows the messages programs hold from other sessions, which the programs are
 * told (set_peer_delivery). Every program starts with CLAUDE_CODE_ENABLE_SDK_FILE_CHECKPOINTING
 * set to true, whatever its environment or its channel's says, as Claude Code's panel starts it, so that the program
 * keeps the file checkpoints the session changes are counted from and a rewind of the code puts the files back from.
 */
const fs = require('fs');
const path = require('path');
const { writeAtomic } = require('../../files');
const { launchOf, pick } = require('../channels');
const { cleanEnv } = require('./launch');
const { programLayers, lookup } = require('./account');
const { createSessionChanges, changeOf } = require('./session-changes');
const { createCommandChanges, createEditorRecord } = require('./command-changes');
const { createPromptCache } = require('./prompt-cache');
const dialogs = require('./program-dialogs');
const { heldMessageOf } = require('./mapper');
const ops = require('./plugin-ops');
const cfg = require('./config-dialogs');
const { createFeedback, SUBMIT_MS: FEEDBACK_MS } = require('./feedback');
const { createChrome } = require('./chrome');
const mcp = require('./mcp-servers');
const notes = require('./program-notes');
/* The servers the engine gives the program itself, which no list the user sees shows, so none of them is turned off
   from one: the editor's tools (ide-tools.js), as Claude Code's panel lists none of its own. */
const OWN_SERVERS = Object.freeze([require('./ide-tools').SERVER]);

const CHECKPOINTS_VAR = 'CLAUDE_CODE_ENABLE_SDK_FILE_CHECKPOINTING';
/* How long `claude mcp remove` may take, and the most of what it says that a refusal carries. */
const REMOVE_MS = 60000;
const MCP_SAID_MAX = 2000;
const AUTO_FILE = 'claude-auto-mode.json';
const ANSWER_READ_MS = 30000;
/* How long `claude auth status --json` may take. */
const SIGN_IN_STATUS_MS = 10000;
/* The admin_limit_request notifications sent so far, for their request ids. */
let adminAsks = 0;
/* How a call's result begins when auto mode's classifier refused it, and what follows its reason. */
const BLOCKED_HEAD = 'Permission for this action was denied by the Claude Code auto mode classifier. Reason: ';
const BLOCKED_TAIL = ' If you have other tasks that don\'t depend on this action, continue working on those. ';
const FIELDS = Object.freeze(['sessionChanges', 'promptCache', 'autoMode', 'alwaysDeliver', 'programRun', 'promptCachingOff', 'signInExpiresAt']);
const CALLS = Object.freeze(['readSessionChanges', 'sessionChangeText', 'statusInfo', 'exportConversation', 'mcpStatus', 'sandboxInfo', 'skillsInfo', 'answerAutoDefault', 'respondDialog', 'requestAdminLimitIncrease',
  'setSandboxSetting', 'setSkillState', 'restartProgram', 'mcpToggle', 'mcpReconnect', 'heldMessages', 'answerHeldMessage', 'stopAlwaysDeliver', 'answerBypassSwitch',
  'readPlan', 'spendTags', 'setSpendTags', 'outputStyles', 'setOutputStyle', 'reloadOutputStyles',
  'mcpServers', 'mcpAuthenticate', 'mcpClearAuth', 'mcpSubmitCallback', 'mcpRemove',
  ...cfg.CALLS]);
const ENGINE_CALLS = Object.freeze(['listPlugins', 'installPlugin', 'uninstallPlugin', 'setPluginEnabled', 'addMarketplace', 'removeMarketplace',
  'refreshMarketplace', 'reloadPlugins', 'setUserDialogs', 'showHeldMessages', 'updatePlugin', 'pluginOptions', 'savePluginOptions', 'signInStatus', 'noteEditorFiles']);
/* What Claude Code's panel says when an MCP server's request for input cannot be put to the user: its link is not one
   to open, or no page draws the form. */
const MCP_UNSAFE = (s) => `The MCP server “${s}” asked you to open a link that may be unsafe, so its request was canceled.`;
const MCP_UNSHOWN = (s) => `The MCP server “${s}” asked for input that can’t be shown here, so it was canceled. To answer requests like this, run Claude Code in a terminal.`;

/* The reason auto mode's classifier gave in a refused call's result `text`, or null when the result is not one. */
function blockedReason(text) {
  const t = String(text || '');
  if (!t.startsWith(BLOCKED_HEAD)) return null;
  const end = t.indexOf(BLOCKED_TAIL, BLOCKED_HEAD.length);
  return (end >= 0 ? t.slice(BLOCKED_HEAD.length, end) : t.slice(BLOCKED_HEAD.length)).trim().replace(/([.!?…])\.$/, '$1');
}
const resultText = (c) => (typeof c === 'string' ? c : Array.isArray(c) ? c.map((p) => (p && p.type === 'text' ? String(p.text || '') : '')).join('\n') : '');
const errorOf = (e) => ({ error: String((e && e.message) || e || 'Claude Code did not answer.') });
/* The program's answer to a control request it does not know: its error code, or its words for one ("Unsupported
   control request subtype: …"). */
const unknownRequest = (e) => !!e && (e.code === 'unsupported_request' || /^Unsupported\b/.test(String(e.message || '')));

/*
 * deps:
 *   log(line)
 *   storageDir         the engine's folder for the machine
 *   homeOf(c)          the Claude Code folder of conversation `c`'s channel
 *   channels()         the engine's channels
 *   env                the extension's environment
 *   program()          Promise of the program a channel that names none starts
 *   conversations()    the conversations open in the engine, whose programs a plugin change is told to
 *   run                runs a command line (plugin-ops.js runCommand, the default), for the plugins' and the dialogs' writes
 */
function createExtras({ log = () => {}, storageDir = '', homeOf = () => '', channels = () => [], env = process.env, program = async () => '', conversations = () => [], run = ops.runCommand, trusted = () => true } = {}) {
  const states = new WeakMap();
  /* What the windows' editors and the conversations' tools did to files, which tells a command's changes from them
     (command-changes.js). */
  const editorRecord = createEditorRecord();
  /* Claude Code's Report a problem (feedback.js). */
  const feedback = createFeedback();
  /* Claude in Chrome (chrome.js), whose Enabled by default reaches the conversations open here. */
  const chrome = createChrome({ log, run, conversations });
  /* The dialog kinds the pages draw, and whether they show the messages programs hold from other sessions. */
  let userDialogs = [];
  let showsHeld = false;
  const autoFile = storageDir ? path.join(storageDir, AUTO_FILE) : '';
  /* Whether the user answered the offer, read again at most every ANSWER_READ_MS: autoMode() is read after every event. */
  let answered = { value: false, readAt: 0 };
  const autoAnswered = () => {
    if (!autoFile || Date.now() - answered.readAt < ANSWER_READ_MS) return answered.value;
    let value = false;
    try { value = !!JSON.parse(fs.readFileSync(autoFile, 'utf8')).answeredAt; } catch (_) { value = false; }
    answered = { value, readAt: Date.now() };
    return value;
  };
  const keepAutoAnswer = (choice) => {
    answered = { value: true, readAt: Date.now() };
    if (!autoFile) return;
    try { fs.mkdirSync(path.dirname(autoFile), { recursive: true }); writeAtomic(autoFile, JSON.stringify({ answeredAt: Date.now(), choice })); } catch (e) { log(`the answer to the auto mode offer could not be kept: ${e.message}`); }
  };

  const emitOf = (c) => (ev) => { try { if (typeof c.emitOwn === 'function') c.emitOwn(ev); } catch (_) { /* the listeners' own */ } };
  const stateOf = (c) => {
    let s = states.get(c);
    if (s) return s;
    const emit = emitOf(c);
    s = { proto: null, effective: null, dialogs: new Map(), later: false, transcript: () => '',
      /* The messages from other sessions the program holds (hold id -> { cause, always_scope, session_class }), the
         open cards among them (hold id -> heldMessage event), whether its program was told that a page shows them,
         and the "always deliver" the program says is on for this session (undefined before it says, null for none). */
      held: new Map(), cards: new Map(), toldShows: false, always: undefined, switchTold: null, mcpWarned: new Map(), turns: 0, runs: 0,
      /* What the program that runs said of prompt caching being off (notes.cachingOffOf()), or null. */
      cachingOff: null,
      /* When the program's sign-in expires, as a result last said it; '' before one does. */
      expiresAt: '' };
    s.changes = createSessionChanges({
      sessionId: () => c.id, transcript: () => s.transcript(), configDir: () => homeOf(c), cwd: () => c.cwd,
      onChange: (sum) => emit({ type: 'sessionChanges', files: sum.files, added: sum.added, removed: sum.removed }),
    });
    s.commands = createCommandChanges({ configDir: () => homeOf(c), sessionId: () => c.id, record: editorRecord, log, onChange: () => s.changes.schedule() });
    s.cache = createPromptCache({ onChange: (r) => emit({ type: 'promptCache', ...(r || {}) }) });
    states.set(c, s);
    return s;
  };

  /* The program's control channel of `c`, started first when it does not run. */
  const asker = async (c) => {
    const s = stateOf(c);
    if (!s.proto || s.proto.closed) await c.start();
    if (!s.proto || s.proto.closed) throw new Error('Claude Code is not running.');
    return s.proto;
  };
  const ask = async (c, subtype, fields = {}) => (await asker(c)).request(subtype, fields, { timeout: dialogs.ASK_MS });
  /* How a command line of channel `name`'s program is started in folder `cwd`: launch(args) of launchOf(). In a folder
     Claude Code does not trust it ignores the recorded trust (trust.js IGNORE_VAR), as Claude Code's panel starts such
     a command there, so that it reads none of the folder's settings. */
  const launcher = async (name, cwd = '') => {
    const ch = pick(channels(), name);
    const own = ch.program ? '' : await program().catch(() => '');
    let ok = true;
    try { ok = !cwd || trusted(cwd, name) !== false; } catch (_) { ok = true; }
    const base = ok ? cleanEnv(env) : { ...cleanEnv(env), [require('./trust').IGNORE_VAR]: 'on' };
    return (args) => launchOf(ch, { program: own, args, baseEnv: base });
  };
  /* One settings edit of `c` at a time, as the panel queues them. */
  const queued = (c, fn) => {
    const s = stateOf(c);
    const next = (s.edits || Promise.resolve()).then(fn, fn);
    s.edits = next.catch(() => {});
    return next;
  };
  /* Tells every program that runs to load its plugins again; { told, failed }. */
  const reloadAll = async () => {
    const live = [];
    for (const c of conversations()) { const s = states.get(c); if (s && s.proto && !s.proto.closed) live.push([c, s.proto]); }
    const done = await Promise.all(live.map(([c, proto]) => ops.reloadProgram((sub, fields, o) => proto.request(sub, fields, o)).then(() => true, (e) => {
      log(`the program of ${c.id} did not load its plugins again: ${(e && e.message) || e}`);
      return false;
    })));
    return { told: done.length, failed: done.filter((x) => !x).length };
  };
  /* What the program of conversation `id` says of its MCP servers: its mcp_status while it runs, none when it does not. */
  const mcpStatusOf = (id) => {
    const c = id ? conversations().find((x) => x.id === id) : null;
    if (!c) return undefined;
    const s = states.get(c);
    return s && s.proto && !s.proto.closed ? () => s.proto.request('mcp_status', {}, { timeout: dialogs.ASK_MS }) : [];
  };
  const listOf = async ({ cwd = '', channel = '', available = false, dataSizeOf = '', conversation = '' } = {}) => {
    const r = await dialogs.listPlugins({ cwd: cwd || process.cwd(), available: available === true, dataSizeOf: typeof dataSizeOf === 'string' ? dataSizeOf : '', launch: await launcher(channel, cwd || process.cwd()),
      mcpStatus: mcpStatusOf(typeof conversation === 'string' ? conversation : '') });
    for (const p of r.installed) if (p.id === ops.WORK_PLAN) p.workPlan = true;
    return r;
  };
  /* A plugin write `fn(launch, cwd)` of the Plugins dialog, then the programs told and the plugins listed again. */
  const pluginWrite = async (o, fn) => {
    const opts = o && typeof o === 'object' ? o : {};
    const cwd = typeof opts.cwd === 'string' && opts.cwd ? opts.cwd : process.cwd();
    const channel = typeof opts.channel === 'string' ? opts.channel : '';
    await fn(await launcher(channel, cwd), cwd, opts);
    const reload = opts.reload === false ? null : await reloadAll();
    return { ...(await listOf({ cwd, channel, conversation: opts.conversation })), reload };
  };

  const feed = (c, msg) => {
    const s = stateOf(c);
    /* Each turn's system/init says whether the organization takes reports. */
    feedback.note(c, msg);
    s.cache.note(msg, Date.now());
    if (s.changes.note(msg)) {
      const one = changeOf(msg.tool_use_result);
      if (one && path.isAbsolute(one.path)) editorRecord.noteWritten([one.path], Date.now(), c.id);
    }
    if (msg && msg.type === 'result') {
      s.changes.schedule();
      /* A command run in the background, or one whose call ended without its hook, is compared now. */
      if (s.commands.pending()) s.commands.settle().catch(() => {});
    }
    if (msg && msg.type === 'system' && msg.subtype === 'init' && !s.effective && s.proto && !s.proto.closed) {
      s.proto.request('get_settings', {}, { timeout: 5000 }).then((r) => { s.effective = r && r.effective && typeof r.effective === 'object' ? r.effective : null; }, () => {});
    }
    if (msg && msg.type === 'result') { s.turns += 1; s.mcpWarned.clear(); }
    /* Prompt caching turned off, in the program's words: they take the place of the engine's. */
    const off = notes.cachingOffOf(msg);
    if (off && !(s.cachingOff && s.cachingOff.tag === off.tag && s.cachingOff.text === off.text)) { s.cachingOff = off; emitOf(c)({ type: 'promptCachingOff', ...off }); }
    /* When the sign-in expires: the panel's warning in its last 3 days. */
    const expires = notes.expiresAtOf(msg);
    if (expires && expires !== s.expiresAt) { s.expiresAt = expires; emitOf(c)({ type: 'signInExpiry', at: expires }); }
    /* The program started in another mode where the settings ask for Bypass permissions: the line Claude Code's panel
       shows once a program has started so, which says how to switch back. */
    if (msg && msg.type === 'system' && msg.subtype === 'init' && s.proto && s.switchTold !== s.proto) {
      s.switchTold = s.proto;
      const info = typeof c.programInfo === 'function' ? c.programInfo() : null;
      const sw = info ? dialogs.switchedOf(info.bypass_auto_switch) : null;
      if (sw && sw.hasSwitched && info.current_permission_mode !== 'bypassPermissions' && !(typeof c.bypassSwitchAnswered === 'function' && c.bypassSwitchAnswered())) {
        const text = dialogs.SWITCHED_LINE;
        emitOf(c)({ type: 'notice', level: 'info', text, line: { type: 'other', kind: 'localCommand', id: `bypass-switched:${Date.now()}`, title: text, text, status: 'done', at: Date.now() } });
      }
    }
    /* Messages from other sessions the program holds, and whether "always deliver" still holds after what may change
       it while it is on, as Claude Code's panel asks the program again. */
    if (msg && msg.type === 'system' && msg.subtype === 'peer_message_hold') noteHold(c, msg);
    const asks = msg && (msg.type === 'conversation_reset' || (msg.type === 'system' && (msg.subtype === 'init' || msg.subtype === 'peer_message_hold' || (msg.subtype === 'status' && msg.permissionMode !== undefined))));
    if (asks && s.always && s.proto && !s.proto.closed) s.proto.request('set_peer_delivery', {}, { timeout: dialogs.ASK_MS }).then((r) => noteAlways(c, r), () => {});
    if (msg && msg.type === 'user' && !msg.isReplay && msg.message && Array.isArray(msg.message.content)) {
      for (const b of msg.message.content) {
        if (!b || b.type !== 'tool_result' || b.is_error !== true) continue;
        const reason = blockedReason(resultText(b.content));
        if (reason !== null) emitOf(c)({ type: 'autoModeBlock', toolId: String(b.tool_use_id || ''), reason, at: Date.parse(msg.timestamp || '') || Date.now() });
      }
    }
  };

  /* The warning that prompt caching is off for the program `c` starts now ({ tag, text }), from the variables it reads
     in its folder, or null. */
  const cachingOffNow = (c) => {
    try {
      const name = typeof c.channel === 'function' ? c.channel() : '';
      const { layers } = programLayers({ env, channel: pick(channels(), name) || { name: '', env: {} }, cwd: typeof c.cwd === 'string' ? c.cwd : '' });
      const off = notes.cachingOffFrom((n) => { const v = lookup(layers, n); return v ? v.value : undefined; });
      return off ? { tag: off.tag, text: off.text } : null;
    } catch (_) { return null; }
  };
  /* What `claude auth status --json` said, by channel and folder: the reads kept, each a promise. */
  const statusReads = new Map();
  const signInStatus = (o) => {
    const x = o && typeof o === 'object' ? o : {};
    const name = typeof x.channel === 'string' ? x.channel : '';
    const cwd = typeof x.cwd === 'string' && x.cwd ? x.cwd : process.cwd();
    let key = '';
    try { key = JSON.stringify([pick(channels(), name) || name, cwd]); } catch (_) { key = `${name}\n${cwd}`; }
    if (x.again !== true && statusReads.has(key)) return statusReads.get(key);
    const read = (async () => {
      try {
        const l = (await launcher(name, cwd))(['auth', 'status', '--json']);
        if (!l) return null;
        const r = await run(l.command, l.args, { cwd, env: l.env, timeout: SIGN_IN_STATUS_MS });
        return r && !r.timedOut && !r.tooLarge ? notes.signInStatusOf(r.stdout) : null;
      } catch (_) { return null; }
    })();
    statusReads.set(key, read);
    return read;
  };

  /* The models of `c`'s program, from its answer to initialize. */
  const modelsOf = (c) => { const info = typeof c.programInfo === 'function' ? c.programInfo() : null; return info && Array.isArray(info.models) ? info.models : []; };
  /* Waits for the user's answer to dialog event `ev` of `c`: resolves with what `answer(choice, content)` makes of the
     choice, or with `cancelled` when it is closed or the program withdraws it. While it is open the conversation waits
     for the user to choose. An MCP server's form is different: when the program's input closes, it treats the form as
     cancelled and carries on (conversation.js stopAsked()), whereas for Claude Code's own dialogs it ends the turn. */
  const openDialog = (c, ev, signal, answer, cancelled) => {
    const s = stateOf(c);
    const emit = emitOf(c);
    const key = `dialog:${ev.requestId}`;
    return new Promise((resolve) => {
      const done = (choice, content) => {
        if (!s.dialogs.delete(ev.requestId)) return;
        if (typeof c.waitsOn === 'function') c.waitsOn(key, '');
        emit({ type: 'dialogSettled', requestId: ev.requestId, choice });
        resolve(choice ? answer(choice, content) : cancelled);
      };
      s.dialogs.set(ev.requestId, { choices: ev.choices.map((x) => x.id), closable: ev.closable === true || ev.kind === 'mcpForm', kind: ev.kind, done });
      signal.addEventListener('abort', () => done(''));
      if (typeof c.waitsOn === 'function') c.waitsOn(key, 'choice', { goesOn: ev.kind === 'mcpForm' });
      emit(ev);
    });
  };
  /* A request_user_dialog of `c`'s program. */
  const userDialog = (c) => (req, { requestId, signal }) => {
    if (!userDialogs.includes(req && req.dialog_kind)) return { behavior: 'cancelled' };
    const ev = dialogs.dialogOf(req, requestId, { models: modelsOf(c) });
    if (!ev) return { behavior: 'cancelled' };
    return openDialog(c, ev, signal, (choice) => ({ behavior: 'completed', result: choice }), { behavior: 'cancelled' });
  };
  /* An MCP server's request for input (the program's elicitation request) of `c`'s program, put to the user as an
     mcp_form card where a page draws one; else, or for a link not let open, cancelled with the line Claude Code's panel
     shows then, once for each server until a turn ends. */
  const elicitation = (c) => (req, { requestId, signal }) => {
    const ev = dialogs.mcpFormOf(req, requestId);
    if (ev && !ev.unsafe && userDialogs.includes('mcp_form')) {
      return openDialog(c, ev, signal, (choice, content) => (choice === 'decline' ? { action: 'decline' }
        : ev.link ? { action: 'accept' } : { action: 'accept', content: dialogs.formContentOf(content) || {} }), { action: 'cancel' });
    }
    const s = stateOf(c);
    const server = ev ? ev.serverName : '';
    const now = String(s.turns);
    if (s.mcpWarned.get(server) !== now) {
      s.mcpWarned.set(server, now);
      const text = ev && ev.unsafe ? MCP_UNSAFE(server) : MCP_UNSHOWN(server);
      emitOf(c)({ type: 'notice', level: 'warning', text, line: { type: 'other', kind: 'localCommand', id: `mcp-form:${requestId}`, title: text, text, status: 'done', level: 'warning', at: Date.now() } });
    }
    return { action: 'cancel' };
  };

  /* Tells `c`'s program, once it runs, whether a page shows the messages it holds from other sessions
     (set_peer_delivery shows_held_messages), so that it gives their text for a card; a program that does not take it
     goes on as before. */
  const tellShows = (c) => {
    const s = stateOf(c);
    const proto = s.proto;
    if (!proto || proto.closed || s.toldShows === showsHeld) return;
    s.toldShows = showsHeld;
    proto.request('set_peer_delivery', { shows_held_messages: showsHeld, ...(showsHeld ? {} : { session: null }) }, { timeout: dialogs.ASK_MS })
      .then((r) => noteAlways(c, r), () => { if (s.proto === proto) s.toldShows = false; });
  };
  /* The program says what "always deliver" is on for this session (its answers' always_deliver.session): an
     alwaysDeliver event when that changes, { scope, paused }, or { scope: '' } once it is off. */
  const noteAlways = (c, r) => {
    const s = stateOf(c);
    const a = r && r.always_deliver && typeof r.always_deliver === 'object' ? r.always_deliver : null;
    if (!a || !('session' in a)) return;
    const next = a.session && typeof a.session === 'object' ? { scope: String(a.session.scope || ''), paused: a.session.paused === true } : null;
    const was = s.always;
    s.always = next;
    if ((was && was.scope) !== (next && next.scope) || (was && was.paused) !== (next && next.paused)) emitOf(c)({ type: 'alwaysDeliver', ...(next || { scope: '' }) });
  };
  /* A peer_message_hold of `c`'s program: the holds it keeps, the cards open for the user, and while one is open, the
     conversation waits for the user to review it. */
  const noteHold = (c, msg) => {
    const s = stateOf(c);
    if (typeof msg.hold_id !== 'string' || !msg.hold_id) return;
    if (msg.state === 'held') s.held.set(msg.hold_id, { cause: msg.cause, always_scope: msg.always_scope, session_class: msg.session_class });
    else s.held.delete(msg.hold_id);
    const card = heldMessageOf(msg, Date.now());
    if (card && card.canDeliver) s.cards.set(msg.hold_id, card); else s.cards.delete(msg.hold_id);
    if (typeof c.waitsOn === 'function') c.waitsOn('held', s.cards.size ? 'heldMessage' : '');
  };

  return {
    /* The fields createConversation() takes for conversation `conv()`. */
    wire: (conv) => ({
      onMessage: (msg) => feed(conv(), msg),
      /* The hooks that tell the files a Bash call changed (command-changes.js). */
      hooks: () => [stateOf(conv()).commands.hooks],
      onProtocol: (proto) => {
        const c = conv();
        const s = stateOf(c);
        /* The calls the program before left waiting are compared with the files as they are now. */
        if (s.proto && s.proto !== proto && s.commands.pending()) s.commands.settle().catch(() => {});
        s.proto = proto; s.effective = null;
        s.runs += 1;
        /* A new program holds none of the last one's messages, and is told again that a page shows them. */
        s.held.clear(); s.cards.clear(); s.toldShows = false; s.always = undefined;
        if (typeof c.waitsOn === 'function') c.waitsOn('held', '');
        /* Whether a variable turns prompt caching off for this program: the warning over the message box, worded here,
           as the program tells only a process with the panel's entry point. */
        const was = s.cachingOff;
        s.cachingOff = cachingOffNow(c);
        if (s.cachingOff ? !was || was.tag !== s.cachingOff.tag || was.text !== s.cachingOff.text : !!was) emitOf(c)({ type: 'promptCachingOff', ...(s.cachingOff || { tag: '', text: '' }) });
        proto.handle('request_user_dialog', userDialog(c));
        proto.handle('elicitation', elicitation(c));
      },
      /* The program is told the dialog kinds of its own a page draws; once it has the initialize request, that a page
         shows the messages it holds. */
      initialize: () => {
        const c = conv();
        if (showsHeld) setImmediate(() => tellShows(c));
        const kinds = userDialogs.filter((k) => dialogs.PROGRAM_DIALOG_KINDS.includes(k));
        return kinds.length ? { supportedDialogKinds: kinds } : {};
      },
    }),
    /* A program's environment, with the file checkpoints on whatever it says, as Claude Code's panel starts its
       programs: a rewind of the code reads them. */
    envOf: (e) => (e && typeof e === 'object' ? { ...e, [CHECKPOINTS_VAR]: 'true' } : e),
    /* A channel a conversation starts its program through, with the file checkpoints on in its environment when that
       names them: the channel's variables go over the environment above, and Claude Code's panel sets the switch over
       the user's environment variables. A channel that does not name them is the same channel. */
    channelOf: (ch) => (ch && ch.env && typeof ch.env === 'object' && CHECKPOINTS_VAR in ch.env && ch.env[CHECKPOINTS_VAR] !== 'true'
      ? { ...ch, env: { ...ch.env, [CHECKPOINTS_VAR]: 'true' } } : ch),
    /* Adds the calls and fields above to `c`; `transcript()` is its transcript file, '' while it has none. */
    attach(c, { transcript = () => '' } = {}) {
      const s = stateOf(c);
      s.transcript = transcript;
      c.sessionChanges = () => { const sum = s.changes.summary(); return sum ? { count: sum.files.length, added: sum.added, removed: sum.removed, at: sum.at } : null; };
      c.readSessionChanges = () => s.changes.count();
      c.sessionChangeText = (file) => s.changes.text(String(file || ''));
      c.promptCache = () => s.cache.record();
      c.statusInfo = async () => {
        try {
          const [st, servers, set] = await Promise.all([ask(c, 'get_status'), ask(c, 'mcp_status').catch(() => null), ask(c, 'get_settings').catch(() => null)]);
          return { ...dialogs.statusOf(st), mcpServers: dialogs.mcpOf(mcp.withoutOwn(servers, OWN_SERVERS)), settingsErrors: dialogs.settingsErrorsOf(set) };
        } catch (e) { return errorOf(e); }
      };
      c.exportConversation = async () => {
        try {
          const r = await ask(c, 'export_conversation');
          if (!r || typeof r.text !== 'string') return errorOf();
          return { text: r.text, filename: typeof r.default_filename === 'string' ? r.default_filename : '' };
        } catch (e) { return unknownRequest(e) ? { unavailable: true } : errorOf(e); }
      };
      c.mcpStatus = async () => {
        if (!s.proto || s.proto.closed) return { mcpServers: [] };
        try { return { mcpServers: dialogs.mcpOf(mcp.withoutOwn(await s.proto.request('mcp_status', {}, { timeout: dialogs.ASK_MS }), OWN_SERVERS)) }; } catch (e) { return errorOf(e); }
      };
      c.sandboxInfo = async () => { try { return dialogs.sandboxDialogOf(await ask(c, 'get_sandbox_dialog')) || errorOf(); } catch (e) { return errorOf(e); } };
      c.skillsInfo = async (o) => {
        if (o && typeof o === 'object' && o.start === false && (!s.proto || s.proto.closed)) return { skills: [] };
        /* A program that does not know the request has no skills to list: the dialog lists the commands alone, with no
           error line, as Claude Code's panel draws it then. */
        try { return { skills: dialogs.skillsOf(await ask(c, 'get_skills_dialog')) }; } catch (e) { return unknownRequest(e) ? { skills: [] } : errorOf(e); }
      };
      c.setSandboxSetting = (edit) => queued(c, async () => {
        const e = dialogs.sandboxEditOf(edit);
        if (!e) throw ops.refused('Not a sandbox settings edit.', 'invalid');
        const before = await ask(c, 'get_sandbox_dialog');
        const why = dialogs.sandboxRefusal(before || {}, e);
        if (why) throw ops.refused(why, 'locked');
        const sources = before && typeof before.setting_sources === 'string' ? before.setting_sources : undefined;
        if (sources !== undefined && !dialogs.SOURCES.test(sources)) throw ops.refused("Claude Code reported setting sources this extension doesn't know, so the change wasn't saved.");
        const done = await dialogs.runEdit({ launch: await launcher(c.channel(), c.cwd), run, cwd: c.cwd, rootArgs: sources !== undefined ? [`--setting-sources=${sources}`] : [],
          subcommand: 'edit-sandbox-settings', input: e, what: 'the sandbox setting' });
        const read = await dialogs.readUntil(() => ask(c, 'get_sandbox_dialog'), (d) => dialogs.sandboxShows(d, e));
        return dialogs.settled(dialogs.sandboxDialogOf(read.value), { shown: read.shown, unconfirmed: done.unconfirmed }, 'value');
      });
      c.setSkillState = (name, state) => queued(c, async () => {
        const n = typeof name === 'string' ? name : '';
        if (!n || n.length > 500 || !dialogs.SKILL_STATES.includes(state)) throw ops.refused('Not a skill state edit.', 'invalid');
        const before = await ask(c, 'get_skills_dialog');
        const row = (before && Array.isArray(before.skills) ? before.skills : []).find((x) => x && x.name === n);
        if (!row) throw ops.refused(`This session has no skill named ${n}.`, 'invalid');
        const lock = dialogs.skillLockOf(row);
        if (lock) throw ops.refused(lock, 'locked');
        const handles = dialogs.skillHandlesOf(row.handles);
        if (handles === null) throw ops.refused('Not a skill state edit.', 'invalid');
        const done = await dialogs.runEdit({ launch: await launcher(c.channel(), c.cwd), run, cwd: c.cwd, subcommand: 'edit-skill-overrides',
          input: { name: n, state, ...(handles ? { handles } : {}) }, what: 'the skill state' });
        const read = await dialogs.readUntil(() => ask(c, 'get_skills_dialog'), (d) => !!d && Array.isArray(d.skills) && d.skills.some((x) => x && x.name === n && x.state === state));
        return dialogs.settled({ skills: dialogs.skillsOf(read.value) }, { shown: read.shown, unconfirmed: done.unconfirmed }, 'state');
      });
      c.programRun = () => s.runs;
      c.promptCachingOff = () => (s.cachingOff ? { ...s.cachingOff } : null);
      c.signInExpiresAt = () => s.expiresAt;
      c.restartProgram = async () => {
        /* A program still starting for the message just sent starts first, so that the message is written and is its
           turn's own, and that turn is stopped below as one that runs. */
        if (typeof c.running === 'function' && c.running()) await c.start();
        /* Work left running in the background ends with the program: Agent Tower refuses rather than lose it, where
           Claude Code's panel restarts anyway. With a turn running as well, that is the reason given. */
        if (typeof c.workInBackground === 'function' ? c.workInBackground() : c.status === 'idle' && typeof c.hasWork === 'function' && c.hasWork()) {
          throw ops.refused('Claude Code still runs work in the background in this conversation. Restart it once that has ended, or stop it first.', 'busy');
        }
        /* A turn that runs is stopped as Stop stops it, and ends as Stop ends one, as the panel interrupts it before
           it closes the program. */
        const restart = async () => {
          if (c.status !== 'idle' && typeof c.abort === 'function') c.abort();
          if (typeof c.running === 'function' && c.running()) { c.stop('a page asked to restart it'); await c.stopped(); }
          await c.start();
        };
        /* The messages the program has not taken up are taken back from it first and given to the new program, where
           Claude Code's panel shows them as sent and no program answers them; one the program cannot give back would
           be left so, and the restart is refused for it. */
        if (typeof c.restartCarrying !== 'function') await restart();
        else if (!(await c.restartCarrying(restart))) throw ops.refused('Claude Code has not taken up the messages you sent yet. Restart it once it has.', 'busy');
        return true;
      };
      /* Which model auto mode is checked against, as in Claude Code's panel: the one the conversation runs on or was
         given (getModel()), else the one its settings name or Default (modelSelection()). A model from modelSelection()
         counts as provisional until a model is chosen for the conversation or the program says which it runs. */
      c.autoMode = () => {
        const info = typeof c.programInfo === 'function' ? c.programInfo() : null;
        if (!info) return null;
        const bare = (m) => String(m || '').replace(/^claude\//, '');
        const ran = bare(typeof c.getModel === 'function' ? c.getModel() : '');
        const model = ran || bare(typeof c.modelSelection === 'function' ? c.modelSelection() : '');
        return dialogs.autoModeOf(info, { effective: s.effective, model, provisional: !ran, answered: s.later || autoAnswered(),
          switchAnswered: typeof c.bypassSwitchAnswered === 'function' && c.bypassSwitchAnswered(), mode: typeof c.permissionMode === 'function' ? c.permissionMode() : '' });
      };
      c.answerAutoDefault = async (choice) => {
        if (choice === 'later') { s.later = true; return true; }
        if (choice !== 'accept' && choice !== 'decline') return false;
        if (choice === 'accept') {
          await c.setOption('mode', 'auto');
          try { dialogs.writeDefaultMode(homeOf(c), 'auto'); } catch (e) { log(`auto mode could not be written as the default: ${e.message}`); }
        }
        keepAutoAnswer(choice);
        return true;
      };
      c.respondDialog = (requestId, choice, content) => {
        const d = s.dialogs.get(String(requestId || ''));
        /* A card that can be closed (closable) is closed with no choice; an MCP form's Open in browser is the page's
           to do, which then answers accept. */
        if (!d || (choice === '' || choice === null || choice === undefined ? !d.closable : !d.choices.includes(choice) || choice === 'open')) return false;
        d.done(choice || '', content);
        return true;
      };
      /* Asks the organization's admin for more usage, when the user takes the usage banner's offer. The request goes
         out in the form Claude Code's panel uses (program-notes.js adminAskRequest()) and gets no reply; the
         program's next rate_limit_event reports where it stands. */
      c.requestAdminLimitIncrease = () => {
        if (!s.proto || s.proto.closed || !s.proto.send(notes.adminAskRequest(`req_admin_${Date.now().toString(36)}_${++adminAsks}`))) {
          throw Object.assign(new Error('Claude Code is not running.'), { code: 'closed' });
        }
        return true;
      };
      /* Turns MCP server `name` of the program on or off (mcp_toggle), or connects it again (mcp_reconnect), as Claude
         Code's MCP servers dialog does, starting the program first as the dialog does; Promise of mcpStatus()'s answer
         after it. Rejects for a name the program does not list, or with what the program said. */
      const mcpCall = async (name, subtype, fields) => {
        const n = typeof name === 'string' ? name : '';
        const listed = dialogs.mcpOf(mcp.withoutOwn(await ask(c, 'mcp_status'), OWN_SERVERS));
        if (!listed.some((x) => x.name === n)) throw new Error(`This session has no MCP server named ${n || '(none)'}.`);
        await ask(c, subtype, { serverName: n, ...fields });
        return c.mcpStatus();
      };
      c.mcpToggle = (name, enabled) => (typeof enabled === 'boolean' ? mcpCall(name, 'mcp_toggle', { enabled }) : Promise.reject(new Error('enabled is true or false.')));
      c.mcpReconnect = (name) => mcpCall(name, 'mcp_reconnect', {});
      /* The MCP servers dialog's list, its sign-in and Remove, as Claude Code's panel does them: each starts the program
         first, as the panel's dialog does. */
      c.mcpServers = async () => {
        try {
          const r = await ask(c, 'mcp_status');
          return { mcpServers: mcp.serversOf(r, { own: OWN_SERVERS }), connectorsPending: !!(r && r.connectorsPending === true) };
        } catch (e) { return errorOf(e); }
      };
      const signInConfig = async (name) => {
        const n = typeof name === 'string' ? name : '';
        const cfg = mcp.configOf(await ask(c, 'mcp_status'), n);
        if (!n || !cfg) throw new Error(`Server "${n}" not found`);
        return { n, cfg };
      };
      c.mcpAuthenticate = async (name) => {
        const { n, cfg } = await signInConfig(name);
        if (cfg.type === 'claudeai-proxy') return { authUrl: mcp.CONNECTORS_URL, requiresUserAction: true };
        if (!mcp.SIGNS_IN.includes(cfg.type)) throw new Error(`Server type "${cfg.type}" does not support authentication`);
        const r = await ask(c, 'mcp_authenticate', { serverName: n });
        if (r && r.error) throw new Error(String(r.error));
        return { authUrl: r && typeof r.authUrl === 'string' ? r.authUrl : '', requiresUserAction: !!(r && r.requiresUserAction === true) };
      };
      c.mcpClearAuth = async (name) => {
        const { n, cfg } = await signInConfig(name);
        if (cfg.type === 'claudeai-proxy') throw new Error('Cannot clear authentication for claudeai-proxy servers (uses session cookies)');
        if (!mcp.SIGNS_IN.includes(cfg.type)) throw new Error(`Server type "${cfg.type}" does not support authentication`);
        const r = await ask(c, 'mcp_clear_auth', { serverName: n });
        if (r && r.error) throw new Error(String(r.error));
        return true;
      };
      /* The address the browser was sent back to after signing in, pasted where the program could not be reached on
         it; with none, whether the last sign-in failed ({ lastSignInFailed: true }), as the panel asks before it opens
         the sign-in page again. */
      c.mcpSubmitCallback = async (name, callbackUrl) => {
        const n = typeof name === 'string' ? name : '';
        const u = typeof callbackUrl === 'string' ? callbackUrl.trim().slice(0, 8000) : '';
        try {
          const r = await ask(c, 'mcp_oauth_callback_url', { serverName: n, callbackUrl: u });
          if (r && r.error) throw new Error(String(r.error));
        } catch (e) {
          if (u || !e || e.code !== 'mcp_sign_in_failed') throw e;
          return { lastSignInFailed: true };
        }
        return {};
      };
      /* Removes server `name` from Claude Code's settings for `scope` with `claude mcp remove`, in the conversation's
         folder and channel; the program that runs keeps it until it starts again. */
      c.mcpRemove = async (name, scope) => {
        const args = mcp.removeArgs(name, scope);
        if (!args) throw ops.refused('Not a server Claude Code removes here.', 'invalid');
        const l = (await launcher(c.channel(), c.cwd))(args);
        if (!l) throw ops.refused('Claude Code was not found. Set the program of the channel in the settings.', 'unavailable');
        const out = await run(l.command, l.args, { cwd: c.cwd || undefined, env: l.env, timeout: REMOVE_MS });
        if (out.code === 0) return { name, scope };
        const said = String(out.stderr || '').trim().replace(/^Error:\s*/, '').split('\n')[0].slice(0, MCP_SAID_MAX);
        throw ops.refused(said || (out.timedOut ? `Claude Code timed out after ${REMOVE_MS / 1000}s` : `Claude Code exited with code ${out.code}`), 'failed');
      };
      /* The messages from other sessions the program holds for the user's review now, as their heldMessage events
         (mapper.js heldMessageOf()), oldest first: what a page opened later draws. */
      c.heldMessages = () => [...s.cards.values()];
      /* What "always deliver" the program says is on for this session: { scope, paused }, or null. */
      c.alwaysDeliver = () => (s.always ? { ...s.always } : null);
      /*
       * Answers held message `holdId` as Claude Code's panel does, with one of program-dialogs.js HELD_CHOICES. An
       * "always" answer is confirmed first: without `opts.confirmed` it resolves to { result: 'confirm', confirm,
       * holds }, the confirmations to show in order (heldConfirmations()) and the holds it would deliver; the page asks
       * again with `confirmed` those holds once the user accepted them all. Resolves to { result, line }: 'answered',
       * 'already-decided', 'more-held' (another message was held while the user chose), 'setting-saved' or
       * 'setting-not-saved' (always-on-computer, which also sets crossSessionInbound to accept in the user settings), and
       * the line Claude Code's panel shows then, which shows as a line of the conversation too ('' for none).
       */
      c.answerHeldMessage = async (holdId, choice, opts = {}) => {
        const id = typeof holdId === 'string' ? holdId : '';
        if (!dialogs.HELD_CHOICES.includes(choice)) throw new Error(`Not an answer to a held message: ${choice}`);
        const done = (result) => {
          const line = dialogs.HELD_RESULTS[result] || '';
          if (line) emitOf(c)({ type: 'other', kind: 'localCommand', id: `held-answer:${id}:${Date.now()}`, title: line, text: line, status: 'done', at: Date.now() });
          return { result, line };
        };
        if (!s.toldShows || !s.proto || s.proto.closed || !s.held.has(id)) return done('already-decided');
        let always = null;
        if (choice === 'always-in-session' || choice === 'always-on-computer') {
          const h = s.held.get(id);
          if (h.always_scope === undefined || h.session_class === undefined) return done('already-decided');
          always = choice === 'always-on-computer' ? { choice } : { choice, scope: h.always_scope, sessionClass: h.session_class };
          const holds = dialogs.alwaysTargets(s.held, always);
          const confirmed = opts && Array.isArray(opts.confirmed) ? opts.confirmed : null;
          if (!confirmed) return { result: 'confirm', confirm: dialogs.heldConfirmations(always, holds.length), holds };
          if (holds.some((x) => !confirmed.includes(x))) return done('more-held');
        }
        let r;
        try {
          r = await s.proto.request('decide_held_peer_message', { hold_id: id, decision: choice === 'drop' ? 'drop' : 'deliver',
            ...(always && always.choice === 'always-in-session' ? { always: { scope: always.scope, made_in: always.sessionClass } } : {}) }, { timeout: dialogs.ASK_MS });
        } catch (_) { return done('already-decided'); }
        noteAlways(c, r);
        const outcome = r && typeof r.outcome === 'string' ? r.outcome : '';
        if (outcome === 'denied') return done('answered');
        if (outcome !== 'delivered' && outcome !== 'waiting' && outcome !== 'dropped') return done('already-decided');
        if (choice !== 'always-on-computer') return done('answered');
        try { dialogs.writeInboundAccept(homeOf(c)); return done('setting-saved'); } catch (e) { log(`"crossSessionInbound" could not be saved to the user settings file: ${e.message}`); return done('setting-not-saved'); }
      };
      /* Turns "always deliver" off for this session, as the panel's Turn off does (set_peer_delivery session null). */
      c.stopAlwaysDeliver = async () => {
        if (!s.proto || s.proto.closed) throw new Error('Claude Code is not running.');
        noteAlways(c, await s.proto.request('set_peer_delivery', { session: null }, { timeout: dialogs.ASK_MS }));
        return true;
      };
      cfg.attach(c, { ask: (subtype) => ask(c, subtype), queued: (fn) => queued(c, fn), launch: () => launcher(c.channel(), c.cwd), run, configHome: () => homeOf(c), log });
      chrome.attach(c, { ask: (subtype, fields) => ask(c, subtype, fields), proto: () => s.proto, launch: () => launcher(c.channel(), c.cwd) });
      /* `ready` is c.start(), which settles once the program has answered initialize, where the report's mode is said;
         asker() settles as soon as the control channel is there. */
      feedback.attach(c, { ask: (subtype, fields) => asker(c).then((p) => p.request(subtype, fields, { timeout: FEEDBACK_MS })),
        ready: () => c.start(), configHome: () => homeOf(c) });
      c.remoteFields = [...new Set([...(Array.isArray(c.remoteFields) ? c.remoteFields : []), ...FIELDS])];
      c.remoteCalls = [...new Set([...(Array.isArray(c.remoteCalls) ? c.remoteCalls : []), ...CALLS])];
      /* A conversation opened again knows what its transcript says before a call of its own. */
      const t = setTimeout(() => { s.cache.fromTranscript(transcript()); s.changes.schedule(); }, 0);
      if (t.unref) t.unref();
      return c;
    },
    /* The engine's own calls, and their names for its remoteCalls. */
    engineCalls: {
      listPlugins: (o) => listOf(o || {}),
      installPlugin: (o) => pluginWrite(o, (launch, cwd, x) => ops.installPlugin({ launch, run, cwd, id: x.id, scope: x.scope === undefined ? 'user' : x.scope })),
      uninstallPlugin: (o) => pluginWrite(o, (launch, cwd, x) => ops.uninstallPlugin({ launch, run, cwd, id: x.id, scope: x.scope, keepData: x.keepData === true })),
      setPluginEnabled: (o) => pluginWrite(o, (launch, cwd, x) => ops.setPluginEnabled({ launch, run, cwd, id: x.id, enabled: x.enabled, scope: x.scope })),
      addMarketplace: (o) => pluginWrite(o, (launch, cwd, x) => ops.addMarketplace({ launch, run, cwd, source: x.source, fromLink: x.fromLink === true })),
      removeMarketplace: (o) => pluginWrite(o, (launch, cwd, x) => ops.removeMarketplace({ launch, run, cwd, name: x.name })),
      refreshMarketplace: (o) => pluginWrite(o, (launch, cwd, x) => ops.refreshMarketplace({ launch, run, cwd, name: x.name })),
      /* An update resolves to listPlugins()'s answer after it with `update`, what the program said of it
         (plugin-ops.js updatePlugin: needsRestart, updateOutcome, skippedBecause, refreshFailed, tagListingFailed). */
      updatePlugin: async (o) => {
        let update = null;
        const list = await pluginWrite(o, async (launch, cwd, x) => { update = await ops.updatePlugin({ launch, run, cwd, id: x.id, scope: x.scope }); });
        return { ...list, update };
      },
      /* A plugin's options and their values, and saving them: { saved, needsRestart }; a value the program refuses
         rejects with `refused` { option, message }. Neither tells the programs that run: a program takes the options
         once restarted. */
      pluginOptions: async (o) => {
        const x = o && typeof o === 'object' ? o : {};
        const cwd = typeof x.cwd === 'string' && x.cwd ? x.cwd : process.cwd();
        return ops.pluginOptions({ launch: await launcher(typeof x.channel === 'string' ? x.channel : '', cwd), run, cwd, id: x.id });
      },
      savePluginOptions: async (o) => {
        const x = o && typeof o === 'object' ? o : {};
        const cwd = typeof x.cwd === 'string' && x.cwd ? x.cwd : process.cwd();
        return ops.savePluginOptions({ launch: await launcher(typeof x.channel === 'string' ? x.channel : '', cwd), run, cwd, id: x.id, values: x.values });
      },
      reloadPlugins: () => reloadAll(),
      signInStatus,
      setUserDialogs: async (kinds) => {
        userDialogs = [...new Set((Array.isArray(kinds) ? kinds : []).filter((k) => dialogs.DIALOG_KINDS.includes(k)))];
        return userDialogs.slice();
      },
      /* Whether the pages show the messages programs hold from other sessions (their cards and answers); the programs
         that run are told at once, and those started later as they start. Resolves to the value kept. */
      showHeldMessages: async (on) => {
        showsHeld = on === true;
        for (const c of conversations()) { const s = states.get(c); if (s && s.proto && !s.proto.closed) tellShows(c); }
        return showsHeld;
      },
      /* What a window's editor did to files ({ saved, created, removed } absolute paths, `at` when, in ms): a command
         running then is not taken to have changed them (command-changes.js createEditorRecord). */
      noteEditorFiles: async (o) => {
        const x = o && typeof o === 'object' ? o : {};
        const at = Number.isFinite(x.at) ? x.at : Date.now();
        const paths = (v) => (Array.isArray(v) ? v.filter((p) => typeof p === 'string' && path.isAbsolute(p)).slice(0, 1000) : []);
        editorRecord.noteWritten(paths(x.saved), at, '');
        editorRecord.noteMoved(paths(x.removed), paths(x.created), at);
        return true;
      },
    },
    /* Lets go of conversation `c`: the folders its commands' snapshots used are removed. */
    forget(c) { const s = states.get(c); if (s && s.commands) s.commands.dispose(); },
    callNames: ENGINE_CALLS.slice(),
  };
}

module.exports = { createExtras, blockedReason, CHECKPOINTS_VAR, FIELDS, CALLS, ENGINE_CALLS };
