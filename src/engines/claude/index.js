// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The Claude Code engine (src/engines/contract.js): conversations driven through the claude program over its
 * stream-json input and output (conversation.js), listed and replayed from Claude Code's own transcripts
 * (sessions.js).
 *
 * The list holds at most LIST_MAX transcripts, the ones written most recently in any project folder; a transcript is
 * read again only when its size or modification time changed. A conversation the engine runs reports its own status
 * and times. Sessions no person started (`claude -p`, `claude --bg`, daemon sessions; sessions.js kindOf) are left
 * out. The program writes the conversations of a chat page the way it writes a `claude -p` run, so a conversation a
 * message was sent in from here is kept in a file of the engine's storage folder (sent-ids.js) and listed all the same.
 *
 * Each channel's program keeps its conversations in its own Claude Code folder: CLAUDE_CONFIG_DIR from the extension's
 * environment with the channel's on top, else ~/.claude. The list, the transcripts and the processes are looked for in
 * every such folder, and a conversation is opened on the first channel whose folder has it.
 *
 * Claude Code writes a conversation's transcript with its first message. A conversation started here that has none yet
 * is kept in the engine's storage folder (src/engines/unsent-ids.js), so that its tab, restored after a reload, is still
 * this engine's and starts as a new conversation under the same id, folder and channel.
 *
 * A conversation another process has open is not renamed, deleted or copied here; renaming one the engine runs goes
 * through its program. A copy (forkSession) is a new conversation with its own id that starts from the other one's
 * history, through the program's --fork-session; the original is not touched.
 *
 * The models a program offers come with its answer to initialize, so they are known once a conversation of that
 * channel has started; they are kept in the engine's storage folder for the next time. Before that the list has the
 * program's aliases (default, opus, sonnet, haiku), marked as not known.
 */
const fs = require('fs');
const path = require('path');
const { pick } = require('../channels');
const { EngineError } = require('../contract');
const { createConversation } = require('./conversation');
const { findProgram, SESSION_ID } = require('./launch');
const { PROVIDER } = require('./mapper');
const sessions = require('./sessions');
const { createUnsentIds } = require('../unsent-ids');
const { createProcesses } = require('./processes');
const { createSentIds } = require('./sent-ids');
const { createAccount } = require('./account');

const LIST_MAX = 200;
const MODELS_FILE = 'claude-models.json';
const ALIASES = Object.freeze([
  { value: 'default', displayName: 'Default', description: 'The model the program picks', supportsEffort: true },
  { value: 'opus', displayName: 'Opus', supportsEffort: true },
  { value: 'sonnet', displayName: 'Sonnet', supportsEffort: true },
  { value: 'haiku', displayName: 'Haiku', supportsEffort: false },
]);

function modelInfo(m, known) {
  const value = String(m.value);
  return {
    id: `${PROVIDER}/${value}`, invokeId: value, name: String(m.displayName || value), vendor: 'Anthropic', providerId: PROVIDER,
    contextWindow: Number(m.contextWindow) || 200000, maxOutputTokens: Number(m.maxOutputTokens) || 32000,
    supports: { tools: true, parallelTools: true, images: true, documents: true, temperature: false, promptCache: true,
      reasoning: m.supportsEffort ? 'effort' : m.supportsAdaptiveThinking ? 'always' : 'none' },
    known,
  };
}

