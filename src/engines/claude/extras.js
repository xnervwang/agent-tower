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
 *   sandboxInfo()             Promise of the sandbox's settings (get_sandbox_dialog), or { error }
 *   skillsInfo()              Promise of { skills } (get_skills_dialog), or { error }
 *   autoMode()                { nudge, noticeSeen, fromDefaultFallback, bypassOffer, available } from the answer to
 *                             initialize, or null before it
 *   answerAutoDefault(choice) the user's answer to the offer to make auto mode the default: 'accept' switches the
 *                             conversation to auto mode and writes it as permissions.defaultMode of the user settings,
 *                             as Claude Code's panel keeps it; 'accept' and 'decline' are kept in the engine's storage
 *                             folder, so the offer is not made again; 'later' drops it for this conversation
 *   respondDialog(requestId, choice)   answers a `dialog` event with one of its choices' ids; false when it is no
 *                             longer open
 *
 * and these events: `sessionChanges` { files, added, removed } whenever the summary changes; `promptCache` with the
 * record's fields whenever a model call changes it; `dialog` { requestId, kind, title, paragraphs, helpUrl, choices }
 * and `dialogSettled` { requestId, choice }; `autoModeBlock` { toolId, reason } when auto mode's classifier refused a
 * call, as the call's result says. The fields go to a window through the conversation host as remoteFields, the calls
 * as remoteCalls (src/engines/contract.js).
 *
 * The engine adds listPlugins({ cwd, channel, available }) (program-dialogs.js) and setUserDialogs(kinds): the dialog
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

const CHECKPOINTS_VAR = 'CLAUDE_CODE_ENABLE_SDK_FILE_CHECKPOINTING';
const AUTO_FILE = 'claude-auto-mode.json';
const ANSWER_READ_MS = 30000;
/* How a call's result begins when auto mode's classifier refused it, and what follows its reason. */
const BLOCKED_HEAD = 'Permission for this action was denied by the Claude Code auto mode classifier. Reason: ';
const BLOCKED_TAIL = ' If you have other tasks that don\'t depend on this action, continue working on those. ';
const FIELDS = Object.freeze(['sessionChanges', 'promptCache', 'autoMode']);
const CALLS = Object.freeze(['readSessionChanges', 'sessionChangeText', 'statusInfo', 'sandboxInfo', 'skillsInfo', 'answerAutoDefault', 'respondDialog']);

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
 */
function createExtras({ log = () => {}, storageDir = '', homeOf = () => '', channels = () => [], env = process.env, program = async () => '' } = {}) {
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
      c.sandboxInfo = async () => { try { return dialogs.sandboxOf(await ask(c, 'get_sandbox_dialog')) || errorOf(); } catch (e) { return errorOf(e); } };
      c.skillsInfo = async () => { try { return { skills: dialogs.skillsOf(await ask(c, 'get_skills_dialog')) }; } catch (e) { return errorOf(e); } };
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
      c.remoteFields = [...new Set([...(Array.isArray(c.remoteFields) ? c.remoteFields : []), ...FIELDS])];
      c.remoteCalls = [...new Set([...(Array.isArray(c.remoteCalls) ? c.remoteCalls : []), ...CALLS])];
      /* A conversation opened again knows what its transcript says before a call of its own. */
      const t = setTimeout(() => { s.cache.fromTranscript(transcript()); s.changes.schedule(); }, 0);
      if (t.unref) t.unref();
      return c;
    },
    /* The engine's own calls, and their names for its remoteCalls. */
    engineCalls: {
      listPlugins: async ({ cwd = '', channel = '', available = false } = {}) => {
        const ch = pick(channels(), channel);
        const own = ch.program ? '' : await program().catch(() => '');
        return dialogs.listPlugins({ cwd: cwd || process.cwd(), available: available === true, launch: (args) => launchOf(ch, { program: own, args, baseEnv: cleanEnv(env) }) });
      },
      setUserDialogs: async (kinds) => {
        userDialogs = [...new Set((Array.isArray(kinds) ? kinds : []).filter((k) => dialogs.DIALOG_KINDS.includes(k)))];
        return userDialogs.slice();
      },
    },
    callNames: ['listPlugins', 'setUserDialogs'],
  };
}

module.exports = { createExtras, blockedReason, CHECKPOINTS_VAR, FIELDS, CALLS };
