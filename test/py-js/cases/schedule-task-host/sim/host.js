// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A stand-in for Agent Tower's conversation host in test/py-js/cases/schedule-task-*.json, Node's side.
 *
 * Node loads it first when NODE_OPTIONS says --require it, and it answers the requests the script under test writes
 * under AGENT_TOWER_HOST_HOME from a worker thread: the script's own thread waits for the answer in Atomics.wait, which stops
 * everything else on that thread. It answers as sitecustomize.py does for Python: a request whose call has "answer" with
 * that value (a string as the answer file's own text), one whose "answer" is null not at all once taken, and any other
 * refused with the request's own text as the reason.
 */
const fs = require('fs');
const path = require('path');
const { Worker, isMainThread } = require('worker_threads');

const NAME = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.json$/;
const isDict = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

function serve(folder) {
  const nap = new Int32Array(new SharedArrayBuffer(4));
  for (;;) {
    let names = [];
    try { names = fs.readdirSync(folder).sort(); } catch (_) { /* not made yet */ }
    for (const name of names) {
      if (!NAME.test(name)) continue;
      const file = path.join(folder, name);
      let text;
      try { text = fs.readFileSync(file, 'utf8'); } catch (_) { continue; }
      let req = null;
      try { req = JSON.parse(text); } catch (_) { /* refused with its text */ }
      const call = isDict(req) ? req.call : null;
      const given = isDict(call) && Object.prototype.hasOwnProperty.call(call, 'answer');
      if (!(given && call.answer === null)) {
        const answer = given ? call.answer : { outcome: 'refused', reason: text };
        const stem = file.slice(0, -'.json'.length);
        fs.writeFileSync(`${stem}.answer.tmp`, typeof answer === 'string' ? answer : JSON.stringify(answer));
        fs.renameSync(`${stem}.answer.tmp`, `${stem}.result.json`);
      }
      try { fs.unlinkSync(file); } catch (_) { /* already gone */ }
    }
    Atomics.wait(nap, 0, 0, 10);
  }
}

const home = process.env.AGENT_TOWER_HOST_HOME;
if (home) {
  if (isMainThread) new Worker(__filename).unref();
  else serve(path.join(home, 'schedules', 'requests'));
}
