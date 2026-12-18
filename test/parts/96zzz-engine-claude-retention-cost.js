// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What a pass that keeps conversations from Claude Code's transcript cleanup (src/engines/claude/retention.js) costs in
 * a Claude Code folder with many project folders: the transcripts of the ids asked for are found with one listing of
 * each project folder, or for a few ids with one stat per id and folder, never with both per id; the event loop gets
 * turns while the folders are looked through; and the files found are those a stat of <folder>/<id>.jsonl finds, read
 * anew by every pass. The ids are made up and every folder is the check's own.
 */
const fs = require('fs');
const path = require('path');

module.exports = async (harness) => {
  const was = process.env.CLAUDE_CONFIG_DIR;
  process.env.CLAUDE_CONFIG_DIR = harness.tmp('default-claude-config-cost');
  try { await run(harness); } finally {
    if (was === undefined) delete process.env.CLAUDE_CONFIG_DIR; else process.env.CLAUDE_CONFIG_DIR = was;
  }
};

async function run({ ok, bad, eq, tmp }) {
  const retention = require('../../src/engines/claude/retention');
  const { STAT_IDS_MAX, FOLDERS_PER_TURN } = retention;
  const ID = (n) => `${String(n).padStart(8, '0')}-2222-4333-8444-${String(n).padStart(12, '0')}`;
  const noManaged = tmp('no-managed-cost');
  const line = (o) => JSON.stringify(o) + '\n';
  const body = (id) => line({ type: 'user', sessionId: id, cwd: '/work/app', message: { role: 'user', content: 'hello' }, uuid: `u-${id}` })
    + line({ type: 'assistant', sessionId: id, cwd: '/work/app', message: { role: 'assistant', content: [{ type: 'text', text: 'Hi.' }] }, uuid: `a-${id}` });
  const write = (file, text) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text); return file; };

  /* The sync stats and listings made under `root` while `fn` runs. */
  const counted = async (root, fn) => {
    const n = { stat: 0, readdir: 0 };
    const stat = fs.statSync, readdir = fs.readdirSync;
    const under = (p) => typeof p === 'string' && (p === root || p.startsWith(root + path.sep));
    fs.statSync = function (p, ...rest) { if (under(p)) n.stat++; return stat.call(this, p, ...rest); };
    fs.readdirSync = function (p, ...rest) { if (under(p)) n.readdir++; return readdir.call(this, p, ...rest); };
    try { n.result = await fn(); } finally { fs.statSync = stat; fs.readdirSync = readdir; }
    return n;
  };
  /* A pass over `ids` in `config`; the retention is long, so every transcript is fresh and nothing is moved. */
  const pass = (config, ids) => retention.keep({ entries: ids.map((id) => ({ id, configDir: config })), days: 3650, managed: noManaged });
  const filesOf = (r) => { const m = {}; for (const x of r.results) (m[x.id] = m[x.id] || []).push(x.outcome === 'missing' ? 'missing' : x.file); return m; };

  /* ── A Claude Code folder of many project folders, one transcript in each of the first 40 */
  const folders = 2 * FOLDERS_PER_TURN + 10;
  const config = tmp('claude-config-many');
  const projects = path.join(config, 'projects');
  for (let i = 0; i < folders; i++) fs.mkdirSync(path.join(projects, `-work-p${String(i).padStart(4, '0')}`), { recursive: true });
  const dirs = fs.readdirSync(projects).map((d) => path.join(projects, d));
  for (let i = 0; i < 40; i++) write(path.join(dirs[i * 3], `${ID(i)}.jsonl`), body(ID(i)));
  const found = (n) => Array.from({ length: n }, (_, i) => ID(i));
  const missing = (n) => Array.from({ length: n }, (_, i) => ID(1000 + i));

  {
    const few = await counted(config, () => pass(config, found(1)));
    eq([few.stat, few.readdir], [folders, 1], `one id: one stat in each of the ${folders} project folders, and one listing of the projects folder`);
    const at = await counted(config, () => pass(config, found(STAT_IDS_MAX)));
    eq([at.stat, at.readdir], [STAT_IDS_MAX * folders, 1], `${STAT_IDS_MAX} ids: a stat per id in each project folder, no project folder listed`);
    const more = await counted(config, () => pass(config, found(STAT_IDS_MAX + 1)));
    eq([more.stat, more.readdir], [STAT_IDS_MAX + 1, folders + 1], `${STAT_IDS_MAX + 1} ids: each project folder listed once, and a stat only for each transcript found`);
    const ten = await counted(config, () => pass(config, found(10)));
    const forty = await counted(config, () => pass(config, found(40)));
    eq([ten.stat, ten.readdir, forty.stat, forty.readdir], [10, folders + 1, 40, folders + 1],
      'ten ids and forty ids: the same listings, and the stats grow with the transcripts found, not with ids times folders');
    const gone = await counted(config, () => pass(config, missing(40)));
    eq([gone.stat, gone.readdir], [0, folders + 1], 'forty ids with no transcript: the listings alone, no stat');
    eq(gone.result.results.map((x) => x.outcome), Array(40).fill('missing'), 'and each of them is missing');
    const twice = await counted(config, () => retention.keep({ entries: [...found(10), ...found(10)].map((id) => ({ id, configDir: config })), days: 3650, managed: noManaged }));
    eq([twice.stat, twice.readdir], [10, folders + 1], 'an id asked for twice is looked for once');
    const r = forty.result;
    eq(r.results.map((x) => x.outcome), Array(40).fill('fresh'), 'the forty transcripts are found, each fresh');
    eq(r.results.map((x) => x.file), found(40).map((id, i) => path.join(dirs[i * 3], `${id}.jsonl`)), 'each at its path, in the order asked');
  }

  /* ── The event loop gets turns while the folders are looked through, also when no id has a transcript */
  for (const [what, ids] of [['a few ids', missing(1)], ['many ids', missing(40)]]) {
    let turns = 0, running = true;
    const tick = () => { turns++; if (running) setImmediate(tick); };
    setImmediate(tick);
    await pass(config, ids);
    running = false;
    const want = Math.floor((folders - 1) / FOLDERS_PER_TURN);
    if (turns >= want) ok(`${what} with no transcript: the event loop got ${turns} turns while ${folders} project folders were looked through (at least one per ${FOLDERS_PER_TURN})`);
    else bad(`${what} with no transcript: the event loop got ${turns} turns while ${folders} project folders were looked through, want at least ${want}`);
  }

  /* ── Which files count: those a stat of <folder>/<id>.jsonl finds, the same for a few ids as for many */
  {
    const c = tmp('claude-config-kinds');
    const p = path.join(c, 'projects');
    const a = path.join(p, '-work-a'), b = path.join(p, '-work-b'), d = path.join(p, '-work-d');
    const link = path.join(p, '-work-link'), notDir = path.join(p, '-work-file');
    const elsewhere = tmp('project-elsewhere');
    write(path.join(a, `${ID(1)}.jsonl`), body(ID(1)));
    write(path.join(b, `${ID(1)}.jsonl`), body(ID(1)));
    fs.mkdirSync(path.join(a, `${ID(2)}.jsonl`), { recursive: true });
    fs.mkdirSync(d, { recursive: true });
    fs.symlinkSync(path.join(a, 'nothing-here.jsonl'), path.join(d, `${ID(3)}.jsonl`));
    fs.symlinkSync(path.join(a, `${ID(1)}.jsonl`), path.join(d, `${ID(4)}.jsonl`));
    write(path.join(elsewhere, `${ID(5)}.jsonl`), body(ID(5)));
    fs.symlinkSync(elsewhere, link);
    write(path.join(p, 'loose.jsonl'), 'x\n');
    fs.symlinkSync(path.join(p, 'loose.jsonl'), notDir);
    const upper = ID(6).toUpperCase();
    write(path.join(b, `${upper}.jsonl`), body(upper));
    const ids = [1, 2, 3, 4, 5, 6].map(ID);
    /* What a stat says of each id in each project folder, in the order the folder lists them. */
    const projectDirs = fs.readdirSync(p, { withFileTypes: true }).filter((e) => e.isDirectory() || e.isSymbolicLink()).map((e) => path.join(p, e.name));
    const expected = {};
    for (const id of ids) {
      const files = projectDirs.map((dir) => path.join(dir, `${id}.jsonl`)).filter((f) => { try { return fs.statSync(f).isFile(); } catch (_) { return false; } });
      expected[id] = files.length ? files : ['missing'];
    }
    const many = await pass(c, ids);
    eq(filesOf(many), expected, 'many ids: a transcript in two folders counts twice; a folder named like a transcript, a dangling link and a link that is not a folder do not; a link to a transcript and a linked project folder do; a name differing in case counts only where the file system finds it');
    const one = {};
    for (const id of ids) Object.assign(one, filesOf(await pass(c, [id])));
    eq(one, expected, 'one id at a time: the same files');
    eq(ids.length > STAT_IDS_MAX, true, 'those were more ids than are looked for by stat, so both ways were taken');
  }

  /* ── Nothing is kept from one pass to the next */
  {
    const c = tmp('claude-config-anew');
    const p = path.join(c, 'projects');
    write(path.join(p, '-work-a', `${ID(1)}.jsonl`), body(ID(1)));
    const ids = [1, 2, 3, 4, 5, 6].map(ID);
    const first = filesOf(await pass(c, ids));
    eq([first[ID(1)].length, first[ID(2)]], [1, ['missing']], 'the first pass finds the one transcript there is');
    write(path.join(p, '-work-new', `${ID(2)}.jsonl`), body(ID(2)));
    write(path.join(p, '-work-a', `${ID(3)}.jsonl`), body(ID(3)));
    fs.unlinkSync(path.join(p, '-work-a', `${ID(1)}.jsonl`));
    const next = filesOf(await pass(c, ids));
    eq([next[ID(1)], next[ID(2)], next[ID(3)]], [['missing'], [path.join(p, '-work-new', `${ID(2)}.jsonl`)], [path.join(p, '-work-a', `${ID(3)}.jsonl`)]],
      'the next pass finds a transcript in a project folder made since, and one added to a folder, and no longer the one removed');
    const few = filesOf(await pass(c, [ID(2)]));
    eq(few[ID(2)], [path.join(p, '-work-new', `${ID(2)}.jsonl`)], 'so does a pass with a single id');
  }

  /* ── The engine works out its Claude Code folders once for a pass, however many conversations it keeps: they come from
     its channels, which read the window's Claude Code settings each time, and a session list keeps thousands */
  {
    const { createEngine } = require('../../src/engines/claude/index.js');
    const c = tmp('claude-config-engine-pass');
    fs.mkdirSync(path.join(c, 'projects', '-work-a'), { recursive: true });
    const n = { channels: 0, settings: 0 };
    const engine = createEngine({ env: { PATH: '/nowhere', HOME: tmp('engine-pass-home'), CLAUDE_CONFIG_DIR: c }, storageDir: tmp('engine-pass-store'), log: () => {},
      channels: () => { n.channels++; return [{ name: 'Fake', program: process.execPath, args: ['-e', ''], env: {} }]; },
      claudeSettings: () => { n.settings++; return {}; }, leftRunning: { scan: async () => ({ jobs: [], workers: [] }) } });
    const reads = async (count) => {
      n.channels = 0; n.settings = 0;
      const r = await engine.keepFromCleanup(Array.from({ length: count }, (_, i) => ID(5000 + i)), { folders: [] });
      return { channels: n.channels, settings: n.settings, missing: r && Array.isArray(r.results) ? r.results.filter((x) => x.outcome === 'missing').length : -1 };
    };
    try {
      const one = await reads(1), many = await reads(300);
      eq([one.missing, many.missing], [1, 300], 'the engine\'s pass looks for every conversation asked for in its Claude Code folder');
      eq([many.channels <= one.channels + 1, many.settings <= one.settings + 1, one.channels > 0], [true, true, true],
        `a pass that keeps 300 conversations reads the channels and the Claude Code settings no more often than a pass that keeps one conversation (${JSON.stringify({ one, many })})`);
    } finally { await engine.dispose(); }
  }
}
