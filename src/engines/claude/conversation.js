// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * One Claude Code conversation (a Conversation of src/engines/contract.js) driven through the claude program, as Claude
 * Code's VS Code extension drives it: one process per conversation, stream-json both ways (protocol.js), its messages
 * turned into agent events (mapper.js).
 *
 * The process starts with the first message, or with start(); a new conversation gets its session id here
 * (--session-id), so it has one before the program answers, and an existing one is resumed (--resume). The process
 * ends with dispose(), or when it fails; the next message starts it again on the same session. Before each start the
 * conversation is looked for in other processes (sessions.js): one open in a terminal or Claude Code's own panel is not
 * started here, since two processes would write one transcript.
 *
 * abort() asks the program to stop the turn; one still running after STOP_WAIT_MS is ended here and the process
 * stopped. A permission prompt (can_use_tool) becomes a `permission` event and AskUserQuestion's prompt a `question`
 * event; respondPermission() and respondQuestion() answer them. The model, the effort and the permission mode are
 * changed in the running process and kept for the next start. A change of channel stops the process, and the next
 * message resumes the conversation on the new channel.
 *
 * The transcript and the processes that have the conversation open are looked for in its channel's Claude Code folder
 * (the extension's environment with the channel's on top), so a channel that sets CLAUDE_CONFIG_DIR has a folder of
 * its own. Once the conversation has a transcript, it cannot move to a channel with another folder.
 */
const childProcess = require('child_process');
const { startLink } = require('./link');
const crypto = require('crypto');
const { launchOf, pick } = require('../channels');
const { argsFor, cleanEnv, EFFORTS, MODES, SESSION_ID } = require('./launch');
const { createProtocol } = require('./protocol');
const { createMapper, permissionOf, commandsOf, errorOf, PROVIDER } = require('./mapper');
const sessions = require('./sessions');

const INIT_TIMEOUT_MS = 60000;
const STOP_WAIT_MS = 10000;
const EXIT_WAIT_MS = 3000;
const STDERR_KEPT = 8192;
const DENIED = 'The user declined this tool use.';
const NOT_ANSWERED = 'The user declined to answer.';
const MODE_NAMES = Object.freeze({
  default: 'Ask before edits', acceptEdits: 'Edit automatically', plan: 'Plan mode', auto: 'Auto mode', bypassPermissions: 'Bypass permissions',
});

const modelName = (m) => {
  const id = String(typeof m === 'string' ? m : (m && (m.invokeId || m.id)) || '');
  return id.startsWith(`${PROVIDER}/`) ? id.slice(PROVIDER.length + 1) : id;
};

/* The content blocks of a message: its text, its images, and a line for each file, which the program reads itself. */
function contentOf(text, extra) {
  const ex = Array.isArray(extra) ? { images: extra } : extra || {};
  const files = Array.isArray(ex.files) ? ex.files.filter((f) => f && typeof f.path === 'string' && f.path) : [];
  const images = (Array.isArray(ex.images) ? ex.images : []).filter((i) => i && typeof i.data === 'string' && typeof i.mediaType === 'string');
  const parts = [String(text || '')];
  for (const f of files) {
    if (typeof f.text === 'string') {
      const lines = f.startLine ? `:${f.startLine}${f.endLine && f.endLine !== f.startLine ? `-${f.endLine}` : ''}` : '';
      parts.push(`\n\n${f.path}${lines}:\n\`\`\`\n${f.text}\n\`\`\``);
    } else parts.push(`\n\n@${f.path}`);
  }
  const blocks = [{ type: 'text', text: parts.join('') },
    ...images.map((img) => ({ type: 'image', source: { type: 'base64', media_type: img.mediaType, data: img.data } }))];
  const attachments = [
    ...images.map((i, n) => ({ kind: 'image', name: i.name || `image ${n + 1}` })),
    ...files.map((f) => ({ kind: typeof f.text === 'string' ? 'selection' : 'file', name: f.name || f.path.split(/[\\/]/).pop(), path: f.path })),
  ];
  return { blocks, attachments };
}

