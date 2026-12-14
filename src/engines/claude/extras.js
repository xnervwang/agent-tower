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
 *   mcpStatus()               Promise of { mcpServers } as statusInfo() gives them, from the program's mcp_status
 *                             alone, and { mcpServers: [] } while no program runs: it does not start one
 *   sandboxInfo()             Promise of the sandbox's settings and what may be changed in them (get_sandbox_dialog,
 *                             program-dialogs.js sandboxDialogOf), or { error }
 *   skillsInfo()              Promise of { skills } (get_skills_dialog), or { error }
 *   setSandboxSetting(edit)   Promise of sandboxInfo()'s answer once the sandbox dialog shows `edit`, one of { mode },
 *                             { allowUnsandboxedCommands }, { excludeCommand } (program-dialogs.js); with `pending`,
 *                             `unconfirmed` and the panel's `notice` when it does not show it yet; rejects with the
 *                             panel's or the program's words when the edit is not offered or not saved
 *   setSkillState(name, state)  the same for a skill's state (on, name-only, user-invocable-only, off): Promise of
 *                             skillsInfo()'s answer
 *   restartProgram()          ends the conversation's program and starts it again, as the panel's Restart Claude does,
 *                             for a program that could not load its plugins again; refused while a turn runs
 *   autoMode()                { nudge, noticeSeen, fromDefaultFallback, bypassOffer, available } from the answer to
 *                             initialize, or null before it
 *   answerAutoDefault(choice) the user's answer to the offer to make auto mode the default: 'accept' switches the
 *                             conversation to auto mode and writes it as permissions.defaultMode of the user settings,
 *                             as Claude Code's panel keeps it; 'accept' and 'decline' are kept in the engine's storage
 *                             folder, so the offer is not made again; 'later' drops it for this conversation
 *   respondDialog(requestId, choice)   answers a `dialog` event with one of its choices' ids; false when it is no
 *                             longer open
 *   hooksInfo(), editHook(edit), permissionRulesInfo(), addPermissionRules(rules, behavior, destination),
 *   removePermissionRule(rule, behavior, source), memoryInfo(), setMemorySetting(setting, enabled), readMemoryFile(row),
 *   writeMemoryFile(row, content, version), deleteMemoryFile(row, version), memoryFileToOpen(row), memoryFolderToOpen(row)
 *                             what fills and changes the panel's Hooks, Permission rules and Memory dialogs
 *                             (config-dialogs.js)
 *
 * and these events: `sessionChanges` { files, added, removed } whenever the summary changes; `promptCache` with the
 * record's fields whenever a model call changes it; `dialog` { requestId, kind, title, paragraphs, helpUrl, choices }
 * and `dialogSettled` { requestId, choice }; `autoModeBlock` { toolId, reason } when auto mode's classifier refused a
 * call, as the call's result says. The fields go to a window through the conversation host as remoteFields, the calls
 * as remoteCalls (src/engines/contract.js).
 *
 * The engine adds listPlugins({ cwd, channel, available, dataSizeOf }) (program-dialogs.js), whose row of Agent
 * Tower's own work plan plugin says `workPlan: true`; installPlugin({ id, scope, cwd, channel }),
 * uninstallPlugin({ id, scope, keepData, cwd, channel }) and setPluginEnabled({ id, enabled, scope, cwd, channel })
 * (plugin-ops.js), and addMarketplace({ source, fromLink, cwd, channel }), removeMarketplace({ name, cwd, channel }) and
 * refreshMarketplace({ name, cwd, channel }) for the Marketplaces tab, each resolving to listPlugins()'s answer after it with `reload` { told, failed }: the programs that
 * run were told to load their plugins again, as the panel tells them after each change (reload: false leaves them);
 * reloadPlugins(), which tells them only; and setUserDialogs(kinds): the dialog
 * kinds a page draws, which the programs started after it are told in initialize (supportedDialogKinds), so that a
 * program never waits on a dialog no page shows. Every program starts with CLAUDE_CODE_ENABLE_SDK_FILE_CHECKPOINTING
 * unless its environment sets it, as Claude Code's panel starts it, so that the program keeps the file checkpoints the
 * session changes are counted from.
 */
