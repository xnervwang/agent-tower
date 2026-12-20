// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Where the conversation host (src/agent-host/host.js) and its runners keep their files. Everything is under one
 * folder per machine user, ~/.agent-tower, or AGENT_TOWER_HOST_HOME when that is set (the tests point it into a
 * temporary folder). What belongs to one running machine is under run/<host name>/, so that machines sharing a home
 * folder over NFS keep apart:
 *
 *   run/<host>/                      0700
 *   run/<host>/host.sock             the fixed entry every window connects to (Linux and macOS)
 *   run/<host>/host.lock/            the single-instance lock: a folder made with mkdir, holding the instance id
 *   run/<host>/instances/<id>/       one running host: its secret (0600), state.json and log; once it hands its
 *                                    conversations over one by one (handoff.js), its own entry host.sock and
 *                                    retiring.json, which tells the next host where to reach it
 *   run/<host>/leases/               one file per open conversation (leases.js)
 *   run/<host>/runners/<id>/         one runner (runner.js): its socket, key, output segments and exit record, the
 *                                    stamp of the host that started it, and the engine's checkpoint of its program
 *                                    (runners.js)
 *   run/<host>/conversations/<hash>/ the events, history and open requests of each open conversation (journal.js)
 *   run/<host>/ssh-agent.sock        a link to the SSH agent socket of the window that connected last
 *   run/<host>/build.json            the newest build a window claimed, which windows start (handoff.js)
 *   run/<host>/carried.json          the messages a host left for the next one when it handed over (carried.js)
 *   run/<host>/stopped.json          the user stopped the host: no window starts one until the user needs it (stopped.js)
 *   run/<host>/host/<version>-<hash>/ the copy of the scripts a host of that version runs (install.js)
 *   run/<host>/runtime/<hash>/       a copy of the Node that runs them, when it came from VS Code's server (node.js)
 *   runner/<runner protocol>/<hash>/ the runner script of each build, named after its bytes (runners.js installRunner)
 *
 * The copies of the scripts and of Node are each machine's own: a host that starts removes those it does not run from
 * (main.js), which it can tell only of its own machine. Builds before these copies moved there kept them in host/ and
 * runtime/ beside run/ (legacyHost, legacyRuntime), which every machine on the home folder shared; a host removes those
 * only while no other machine has a folder under run/. A runner script, never rewritten, stays shared.
 *
 * On Windows the entry is the named pipe \\.\pipe\agent-tower-<hash>-host, <hash> taken from the user and the folder
 * above, and a runner's is \\.\pipe\agent-tower-runner-<hash>.
 */
const crypto = require('crypto');
const os = require('os');
const path = require('path');

/* The protocol versions this side speaks with the other end of the entry (wire.js hello): a window and a host
   settle on the highest both speak. */
const PROTOCOLS = Object.freeze({ min: 1, max: 1 });
/* The runner's protocol (runner.js), kept apart: runners outlive hosts. */
const RUNNER_PROTOCOL = 1;

/* The longest path a Unix socket can have, less a margin: 104 bytes on macOS, 108 on Linux. */
const SOCKET_PATH_MAX = 100;

function home(env = process.env) {
  return env.AGENT_TOWER_HOST_HOME ? path.resolve(env.AGENT_TOWER_HOST_HOME) : path.join(os.homedir(), '.agent-tower');
}

function hashOf(text) {
  return crypto.createHash('sha256').update(String(text)).digest('hex').slice(0, 16);
}

function userName() {
  try { return os.userInfo().username; } catch (_) { return process.env.USERNAME || process.env.USER || ''; }
}

/* The machine's name as a folder name: its first label, which keeps the socket's path short. */
function hostName() {
  return String(os.hostname() || 'localhost').split('.')[0].replace(/[^A-Za-z0-9_-]/g, '_').slice(0, 64) || 'localhost';
}

/* A Unix socket at `p`, or one in the system's temporary folder named after it when `p` is too long. */
function socketAt(p, name, platform = process.platform) {
  if (platform === 'win32') return `\\\\.\\pipe\\agent-tower-${name}-${hashOf(`${userName()}\0${p}`)}`;
  if (Buffer.byteLength(p) <= SOCKET_PATH_MAX) return p;
  return path.join(os.tmpdir(), `agent-tower-${name}-${hashOf(`${userName()}\0${p}`)}.sock`);
}

/* Every path of the host under `base`, for machine `machine` (by default this one). */
function dirs(base = home(), platform = process.platform, machine = hostName()) {
  const run = path.join(base, 'run', machine);
  return {
    base,
    run,
    socket: platform === 'win32' ? `\\\\.\\pipe\\agent-tower-${hashOf(`${userName()}\0${base}`)}-host` : socketAt(path.join(run, 'host.sock'), 'host', platform),
    lock: path.join(run, 'host.lock'),
    stopped: path.join(run, 'stopped.json'),
    instances: path.join(run, 'instances'),
    leases: path.join(run, 'leases'),
    runners: path.join(run, 'runners'),
    conversations: path.join(run, 'conversations'),
    sshAgent: path.join(run, 'ssh-agent.sock'),
    host: path.join(run, 'host'),
    runtime: path.join(run, 'runtime'),
    runner: path.join(base, 'runner', String(RUNNER_PROTOCOL)),
    legacyHost: path.join(base, 'host'),
    legacyRuntime: path.join(base, 'runtime'),
  };
}

/* The files of one host instance. `socket` is the entry of a host that hands its conversations over one by one, which
   only the next host connects to (on Windows a named pipe of its own). */
function instanceDirs(d, id, platform = process.platform) {
  const dir = path.join(d.instances, id);
  return { dir, secret: path.join(dir, 'secret'), state: path.join(dir, 'state.json'), log: path.join(dir, 'host.log'),
    socket: socketAt(path.join(dir, 'host.sock'), `host-${String(id).slice(0, 16)}`, platform), retiring: path.join(dir, 'retiring.json') };
}

/* The files of one runner. */
function runnerDirs(d, id, platform = process.platform) {
  const dir = path.join(d.runners, id);
  return { dir, socket: socketAt(path.join(dir, 'runner.sock'), 'runner', platform), key: path.join(dir, 'key'), exit: path.join(dir, 'exit.json'),
    meta: path.join(dir, 'runner.json'), stderr: path.join(dir, 'stderr.log'), checkpoint: path.join(dir, 'checkpoint.json'), host: path.join(dir, 'host.json') };
}

module.exports = { PROTOCOLS, RUNNER_PROTOCOL, home, dirs, instanceDirs, runnerDirs, hashOf, hostName, socketAt, SOCKET_PATH_MAX };
