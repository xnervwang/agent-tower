// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The machine's record of the switchover to Agent Tower, ~/.agent-tower/switchover.json:
 *
 *   { "format": 1,
 *     "gathers": [{ "at", "stamp", "final", "shared", "counts": { <kind>: n }, "problems": n, "outcome" }],
 *     "done": "<time>" | null,
 *     "answer": { "pick": "uninstall" | "keep", "at", "ids": [<extension id>] } | null,
 *     "asking": { "pid", "host", "at" } | null,
 *     "told": "<time>" | null,
 *     "keys": "<time>" | null,
 *     "localKeys": "<time>" | null }
 *
 * `gathers` lists every gather a window ran here (run.js), newest last; `done` is set once there is nothing left to
 * gather: a final gather, run with none of the old extensions installed, went through without a problem, or nothing of
 * theirs was ever here. `answer` is what the user picked when asked whether to uninstall the old extensions, asked once
 * on this machine, and `asking` the extension host whose window shows the question now, so that a window starting
 * meanwhile does not ask too. `told` is when a window first said what came over, in that question or, with none of the
 * old extensions left to ask about, in a notice of its own, so that the notice is said once on this machine. `keys` is
 * when Agent Plus's commands in the key bindings were last looked for and renamed (gather.js gatherKeys): a machine
 * whose record was done before that step existed has it done once on its own (run.js). `localKeys` is when a remote
 * window said that the key bindings of the computer it is shown on are out of reach (index.js tellLocalKeys). It is
 * written whole to a temporary name and renamed into place, so a reader sees one or the other.
 */
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');

const FORMAT = 1;
/* A gather's record of its own is in its backup (gather.json and report.txt); this list only says when they ran. */
const MAX_GATHERS = 20;

const fileOf = (home = os.homedir()) => path.join(home, '.agent-tower', 'switchover.json');

const empty = () => ({ format: FORMAT, gathers: [], done: null, answer: null, asking: null, told: null, keys: null, localKeys: null });

/** The record, or an empty one when there is none or it does not parse. */
function read(home) {
  try {
    const d = JSON.parse(fs.readFileSync(fileOf(home), 'utf8'));
    if (!d || typeof d !== 'object' || Array.isArray(d)) return empty();
    return {
      format: FORMAT,
      gathers: Array.isArray(d.gathers) ? d.gathers.filter((g) => g && typeof g === 'object') : [],
      done: typeof d.done === 'string' && d.done ? d.done : null,
      answer: d.answer && typeof d.answer === 'object' && (d.answer.pick === 'uninstall' || d.answer.pick === 'keep') ? d.answer : null,
      asking: d.asking && typeof d.asking === 'object' && Number.isInteger(d.asking.pid) ? d.asking : null,
      told: typeof d.told === 'string' && d.told ? d.told : null,
      keys: typeof d.keys === 'string' && d.keys ? d.keys : null,
      localKeys: typeof d.localKeys === 'string' && d.localKeys ? d.localKeys : null,
    };
  } catch (_) { return empty(); }
}

/** Reads the record, lets `change(record)` change it, and writes it back. Returns what was written. */
function update(change, home) {
  const file = fileOf(home);
  const d = read(home);
  change(d);
  d.gathers = d.gathers.slice(-MAX_GATHERS);
  fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
  const tmp = `${file}.${process.pid}.${crypto.randomBytes(4).toString('hex')}.tmp`;
  try {
    fs.writeFileSync(tmp, `${JSON.stringify(d, null, 1)}\n`);
    fs.renameSync(tmp, file);
  } catch (e) {
    try { fs.unlinkSync(tmp); } catch (_) { /* never written */ }
    throw e;
  }
  return d;
}

module.exports = { FORMAT, fileOf, read, update };