const fs = require('fs');
const path = require('path');
const { writeAtomic } = require('../../files');
const { launchOf, pick } = require('../channels');
const { cleanEnv } = require('./launch');
const { createSessionChanges } = require('./session-changes');
const { createPromptCache } = require('./prompt-cache');
const dialogs = require('./program-dialogs');
const ops = require('./plugin-ops');
const cfg = require('./config-dialogs');

const CHECKPOINTS_VAR = 'CLAUDE_CODE_ENABLE_SDK_FILE_CHECKPOINTING';
const AUTO_FILE = 'claude-auto-mode.json';
const ANSWER_READ_MS = 30000;
/* How a call's result begins when auto mode's classifier refused it, and what follows its reason. */
const BLOCKED_HEAD = 'Permission for this action was denied by the Claude Code auto mode classifier. Reason: ';
const BLOCKED_TAIL = ' If you have other tasks that don\'t depend on this action, continue working on those. ';
const FIELDS = Object.freeze(['sessionChanges', 'promptCache', 'autoMode']);
const CALLS = Object.freeze(['readSessionChanges', 'sessionChangeText', 'statusInfo', 'mcpStatus', 'sandboxInfo', 'skillsInfo', 'answerAutoDefault', 'respondDialog',
  'setSandboxSetting', 'setSkillState', 'restartProgram', ...cfg.CALLS]);
const ENGINE_CALLS = Object.freeze(['listPlugins', 'installPlugin', 'uninstallPlugin', 'setPluginEnabled', 'addMarketplace', 'removeMarketplace',
  'refreshMarketplace', 'reloadPlugins', 'setUserDialogs']);

/* The reason auto mode's classifier gave in a refused call's result `text`, or null when the result is not one. */
function blockedReason(text) {
  const t = String(text || '');
  if (!t.startsWith(BLOCKED_HEAD)) return null;
  const end = t.indexOf(BLOCKED_TAIL, BLOCKED_HEAD.length);
  return (end >= 0 ? t.slice(BLOCKED_HEAD.length, end) : t.slice(BLOCKED_HEAD.length)).trim().replace(/([.!?…])\.$/, '$1');
}
const resultText = (c) => (typeof c === 'string' ? c : Array.isArray(c) ? c.map((p) => (p && p.type === 'text' ? String(p.text || '') : '')).join('\n') : '');
const errorOf = (e) => ({ error: String((e && e.message) || e || 'Claude Code did not answer.') });

/*
 * deps:
 *   log(line)
 *   storageDir         the engine's storage folder
 *   homeOf(c)          the Claude Code folder of conversation `c`'s channel
 *   channels()         the engine's channels
 *   env                the extension's environment
 *   program()          Promise of the program a channel that names none starts
 *   conversations()    the conversations open in the engine, whose programs a plugin change is told to
 *   run                runs a command line (plugin-ops.js runCommand, the default), for the plugins' and the dialogs' writes
 */
