// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * plan-row.js archive, which Archive Closed Rows runs (src/plan-archive.js), with each agent's plan_agent.js in a copy of
 * that agent's plugin (node build/copies.js makes them from shared/plugin/): it moves every subtree whose rows are all
 * closed, however recently and with or without a time, into the archive file the move a day after closing writes, with
 * the same placeholders and the same numbers; it leaves open rows and the closed rows over them; it writes nothing when
 * there is nothing to move; and no change another run makes at the same time is lost.
 */
const cp = require('child_process');
const fs = require('fs');
const path = require('path');

/* A made-up session id of each agent's shape. */
const AGENTS = {
  claude: 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeee1',
  codex: 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeee2',
  opencode: 'ses_0123456789abcdefArchiveNow',
  antigravity: 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeee3',
};

module.exports = async ({ eq, tmp, root }) => {
  const now = Date.now() / 1000;
  const iso = (sec) => new Date(sec * 1000).toISOString().replace(/\.\d+Z$/, '+00:00');
  const DAY = 86400;
  /* The closed rows closed `age` seconds ago. */
  const original = (age) => ({ nodes: [
    { title: 'Closed ' + 'x'.repeat(100), state: 'done', opened: iso(now - age - 3600), since: iso(now - age), closed: iso(now - age),
      note: 'kept in the archive', detail: 'all of it', children: [
        { title: 'Its child', state: 'dropped', since: iso(now - age - 60), closed: iso(now - age - 60), children: [] }] },
    { title: 'Closed over an open child', state: 'done', closed: iso(now - age), children: [{ title: 'Open', state: 'todo' }] },
    { title: 'Open parent', state: 'doing', children: [
      { title: 'Open sibling', state: 'todo' },
      { title: 'Closed child', state: 'dropped', closed: iso(now - age), note: 'why it was dropped' }] },
    { title: 'Last', state: 'todo' },
  ] });

  for (const [agent, SID] of Object.entries(AGENTS)) {
    const plugin = tmp(`archive-now-plugin-${agent}`);
    fs.cpSync(path.join(root, 'chat', `${agent}-plugin`, 'agent-work-plan'), plugin, { recursive: true });
    const script = path.join(plugin, 'hooks', 'plan-row.js');
    const read = (f) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch (_) { return null; } };
    const fresh = (name, doc) => {
      const data = tmp(`archive-now-${agent}-${name}`);
      const file = path.join(data, SID + '.json');
      if (doc) fs.writeFileSync(file, JSON.stringify(doc, null, 2));
      const closed = path.join(data, 'closed', SID + '.json');
      return { data, file, closed, main: () => read(file), archive: () => read(closed) };
    };
    const env = { ...process.env };
    const row = (p, ...args) => cp.spawnSync(process.execPath, [script, p.file, ...args], { encoding: 'utf8', env });
    const rowLater = (p, ...args) => new Promise((resolve) => {
      const c = cp.spawn(process.execPath, [script, p.file, ...args], { env });
      let out = '', err = '';
      c.stdout.on('data', (d) => { out += d; });
      c.stderr.on('data', (d) => { err += d; });
      c.on('close', (status) => resolve({ status, stdout: out, stderr: err }));
    });
    const rowsOf = (a) => (a && Array.isArray(a.nodes) ? a.nodes.map((n) => n.row) : null);
    const titles = (nodes) => (nodes || []).flatMap((n) => [n.title].concat(titles(n.children)));

    /* ── What is moved, and what is left ── */
    {
      const p = fresh('recent', original(60));
      const r = row(p, 'archive');
      const m = p.main();
      eq([r.status, r.stdout, r.stderr], [0, 'moved 3 closed rows to the archive: 1, 3.2\n', ''],
        `${agent}: archive says how many rows it moved and the numbers of the subtrees they were in`);
      eq([m.nodes.length, m.nodes[0], m.nodes[1].archived, m.nodes[1].children[0].state, m.nodes[2].archived, m.nodes[2].children[0].archived,
        m.nodes[2].children[1], m.nodes[3].archived],
      [4, { title: 'Closed ' + 'x'.repeat(72) + '…', state: 'done', archived: true }, undefined, 'todo', undefined, undefined,
        { title: 'Closed child', state: 'dropped', archived: true }, undefined],
      `${agent}: archive moves each whole closed subtree closed a minute ago, leaving a placeholder with its state and a title cut to 80; `
        + 'a closed row over an open one, an open parent with a closed child and the open rows stay');
      const a = p.archive();
      const first = a && a.nodes.find((n) => n.row === '1');
      eq([rowsOf(a), first && first.note, first && first.detail, first && first.children.map((c) => c.title)],
        [['1', '3.2'], 'kept in the archive', 'all of it', ['Its child']],
        `${agent}: the moved rows are in closed/<session id>.json with everything they had, each saying which row it was`);
      const before = [fs.readFileSync(p.file, 'utf8'), fs.readFileSync(p.closed, 'utf8'), fs.statSync(p.file).mtimeMs, fs.statSync(p.closed).mtimeMs];
      const again = row(p, 'archive');
      eq([again.status, again.stdout, fs.readFileSync(p.file, 'utf8'), fs.readFileSync(p.closed, 'utf8'), fs.statSync(p.file).mtimeMs,
        fs.statSync(p.closed).mtimeMs], [0, 'moved no rows: every closed row is in the archive already or has an open row under it\n', ...before],
      `${agent}: with nothing left to move, archive says so and writes neither file`);
    }

    /* ── The same move as a day after closing ── */
    {
      const old = original(3 * DAY);
      const byDay = fresh('by-day', old), now2 = fresh('by-archive', old);
      eq([row(byDay, 'set', '4', '--note', 'touched').status, row(now2, 'archive').status, row(now2, 'set', '4', '--note', 'touched').status], [0, 0, 0],
        `${agent}: the commands run`);
      eq([fs.readFileSync(now2.file, 'utf8'), fs.readFileSync(now2.closed, 'utf8')], [fs.readFileSync(byDay.file, 'utf8'), fs.readFileSync(byDay.closed, 'utf8')],
        `${agent}: archive leaves the plan and its archive byte for byte as the move of rows closed more than a day ago does`);
    }
    {
      const p = fresh('no-time', { nodes: [{ title: 'Closed with no time', state: 'done', children: [{ title: 'Nor this', state: 'dropped' }] },
        { title: 'Open', state: 'todo' }] });
      row(p, 'set', '2', '--note', 'touched');
      const kept = p.main().nodes[0].archived;
      const r = row(p, 'archive');
      eq([kept, r.stdout, p.main().nodes[0], rowsOf(p.archive())],
        [undefined, 'moved 2 closed rows to the archive: 1\n', { title: 'Closed with no time', state: 'done', archived: true }, ['1']],
        `${agent}: a closed subtree with no time stays through the move a day after closing, and archive moves it`);
      const back = row(p, 'set', '1', 'todo');
      eq([back.status, p.main().nodes[0].state, p.main().nodes[0].archived, p.main().nodes[0].children[0].title, p.archive()],
        [0, 'todo', undefined, 'Nor this', null], `${agent}: a row archive moved comes back when it is changed, as one moved after a day does`);
    }

    /* ── Writes at the same time ── */
    {
      const p = fresh('locked', original(60));
      const lock = p.file + '.lock';
      fs.mkdirSync(lock);
      const later = rowLater(p, 'archive');
      await new Promise((r) => setTimeout(r, 400));
      const doc = p.main();
      const unchanged = !fs.existsSync(p.closed) && JSON.stringify(doc) === JSON.stringify(original(60));
      doc.nodes.push({ title: 'Written while the lock was held', state: 'todo' });
      fs.writeFileSync(p.file, JSON.stringify(doc, null, 2));
      fs.rmdirSync(lock);
      const r = await later;
      const m = p.main();
      eq([unchanged, r.status, m.nodes.length, m.nodes[4].title, m.nodes[0].archived, rowsOf(p.archive())],
        [true, 0, 5, 'Written while the lock was held', true, ['1', '3.2']],
        `${agent}: archive waits for the plan's lock, then reads the plan as the other writer left it and keeps what it wrote`);
    }
    {
      const p = fresh('together', original(60));
      const adds = [1, 2, 3, 4, 5, 6].map((i) => rowLater(p, 'add', 'todo', `Added at the same time ${i}`));
      const archived = rowLater(p, 'archive');
      const all = await Promise.all(adds.concat([archived]));
      const m = p.main();
      const added = titles(m.nodes).filter((t) => t.startsWith('Added at the same time')).sort();
      eq([all.map((x) => x.status), added.length, m.nodes[0].archived, m.nodes[2].children[1].archived, rowsOf(p.archive())],
        [[0, 0, 0, 0, 0, 0, 0], 6, true, true, ['1', '3.2']],
        `${agent}: six rows added while archive runs are all in the plan, and the closed rows are in the archive`);
    }

    /* ── What it refuses ── */
    {
      const p = fresh('none');
      const r = row(p, 'archive');
      eq([r.status, /There is no plan at/.test(r.stderr), fs.existsSync(p.file), fs.existsSync(path.join(p.data, 'closed'))], [1, true, false, false],
        `${agent}: with no plan, archive refuses and starts none`);
    }
    {
      const doc = Object.assign({ format: 99 }, original(60));
      const p = fresh('newer', doc);
      const text = fs.readFileSync(p.file, 'utf8');
      const r = row(p, 'archive');
      eq([r.status, r.stdout, fs.readFileSync(p.file, 'utf8'), fs.existsSync(p.closed)], [1, '', text, false],
        `${agent}: a plan of a later format is left as it is`);
    }
  }
};