function createEngine(ctx = {}) {
  const env = ctx.env || process.env;
  const log = (line) => { try { if (ctx.log) ctx.log(`Claude Code: ${line}`); } catch (_) { /* not logged */ } };
  const channels = () => (typeof ctx.channels === 'function' ? ctx.channels() : [{ name: 'Claude Code', program: '', args: [], env: {} }]);
  const open = new Map();
  const listeners = new Set();
  const summaries = new Map();
  const unsent = createUnsentIds({ dir: ctx.storageDir, log });
  const sent = createSentIds({ dir: ctx.storageDir, log });
  /* The claude processes this engine starts; a process an earlier window left finishing a turn is not "elsewhere": the
     conversation waits for it before it starts (processes.js). */
  const processes = ctx.processes || createProcesses({ dir: ctx.storageDir, log });
  let found = null;
  /* The engine's part of Account & usage (account.js). */
  const account = createAccount({ channels, env });
  if (typeof ctx.onDidChangeChannels === 'function') {
    try { ctx.onDidChangeChannels(() => account.changed()); } catch (_) { /* no change events */ }
  }

  /* The Claude Code folders the channels use, each listed once with the names of its channels. */
  const homes = () => {
    const out = [];
    for (const ch of channels()) {
      const e = { ...env, ...(ch.env || {}) };
      const dir = sessions.homeOf(e);
      const h = out.find((x) => x.dir === dir);
      if (h) h.channels.push(ch.name);
      else out.push({ dir, env: e, channels: [ch.name] });
    }
    return out;
  };
  /* The transcript of an id and the folder it is in, or null. */
  const located = (id, cwd) => {
    for (const h of homes()) {
      const file = sessions.transcriptOf(id, { cwd, env: h.env });
      if (file) return { file, home: h };
    }
    return null;
  };
  const fileOf = (id, cwd) => { const l = located(id, cwd); return l ? l.file : ''; };

  const changed = (info) => { for (const fn of [...listeners]) { try { fn(info); } catch (_) { /* its own */ } } };
  const ownPids = () => [...open.values()].map((c) => c.pid()).filter(Boolean);

  const modelsFile = ctx.storageDir ? path.join(ctx.storageDir, MODELS_FILE) : '';
  const readModels = () => { try { return JSON.parse(fs.readFileSync(modelsFile, 'utf8')); } catch (_) { return {}; } };
  const keepModels = (channelName, models) => {
    if (!modelsFile) return;
    try {
      const all = readModels();
      all[channelName] = models.filter((m) => m && typeof m.value === 'string');
      fs.mkdirSync(path.dirname(modelsFile), { recursive: true });
      fs.writeFileSync(modelsFile, JSON.stringify(all, null, 1));
    } catch (e) { log(`the models could not be kept: ${e.message}`); }
  };

  const program = async () => {
    if (found === null) found = findProgram({ env });
    return found;
  };

  const make = (cwd, o) => {
    const c = createConversation({
      ctx: { ...ctx, env: ctx.env || env, channels }, cwd, sessionId: o.sessionId, unsent: o.unsent, forkFrom: o.forkFrom, model: o.model, effort: o.effort, channel: o.channel,
      program, ownPids, processes, onChange: () => changed({ sessionId: c.id }), onModels: (models) => keepModels(c.channel(), models),
    });
    open.set(c.id, c);
    /* A chat tab lets the conversation go with dispose(), which also drops the engine's own listeners; a tab that opens
       it again gets the same object back from conversationOf(), with them attached again. */
    const dispose = c.dispose;
    c.dispose = () => { c.letGo = true; account.closed(c.id); dispose(); };
    attach(c, !o.sessionId || o.unsent === true);
    return c;
  };
  /* The engine's listeners on a conversation, and Account & usage's: `first` while no turn has started in it yet. */
  const attach = (c, first) => {
    let noted = false;
    c.on((ev) => { if (ev.type === 'title') { const kept = [...summaries.keys()].find((f) => f.endsWith(`${c.id}.jsonl`)); if (kept) summaries.delete(kept); } });
    /* The program has a message sent from here: the conversation is one of a chat page. */
    c.on((ev) => { if (!noted && ev.type === 'userMessage' && ev.synthetic !== true) { noted = true; sent.add(c.id); } });
    c.on((ev) => {
      if (ev.type === 'turnStart' && first) { first = false; changed({}); }
      if (ev.type === 'turnEnd' || ev.type === 'title') changed({ sessionId: c.id });
    });
    account.track(c);
  };

  const elsewhereOf = (id) => {
    let other = null;
    const mine = ownPids().concat(processes.left(id));
    for (const h of homes()) { other = sessions.openElsewhere(id, { env: h.env, ownPids: mine }); if (other) break; }
    if (!other) return '';
    return other.entrypoint === 'claude-vscode' ? 'Claude Code\'s panel' : other.entrypoint === 'cli' ? 'a terminal' : 'another Claude Code process';
  };
  const conversationOf = async (id, cwd) => {
    if (open.has(id)) {
      const c = open.get(id);
      if (c.letGo) { c.letGo = false; c.reuse(); attach(c, false); }
      return c;
    }
    const l = located(id, cwd);
    const kept = l ? null : unsent.get(id);
    if (l) unsent.drop(id);
    if (kept) return make(cwd || kept.cwd || process.cwd(), { sessionId: id, unsent: true, channel: kept.channel || undefined, model: kept.model, effort: kept.effort });
    const s = l ? sessions.summarize(l.file) : null;
    return make(cwd || (s && s.cwd) || process.cwd(), { sessionId: id, channel: l ? l.home.channels[0] : undefined });
  };

  const summary = (t) => {
    const key = `${t.size}:${t.mtimeMs}`;
    const kept = summaries.get(t.file);
    if (kept && kept.key === key) return kept.s;
    const s = sessions.summarize(t.file);
    summaries.set(t.file, { key, s });
    return s;
  };

  return {
    id: PROVIDER,
    label: 'Claude Code',
    /* Its conversations send `pending` (conversation.js), so the conversation host may close one left idle. */
    reportsPending: true,
    loginArgs: ['auth', 'login'],
    program,
    owns: (id) => SESSION_ID.test(String(id || '')) && (open.has(id) || !!fileOf(id) || !!unsent.get(id)),
    listSessions: async () => {
      const out = [];
      const seen = new Set();
      const found = [];
      const mine = sent.all();
      const keep = (id) => open.has(id) || mine.has(id);
      for (const h of homes()) for (const t of sessions.recentTranscripts({ env: h.env, limit: LIST_MAX, keep })) found.push({ t, h });
      found.sort((a, b) => b.t.mtimeMs - a.t.mtimeMs);
      for (const { t, h } of found.slice(0, LIST_MAX)) {
        const s = summary(t);
        if (!s || seen.has(s.id)) continue;
        seen.add(s.id);
        const row = { id: s.id, title: s.title, cwd: s.cwd, createdAt: s.createdAt, lastActiveAt: s.lastActiveAt, status: 'idle', lastUserAt: s.lastUserAt, lastReplyAt: s.lastReplyAt };
        /* When only one channel uses the folder, that channel ran the conversation. */
        if (h.channels.length === 1) row.channel = h.channels[0];
        out.push(row);
      }
      for (const c of open.values()) {
        let row = out.find((r) => r.id === c.id);
        if (!row && c.running()) { row = { id: c.id, title: c.title, cwd: c.cwd, createdAt: c.lastUserAt, lastActiveAt: Math.max(c.lastUserAt, c.lastReplyAt) }; out.unshift(row); }
        if (!row) continue;
        row.status = c.status;
        if (c.status === 'waiting' && c.waitingKind) row.waitingFor = { kind: c.waitingKind, tool: c.waitingTool };
        row.lastUserAt = Math.max(row.lastUserAt || 0, c.lastUserAt);
        row.lastReplyAt = Math.max(row.lastReplyAt || 0, c.lastReplyAt);
        row.channel = c.channel();
      }
      return out;
    },
    onDidChangeSessions(fn) { listeners.add(fn); return { dispose() { listeners.delete(fn); } }; },
    createSession: async (cwd, o = {}) => {
      const c = make(cwd, { model: o.model, effort: o.effort, channel: o.channel });
      unsent.add(c.id, { cwd, channel: c.channel(), model: o.model, effort: o.effort });
      return c;
    },
    session: async (id, o = {}) => conversationOf(id, o.cwd),
    runningElsewhere: async (id) => elsewhereOf(id),
    canRename: () => true,
    canFork: () => true,
    renameSession: async (id, title) => {
      const where = elsewhereOf(id);
      if (where) throw new EngineError('elsewhere', `This conversation is open in ${where}; rename it there.`);
      const c = open.get(id) || (await conversationOf(id));
      await c.rename(title);
      changed({ sessionId: id });
    },
    deleteSession: async (id) => {
      const where = elsewhereOf(id);
      if (where) throw new EngineError('elsewhere', `This conversation is open in ${where}; close it there first.`);
      const c = open.get(id);
      if (c) {
        if (c.running()) { await new Promise((resolve) => { const t = setTimeout(resolve, 5000); c.stopped().then(() => { clearTimeout(t); resolve(); }); c.stop(); }); }
        c.dispose();
        open.delete(id);
      }
      const file = fileOf(id);
      if (file) { sessions.removeTranscript(file); summaries.delete(file); }
      account.forget(id);
      unsent.drop(id);
      changed({});
    },
    forkSession: async (id) => {
      const where = elsewhereOf(id);
      if (where) throw new EngineError('elsewhere', `This conversation is open in ${where}; copy it there.`);
      const l = located(id);
      if (!l) throw new EngineError('notFound', 'This conversation has no transcript to copy yet.');
      const s = sessions.summarize(l.file);
      const from = open.get(id);
      return make((s && s.cwd) || (from && from.cwd) || process.cwd(), { forkFrom: id, model: from ? from.getModel() : '', channel: from ? from.channel() : l.home.channels[0] });
    },
    userMessages: async (id) => {
      const file = fileOf(id);
      return file ? sessions.userMessagesOf(file) : [];
    },
    listModels: async () => {
      const kept = readModels();
      const ch = pick(channels(), '');
      const list = Array.isArray(kept[ch.name]) && kept[ch.name].length ? kept[ch.name] : null;
      return (list || ALIASES).map((m) => modelInfo(m, !!list));
    },
    defaultModel: async () => null,
    accountInfo: (sessionId) => account.accountInfo(sessionId),
    onDidChangeAccountInfo: (fn) => account.onDidChangeAccountInfo(fn),
    dispose: async () => {
      for (const c of open.values()) { try { c.dispose(); } catch (_) { /* gone */ } }
      open.clear();
      listeners.clear();
      account.dispose();
    },
  };
}

module.exports = { createEngine, modelInfo, ALIASES, LIST_MAX };