function createExtras({ log = () => {}, storageDir = '', homeOf = () => '', channels = () => [], env = process.env, program = async () => '', conversations = () => [], run = ops.runCommand, trusted = () => true } = {}) {
  const states = new WeakMap();
  /* The dialog kinds the pages draw. */
  let userDialogs = [];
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
    s = { proto: null, effective: null, dialogs: new Map(), later: false, transcript: () => '' };
    s.changes = createSessionChanges({
      sessionId: () => c.id, transcript: () => s.transcript(), configDir: () => homeOf(c), cwd: () => c.cwd,
      onChange: (sum) => emit({ type: 'sessionChanges', files: sum.files, added: sum.added, removed: sum.removed }),
    });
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
    s.cache.note(msg, Date.now());
    s.changes.note(msg);
    if (msg && msg.type === 'result') s.changes.schedule();
    if (msg && msg.type === 'system' && msg.subtype === 'init' && !s.effective && s.proto && !s.proto.closed) {
      s.proto.request('get_settings', {}, { timeout: 5000 }).then((r) => { s.effective = r && r.effective && typeof r.effective === 'object' ? r.effective : null; }, () => {});
    }
    if (msg && msg.type === 'user' && !msg.isReplay && msg.message && Array.isArray(msg.message.content)) {
      for (const b of msg.message.content) {
        if (!b || b.type !== 'tool_result' || b.is_error !== true) continue;
        const reason = blockedReason(resultText(b.content));
        if (reason !== null) emitOf(c)({ type: 'autoModeBlock', toolId: String(b.tool_use_id || ''), reason, at: Date.parse(msg.timestamp || '') || Date.now() });
      }
    }
  };

  /* A request_user_dialog of `c`'s program. */
  const userDialog = (c) => (req, { requestId, signal }) => {
    if (!userDialogs.includes(req && req.dialog_kind)) return { behavior: 'cancelled' };
    const ev = dialogs.dialogOf(req, requestId);
    if (!ev) return { behavior: 'cancelled' };
    const s = stateOf(c);
    const emit = emitOf(c);
    return new Promise((resolve) => {
      const done = (choice) => {
        if (!s.dialogs.delete(requestId)) return;
        emit({ type: 'dialogSettled', requestId, choice });
        resolve(choice ? { behavior: 'completed', result: choice } : { behavior: 'cancelled' });
      };
      s.dialogs.set(requestId, { choices: ev.choices.map((x) => x.id), done });
      signal.addEventListener('abort', () => done(''));
      emit(ev);
    });
  };

  return {
    /* The fields createConversation() takes for conversation `conv()`. */
    wire: (conv) => ({
      onMessage: (msg) => feed(conv(), msg),
      onProtocol: (proto) => { const s = stateOf(conv()); s.proto = proto; s.effective = null; proto.handle('request_user_dialog', userDialog(conv())); },
      initialize: () => (userDialogs.length ? { supportedDialogKinds: userDialogs.slice() } : {}),
    }),
    /* A program's environment, with the file checkpoints on unless it says otherwise. */
    envOf: (e) => (e && typeof e === 'object' && !(CHECKPOINTS_VAR in e) ? { ...e, [CHECKPOINTS_VAR]: 'true' } : e),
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
          const [st, mcp, set] = await Promise.all([ask(c, 'get_status'), ask(c, 'mcp_status').catch(() => null), ask(c, 'get_settings').catch(() => null)]);
          return { ...dialogs.statusOf(st), mcpServers: dialogs.mcpOf(mcp), settingsErrors: dialogs.settingsErrorsOf(set) };
        } catch (e) { return errorOf(e); }
      };
      c.mcpStatus = async () => {
        if (!s.proto || s.proto.closed) return { mcpServers: [] };
        try { return { mcpServers: dialogs.mcpOf(await s.proto.request('mcp_status', {}, { timeout: dialogs.ASK_MS })) }; } catch (e) { return errorOf(e); }
      };
      c.sandboxInfo = async () => { try { return dialogs.sandboxDialogOf(await ask(c, 'get_sandbox_dialog')) || errorOf(); } catch (e) { return errorOf(e); } };
      c.skillsInfo = async () => { try { return { skills: dialogs.skillsOf(await ask(c, 'get_skills_dialog')) }; } catch (e) { return errorOf(e); } };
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
      c.restartProgram = async () => {
        if (c.status !== 'idle') throw ops.refused('Claude is working in this conversation. Restart it once the turn has ended.', 'busy');
        if (typeof c.running === 'function' && c.running()) { c.stop('a page asked to restart it'); await c.stopped(); }
        await c.start();
        return true;
      };
      c.autoMode = () => {
        const info = typeof c.programInfo === 'function' ? c.programInfo() : null;
        if (!info) return null;
        const model = String(typeof c.getModel === 'function' ? c.getModel() : '').replace(/^claude\//, '');
        return dialogs.autoModeOf(info, { effective: s.effective, model, answered: s.later || autoAnswered() });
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
      c.respondDialog = (requestId, choice) => {
        const d = s.dialogs.get(String(requestId || ''));
        if (!d || !d.choices.includes(choice)) return false;
        d.done(choice);
        return true;
      };
      cfg.attach(c, { ask: (subtype) => ask(c, subtype), queued: (fn) => queued(c, fn), launch: () => launcher(c.channel(), c.cwd), run, configHome: () => homeOf(c), log });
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
      reloadPlugins: () => reloadAll(),
      setUserDialogs: async (kinds) => {
        userDialogs = [...new Set((Array.isArray(kinds) ? kinds : []).filter((k) => dialogs.DIALOG_KINDS.includes(k)))];
        return userDialogs.slice();
      },
    },
    callNames: ENGINE_CALLS.slice(),
  };
}

module.exports = { createExtras, blockedReason, CHECKPOINTS_VAR, FIELDS, CALLS, ENGINE_CALLS };
