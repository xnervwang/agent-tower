// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What the Claude Code engine's list read of each transcript is kept in its folder for the machine (sessions.js
 * setListFolder), so that an engine started again lists without reading the transcripts that did not change: a list
 * made by a process started again, the conversation host's at each of its starts, has the same rows and opens no
 * transcript; one changed meanwhile is read again, alone; one deleted is gone from the list, and from the record once
 * it is written. The titles the files beside a transcript give are read again each time, since they change without the
 * transcript changing. Each listing runs in a process of its own; the transcripts are real files with made-up ids, the
 * folder is taken as one that cannot be watched, and no process has a conversation open.
 */
const cp = require('child_process');
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, bad, tmp, root }) => {
  const S = require(path.join(root, 'src', 'engines', 'claude', 'sessions.js'));
  const ID = (n) => `${String(n).padStart(8, '0')}-5e5e-4f4f-8a8a-${String(n).padStart(12, '0')}`;
  const U = (id, n) => `${id.slice(0, 8)}-0000-4000-8000-${String(n).padStart(12, '0')}`;
  const HOUR = 3600e3;
  const t0 = Date.now() - 72 * HOUR;
  const iso = (ms) => new Date(ms).toISOString();
  const line = (o) => JSON.stringify(o) + '\n';
  const work = fs.realpathSync(tmp('list-kept-work'));
  const alpha = path.join(work, 'alpha'), beta = path.join(work, 'beta');
  for (const d of [alpha, beta]) fs.mkdirSync(d, { recursive: true });
  const config = tmp('list-kept-config');
  const projects = path.join(config, 'projects');
  const projectOf = (dir) => path.join(projects, S.projectName(dir));
  const fileOf = (dir, n) => path.join(projectOf(dir), `${ID(n)}.jsonl`);
  const user = (id, cwd, at, text, o = {}) => line({ parentUuid: o.parent || null, isSidechain: false, cwd, sessionId: id, version: '2.1.346', entrypoint: o.entrypoint || 'cli',
    type: 'user', message: { role: 'user', content: text }, uuid: U(id, o.n || 1), timestamp: iso(at), ...(o.entrypoint ? { turnOrigin: 'sdk' } : { origin: { kind: 'human' } }), gitBranch: 'main' });
  const reply = (id, cwd, at, text, n = 2) => line({ parentUuid: U(id, n - 1), isSidechain: false, cwd, sessionId: id, version: '2.1.346', entrypoint: 'cli', type: 'assistant',
    message: { role: 'assistant', model: 'claude-fake-1', content: [{ type: 'text', text }], stop_reason: 'end_turn' }, uuid: U(id, n), timestamp: iso(at + 1000), gitBranch: 'main' });
  const filler = (id, cwd, at, count) => Array.from({ length: count }, (_, i) => reply(id, cwd, at + i, `Answer ${i}. ${'x'.repeat(1000)}`, 10 + i)).join('');
  const write = (dir, n, body, at) => {
    fs.mkdirSync(projectOf(dir), { recursive: true });
    fs.writeFileSync(fileOf(dir, n), body);
    const s = (at + 5000) / 1000;
    fs.utimesSync(fileOf(dir, n), s, s);
  };
  let at = t0;
  const next = () => (at += HOUR);
  /* 1: named by its first prompt. 2: renamed in its tail, and titled by Claude Code. 3: renamed before a tail longer
     than the list reads. 4: renamed in the record Claude Code keeps beside it. 5: titled by the user in Agent Tower. 6:
     a `claude -p` run, a background row. 7: no message at all. 8: in another folder. */
  let a = next(); write(alpha, 1, user(ID(1), alpha, a, 'Plain first prompt') + reply(ID(1), alpha, a, 'Done.'), a);
  a = next(); write(alpha, 2, user(ID(2), alpha, a, 'Second prompt') + reply(ID(2), alpha, a, 'Done.') + line({ type: 'ai-title', aiTitle: 'Generated title', sessionId: ID(2) })
    + line({ type: 'custom-title', customTitle: 'Renamed in the tail', sessionId: ID(2) }), a);
  a = next(); write(alpha, 3, user(ID(3), alpha, a, 'Third prompt') + line({ type: 'custom-title', customTitle: 'Renamed long ago', sessionId: ID(3) }) + filler(ID(3), alpha, a, 320), a);
  a = next(); write(alpha, 4, user(ID(4), alpha, a, 'Fourth prompt') + reply(ID(4), alpha, a, 'Done.'), a);
  fs.mkdirSync(path.join(projectOf(alpha), ID(4)), { recursive: true });
  fs.writeFileSync(path.join(projectOf(alpha), ID(4), 'custom-title.json'), JSON.stringify({ customTitle: 'Renamed beside it' }));
  a = next(); write(alpha, 5, user(ID(5), alpha, a, 'Fifth prompt') + reply(ID(5), alpha, a, 'Done.'), a);
  const plans = S.planDirOf(config);
  fs.mkdirSync(plans, { recursive: true });
  const userTitle = (title) => fs.writeFileSync(path.join(plans, `${ID(5)}.title.json`), JSON.stringify({ format: 1, title, by: 'user', at: t0, steward: '' }));
  userTitle('Titled by the user');
  a = next(); write(alpha, 6, user(ID(6), alpha, a, 'Run by a script', { entrypoint: 'sdk-cli' }) + reply(ID(6), alpha, a, 'Done.'), a);
  a = next(); write(alpha, 7, line({ type: 'summary', summary: 'Nothing said', leafUuid: U(ID(7), 1) }), a);
  a = next(); write(beta, 8, user(ID(8), beta, a, 'Elsewhere') + reply(ID(8), beta, a, 'Done.'), a);
  const old = (t0 - HOUR) / 1000;
  for (const d of [projectOf(alpha), projectOf(beta), projects]) fs.utimesSync(d, old, old);

  /* One listing in a process of its own: { folder, all, opened }, `opened` the transcripts it opened, by number. */
  const data = tmp('list-kept-data');
  const script = path.join(tmp('list-kept-script'), 'list.js');
  fs.writeFileSync(script, `'use strict';
const fs = require('fs'); const path = require('path');
const [root, config, data, projects, folder] = process.argv.slice(2);
const opened = [];
const { openSync } = fs;
fs.openSync = function (p, ...rest) { const s = String(p); if (s.startsWith(projects + path.sep) && s.endsWith('.jsonl')) opened.push(Number(path.basename(s).slice(0, 8))); return openSync.call(fs, p, ...rest); };
const { createEngine } = require(path.join(root, 'src', 'engines', 'claude', 'index.js'));
const env = { ...process.env, CLAUDE_CONFIG_DIR: config };
for (const k of ['CLAUDECODE', 'CLAUDE_CODE_SESSION_ID', 'CLAUDE_CODE_ENTRYPOINT']) delete env[k];
(async () => {
  const engine = createEngine({ env, dataDir: data, channels: () => [{ name: 'Kept', program: process.execPath, args: ['-e', ''], env: {} }], log: () => {},
    leftRunning: { scan: async () => ({ jobs: [], workers: [] }) }, transcriptIndex: { statfs: () => ({ type: 0x6969 }), platform: 'linux' } });
  const rows = (l) => l.map((r) => JSON.stringify(r)).sort();
  const inFolder = rows(await engine.listSessions({ folders: [folder] }));
  const all = rows(await engine.listSessions({ folders: [] }));
  await engine.dispose();
  process.stdout.write(JSON.stringify({ folder: inFolder, all, opened: [...new Set(opened)].sort((x, y) => x - y) }));
  process.exit(0);
})().catch((e) => { process.stdout.write(JSON.stringify({ error: String((e && e.stack) || e) })); process.exit(1); });
`);
  const list = () => {
    const r = cp.spawnSync(process.execPath, [script, root, config, data, projects, alpha], { encoding: 'utf8', timeout: 60000 });
    try { return JSON.parse(r.stdout); } catch (_) { return { error: `${r.status} ${r.stderr}` }; }
  };
  const ids = (rows) => rows.map((r) => JSON.parse(r).id);
  const row = (got, n) => (got.folder || []).map((r) => JSON.parse(r)).find((r) => r.id === ID(n)) || {};

  const first = list();
  if (first.error) { bad(`the first listing failed: ${first.error}`); return; }
  eq([ids(first.folder).length, ids(first.all).sort()], [6, [ID(1), ID(2), ID(3), ID(4), ID(5), ID(8)]], 'the folder lists its six conversations with messages, and the list without folders the other folder\'s too and not the background run');
  eq([row(first, 1).title, row(first, 2).title, row(first, 3).title, row(first, 4).title, row(first, 5).title, row(first, 6).kind],
    ['Plain first prompt', 'Renamed in the tail', 'Renamed long ago', 'Renamed beside it', 'Titled by the user', 'background'], 'each is named as its records and the files beside it say, and the run of a script is a background row');
  eq(first.opened.length >= 8, true, 'a first listing reads every transcript');

  const again = list();
  eq([again.folder, again.all], [first.folder, first.all], 'started again, the engine lists the same rows');
  eq(again.opened, [], 'without opening a transcript');

  userTitle('Titled again by the user');
  fs.writeFileSync(path.join(projectOf(alpha), ID(4), 'custom-title.json'), JSON.stringify({ customTitle: 'Renamed beside it again' }));
  const sides = list();
  eq([row(sides, 5).title, row(sides, 4).title, sides.opened], ['Titled again by the user', 'Renamed beside it again', []],
    'a title the files beside a transcript give is read again each time, though the transcript is not');

  a = next();
  fs.appendFileSync(fileOf(alpha, 1), user(ID(1), alpha, a, 'A later prompt', { parent: U(ID(1), 2), n: 3 }) + reply(ID(1), alpha, a, 'Later.', 4)
    + line({ type: 'custom-title', customTitle: 'Renamed at last', sessionId: ID(1) }));
  fs.unlinkSync(fileOf(alpha, 2));
  const changed = list();
  eq([changed.opened, row(changed, 1).title, row(changed, 1).lastActiveAt, ids(changed.folder).includes(ID(2))], [[1], 'Renamed at last', a + 1000, false],
    'a transcript written to meanwhile is read again, alone, and one deleted is gone');
  const keptFiles = () => {
    const dir = path.join(data, 'claude-list');
    const names = fs.existsSync(dir) ? fs.readdirSync(dir).filter((n) => /^\d+-[0-9a-f]+\.json$/.test(n)) : [];
    if (names.length !== 1) return null;
    const d = JSON.parse(fs.readFileSync(path.join(dir, names[0]), 'utf8'));
    return Object.values(d.files || {}).flatMap((x) => Object.keys(x).map((rel) => Number(path.basename(rel).slice(0, 8)))).sort((x, y) => x - y);
  };
  eq(keptFiles(), [1, 3, 4, 5, 6, 7, 8], 'the record holds one entry per transcript there is, and none for the deleted one');
  const last = list();
  eq([last.opened, last.folder], [[], changed.folder], 'and the next start reads none again');
  const dir = path.join(data, 'claude-list');
  const name = fs.existsSync(dir) ? fs.readdirSync(dir).find((n) => n.endsWith('.json')) : '';
  const body = name ? fs.readFileSync(path.join(dir, name), 'utf8') : 'Done.';
  eq([body.includes('Answer 1.'), body.includes('Done.')], [false, false], 'the record holds no record of a transcript, only what its rows show');
};
