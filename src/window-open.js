// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Bringing a conversation to the front from a window that does not have it open: the window asks, and the window that
 * has it brings the conversation to the front.
 *
 * A request is a file in OPEN_DIR under sharedHome(), which every window of every VS Code product on this machine
 * reads, as answers are (src/answers.js). A window that shows the conversation takes the request by renaming
 * <id>.json to <id>.taken, which only one window can do, has the source reveal the conversation, brings its own window
 * to the front with VS Code's command line, and writes <id>.done. The asking window waits for that file and withdraws a
 * request nobody took by renaming it to <id>.gone, so that no window takes it after the asker has said nobody had the
 * conversation.
 *
 * For an answer to a conversation that is not running, a window asks the same way, with a request of kind 'answer'
 * (prepareElsewhere). The window that takes it opens the conversation in the background and says in <id>.done whether
 * the conversation can take messages. A request of kind 'close' (closeElsewhere) goes to the window that shows the
 * conversation, which closes it and writes the outcome in <id>.done. A request with a kind has a format of its own,
 * KINDED, so that a window of a build that only brings conversations to the front leaves it alone. Every build that
 * reads KINDED also checks the kind.
 *
 * A request of kind 'show' (showElsewhere) goes to the window a conversation belongs in when no window shows it, a
 * window whose session list has it: that window opens it, comes to the front and says in <id>.done whether it is shown.
 * It names the process id of that window in `to` when the asker picked one; a window that shows the conversation takes
 * it too. One left for a window that is still starting (leaveShow) carries `until`, the time it may be taken by, and
 * nobody waits for it.
 *
 * A request of kind 'tell' (tellElsewhere) is for the window the user is in: only a window that has the system's focus
 * takes it, and tells the user what the request says (a tab opened in the background for a supervisor, src/views.js
 * afterOpen). It is withdrawn after tellMs, and the asker tells the user itself.
 *
 * The fields of an 'answer' request carry `open` and `by` for a supervisor's resume (src/views.js resumeConversation),
 * which the window that takes it passes to prepare().
 */
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { writeAtomic, sharedHome } = require('./files');

const OPEN_DIR = 'open';
const FORMAT = 1;
const KINDED = 2;
const KINDS = ['answer', 'close', 'model', 'show', 'tell'];
/* How long an asking window waits for another to take its request. */
const WAIT_MS = 5000;
const READY_MS = 120000;
const READY_SLACK_MS = 5000;
/* How long the asking window waits for <id>.done once a window has taken a close request: reading the source's list
   (3 seconds) and the source's answer (20 seconds), with time to spare. */
const CLOSE_MS = 25000;
/* The same wait for a model change, counted from when the request had to be taken: the source's 12 seconds
   (src/set-model.js SOURCE_MS) and 2 more, so that setModel() settles within about 20 seconds. */
const MODEL_MS = 14000;
/* How long the asking window waits for <id>.done once a window has taken a show request: the session list opening the
   conversation in that window (src/session-list.js opening()), with time to spare. */
const SHOW_MS = 15000;
/* How long a window that is still starting has to take a show request left for it: time for VS Code to open a new
   window, start the extensions in it and build its session list. */
const LATER_MS = 180000;
/* How long a tell request waits for the window with the focus: the windows look at the folder every second. */
const TELL_MS = 2500;
/* Files older than this are deleted. */
const KEEP_MS = 600000;
const NAME = /^[0-9a-z]+-[0-9a-f]{8}$/;

