// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Which Node runs the conversation host and its runners. Not simply the window's process.execPath: over Remote-SSH
 * that is the Node of one VS Code server version, whose folder VS Code removes when it updates; in a desktop window it
 * is VS Code's own program, which on Windows a long-running process would hold and keep VS Code from updating. In
 * order:
 *
 *   1. process.execPath is a plain Node (no process.versions.electron), as on every remote: a copy of it in
 *      runtime/<hash of its content>/, run from there.
 *   2. A Node 20 or later on PATH: its own path, not copied (a distribution's node may load libnode beside it).
 *   3. VS Code's program with ELECTRON_RUN_AS_NODE=1.
 *
 * pickNode() returns { command, env }, `env` being what the process needs on top of its environment.
 */
const childProcess = require('child_process');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { readJson, writeAtomic } = require('./files');

const OLDEST_MAJOR = 20;

function majorOf(text) {
  const m = /v?(\d+)\.\d+\.\d+/.exec(String(text || ''));
  return m ? Number(m[1]) : 0;
}

/* A Node of OLDEST_MAJOR or later on `PATH`, or ''. */
function nodeOnPath(env = process.env, platform = process.platform, run = childProcess.spawnSync) {
  const names = platform === 'win32' ? ['node.exe'] : ['node'];
  const dirs = String(env.PATH || env.Path || '').split(path.delimiter).filter(Boolean);
  for (const dir of dirs) {
    for (const n of names) {
      const p = path.join(dir, n);
      try {
        const st = fs.statSync(p);
        if (!st.isFile()) continue;
        if (platform !== 'win32') fs.accessSync(p, fs.constants.X_OK);
      } catch (_) { continue; }
      const r = run(p, ['--version'], { encoding: 'utf8', timeout: 5000, windowsHide: true, env: { ...env, ELECTRON_RUN_AS_NODE: '' } });
      if (r && r.status === 0 && majorOf(r.stdout) >= OLDEST_MAJOR) return p;
    }
  }
  return '';
}

function contentHash(file) {
  const h = crypto.createHash('sha256');
  const fd = fs.openSync(file, 'r');
  try {
    const buf = Buffer.alloc(1024 * 1024);
    for (;;) { const n = fs.readSync(fd, buf, 0, buf.length, null); if (!n) break; h.update(buf.subarray(0, n)); }
  } finally { fs.closeSync(fd); }
  return h.digest('hex').slice(0, 16);
}

/* The copy of the Node at `exe` under `runtimeDir`, made if it is not there. runtime/index.json remembers the hash of
   each file it has read (by path, size and time), so that the program is read once per VS Code server version. */
function copyRuntime(exe, runtimeDir) {
  const st = fs.statSync(exe);
  const index = path.join(runtimeDir, 'index.json');
  const seen = readJson(index) || {};
  const key = `${exe}|${st.size}|${st.mtimeMs}`;
  const hash = typeof seen[key] === 'string' ? seen[key] : contentHash(exe);
  const to = path.join(runtimeDir, hash, path.basename(exe));
  if (!fs.existsSync(to)) {
    fs.mkdirSync(path.dirname(to), { recursive: true, mode: 0o700 });
    const part = `${to}.${process.pid}.${crypto.randomBytes(4).toString('hex')}.tmp`;
    fs.copyFileSync(exe, part);
    fs.chmodSync(part, 0o755);
    try { fs.renameSync(part, to); } catch (e) { try { fs.unlinkSync(part); } catch (_) { /* gone */ } if (!fs.existsSync(to)) throw e; }
  }
  if (seen[key] !== hash) { seen[key] = hash; try { writeAtomic(index, JSON.stringify(seen)); } catch (_) { /* read again next time */ } }
  return to;
}

/*
 * deps: runtimeDir (dirs.js runtime); execPath, versions, env, platform and the two helpers above as test seams.
 */
function pickNode({ runtimeDir, execPath = process.execPath, versions = process.versions, env = process.env, platform = process.platform,
  onPath = nodeOnPath, copy = copyRuntime, log = () => {} } = {}) {
  if (!versions.electron) {
    try { return { command: copy(execPath, runtimeDir), env: {} }; } catch (e) { log(`copying ${execPath}: ${e.message}`); return { command: execPath, env: {} }; }
  }
  const found = onPath(env, platform);
  if (found) return { command: found, env: {} };
  return { command: execPath, env: { ELECTRON_RUN_AS_NODE: '1' } };
}

module.exports = { pickNode, nodeOnPath, copyRuntime, majorOf, OLDEST_MAJOR };