/* AskUserQuestion's questions as a JSON Schema form, one enum property per question. */
function questionForm(input) {
  const qs = Array.isArray(input && input.questions) ? input.questions : [];
  const properties = {}, required = [];
  qs.forEach((q, i) => {
    const labels = (Array.isArray(q && q.options) ? q.options : []).map((o) => String((o && o.label) || '')).filter(Boolean);
    const base = { title: String((q && q.question) || ''), description: String((q && q.header) || '') };
    properties[`q${i}`] = q && q.multiSelect ? { ...base, type: 'array', items: { type: 'string', enum: labels } } : { ...base, type: 'string', enum: labels };
    required.push(`q${i}`);
  });
  return { schema: { type: 'object', properties, required }, message: qs.map((q) => String((q && q.question) || '')).filter(Boolean).join('\n') };
}

/*
 * opts:
 *   ctx              the engine's context (channels(), env, log)
 *   cwd              the folder the conversation works in
 *   sessionId        an existing conversation's id; without one a new conversation is started
 *   unsent           with sessionId: the conversation has no transcript yet, so it starts as a new one under that id
 *   forkFrom         for a new conversation, the id of the one it copies (the program's --fork-session)
 *   model, effort, channel, permissionMode   to start with
 *   program()        Promise of the program to start when the channel names none
 *   elsewhere(id)    the process that has the conversation open, or null (sessions.openElsewhere)
 *   ownPids()        the processes the engine started, which do not count as elsewhere
 *   processes        optional: processes.js createProcesses(), which records each process started; before a start,
 *                    the conversation waits for a process an earlier window left finishing a turn of it
 *   onChange()       hears a change of status
 *   onModels(models) gets the models from the program's answer to initialize
 *   spawn, now       for checks
 */
