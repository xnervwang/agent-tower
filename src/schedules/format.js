// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The format number and writer stamp every file of ~/.agent-tower/schedules/ carries, for builds of Agent Tower old and
 * new that read the same files. `format` is the layout of the file, an integer from 1; `writer` says which build wrote
 * it and from where: { build, version, installed, pid, procStart, machine, at }, the build the hash of the host's copy
 * (src/agent-host/install.js buildOf), `installed` when VS Code installed it (src/build-order.js), `procStart` the
 * writing process's start (src/supervisors/proc-start.js) and `machine` src/schedules/machine.js machineId().
 *
 * A file of a format newer than FORMAT, or of one that is not a number at all, is not understood here: it is shown and
 * left as it is, never written, removed or acted on, and the windows say Agent Tower needs updating. The conversation
 * host and the windows both use this file. No editor API here.
 *
 * FORMAT is the newest format this build reads. Files are written in the oldest format that holds them, so that the
 * builds before keep reading what they can still act on: a task that runs a command (kind 'command'), and every file of
 * it (its state, its records, its lists of conversations, its history lines), is COMMAND_FORMAT, which a build that
 * reads BASE_FORMAT only shows; such a build would otherwise take the command task for a prompt task and send its
 * message to the conversation it wakes. A prompt task's files and the windows' switch (enabled.json) stay BASE_FORMAT.
 *
 * `needs` lists what a task uses that came after the format it is written in; a task naming one this build does not
 * know (unknownNeeds) is read-only here as one of a newer format is, so that a build that knows command tasks but not a
 * later way of waking a conversation does not run one it cannot finish.
 */
const path = require('path');

const FORMAT = 2;
const BASE_FORMAT = 1;
const COMMAND_FORMAT = 2;
/* The needs this build knows: a command task that wakes an existing conversation, and one that starts a new one. */
const KNOWN_NEEDS = Object.freeze(['wake-conversation', 'wake-new', 'model-command']);

/* The format the files of task `task` are written in. */
const formatOf = (task) => (task && typeof task === 'object' && task.kind === 'command' ? COMMAND_FORMAT : BASE_FORMAT);

/* The needs of task `task` this build does not know; a `needs` that is not a list of words is not understood at all. */
function unknownNeeds(task) {
  if (!task || typeof task !== 'object' || task.needs === undefined) return [];
  if (!Array.isArray(task.needs)) return [String(task.needs)];
  return task.needs.map(String).filter((n) => !KNOWN_NEEDS.includes(n));
}

let own = null;
/* This build's { build, version, installed }, read once from the extension's own folder. */
function ownBuild() {
  if (own) return own;
  const root = path.join(__dirname, '..', '..');
  let build = '';
  try { build = require('../agent-host/install').buildOf(root); } catch (_) { build = ''; }
  const order = require('../build-order').buildOrder(root);
  own = { build, version: order.version, installed: order.installed };
  return own;
}

/* The writer stamp of a write made now by this process. `info` gives the build, version and install time where the
   caller knows them (the host, from its copy); the rest is read here. */
function writerStamp(info = {}, now = Date.now()) {
  const known = info && typeof info === 'object' && (info.build || info.version) ? info : ownBuild();
  let procStart = null;
  try { procStart = require('../supervisors/proc-start').startOf(process.pid); } catch (_) { procStart = null; }
  return { build: String(known.build || ''), version: String(known.version || ''), installed: Number(known.installed) || 0, pid: process.pid,
    procStart: procStart === null ? null : String(procStart), machine: require('./machine').machineId(), at: now };
}

/* Whether file contents `doc` are of a format this build does not understand. */
function tooNew(doc) {
  if (!doc || typeof doc !== 'object') return false;
  if (doc.format === undefined) return false;
  return !Number.isInteger(doc.format) || doc.format > FORMAT;
}

module.exports = { FORMAT, BASE_FORMAT, COMMAND_FORMAT, KNOWN_NEEDS, formatOf, unknownNeeds, writerStamp, tooNew };
