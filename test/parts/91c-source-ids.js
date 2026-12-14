// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * OpenCode's two source ids in the core (src/source-ids.js).
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, tmp, root }) => {
  const ids = require(path.join(root, 'src', 'source-ids.js'));
  const sources = require(path.join(root, 'src', 'sources.js'));
  const S = require(path.join(root, 'src', 'session-store.js'));
  const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  const before = process.env.AGENT_WORK_PLAN_HOME;
  const home = tmp('source-ids-home');
  process.env.AGENT_WORK_PLAN_HOME = home;
  const file = path.join(home, ids.FILE);
  const write = (text) => { fs.writeFileSync(file, text); const t = new Date(Date.now() + Math.random() * 1e6); fs.utimesSync(file, t, t); };
  try {
    eq([ids.opencodeId(), ids.canonical('opencode'), ids.canonical('opencode-plus'), ids.canonical('codex'), ids.same('opencode', 'opencode-plus'),
      ids.same('codex', 'opencode')], ['opencode-plus', 'opencode-plus', 'opencode-plus', 'codex', true, false],
    'without source-ids.json the earlier id is in use, and both of OpenCode\'s ids name one source');
    for (const [text, why] of [['{"format": 1, "opencode": "oc"}', 'an unknown id'], ['{"format": 2, "opencode": "opencode"}', 'another format'], ['nope', 'no JSON']]) {
      write(text);
      eq(ids.opencodeId(), 'opencode-plus', `source-ids.json with ${why} counts as the earlier id`);
    }
    write(JSON.stringify(ids.record(1)));
    eq([ids.opencodeId(), ids.canonical('opencode-plus'), JSON.parse(fs.readFileSync(file, 'utf8'))], ['opencode', 'opencode', { format: 1, opencode: 'opencode', at: 1 }],
      'a file holding what record() gives names the new id, which canonical() then gives for either');

    eq(pkg.agentTower.sourceIds, 2, 'package.json declares that this build reads both ids as one source');

    /* The registry */
    {
      const reg = new sources.Registry();
      const oc = { protocol: 1, id: 'opencode-plus', label: 'OpenCode', listConversations: () => [] };
      const added = reg.add(oc);
      const again = reg.add({ protocol: 1, id: 'opencode', label: 'OpenCode again', listConversations: () => [] });
      eq([added.ok, reg.get('opencode-plus') === oc, reg.get('opencode') === oc, (reg.entry('opencode') || {}).id, reg.get('codex'), again.ok, again.code],
        [true, true, true, 'opencode-plus', null, false, 'duplicate'],
        'a source registered under one of OpenCode\'s ids is found under the other, and a second OpenCode source is refused as a duplicate');
    }

    /* The session list's record */
    {
      const dir = tmp('source-ids-store');
      const { key } = S.projectOf(['/w/ids'], undefined);
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(path.join(dir, `${key}.json`), JSON.stringify({ format: 1, label: 'ids', groups: {}, sweepAt: 0, imported: { 'opencode-plus': 5, opencode: 7, codex: 3 },
        s: {
          [S.keyOf('opencode-plus', 'ses_A')]: { p: [true, 10], c: ['red', 30], r: 100 },
          [S.keyOf('opencode', 'ses_A')]: { p: [false, 20], c: ['blue', 25], r: 90, u: [true, 21] },
          [S.keyOf('opencode-plus', 'ses_B')]: { g: ['grp', 5] },
          [S.keyOf('codex', 't1')]: { p: [true, 1] },
        } }));
      let clock = 1000;
      const store = S.createStore({ dir, key, now: () => clock, localId: (id) => (ids.same(id, 'opencode') ? 'opencode' : id) });
      const a = store.record('opencode-plus', 'ses_A'), a2 = store.record('opencode', 'ses_A');
      eq([a.pinned, a.color, a.seenAt, a.unreadMark, a2.pinned, store.record('opencode-plus', 'ses_B').group, store.imported('opencode-plus'), store.imported('opencode'),
        store.keys().map((k) => k.join('/')).sort()],
      [false, 'red', 100, true, false, 'grp', 7, 7, ['codex/t1', 'opencode/ses_A', 'opencode/ses_B']],
      'after the move two records of one OpenCode conversation read as one: each field keeps its later change, the newest reply seen is the later one, either id finds it, and keys() lists it with the id the window registered');
      clock = 2000; store.pin([['opencode-plus', 'ses_B']], true); store.flush();
      const onDisk = Object.keys(JSON.parse(fs.readFileSync(path.join(dir, `${key}.json`), 'utf8')).s).sort();
      eq([onDisk, store.record('opencode', 'ses_B').pinned, store.record('opencode', 'ses_B').group],
        [[S.keyOf('codex', 't1'), S.keyOf('opencode', 'ses_A'), S.keyOf('opencode', 'ses_B')].sort(), true, 'grp'],
        'the next write keeps OpenCode\'s records under the new id only, and a change asked for under the earlier id lands there');
      eq(S.storeKey('opencode-plus', 'ses_B'), S.keyOf('opencode', 'ses_B'), 'storeKey() gives the key the file keeps a conversation under');
      store.dispose();
    }

    /* The supervisors' table, as the supervisors service has migrate() rewrite it on each pass */
    {
      const table = require(path.join(root, 'src', 'supervisors', 'table.js'));
      const dir = tmp('source-ids-supervisors');
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(path.join(dir, table.FILE), JSON.stringify({ version: table.VERSION, stewards: {
        'opencode-plus:ses_SUP': { manages: ['opencode-plus:ses_A'], names: { 'opencode-plus:ses_A': 'Old name' }, since: { 'opencode-plus:ses_A': 100 }, at: 1, title: 'Old title' },
        'opencode:ses_SUP': { manages: ['opencode:ses_A'], names: { 'opencode:ses_A': 'New name' }, since: { 'opencode:ses_A': 200 }, at: 2, title: 'New title' },
      } }));
      const moved = table.migrate(dir, { now: 5000 });
      const raw = fs.readFileSync(path.join(dir, table.FILE), 'utf8');
      const sup = JSON.parse(raw).stewards['opencode:ses_SUP'] || {};
      const read = table.read(dir)['opencode:ses_SUP'] || {};
      eq([moved, raw.includes('opencode-plus:'), Object.keys(JSON.parse(raw).stewards), sup.manages, sup.names, read.title, read.since, table.migrate(dir, { now: 6000 })],
        [true, false, ['opencode:ses_SUP'], ['opencode:ses_A'], { 'opencode:ses_A': 'New name' }, 'New title', { 'opencode:ses_A': 100 }, false],
        'once the new id is in use, migrate() writes the table under it alone: of two entries for one supervisor the one under the new key is kept, with the earlier start time, and a second pass has nothing to write');
    }
  } finally {
    try { fs.unlinkSync(file); } catch (_) { /* gone */ }
    process.env.AGENT_WORK_PLAN_HOME = before;
  }
};
