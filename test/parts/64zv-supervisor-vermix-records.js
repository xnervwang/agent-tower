// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Two records in the supervisors' folder that windows of 1.1.0 write and read too, each taking turns with this build for
 * twenty rounds.
 *
 * When a supervisor's message reached a conversation (src/supervisors/typed.js arrived/): 1.1.0 writes the time alone and
 * reads the whole file as one number. After each arrival this build records, 1.1.0 reads its time, and this build's
 * readers read which supervisor sent it; after each arrival 1.1.0 records, this build reads its time and names no
 * supervisor for it. A file with the supervisor's key on its second line, as earlier builds wrote it, is still read.
 *
 * What a supervisor was told (src/supervisors/notices.js steward-notices/): 1.1.0 reads only the fields it knows, takes
 * a question it was told of by its words, and writes the record back with what it read. After this build tells the lead
 * of a question, 1.1.0 finds it told; after 1.1.0 writes the record back, this build neither reports again a turn it
 * reported after the supervisor's message nor tells the question again, and still knows the question by its row.
 *
 * What 1.1.0 does is copied here from its src/supervisors/typed.js and notices.js. Ids, titles and words are made up.
 */
const fs = require('fs');
const path = require('path');

const A = 'abcdef12-0000-4000-8000-0000000000b1', SUP = '99999999-0000-4000-8000-0000000000d3';