const readJson = (file) => { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch (_) { return null; } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/*
 * `here(sourceId, sessionId)` answers whether this window shows that conversation;
 * `reveal(sourceId, sessionId, row)` brings it to the front in this window, resolving to true on success; `front()`
 * brings this window itself to the front. For answers, `canPrepare(sourceId, sessionId)` is true also when this
 * window can open that conversation, and `prepare(sourceId, sessionId, row)` opens it here and resolves
 * { ready, reason, opened, shown } once the conversation can take a message or the attempt fails: `opened` when it is
 * open here now, `shown` when it already was before the request. For closing, `canClose(sourceId, sessionId)` says
 * whether this window shows that conversation and can close it, and `close(sourceId, sessionId, confirmed)` resolves
 * the { outcome, reason } of closeConversation() in src/views.js. For a model change, `canModel(sourceId,
 * sessionId)` says whether this window shows that conversation, and `model(sourceId, sessionId, { model, effort, by })`
 * resolves the result of setModel() (src/set-model.js). For showing a conversation in the window it belongs in,
 * `canShow(sourceId, sessionId)` says whether this window can open it here, and `show(sourceId, sessionId, row)`
 * opens it here, resolving to true once it is shown. `pid` is this window's process id.
 */
function createWindowOpen({ dir = path.join(sharedHome(), OPEN_DIR), windowId, here, reveal, front = () => {}, now = Date.now,
  waitMs = WAIT_MS, every = 200, log = () => {}, canPrepare = () => false, pid = process.pid,
  canShow = () => false, show = async () => false, showMs = SHOW_MS, laterMs = LATER_MS,
  prepare = async () => ({ ready: false, reason: 'this window cannot open conversations for answers' }), readyMs = READY_MS,
  canClose = () => false, close = async () => ({ outcome: 'failed', reason: 'this window cannot close conversations' }), closeMs = CLOSE_MS,
  canModel = () => false, model = async () => ({ outcome: 'failed', reason: 'this window cannot change models' }), modelMs = MODEL_MS,
  focused = () => false, tell = () => {}, tellMs = TELL_MS }) {
  let closed = false;
  const fresh = () => `${now().toString(36)}-${crypto.randomBytes(4).toString('hex')}`;

  /* Resolves 'here', 'there' (another window took it) or 'nowhere'. With `elsewhere`, for a conversation known to be
     shown by another window, this window does not try to show it first. */
  async function open(target, { elsewhere = false } = {}) {
    const row = { title: String(target.title || ''), cwd: String(target.cwd || '') };
    let shown = false;
    if (!elsewhere) { try { shown = (await reveal(target.sourceId, target.sessionId, row)) === true; } catch (_) { shown = false; } }
    if (shown) return 'here';
    const id = `${now().toString(36)}-${crypto.randomBytes(4).toString('hex')}`;
    const file = (ext) => path.join(dir, id + ext);
    try {
      fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
      writeAtomic(file('.json'), JSON.stringify({ format: FORMAT, at: now(), from: windowId, sourceId: target.sourceId,
        sessionId: target.sessionId, title: row.title, cwd: row.cwd }) + '\n', 0o600);
    } catch (e) { log('open: writing the request: ' + ((e && e.message) || e)); return 'nowhere'; }
    const end = now() + waitMs;
    while (now() < end && !closed) {
      if (fs.existsSync(file('.done'))) return 'there';
      await sleep(every);
    }
    if (fs.existsSync(file('.done'))) return 'there';
    try { fs.renameSync(file('.json'), file('.gone')); return 'nowhere'; } catch (_) {
      /* Taken in the last moment: it is being brought to the front. */
      return 'there';
    }
  }

  /*
   * Writes a request of `kind` and waits for its <id>.done: for another window to take it within waitMs, then for its
   * answer within `answerMs`. Resolves { taken: false } when no window took it, `said(<id>.done)` when that file came,
   * else `late(closed)`.
   */
  async function ask(kind, fields, answerMs, said, late) {
    const id = fresh();
    const file = (ext) => path.join(dir, id + ext);
    try {
      fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
      writeAtomic(file('.json'), JSON.stringify(Object.assign({ format: KINDED, kind, at: now(), from: windowId }, fields)) + '\n', 0o600);
    } catch (e) { log('open: writing the request: ' + ((e && e.message) || e)); return { taken: false }; }
    const answer = () => { const d = readJson(file('.done')); return d ? said(d) : null; };
    const takeBy = now() + waitMs, end = takeBy + answerMs;
    let taken = false;
    while (!closed && now() < end) {
      const d = answer();
      if (d) return d;
      if (!taken && now() >= takeBy) {
        try { fs.renameSync(file('.json'), file('.gone')); return { taken: false }; } catch (_) { taken = true; }
      }
      await sleep(every);
    }
    const d = answer();
    if (d) return d;
    if (!taken) { try { fs.renameSync(file('.json'), file('.gone')); return { taken: false }; } catch (_) { /* taken after all */ } }
    return late(closed);
  }
  const reasonIn = (d) => (typeof d.reason === 'string' ? d.reason.slice(0, 200) : '');

  /*
   * Asks another window to have the conversation ready for an answer. A window that takes the request resolves the call
   * with { taken: true, ready, reason, opened, shown }; a window of an earlier build writes no `opened` or `shown`, and
   * they read as `ready` and false.
   */
  function prepareElsewhere(target) {
    const how = ['none', 'tab', 'show'].includes(target.open) ? { open: target.open, by: String(target.by || '').slice(0, 200) } : {};
    return ask('answer', Object.assign({ sourceId: target.sourceId, sessionId: target.sessionId, title: String(target.title || ''), cwd: String(target.cwd || '') }, how),
      readyMs + READY_SLACK_MS,
      (d) => ({ taken: true, ready: d.ready === true, reason: reasonIn(d), opened: typeof d.opened === 'boolean' ? d.opened : d.ready === true, shown: d.shown === true }),
      (gone) => ({ taken: true, ready: false, opened: false, shown: false, reason: gone ? 'this window closed before the window that took the request answered'
        : `the window that took it did not answer within ${Math.round((readyMs + READY_SLACK_MS) / 1000)} seconds` }));
  }

  function closeElsewhere(target) {
    return ask('close', { sourceId: target.sourceId, sessionId: target.sessionId, confirmed: target.confirmed === true }, closeMs,
      (d) => ({ taken: true, outcome: typeof d.outcome === 'string' ? d.outcome : 'failed', reason: reasonIn(d) }),
      (gone) => ({ taken: true, outcome: 'uncertain', reason: gone ? 'this window closed before the window that took the request answered'
        : `the window that took it did not answer within ${Math.round(closeMs / 1000)} seconds; it may have closed the conversation` }));
  }

  /* Asks the window that shows the conversation to change its model. Resolves to { taken: false } when no window takes
     the request, else to { taken: true } with the result of that window's setModel(). */
  function modelElsewhere(target) {
    const text = (v) => (typeof v === 'string' ? v : '');
    const by = target.by && typeof target.by === 'object' ? { key: text(target.by.key), title: text(target.by.title) } : { key: '', title: '' };
    return ask('model', { sourceId: target.sourceId, sessionId: target.sessionId, model: text(target.model), effort: text(target.effort), by }, modelMs,
      (d) => ({ taken: true, outcome: typeof d.outcome === 'string' ? d.outcome : 'failed', reason: text(d.reason), model: text(d.model),
        effort: text(d.effort), label: text(d.label), from: d.from && typeof d.from === 'object' ? { model: text(d.from.model), effort: text(d.from.effort) } : { model: '', effort: '' } }),
      (gone) => ({ taken: true, outcome: 'failed', reason: gone ? 'this window closed before the window that took the request answered'
        : `the window that took it did not answer within ${Math.round(modelMs / 1000)} seconds; the model may have changed` }));
  }

  /* Asks the window with the focus to tell the user `target` ({ sourceId, sessionId, title, by, where, pid }). Resolves
     { taken: true } once a window took it, or { taken: false } after tellMs with the request withdrawn. */
  async function tellElsewhere(target) {
    const id = fresh();
    const file = (ext) => path.join(dir, id + ext);
    const text = (v) => String(v || '').slice(0, 200);
    try {
      fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
      writeAtomic(file('.json'), JSON.stringify({ format: KINDED, kind: 'tell', at: now(), from: windowId, sourceId: target.sourceId, sessionId: target.sessionId,
        title: text(target.title), by: text(target.by), where: text(target.where), pid: Number.isInteger(target.pid) ? target.pid : pid }) + '\n', 0o600);
    } catch (e) { log('open: writing the request: ' + ((e && e.message) || e)); return { taken: false }; }
    const end = now() + tellMs;
    while (!closed && now() < end) {
      if (!fs.existsSync(file('.json'))) return { taken: true };
      await sleep(every);
    }
    try { fs.renameSync(file('.json'), file('.gone')); return { taken: false }; } catch (_) { return { taken: true }; }
  }

  const showFields = (target, extra) => Object.assign({ sourceId: target.sourceId, sessionId: target.sessionId,
    title: String(target.title || ''), cwd: String(target.cwd || '') }, Number.isInteger(target.to) && target.to > 0 ? { to: target.to } : {}, extra);
  /* Asks the window the conversation belongs in to open it and come to the front: the window of process `target.to`
     when given, else any window that can. Resolves { taken: false } when no window took it, else { taken: true,
     shown, reason }. */
  function showElsewhere(target) {
    return ask('show', showFields(target), showMs,
      (d) => ({ taken: true, shown: d.shown === true, reason: reasonIn(d) }),
      (gone) => ({ taken: true, shown: false, reason: gone ? 'this window closed before the window that took the request answered'
        : `the window that took it did not answer within ${Math.round(showMs / 1000)} seconds` }));
  }
  /* Leaves a show request for a window that is still starting, as one VS Code opens on the conversation's folder; it
     can be taken for laterMs. Returns whether it was written. */
  function leaveShow(target) {
    try {
      fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
      const at = now();
      writeAtomic(path.join(dir, fresh() + '.json'), JSON.stringify(Object.assign({ format: KINDED, kind: 'show', at, from: windowId },
        showFields(target, { until: at + laterMs }))) + '\n', 0o600);
      return true;
    } catch (e) { log('open: writing the request: ' + ((e && e.message) || e)); return false; }
  }

  /* For a request this window has taken: the work is done in the background, so that the requests after it are not
     held up meanwhile, and `<id>.done` gets what `run` resolves, or `failed(reason)` when it throws. */
  function carry(id, run, failed) {
    const done = (fields) => {
      try { writeAtomic(path.join(dir, id + '.done'), JSON.stringify(Object.assign({ format: KINDED, at: now(), by: windowId }, fields)) + '\n', 0o600); }
      catch (e) { log('open: writing the outcome: ' + ((e && e.message) || e)); }
    };
    Promise.resolve().then(run).then(done, (e) => done(failed(String((e && e.message) || e).slice(0, 200))));
  }
  const prepareTaken = (id, r) => carry(id, async () => {
    const how = ['none', 'tab', 'show'].includes(r.open) ? { open: r.open, by: String(r.by || '') } : undefined;
    const p = await prepare(r.sourceId, r.sessionId, { title: String(r.title || ''), cwd: String(r.cwd || '') }, how);
    const ready = !!p && p.ready === true;
    return { ready, reason: p && typeof p.reason === 'string' ? p.reason : '', opened: p && typeof p.opened === 'boolean' ? p.opened : ready, shown: !!p && p.shown === true };
  }, (reason) => ({ ready: false, reason, opened: false, shown: false }));
  const closeTaken = (id, r) => carry(id, async () => {
    const c = await close(r.sourceId, r.sessionId, r.confirmed === true);
    return { outcome: c && typeof c.outcome === 'string' ? c.outcome : 'failed', reason: c && typeof c.reason === 'string' ? c.reason : '' };
  }, (reason) => ({ outcome: 'failed', reason }));

  /* Opens the conversation here, or reveals it where this window shows it already, then brings this window to the
     front. */
  const showTaken = (id, r) => carry(id, async () => {
    const row = { title: String(r.title || ''), cwd: String(r.cwd || '') };
    let shown = false;
    if (here(r.sourceId, r.sessionId) === true) shown = (await reveal(r.sourceId, r.sessionId, row)) === true;
    if (!shown) shown = (await show(r.sourceId, r.sessionId, row)) === true;
    if (shown) { try { front(); } catch (e) { log('open: bringing this window to the front: ' + ((e && e.message) || e)); } }
    return { shown, reason: shown ? '' : 'it could not be opened in that window' };
  }, (reason) => ({ shown: false, reason }));

  const modelTaken = (id, r) => carry(id, async () => {
    const text = (v) => (typeof v === 'string' ? v : '');
    const by = r.by && typeof r.by === 'object' ? { key: text(r.by.key), title: text(r.by.title) } : { key: '', title: '' };
    const m = await model(r.sourceId, r.sessionId, { model: text(r.model), effort: text(r.effort), by });
    const from = m && m.from && typeof m.from === 'object' ? m.from : {};
    return { outcome: m && typeof m.outcome === 'string' ? m.outcome : 'failed', reason: m ? text(m.reason) : '', model: m ? text(m.model) : '',
      effort: m ? text(m.effort) : '', label: m ? text(m.label) : '', from: { model: text(from.model), effort: text(from.effort) } };
  }, (reason) => ({ outcome: 'failed', reason }));

  /* Takes the requests for conversations this window shows. Called on a change in the folder and on a timer. */
  async function take() {
    if (closed) return 0;
    let names = [];
    try { names = fs.readdirSync(dir); } catch (_) { return 0; }
    let taken = 0;
    for (const n of names) {
      const full = path.join(dir, n);
      const id = n.replace(/\.(json|taken|done|gone)$/, '');
      if (!NAME.test(id)) continue;
      let st = null;
      try { st = fs.statSync(full); } catch (_) { continue; }
      if (now() - st.mtimeMs > KEEP_MS) { try { fs.unlinkSync(full); } catch (_) { /* gone */ } continue; }
      if (!n.endsWith('.json')) continue;
      const r = readJson(full);
      const kind = !!r && r.format === KINDED && KINDS.includes(r.kind) ? r.kind : '';
      if (!r || (r.format !== FORMAT && !kind) || r.from === windowId || typeof r.sourceId !== 'string' || typeof r.sessionId !== 'string') continue;
      /* A show request left for a window that is still starting can be taken until its `until`, and no later than
         laterMs after it was left. */
      const until = kind === 'show' && Number.isFinite(r.until) ? Math.min(r.until, r.at + laterMs) : kind === 'tell' ? r.at + tellMs : r.at + waitMs;
      if (now() > until) continue;
      let mine = false;
      try {
        mine = (kind === 'answer' ? canPrepare(r.sourceId, r.sessionId) : kind === 'close' ? canClose(r.sourceId, r.sessionId)
          : kind === 'model' ? canModel(r.sourceId, r.sessionId)
            : kind === 'tell' ? focused()
            : kind === 'show' ? here(r.sourceId, r.sessionId) === true || ((!Number.isInteger(r.to) || r.to === pid) && canShow(r.sourceId, r.sessionId) === true)
              : here(r.sourceId, r.sessionId)) === true;
      } catch (_) { mine = false; }
      if (!mine) continue;
      try { fs.renameSync(full, path.join(dir, id + '.taken')); } catch (_) { continue; }
      if (kind === 'show') { showTaken(id, r); taken++; continue; }
      if (kind === 'tell') {
        try { tell({ sourceId: r.sourceId, sessionId: r.sessionId, title: String(r.title || ''), by: String(r.by || ''), where: String(r.where || ''), pid: Number(r.pid) || 0 }); }
        catch (e) { log('open: telling the user: ' + ((e && e.message) || e)); }
        taken++;
        continue;
      }
      if (kind === 'answer') { prepareTaken(id, r); taken++; continue; }
      if (kind === 'close') { closeTaken(id, r); taken++; continue; }
      if (kind === 'model') { modelTaken(id, r); taken++; continue; }
      let shown = false;
      try { shown = (await reveal(r.sourceId, r.sessionId, { title: String(r.title || ''), cwd: String(r.cwd || '') })) === true; } catch (_) { shown = false; }
      if (shown) { try { front(); } catch (e) { log('open: bringing this window to the front: ' + ((e && e.message) || e)); } }
      try { writeAtomic(path.join(dir, id + '.done'), JSON.stringify({ format: FORMAT, at: now(), by: windowId, shown }) + '\n', 0o600); } catch (_) { /* it says nobody had it */ }
      taken++;
    }
    return taken;
  }

  return { open, prepareElsewhere, closeElsewhere, modelElsewhere, showElsewhere, leaveShow, tellElsewhere, take, dispose() { closed = true; } };
}

/*
 * Brings this window to the front. VS Code gives an extension no call for that, but its command line opening the
 * window's own folder or workspace file focuses the window that has it open. In a remote window the command line is
 * the one the remote server provides, which asks the local VS Code to do the same.
 *
 * The desktop command line finds the running VS Code by its user data folder, which is not the default one when VS
 * Code was started with --user-data-dir; it would then start another VS Code. That folder holds User/globalStorage,
 * where `storage` (the extension's globalStorageUri) is, so it is passed on; VS Code can give that as a file: or a
 * vscode-userdata: address of the same path. The remote one is not given it.
 *
 * It has to be the very string VS Code was started with: VS Code's main process takes the name of the pipe it listens
 * on from that string, on Windows letter for letter, so a command line given the same folder with its drive letter in
 * the other case does not reach the running VS Code and starts another one on the same user data folder. Uri.fsPath
 * gives a drive letter in lower case (c:\...), while VS Code computes its folder from %APPDATA% or --user-data-dir as
 * given, usually C:\...; the address's path keeps the case it was given, and the folder takes its drive letter from
 * there.
 */
function userDataDirOf(storage, platform = process.platform) {
  if (!storage || !['file', 'vscode-userdata'].includes(storage.scheme) || !storage.fsPath) return '';
  const p = platform === 'win32' ? path.win32 : path.posix;
  let dir = String(storage.fsPath);
  const drive = /^\/([A-Za-z]):/.exec(typeof storage.path === 'string' ? storage.path : '');
  if (drive && /^[A-Za-z]:/.test(dir) && dir[0].toLowerCase() === drive[1].toLowerCase()) dir = drive[1] + dir.slice(1);
  while (p.dirname(dir) !== dir && p.basename(dir) !== 'User') dir = p.dirname(dir);
  return p.basename(dir) === 'User' ? p.dirname(dir) : '';
}

function bringToFront(vscode, log = () => {}, platform = process.platform, storage = null, run = null) {
  const cp = require('child_process');
  const ws = vscode.workspace.workspaceFile;
  const folder = (vscode.workspace.workspaceFolders || [])[0];
  const target = ws && ws.scheme !== 'untitled' ? ws : (!ws && folder ? folder.uri : null);
  if (!target || target.scheme !== 'file') return false;
  const name = platform === 'win32' ? 'code.cmd' : 'code';
  const root = vscode.env.appRoot || '';
  /* A remote server keeps it in its root, the macOS app under appRoot, and the Linux desktop build two levels up,
     beside resources/app. The Windows desktop build keeps resources/app in a folder named for its commit, beside
     Code.exe and bin, so there it is three levels up. */
  const remote = path.join(root, 'bin', 'remote-cli', name);
  const cli = [remote, path.join(root, 'bin', name), path.join(root, '..', '..', 'bin', name),
    ...(platform === 'win32' ? [path.join(root, '..', '..', '..', 'bin', name)] : [])]
    .find((p) => { try { return fs.statSync(p).isFile(); } catch (_) { return false; } });
  if (!cli) { log('open: no command line found to bring this window to the front'); return false; }
  /* On Windows a .cmd runs only through the shell, which takes the command as one line: each path is quoted, so that a
     space in it, as in the folder Microsoft VS Code is installed in, does not split it. */
  const quoted = (p) => (platform === 'win32' ? `"${p}"` : p);
  const data = cli === remote ? '' : userDataDirOf(storage, platform);
  if (cli !== remote && !data) log(`open: no user data folder above ${storage ? String(storage) : 'no storage folder'}; the command line is not given one`);
  const args = [...(data ? ['--user-data-dir', quoted(data)] : []), quoted(target.fsPath)];
  log(`open: bringing this window to the front: ${path.basename(cli)} ${args.join(' ')}`);
  (run || cp.execFile)(quoted(cli), args, { timeout: 15000, shell: platform === 'win32', windowsHide: true },
    (e) => { if (e) log('open: bringing this window to the front: ' + e.message); });
  return true;
}

module.exports = { createWindowOpen, bringToFront, userDataDirOf, OPEN_DIR, WAIT_MS, KEEP_MS, READY_MS, CLOSE_MS, MODEL_MS, SHOW_MS, LATER_MS, TELL_MS, FORMAT, KINDED };
