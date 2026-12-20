// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The watches of a Claude Code projects folder, <config>/projects, whose project folders each hold the transcripts of
 * one folder's conversations (sessions.js), for what the engine keeps of it (transcript-index.js). Each is
 * watch(root, { onEvent(kind, file), onError({ code, fatal }) }) -> { dispose }: `kind` is 'create', 'change' or
 * 'delete', or 'rename' where the system does not tell a file made from one removed; `file` the full path of the
 * transcript or project folder concerned. A watch with `fatal` set has stopped and hears nothing more.
 *
 *   nodeWatch    Node's fs.watch. On Linux a watch does not reach below its folder, so there is one for the projects
 *                folder, which hears of project folders made and removed, and one for each project folder, made as
 *                each appears; a project folder holds no folder whose changes the list reads. One that cannot be set up
 *                because the system has no room for another (ENOSPC, EMFILE, ENOMEM) stops them all, fatal: the
 *                caller reads the folder in full instead. On macOS and Windows one recursive watch, which the system
 *                keeps as a single stream.
 *   vscodeWatch  VS Code's file watcher, for the engine in a window: the transcripts one folder down. It does not say
 *                when it cannot watch, which the full reads of transcript-index.js find out.
 *
 * networkFs(statfs, root, platform) names the file system of `root` when it is one that sends no change events to a
 * watch here, as an NFS or SMB mount does; '' otherwise, and wherever that cannot be told (on macOS and Windows the
 * type numbers say nothing comparable).
 */
const fs = require('fs');
const path = require('path');

const NO_ROOM = new Set(['ENOSPC', 'EMFILE', 'ENFILE', 'ENOMEM']);
/* statfs(2) f_type of the file systems that do not send inotify events for changes made by other machines or by the
   server: NFS, SMB and CIFS, FUSE (sshfs and the like), 9P, Ceph, AFS, Coda. */
const NETWORK = new Map([[0x6969, 'nfs'], [0x517b, 'smb'], [0xff534d42, 'cifs'], [0xfe534d42, 'smb2'], [0x65735546, 'fuse'],
  [0x01021997, '9p'], [0x00c36400, 'ceph'], [0x5346414f, 'afs'], [0x73757245, 'coda']]);

function networkFs(statfs, root, platform = process.platform) {
  if (platform !== 'linux' || typeof statfs !== 'function') return '';
  try { return NETWORK.get(Number(statfs(root).type) >>> 0) || ''; } catch (_) { return ''; }
}

const close = (w) => { try { if (w) w.close(); } catch (_) { /* closed */ } };
const kindOf = (type) => (type === 'change' ? 'change' : 'rename');

function nodeWatch(root, { onEvent = () => {}, onError = () => {} } = {}, { fsx = fs, platform = process.platform } = {}) {
  const tell = (kind, file) => { try { onEvent(kind, file); } catch (_) { /* the caller's own */ } };
  let stopped = false;
  const stop = (e, all) => {
    if (stopped) return;
    stopped = true;
    all();
    try { onError({ code: (e && e.code) || String((e && e.message) || e || 'error'), fatal: true }); } catch (_) { /* the caller's own */ }
  };
  if (platform !== 'linux') {
    let w = null;
    try {
      w = fsx.watch(root, { recursive: true, persistent: false }, (type, name) => { if (name && !stopped) tell(kindOf(type), path.join(root, String(name))); });
      w.on('error', (e) => stop(e, () => close(w)));
    } catch (e) { stop(e, () => {}); }
    return { dispose() { stopped = true; close(w); } };
  }
  const kids = new Map();
  let top = null;
  const all = () => { close(top); for (const w of kids.values()) close(w); kids.clear(); };
  const watchDir = (name) => {
    if (stopped || kids.has(name)) return;
    const dir = path.join(root, name);
    let w;
    try {
      w = fsx.watch(dir, { persistent: false }, (type, file) => { if (file && !stopped) tell(kindOf(type), path.join(dir, String(file))); });
    } catch (e) {
      if (e && NO_ROOM.has(e.code)) stop(e, all);
      return;
    }
    /* A project folder removed ends its watch; the folder is told, for the caller to read it again. */
    w.on('error', () => { close(w); if (kids.get(name) === w) kids.delete(name); if (!stopped) tell('rename', dir); });
    kids.set(name, w);
  };
  try {
    top = fsx.watch(root, { persistent: false }, (type, name) => {
      if (!name || stopped) return;
      const n = String(name);
      let dir = false;
      try { dir = fsx.statSync(path.join(root, n)).isDirectory(); } catch (_) { dir = false; }
      if (dir) watchDir(n);
      else if (kids.has(n)) { close(kids.get(n)); kids.delete(n); }
      if (!stopped) tell('rename', path.join(root, n));
    });
    top.on('error', (e) => stop(e, all));
  } catch (e) {
    stop(e, all);
    return { dispose() { stopped = true; all(); } };
  }
  /* The projects folder is watched before its folders are read, so that one made meanwhile is told. */
  let names = [];
  try { names = fsx.readdirSync(root, { withFileTypes: true }).filter((d) => d.isDirectory() || d.isSymbolicLink()).map((d) => d.name); } catch (_) { names = []; }
  for (const n of names) watchDir(n);
  return { dispose() { stopped = true; all(); } };
}

function vscodeWatch(vscode, root, { onEvent = () => {} } = {}) {
  const w = vscode.workspace.createFileSystemWatcher(new vscode.RelativePattern(vscode.Uri.file(root), '**/*.jsonl'));
  /* Only a transcript of a project folder: those of sub-agents and tools are in a folder below it. */
  const depth = (uri) => {
    const rel = path.relative(root, uri && uri.fsPath ? uri.fsPath : '');
    return rel && !rel.startsWith('..') && !path.isAbsolute(rel) ? rel.split(/[\\/]+/).length : 0;
  };
  const on = (kind) => (uri) => { if (depth(uri) === 2) { try { onEvent(kind, uri.fsPath); } catch (_) { /* the caller's own */ } } };
  const subs = [w.onDidCreate(on('create')), w.onDidChange(on('change')), w.onDidDelete(on('delete'))];
  return { dispose() { for (const d of subs) { try { d.dispose(); } catch (_) { /* gone */ } } try { w.dispose(); } catch (_) { /* gone */ } } };
}

module.exports = { nodeWatch, vscodeWatch, networkFs, NETWORK };