module.exports = async ({ eq, tmp, root }) => {
  const typed = require(path.join(root, 'src', 'supervisors', 'typed.js'));
  const notices = require(path.join(root, 'src', 'supervisors', 'notices.js'));
  const table = require(path.join(root, 'src', 'supervisors', 'table.js'));
  const keys = require(path.join(root, 'src', 'supervisors', 'keys.js'));
  const ROUNDS = 20;

  /* ── When a supervisor's message reached a conversation ── */
  {
    const dir = tmp('vermix-arrived');
    const file = path.join(dir, typed.ARRIVED_DIR, table.textHash(A));
    /* 1.1.0's writer and reader of the file (its typed.js createLastTyped). */
    const writeOld = (at) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, String(at) + '\n'); };
    const readOld = () => { try { const at = Number(fs.readFileSync(file, 'utf8')) || 0; return Date.now() - at < typed.KEEP_MS ? at : 0; } catch (_) { return 0; } };
    const subs = new Set();
    const mine = typed.createLastTyped({ onEvent: (fn) => { subs.add(fn); return { dispose: () => subs.delete(fn) }; }, dir });
    const arrive = (at) => { for (const fn of subs) fn({ key: A, ev: { type: 'userMessage', text: `Sent by the supervisor "Lead" (${SUP}) for the user:\nGo on.`, at } }); };
    let t = Date.now() - 3600000;
    let oldRead = 0, named = 0, oldTime = 0, oldUnnamed = 0;
    for (let i = 1; i <= ROUNDS; i++) {
      t += 1000;
      arrive(t);
      const other = typed.createLastTyped({ dir });
      if (readOld() === t) oldRead++;
      const from = other.arrivedFrom(A);
      if (from && from.s === SUP && from.at === t) named++;
      other.dispose();
      t += 1000;
      writeOld(t);
      const after = typed.createLastTyped({ dir });
      if (after.arrivedAt(A) === t) oldTime++;
      if (after.arrivedFrom(A) === null) oldUnnamed++;
      after.dispose();
    }
    mine.dispose();
    eq([oldRead, named], [ROUNDS, ROUNDS], `over ${ROUNDS} rounds, after each arrival this build records 1.1.0 reads its time, and this build's other readers name the supervisor that sent it`);
    eq([oldTime, oldUnnamed], [ROUNDS, ROUNDS], 'and after each arrival 1.1.0 records, this build reads its time and names no supervisor for it');
    const at = Date.now() - 60000;
    fs.writeFileSync(file, `${at}\n${SUP}\n`);
    const two = typed.createLastTyped({ dir });
    eq([two.arrivedAt(A), two.arrivedFrom(A)], [at, { s: SUP, at }], 'a file with the supervisor\'s key on its second line, as earlier builds wrote it, is still read');
    two.dispose();
  }

  /* ── What a supervisor was told ── */
  {
    let clock = 1.9e12;
    const dir = tmp('vermix-told');
    const supPlan = path.join(dir, `${SUP}.json`), plan = path.join(dir, `${A}.json`);
    const WORDS = 'Keep the old names?';
    fs.writeFileSync(supPlan, JSON.stringify({ nodes: [{ title: 'Lead the port', state: 'doing' }] }));
    fs.writeFileSync(plan, JSON.stringify({ nodes: [{ title: 'Port', state: 'doing' }, { title: 'Names', state: 'waiting', waitingOn: 'user', question: WORDS }] }));
    const toldFile = path.join(dir, notices.NOTICES_DIR, keys.fileNameOf(SUP) + '.json');
    /* 1.1.0 reads the record of what the supervisor was told with the fields it knows and writes it back (its notices.js
       toldOf and saveTold); a question is told when its words are not among the record's. */
    const obj = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});
    const readOld = () => { let d = null; try { d = JSON.parse(fs.readFileSync(toldFile, 'utf8')); } catch (_) { d = null; } d = d || {};
      return { asked: obj(d.asked), stalled: obj(d.stalled), closed: obj(d.closed), ended: obj(d.ended), unwatched: obj(d.unwatched) }; };
    /* The record is read again when its time changes, which moves in ticks of a few milliseconds: each write here is
       given a time of its own, as a write in another window comes at another moment. */
    let oldWrites = 0;
    const writeOld = () => {
      fs.writeFileSync(toldFile, JSON.stringify(readOld()) + '\n');
      const at = new Date(Date.now() - 3600000 + 1000 * ++oldWrites);
      fs.utimesSync(toldFile, at, at);
    };
    const oldTells = () => !(readOld().asked[A] || []).includes(WORDS);
    const row = { key: A, title: 'Port the parser', activity: 'stopped', running: true, open: true, plan, lastActiveAt: clock, endedAt: 0 };
    const rows = [{ key: SUP, title: 'Lead', activity: 'stopped', running: true, open: true, plan: supPlan }, row];
    let by = '';
    const sent = [];
    /* batchMs 0: every notice goes out as it comes, so each of the 20 turns is told in a message of its own. */
    const svc = notices.create({ dir, now: () => clock, sessions: () => rows, actsFor: (k) => k === SUP, started: () => by,
      batchMs: 0, send: async (k, text) => { sent.push(text); return true; } });
    const step = async (ms) => { clock += ms; await svc.pass(); };
    const turn = async () => {
      row.activity = 'working'; await step(3000);
      row.activity = 'stopped'; row.lastActiveAt = clock; row.endedAt = clock;
      await step(3000); await step(3000); await step(61000);
    };
    const count = (re) => sent.filter((t) => re.test(t)).length;
    table.setManaged(SUP, [A], { [A]: 'Port the parser' }, { dir, title: 'Lead', now: clock });
    await step(0); await step(3000); await step(61000);
    eq(count(/has a question for the user/), 1, 'set up: this build tells the lead of the question');
    let retold = 0;
    for (let i = 1; i <= ROUNDS; i++) {
      by = { s: SUP, at: clock };
      await turn();
      if (oldTells()) retold++;
      writeOld();
      await turn();
    }
    eq([retold, count(/finished its turn/), count(/has a question for the user/)], [0, ROUNDS, 1],
      `over ${ROUNDS} rounds of this build telling the lead and 1.1.0 writing the record back, 1.1.0 finds the question told, and this build reports one turn per message and never tells the question again`);
    fs.writeFileSync(plan, JSON.stringify({ nodes: [{ title: 'Port', state: 'doing' }, { title: 'Names', state: 'waiting', waitingOn: 'user', question: 'Keep the old token names?' }] }));
    await step(61000); await step(61000);
    eq([count(/has a question for the user/), count(/no longer asks/)], [1, 0], 'and new words for the same row are still not a new question');
  }
};