function createConversation(opts) {
  const { ctx = {}, cwd, spawn = childProcess.spawn, now = Date.now, program = async () => '', onChange = () => {} } = opts;
  const env = ctx.env || process.env;
  const channelsOf = () => (typeof ctx.channels === 'function' ? ctx.channels() : [{ name: 'Claude Code', program: '', args: [], env: {} }]);
  const envOf = (name) => ({ ...env, ...(pick(channelsOf(), name).env || {}) });
  const here = () => envOf(channel);
  const elsewhere = opts.elsewhere || ((sid) => sessions.openElsewhere(sid, { env: here(), ownPids: opts.ownPids ? opts.ownPids() : [] }));
  const existing = SESSION_ID.test(String(opts.sessionId || ''));
  const id = existing ? opts.sessionId : crypto.randomUUID();
  const forkFrom = !existing && SESSION_ID.test(String(opts.forkFrom || '')) ? opts.forkFrom : '';
  let pendingTitle = '';
  let model = modelName(opts.model || '');
  let effort = EFFORTS.includes(opts.effort) ? opts.effort : '';
  let mode = MODES.includes(opts.permissionMode) ? opts.permissionMode : '';
  let channel = (opts.channel && channelsOf().some((c) => c.name === opts.channel)) ? opts.channel : '';
  let filed = existing && opts.unsent !== true;
  let proc = null, proto = null, starting = null, info = null, commands = [];
  let stderr = '';
  const listeners = new Set();
  const pendingAsks = new Map();
  const mapper = createMapper({ now, newTurnId: () => `own-${crypto.randomUUID()}` });
  let queue = Promise.resolve();
  let current = null;
  let pendingAttachments = null;

  const conv = { id, engine: PROVIDER, cwd, title: '', status: 'idle', waitingTool: '', waitingKind: '', lastUserAt: 0, lastReplyAt: 0 };
  const setStatus = (status, kind = '', tool = '') => {
    const changed = conv.status !== status || conv.waitingKind !== kind;
    conv.status = status; conv.waitingKind = kind; conv.waitingTool = tool;
    if (changed) { try { onChange(); } catch (_) { /* heard */ } }
  };

  const emit = (ev) => {
    if (!ev) return;
    /* The program's warnings (`notice`, mapper.js) go to the log, not to the chat page. */
    if (ev.type === 'notice') { try { if (ctx.log) ctx.log(`Claude Code: ${ev.text}`); } catch (_) { /* not logged */ } return; }
    if (ev.type === 'userMessage' && pendingAttachments) { if (pendingAttachments.length) ev.attachments = pendingAttachments; pendingAttachments = null; }
    if (ev.type === 'userMessage' && !ev.synthetic) conv.lastUserAt = ev.at || now();
    if (ev.type === 'text') conv.lastReplyAt = ev.at || now();
    if (ev.type === 'turnStart') setStatus('working');
    if (ev.type === 'turnEnd') {
      setStatus('idle');
      if (current && current.turnId === ev.turnId) { const c = current; current = null; clearTimeout(c.stopTimer); c.resolve(ev); }
    }
    if (ev.type === 'commands') commands = ev.commands;
    if (ev.type === 'title') conv.title = ev.title;
    for (const l of [...listeners]) { try { l(ev); } catch (_) { /* one listener's error does not stop the others */ } }
  };

  /* Ends the turn the program was running when it stopped; send() ends a turn whose message never reached the
     program. */
  const failTurn = (message) => {
    const turnId = mapper.turnId;
    if (!turnId || (current && !current.sent)) return;
    for (const [rid, ask] of pendingAsks) { pendingAsks.delete(rid); emit(ask.settled(ask.isQuestion ? 'cancel' : 'deny')); }
    mapper.startTurn('');
    const aborting = current && current.aborting;
    emit({ type: 'turnEnd', turnId, reason: aborting ? 'aborted' : 'error', at: now(), ...(aborting ? {} : { error: errorOf({ result: message }) }) });
  };

  const stderrTail = () => stderr.trim().split('\n').slice(-5).join('\n');

  const onExit = (code, signal) => {
    const message = stderrTail() || `Claude Code exited${code !== null && code !== undefined ? ` with code ${code}` : ` on ${signal}`}.`;
    proc = null;
    if (proto) proto.close();
    proto = null;
    starting = null;
    failTurn(message);
  };

  const askPermission = (req, { requestId, signal }) => new Promise((resolve) => {
    const isQuestion = req.tool_name === 'AskUserQuestion';
    const settled = (decision) => (isQuestion ? { type: 'questionSettled', requestId, action: decision } : { type: 'permissionSettled', requestId, decision });
    pendingAsks.set(requestId, { req, resolve, settled, isQuestion });
    setStatus('waiting', isQuestion ? 'question' : 'permission', String(req.tool_name || ''));
    signal.addEventListener('abort', () => {
      if (!pendingAsks.delete(requestId)) return;
      emit(settled(isQuestion ? 'cancel' : 'deny'));
      if (!pendingAsks.size && conv.status === 'waiting') setStatus('working');
    });
    const toolId = req.tool_use_id ? String(req.tool_use_id) : undefined;
    if (isQuestion) {
      const form = questionForm(req.input);
      emit({ type: 'question', requestId, message: form.message, schema: form.schema, toolId });
    } else emit({ type: 'permission', requestId, request: permissionOf(req), toolId });
  });

  const settle = (requestId, decision, response) => {
    const ask = pendingAsks.get(requestId);
    if (!ask) return false;
    pendingAsks.delete(requestId);
    ask.resolve(response);
    emit(ask.settled(decision));
    if (!pendingAsks.size && conv.status === 'waiting') setStatus('working');
    return true;
  };


  const begin = async () => {
    /* A process an earlier window left goes on with its turn: this one starts after it, so that one process runs the
       conversation. */
    if (opts.processes) {
      let still = [];
      try { still = await opts.processes.settle(id, { waiting: () => setStatus('working') }); } catch (_) { still = []; }
      if (still.length) {
        throw Object.assign(new Error(`A Claude Code process that an earlier window started (pid ${still.join(', ')}) is still running this conversation's turn; it goes on there, and this tab can continue the conversation once it ends.`), { code: 'elsewhere' });
      }
    }
    const other = elsewhere(id);
    if (other) {
      const where = other.entrypoint === 'claude-vscode' ? 'Claude Code\'s panel' : other.entrypoint === 'cli' ? 'a terminal' : 'another Claude Code process';
      throw Object.assign(new Error(`This conversation is open in ${where}; close it there to continue it here.`), { code: 'elsewhere' });
    }
    const ch = pick(channelsOf(), channel);
    const own = ch.program ? '' : await program();
    const session = filed ? { resume: id } : forkFrom ? { fork: forkFrom, id } : { id };
    const l = launchOf(ch, { program: own, args: argsFor({ session, model, effort, permissionMode: mode }), baseEnv: cleanEnv(env) });
    if (!l) throw Object.assign(new Error('Claude Code was not found: install it so that `claude` runs in a terminal, or set the program of the channel in the settings.'), { code: 'notFound' });
    stderr = '';
    let child;
    try { child = startLink(l, { cwd, spawn }); } catch (e) { throw Object.assign(new Error(`Claude Code could not be started: ${e.message}`), { code: 'spawn' }); }
    proc = child;
    if (opts.processes && Number.isInteger(child.pid)) opts.processes.started(child.pid, id);
    await new Promise((resolve, reject) => {
      let failed = false;
      child.onError((e) => {
        if (failed) return;
        failed = true;
        if (proc === child) { proc = null; if (proto) proto.close(); proto = null; }
        reject(Object.assign(new Error(`Claude Code could not be started: ${e.message}`), { code: 'spawn' }));
      });
      child.onExit((code, signal) => {
        if (opts.processes && Number.isInteger(child.pid)) opts.processes.ended(child.pid);
        if (proc === child) onExit(code, signal);
      });
      child.onErrorOutput((d) => { stderr = (stderr + d).slice(-STDERR_KEPT); });
      proto = createProtocol({
        output: child.output, input: child.input,
        onMessage: (msg) => {
          if (msg.type === 'system' && msg.subtype === 'init') {
            filed = true;
            if (pendingTitle) { const t = pendingTitle; pendingTitle = ''; proto.request('rename_session', { title: t, source: 'host', session_id: id }).catch(() => {}); }
          }
          for (const ev of mapper.feed(msg)) emit(ev);
        },
      });
      proto.handle('can_use_tool', askPermission);
      proto.request('initialize', { hooks: null }, { timeout: INIT_TIMEOUT_MS }).then((r) => {
        info = r || {};
        if (Array.isArray(info.commands)) emit({ type: 'commands', commands: commandsOf(info.commands) });
        const def = Array.isArray(info.models) ? info.models.find((m) => m && m.value === 'default') : null;
        if (!model && def && def.resolvedModel) mapper.state.model = def.resolvedModel;
        if (typeof info.current_permission_mode === 'string' && MODES.includes(info.current_permission_mode) && !mode) mode = info.current_permission_mode;
        if (Array.isArray(info.models) && typeof opts.onModels === 'function') { try { opts.onModels(info.models); } catch (_) { /* the start does not depend on it */ } }
        emit({ type: 'options', options: conv.options() });
        resolve();
      }, (e) => {
        if (failed) return;
        failed = true;
        reject(Object.assign(new Error(stderrTail() || e.message), { code: 'initialize' }));
        conv.stop();
      });
    });
  };

  conv.start = () => {
    if (proc && !starting) return Promise.resolve();
    if (!starting) starting = begin().finally(() => { starting = null; });
    return starting;
  };

  conv.on = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };

  conv.send = (text, extra) => {
    const run = async () => {
      const turnId = `turn-${crypto.randomUUID()}`;
      const done = new Promise((resolve) => { current = { turnId, resolve, aborting: false, stopTimer: null, sent: false }; });
      mapper.startTurn(turnId);
      emit({ type: 'turnStart', turnId, at: now(), modelId: conv.getModel() || undefined, effort: effort || undefined });
      try { await conv.start(); } catch (e) {
        mapper.startTurn('');
        emit({ type: 'turnEnd', turnId, reason: 'error', at: now(), error: e.code === 'elsewhere' ? { kind: 'permission', message: e.message } : errorOf({ result: e.message }) });
        return done;
      }
      const { blocks, attachments } = contentOf(text, extra);
      pendingAttachments = attachments;
      current.sent = true;
      if (!proto || !proto.send({ type: 'user', message: { role: 'user', content: blocks }, parent_tool_use_id: null, session_id: id })) failTurn('Claude Code is not running.');
      return done;
    };
    const p = queue.then(run, run);
    queue = p.then(() => {}, () => {});
    return p;
  };

  conv.abort = () => {
    if (!current) return;
    current.aborting = true;
    mapper.interrupted();
    for (const [rid, ask] of [...pendingAsks]) {
      pendingAsks.delete(rid);
      ask.resolve(ask.isQuestion ? { behavior: 'deny', message: NOT_ANSWERED } : { behavior: 'deny', message: DENIED, interrupt: true });
      emit(ask.settled(ask.isQuestion ? 'cancel' : 'deny'));
    }
    if (proto) proto.request('interrupt', {}, { timeout: STOP_WAIT_MS }).catch(() => {});
    const c = current;
    c.stopTimer = setTimeout(() => {
      if (current !== c) return;
      const turnId = mapper.turnId || c.turnId;
      mapper.startTurn('');
      emit({ type: 'turnEnd', turnId, reason: 'aborted', at: now() });
      conv.stop();
    }, STOP_WAIT_MS);
  };

  conv.setModel = async (m) => {
    const next = modelName(m);
    if (!next) return;
    if (proto && !proto.closed) await proto.request('set_model', { model: next }).catch((e) => { throw new Error(e.message); });
    model = next;
    emit({ type: 'options', options: conv.options() });
  };

  conv.getModel = () => {
    const m = model || mapper.state.model;
    return m ? `${PROVIDER}/${m}` : '';
  };

  conv.options = () => {
    const models = info && Array.isArray(info.models) ? info.models : [];
    const now_ = models.find((x) => x && (x.value === model || x.resolvedModel === (model || mapper.state.model))) || models.find((x) => x && x.value === 'default');
    const out = [];
    const chans = channelsOf();
    if (chans.length > 1) out.push({ id: 'channel', name: 'Channel', value: pick(chans, channel).name, values: chans.map((c) => ({ value: c.name, name: c.name })) });
    if (!now_ || now_.supportsEffort !== false) {
      const levels = now_ && Array.isArray(now_.supportedEffortLevels) ? now_.supportedEffortLevels.filter((e) => EFFORTS.includes(e)) : EFFORTS.slice();
      /* '' is the program's own level, from its settings; the page shows it as Default until one is chosen. */
      out.push({ id: 'effort', name: 'Effort', value: effort || '', values: [{ value: '', name: 'Default' }, ...levels.map((e) => ({ value: e, name: e[0].toUpperCase() + e.slice(1) }))] });
    }
    out.push({ id: 'mode', name: 'Permission mode', value: mode || 'default', values: MODES.map((m) => ({ value: m, name: MODE_NAMES[m] })) });
    return out;
  };

  conv.setOption = async (optionId, value) => {
    if (optionId === 'effort') {
      if (value !== '' && !EFFORTS.includes(value)) throw new Error(`Unknown effort: ${value}`);
      /* Choosing '' takes effect only at the next start. */
      if (value && proto && !proto.closed) await proto.request('apply_flag_settings', { settings: { effortLevel: value } });
      effort = value;
    } else if (optionId === 'mode') {
      if (!MODES.includes(value)) throw new Error(`Unknown permission mode: ${value}`);
      if (proto && !proto.closed) await proto.request('set_permission_mode', { mode: value });
      mode = value;
    } else if (optionId === 'channel') {
      if (!channelsOf().some((c) => c.name === value)) throw new Error(`Unknown channel: ${value}`);
      if (current) throw new Error('Wait for the turn to end before changing the channel.');
      if (sessions.homeOf(envOf(value)) !== sessions.homeOf(here()) && (filed || transcript())) {
        throw new Error(`The ${value} channel keeps its conversations in another folder (CLAUDE_CONFIG_DIR).`);
      }
      if (value !== pick(channelsOf(), channel).name) { channel = value; conv.stop(); }
    } else throw new Error(`Unknown option: ${optionId}`);
    emit({ type: 'options', options: conv.options() });
  };

  conv.commands = () => commands.slice();
  conv.attachments = () => ({ images: true, files: true, selection: true });

  conv.respondPermission = (requestId, decision) => {
    const ask = pendingAsks.get(requestId);
    if (!ask || ask.isQuestion) return false;
    const input = ask.req.input || {};
    if (decision === 'allowOnce') return settle(requestId, decision, { behavior: 'allow', updatedInput: input });
    if (decision === 'allowSession') {
      return settle(requestId, decision, { behavior: 'allow', updatedInput: input, updatedPermissions: Array.isArray(ask.req.permission_suggestions) ? ask.req.permission_suggestions : [] });
    }
    return settle(requestId, 'deny', { behavior: 'deny', message: DENIED });
  };

  conv.respondQuestion = (requestId, answer) => {
    const ask = pendingAsks.get(requestId);
    if (!ask || !ask.isQuestion) return false;
    if (!answer || answer.action !== 'accept') return settle(requestId, answer && answer.action === 'decline' ? 'decline' : 'cancel', { behavior: 'deny', message: NOT_ANSWERED });
    const input = ask.req.input || {};
    const answers = {};
    (Array.isArray(input.questions) ? input.questions : []).forEach((q, i) => {
      const v = answer.content ? answer.content[`q${i}`] : undefined;
      if (v !== undefined && q && q.question) answers[q.question] = Array.isArray(v) ? v.join(', ') : String(v);
    });
    return settle(requestId, 'accept', { behavior: 'allow', updatedInput: { ...input, answers } });
  };

  const transcript = () => sessions.transcriptOf(id, { cwd, env: here() }) || (forkFrom ? sessions.transcriptOf(forkFrom, { cwd, env: here() }) : '');
  conv.history = () => {
    const file = transcript();
    return Promise.resolve(file ? sessions.historyOf(file) : []);
  };
  conv.userMessages = () => {
    const file = transcript();
    return Promise.resolve(file ? sessions.userMessagesOf(file) : []);
  };

  /*
   * Renames the conversation as Claude Code's own rename does: through the program when it runs, else with a
   * custom-title record at the end of the transcript, else (no message sent yet) once the program has started.
   */
  conv.rename = async (title) => {
    const t = String(title || '').trim();
    if (!t) throw new Error('A title cannot be empty.');
    if (proto && !proto.closed && filed) await proto.request('rename_session', { title: t, source: 'host', session_id: id });
    else {
      const file = sessions.transcriptOf(id, { cwd, env: here() });
      if (file) { if (!sessions.appendTitle(file, id, t)) throw new Error('The title could not be written to the conversation\'s transcript.'); }
      else pendingTitle = t;
    }
    emit({ type: 'title', title: t });
  };
  conv.reload = conv.history;
  conv.checkBackground = () => {};

  /*
   * Ends the process: its input closes, and it is killed if it has not exited after EXIT_WAIT_MS. The timer does not
   * keep the extension host alive: when the window goes (it reloads or closes, a remote connection drops), the process
   * finishes the turn it is in and exits, and the next window that opens the conversation waits for it (begin).
   */
  conv.stop = () => {
    const child = proc;
    if (!child) return;
    child.end();
    const t = setTimeout(() => child.kill(), EXIT_WAIT_MS);
    if (t.unref) t.unref();
    child.onExit(() => clearTimeout(t));
  };

  /* Resolves when the process exits, or right away when none runs. */
  conv.stopped = () => (proc ? new Promise((resolve) => proc.onExit(() => resolve())) : Promise.resolve());
  conv.dispose = () => { conv.stop(); listeners.clear(); };
  /* The program's answer to initialize (models, account, version), or null before it. */
  conv.info = () => info;
  conv.running = () => !!proc;
  conv.pid = () => (proc ? proc.pid : 0);
  conv.channel = () => pick(channelsOf(), channel).name;

  if (existing) {
    const file = sessions.transcriptOf(id, { cwd, env: here() });
    const s = file ? sessions.summarize(file) : null;
    if (s) { conv.title = s.title; conv.lastReplyAt = s.lastReplyAt || s.lastActiveAt; conv.lastUserAt = s.lastUserAt; }
  }
  if (forkFrom) {
    const file = sessions.transcriptOf(forkFrom, { cwd, env: here() });
    const s = file ? sessions.summarize(file) : null;
    if (s) conv.title = s.title;
  }
  return conv;
}

module.exports = { createConversation, contentOf, questionForm, modelName, STOP_WAIT_MS };
