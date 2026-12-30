// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The notice that two conversations of one git repository changed the same files (src/supervisors/overlap.js, the
 * `overlap` change of src/supervisors/notices.js), on real git repositories and worktrees:
 *
 *   - in two worktrees, the paths both branches changed, committed or not, go to the lead of each; a path both
 *     branches only took from the branch they were both cut from does not count, and neither does a path one of them
 *     alone changed;
 *   - in one working tree (two folders under one top-level folder), what each one changed during its own turns, once
 *     both changed something within the hour;
 *   - there, a file counts only when its content changed: not when it is written again as it was or only touched, nor
 *     an untracked folder in which a file was made and deleted again; a file made in or deleted from an untracked
 *     folder counts as that file, a file past the digest limit by its modification time; a file deleted in a turn
 *     counts for it even when another conversation of that working tree is read first; an untracked folder of 50k
 *     files, or one holding more bytes than its limit, is one entry by its own time, with nothing under it listed or
 *     read and no git command run into the first, and the time a turn end takes there is printed;
 *   - each pair and file is told once to each lead; files that overlap later are told alone, and a restart does not
 *     tell again what was told;
 *   - when the two have different leads, each lead is told, with the other conversation's lead named; a conversation
 *     no supervisor leads is named to the other's lead, and nobody is told on its behalf; a conversation last active
 *     more than an hour ago, and one whose folder is in no repository, take no part;
 *   - git runs only when a turn ends, with no shell, a timeout and no index lock, and a list of files is cut at its
 *     limit;
 *   - what overlaps now, told or not, is written beside the table (src/supervisors/overlap-marks.js) and read back as
 *     each conversation's marks, which the Supervisor panel draws as two sheets with the count of conversations and the
 *     dependency graph's model carries; they go once the two are no longer active within the hour.
 */
const cp = require('child_process');
const fs = require('fs');
const path = require('path');

const SUP = '64e3eeee-0000-4000-8000-0000000000a1', SUP2 = '64e3eeee-0000-4000-8000-0000000000a2';
const M = '64e3eeee-0000-4000-8000-0000000000b1', N = '64e3eeee-0000-4000-8000-0000000000b2';
const P = '64e3eeee-0000-4000-8000-0000000000b3', Q = '64e3eeee-0000-4000-8000-0000000000b4';
const R = '64e3eeee-0000-4000-8000-0000000000b5', U = '64e3eeee-0000-4000-8000-0000000000b6';
const V = '64e3eeee-0000-4000-8000-0000000000b7', X = '64e3eeee-0000-4000-8000-0000000000b8';
const MIN = 60000;
const GIT_ENV = { GIT_AUTHOR_NAME: 'Check', GIT_AUTHOR_EMAIL: 'check@example.com', GIT_COMMITTER_NAME: 'Check', GIT_COMMITTER_EMAIL: 'check@example.com' };
const real = (p) => { try { return fs.realpathSync.native(p); } catch (_) { return path.resolve(p); } };
const esc = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

module.exports = async ({ eq, tmp, root, wait, note }) => {
  const service = require(path.join(root, 'src', 'supervisors', 'service.js'));
  const table = require(path.join(root, 'src', 'supervisors', 'table.js'));
  let overlap = null;
  try { overlap = require(path.join(root, 'src', 'supervisors', 'overlap.js')); } catch (_) { overlap = null; }
  try { cp.execFileSync('git', ['--version'], { stdio: 'ignore' }); } catch (_) { note('64o3: git is not on the PATH here; not run'); return; }

  const git = (cwd, ...args) => cp.execFileSync('git', args, { cwd, encoding: 'utf8', env: { ...process.env, ...GIT_ENV }, stdio: ['ignore', 'pipe', 'pipe'] });
  const base = tmp('sup-overlap');
  const repo = path.join(base, 'repo');
  fs.mkdirSync(path.join(repo, 'sub'), { recursive: true });
  git(repo, 'init', '-q');
  git(repo, 'symbolic-ref', 'HEAD', 'refs/heads/main');
  for (const f of ['a.js', 'b.js', 'c.js', 'd.js', 'e.js', 'sub/keep.txt']) fs.writeFileSync(path.join(repo, f), `${f}\n`);
  git(repo, 'add', '-A');
  git(repo, 'commit', '-q', '-m', 'start');
  /* The branch the first two worktrees are cut from, ahead of main by a change to d.js. */
  git(repo, 'branch', 'int');
  const intTree = path.join(base, 'int');
  git(repo, 'worktree', 'add', '-q', intTree, 'int');
  fs.writeFileSync(path.join(intTree, 'd.js'), 'd.js on int\n');
  git(intTree, 'commit', '-q', '-am', 'int changes d.js');
  const tree = (name, from) => { const d = path.join(base, name); git(repo, 'worktree', 'add', '-q', '-b', name, d, from); return d; };
  const w1 = tree('one', 'int'), w2 = tree('two', 'int'), w3 = tree('three', 'main'), w4 = tree('four', 'main'), w5 = tree('five', 'main');
  const outside = tmp('sup-overlap-outside');

  const box = { clock: 2.3e12 };
  const dir = tmp('sup-overlap-table');
  const row = (key, title, cwd) => ({ key, title, cwd, activity: 'stopped', running: true, open: true, lastActiveAt: box.clock - MIN });
  const rows = [
    { key: SUP, title: 'Lead', activity: 'stopped', running: true, open: true, lastActiveAt: box.clock },
    { key: SUP2, title: 'Second lead', activity: 'stopped', running: true, open: true, lastActiveAt: box.clock },
    row(M, 'Build', w1), row(N, 'Docs', w2), row(P, 'Parser', repo), row(Q, 'Lexer', path.join(repo, 'sub')),
    row(R, 'Router', w3), row(U, 'Unled', w4), Object.assign(row(V, 'Old', w5), { lastActiveAt: box.clock - 120 * MIN }), row(X, 'Outside', outside),
  ];
  const byKey = (k) => rows.find((r) => r.key === k);
  const sent = [];
  let tracker = overlap ? overlap.create({ now: () => box.clock }) : null;
  const make = () => service.create({ dir, pid: process.pid, now: () => box.clock, sessions: () => rows, actsFor: (k) => k === SUP || k === SUP2, noticeBatchMs: 0,
    ...(tracker ? { overlaps: tracker } : {}),
    deliver: async (k, text) => { sent.push([k, text]); return { outcome: 'submitted', reason: '' }; }, confirm: async () => true });
  let svc = make();
  table.setManaged(SUP, [M, N, P, Q, V, X], { [M]: 'Build', [N]: 'Docs', [P]: 'Parser', [Q]: 'Lexer', [V]: 'Old', [X]: 'Outside' }, { dir, title: 'Lead', now: box.clock });
  table.setManaged(SUP2, [R], { [R]: 'Router' }, { dir, title: 'Second lead', now: box.clock });
  const pass = async (ms = 0) => { box.clock += ms; await svc.pass(); };
  /* What git is still reading after a turn's end, or, with no tracker to wait on, long enough for it. */
  const settle = async () => { if (tracker) await tracker.idle(); else await wait(1500); };
  await pass(0); await pass(61000);

  /* A turn of conversation `k`: seen working, `work` run meanwhile (with the turn's time on what it writes), then
     stopped, seen stopped and settled; and a pass a minute later, at which a notice may go out. */
  const touch = (file) => { const t = (box.clock - 1000) / 1000; fs.utimesSync(file, t, t); };
  const turn = async (k, work = () => {}) => {
    const r = byKey(k);
    r.activity = 'working'; await pass(3000);
    box.clock += 20000;
    work(touch);
    r.activity = 'stopped'; r.lastActiveAt = box.clock; await pass(3000); await pass(3000);
    await settle();
    await pass(61000);
  };
  const lines = (s) => sent.filter(([k]) => k === s).flatMap(([, t]) => t.split('\n')).filter((l) => /^- .*(have both changed|are still changing files|changed more files)/.test(l));
  const write = (d, f, text, t) => { const p = path.join(d, f); fs.writeFileSync(p, text); t(p); };

  try {
    /* ── Two worktrees ── */
    await turn(M, (t) => { write(w1, 'a.js', 'a.js by Build\n', t); git(w1, 'commit', '-q', '-am', 'Build changes a.js'); });
    eq(lines(SUP), [], 'one conversation changing a file alone brings no notice');
    await turn(N, (t) => { write(w2, 'a.js', 'a.js by Docs\n', t); write(w2, 'b.js', 'b.js by Docs\n', t); });
    const first = lines(SUP);
    eq(first.length, 1, 'once a conversation in another worktree changes the same file, the lead gets one line about the two');
    eq([new RegExp(`^- "Docs" \\(${N}\\), on branch two in ${esc(real(w2))}, and "Build" \\(${M}\\), on branch one in ${esc(real(w1))}, have both changed these files: a\\.js\\. `
      + 'These files will meet when the two branches are merged\\.$').test(first[0] || ''), /b\.js|d\.js/.test(first[0] || '')], [true, false],
    'it names both conversations, their branches and worktrees, and only a.js: not b.js, which one changed, nor d.js, which both took from the branch they were cut from');
    eq(/Now: idle/.test(sent.filter(([k]) => k === SUP).map(([, x]) => x).join('\n')), true, 'with the line about what the conversation does now, as other notices give it');

    await turn(M);
    await turn(N);
    eq(lines(SUP).length, 1, 'more turns with the same files in common tell nothing again');
    await turn(N, (t) => write(w2, 'c.js', 'c.js by Docs\n', t));
    await turn(M, (t) => write(w1, 'c.js', 'c.js by Build\n', t));
    const again = lines(SUP).slice(1);
    eq(again.length === 1 && new RegExp(`^- "Build" \\(${M}\\), on branch one in .*, and "Docs" \\(${N}\\), on branch two in .*, have both changed more files since you were told: c\\.js\\. `
      + 'These files will meet when the two branches are merged too\\.$').test(again[0]), true, 'a file they both change later is told alone, as more files since the last notice');

    /* ── One working tree ── */
    await turn(P, (t) => write(repo, 'e.js', 'e.js by Parser\n', t));
    eq(lines(SUP).length, 2, 'a conversation changing files alone in its working tree brings no notice');
    await turn(Q, (t) => write(repo, path.join('sub', 'g.js'), 'new\n', t));
    const shared = lines(SUP).slice(2);
    eq(shared.length === 1 && new RegExp(`^- "Lexer" \\(${Q}\\) and "Parser" \\(${P}\\) have both changed files in the last hour in the same working tree, ${esc(real(repo))}: `
      + '"Lexer" changed sub/g\\.js; "Parser" changed e\\.js\\.').test(shared[0]), true,
    'two conversations whose folders are in one working tree, each changing files in its own turn, are told as one working tree, with what each changed', shared);
    await turn(P, (t) => write(repo, 'e.js', 'e.js again\n', t));
    eq(lines(SUP).length, 3, 'nor again when one changes a file it was told of before');
    await turn(P, (t) => write(repo, path.join('sub', 'keep.txt'), 'kept by Parser\n', t));
    const tree2 = lines(SUP).slice(3);
    eq(tree2.length === 1 && new RegExp(`^- "Parser" \\(${P}\\) and "Lexer" \\(${Q}\\) are still changing files in the same working tree, ${esc(real(repo))}: since you were told, "Parser" changed sub/keep\\.txt\\.$`).test(tree2[0]),
      true, 'a file one of them changes later is told alone', tree2);

    /* ── The marks of what overlaps now ── */
    const marksMod = require(path.join(root, 'src', 'supervisors', 'overlap-marks.js'));
    const files = fs.readdirSync(dir).filter((n) => marksMod.NAME.test(n));
    eq(files, [marksMod.ownName()], 'the place that sends the notices writes what overlaps now in one file of its own beside the table');
    const marks = marksMod.read(dir, box.clock);
    const brief = (k) => (marks[k] || []).map((m) => [m.key, m.kind, m.files, m.both, m.root, m.branch, m.title]);
    eq([brief(M), brief(N)], [[[N, 'branch', ['a.js', 'c.js'], true, real(w2), 'two', 'Docs']], [[M, 'branch', ['a.js', 'c.js'], true, real(w1), 'one', 'Build']]],
      'the two worktrees have each other as a mark, with every file both branches changed, though both were told already, and where the other one is');
    eq([brief(P), brief(Q)], [[[Q, 'tree', ['sub/g.js'], false, real(repo), 'main', 'Lexer']], [[P, 'tree', ['e.js', 'sub/keep.txt'], false, real(repo), 'main', 'Parser']]],
      'the two in one working tree have each other, with no file in common: the other\'s files');
    const view = require(path.join(root, 'src', 'supervisors', 'view.js'));
    const keysMod = require(path.join(root, 'src', 'supervisors', 'keys.js'));
    const html = view.body(view.model(svc, keysMod.parse(SUP), { isOpen: () => true, overlaps: marks }));
    const markOf = (title) => { const li = html.split('<li ').find((x) => x.includes(`>${title}</a>`)) || ''; const m = /<span class="ovl" tabindex="0" aria-label="([^"]*)">.*?<span class="n">(\d+)<\/span>/.exec(li); return m ? [m[1], m[2]] : null; };
    eq([markOf('Build'), markOf('Parser'), markOf('Router')], [['Its changes overlap with 1 other conversation: Docs', '1'], ['Its changes overlap with 1 other conversation: Lexer', '1'], null],
      'the Supervisor panel draws two sheets and the count on the rows that overlap, focusable and named for a screen reader, and none on a row that does not');
    eq(/<span class="pophead">Its changes overlap with 1 other conversation<\/span><span class="popconv"><a href="#" data-open="[^"]+">Docs<\/a><\/span><span class="popsub">Branch two in [^<]+: these files meet when the two branches are merged<\/span><span class="popsub">Both changed:<\/span><span class="file">a\.js<\/span><span class="file">c\.js<\/span>/.test(html),
      true, 'its box says what the count counts first, then the other conversation, its branch and folder, and the files');
    const zh = view.body(view.model(svc, keysMod.parse(SUP), { isOpen: () => true, overlaps: marks, lang: 'zh-cn' }));
    eq(zh.includes('aria-label="\u6539\u52a8\u548c\u53e6\u5916 1 \u4e2a\u5bf9\u8bdd\u91cd\u53e0: Docs"'), true, 'in a Chinese editor its words are Chinese');
    const graphs = require(path.join(root, 'src', 'dep-graph.js'));
    const g = graphs.build({ convs: new Map([[M, { title: 'Build' }], [N, { title: 'Docs' }]]), overlaps: marks });
    eq([g.nodes.get(M).overlaps.map((m) => [m.key, m.title, m.n]), graphs.linksOf(g, M).overlaps.length], [[[N, 'Docs', 2]], 1],
      'the dependency graph\'s model and the agent map\'s links carry the same marks');
    eq(Object.keys(marksMod.read(dir, box.clock + 61 * MIN)), [], 'and once neither is active within the hour, no conversation has a mark');

    /* ── Two leads, no lead, too old, outside git ── */
    const before = lines(SUP).length;
    await turn(R, (t) => write(w3, 'a.js', 'a.js by Router\n', t));
    const toSup = lines(SUP).slice(before), toSup2 = lines(SUP2);
    eq([toSup.length, toSup2.length], [2, 2], 'a conversation another supervisor leads, changing a file two of this lead\'s conversations changed, is told to each lead, a line per pair');
    eq([toSup.every((l) => /You do not lead "Router"; its lead is the supervisor "Second lead"/.test(l)), toSup2.every((l) => /its lead is the supervisor "Lead"/.test(l)),
      toSup2.every((l) => new RegExp(`^- "Router" \\(${R}\\)`).test(l))], [true, true, true], 'each line names the other conversation\'s lead');
    const before2 = [lines(SUP).length, lines(SUP2).length];
    await turn(U, (t) => write(w4, 'b.js', 'b.js by Unled\n', t));
    const unled = lines(SUP).slice(before2[0]);
    eq([unled.length, unled.every((l) => new RegExp(`^- "Docs" \\(${N}\\).*b\\.js.*No supervisor leads "Unled"\\.$`).test(l)), lines(SUP2).length - before2[1]], [1, true, 0],
      'a conversation no supervisor leads is named to the lead of the other one, and nobody else is told');
    fs.writeFileSync(path.join(w5, 'a.js'), 'a.js by Old\n');
    await turn(X, (t) => write(outside, 'a.js', 'outside\n', t));
    eq(sent.flatMap(([, x]) => x.split('\n')).some((l) => /"Old"|"Outside"/.test(l) && /changed/.test(l)), false,
      'a conversation last active two hours ago and one whose folder is in no repository take no part');

    /* ── A restart tells nothing again ── */
    const told = lines(SUP).length;
    svc.dispose();
    tracker = overlap ? overlap.create({ now: () => box.clock }) : null;
    svc = make();
    await pass(0); await pass(61000);
    await turn(M);
    await turn(N);
    eq(lines(SUP).length, told, 'after a restart, what each lead was told is not told again');

    /* ── In one working tree, a file counts only when what it holds changed ── */
    if (overlap) {
      const same = path.join(base, 'same');
      fs.mkdirSync(path.join(same, 'logs'), { recursive: true });
      git(same, 'init', '-q');
      git(same, 'symbolic-ref', 'HEAD', 'refs/heads/main');
      for (const f of ['x.js', 'y.js', 'z.js', 'big.txt']) fs.writeFileSync(path.join(same, f), `${f}\n`);
      git(same, 'add', '-A');
      git(same, 'commit', '-q', '-m', 'start');
      /* Changed before either turn, so that git status names them: y.js is later written again as it is, z.js only
         touched; big.txt is longer than the digest limit given below. An untracked folder holds an old empty log. */
      fs.writeFileSync(path.join(same, 'y.js'), 'y.js earlier\n');
      fs.writeFileSync(path.join(same, 'z.js'), 'z.js earlier\n');
      fs.writeFileSync(path.join(same, 'big.txt'), 'b'.repeat(64));
      fs.writeFileSync(path.join(same, 'logs', 'app.log'), '');
      const clock = { t: 2.4e12 };
      const stamp = (f, ms) => fs.utimesSync(path.join(same, f), ms / 1000, ms / 1000);
      for (const f of ['x.js', 'y.js', 'z.js', 'big.txt', path.join('logs', 'app.log'), 'logs']) stamp(f, clock.t - 30 * MIN);
      const A = '64e3eeee-0000-4000-8000-0000000000c1', B = '64e3eeee-0000-4000-8000-0000000000c2';
      const people = [{ key: A, cwd: same, lastActiveAt: clock.t }, { key: B, cwd: same, lastActiveAt: clock.t }];
      const solo = overlap.create({ now: () => clock.t, maxHash: 32 });
      /* A turn of `k` 20 seconds long, `work(t)` writing with the turn's time t on what it changes; read a second after
         its end. The tree findings of that read: each conversation's touched files. */
      const turnOf = async (k, work) => {
        const from = clock.t;
        clock.t += 20000;
        work(clock.t - 1000);
        const end = clock.t;
        people.find((c) => c.key === k).lastActiveAt = end;
        clock.t += 1000;
        solo.ended({ key: k, cwd: same }, { from, at: end }, people);
        await solo.idle();
        clock.t += 5 * MIN;
        const f = solo.take().find((x) => x.kind === 'tree');
        return f ? f.files : {};
      };
      /* B has no read yet, so A's turn end reads B first: just after A's change, which must still count for A. */
      await turnOf(A, (t) => { fs.writeFileSync(path.join(same, 'x.js'), 'x.js by A\n'); stamp('x.js', t); });
      const b2 = (await turnOf(B, (t) => {
        fs.writeFileSync(path.join(same, 'logs', 'tmp.txt'), 'tmp');
        fs.unlinkSync(path.join(same, 'logs', 'tmp.txt'));
        stamp('logs', t);
        fs.writeFileSync(path.join(same, 'y.js'), 'y.js earlier\n');
        stamp('y.js', t);
        stamp('z.js', t);
      }))[B] || [];
      eq(b2.filter((p) => p.startsWith('logs')), [], 'a file made and deleted again in an untracked folder within a turn does not count the folder as changed');
      eq(b2.filter((p) => p === 'y.js' || p === 'z.js'), [], 'nor does a file written again as it was or only touched');
      const b3 = await turnOf(B, (t) => { fs.writeFileSync(path.join(same, 'y.js'), 'y.js by B\n'); stamp('y.js', t); });
      eq([(b3[B] || []).includes('y.js'), b3[A]], [true, ['x.js']], 'a file whose content changed counts, and the two are told as one working tree');
      const a4 = (await turnOf(A, (t) => { fs.writeFileSync(path.join(same, 'logs', 'new.txt'), 'new'); stamp(path.join('logs', 'new.txt'), t); stamp('logs', t); }))[A] || [];
      eq([a4.includes('logs/new.txt'), a4.includes('logs/')], [true, false], 'a file made in an untracked folder counts as that file, not as the folder');
      const b5 = (await turnOf(B, (t) => { fs.unlinkSync(path.join(same, 'logs', 'new.txt')); stamp('logs', t); }))[B] || [];
      eq([b5.includes('logs/new.txt'), b5.includes('logs/')], [true, false], 'and one deleted from it counts as that file too');
      const a6 = (await turnOf(A, (t) => { fs.writeFileSync(path.join(same, 'big.txt'), 'b'.repeat(64)); stamp('big.txt', t); }))[A] || [];
      eq(a6.includes('big.txt'), true, 'a file longer than the digest limit counts by its modification time alone');
      /* A third conversation there, active with no read yet, is read when A's turn ends, before A: after A's deletions. */
      people.push({ key: '64e3eeee-0000-4000-8000-0000000000c3', cwd: same, lastActiveAt: clock.t });
      const a7 = (await turnOf(A, (t) => { fs.unlinkSync(path.join(same, 'z.js')); fs.unlinkSync(path.join(same, 'logs', 'app.log')); stamp('logs', t); }))[A] || [];
      eq([a7.includes('z.js'), a7.includes('logs/app.log')], [true, true], 'a tracked or an untracked file deleted in a turn still counts for it when another conversation is read first');
      const crowd = path.join(base, 'crowd');
      fs.mkdirSync(path.join(crowd, 'new'), { recursive: true });
      git(crowd, 'init', '-q');
      for (let i = 0; i < 8; i++) fs.writeFileSync(path.join(crowd, 'new', `f${i}.txt`), 'x');
      const listed = await overlap.filesOf(crowd, { underFiles: 8 });
      const many = await overlap.filesOf(crowd, { underFiles: 7 });
      eq([listed && (listed.inside || []).length, listed && listed.whole, many && many.status, many && (many.inside || []).length, many && many.whole], [8, [], ['new/'], 0, ['new/']],
        'the files under an untracked folder are listed up to the limit; past it the folder is one entry and none of its files is listed');

      /* An untracked folder of 50k small files, one holding a file past the folder's byte limit, and the same
         repository without them, with the limits as shipped. */
      const shaped = (name) => {
        const d = path.join(base, name);
        fs.mkdirSync(d);
        git(d, 'init', '-q');
        git(d, 'symbolic-ref', 'HEAD', 'refs/heads/main');
        fs.writeFileSync(path.join(d, 'a.js'), 'a\n');
        git(d, 'add', '-A');
        git(d, 'commit', '-q', '-m', 'start');
        return d;
      };
      const vast = shaped('vast'), plain = shaped('plain');
      for (let i = 0; i < 50000; i++) {
        const sub = path.join(vast, 'deps', `p${Math.floor(i / 100)}`);
        if (i % 100 === 0) fs.mkdirSync(sub, { recursive: true });
        fs.writeFileSync(path.join(sub, `f${i}.js`), `module.exports = ${i};\n`);
      }
      const runsAt = () => solo.stats().runs;
      let r0 = runsAt();
      const wv = await overlap.filesOf(vast);
      const vastRuns = runsAt() - r0;
      r0 = runsAt();
      await overlap.filesOf(plain);
      const plainRuns = runsAt() - r0;
      eq([wv && wv.status, wv && wv.inside.length, wv && wv.whole, vastRuns], [['deps/'], 0, ['deps/'], plainRuns],
        'a folder of 50k files is one entry, with none of its files listed and no git command run into it');
      fs.mkdirSync(path.join(vast, 'blob'));
      /* 20 MiB, past the folder's limit of 16 MiB. */
      fs.writeFileSync(path.join(vast, 'blob', 'data.bin'), Buffer.alloc(20 * 1024 * 1024, 7));
      /* In each repository E changes a.js in a turn, then D's turn touches only the folders' own times. */
      const D = '64e3eeee-0000-4000-8000-0000000000d1', E = '64e3eeee-0000-4000-8000-0000000000d2';
      const stampIn = (d, f, ms) => fs.utimesSync(path.join(d, f), ms / 1000, ms / 1000);
      const turnIn = async (tracker, d, k, work) => {
        const from = clock.t;
        clock.t += 20000;
        work(clock.t - 1000);
        const end = clock.t;
        clock.t += 1000;
        const h0 = tracker.stats().hashed, t0 = process.hrtime.bigint();
        tracker.ended({ key: k, cwd: d }, { from, at: end }, [{ key: D, cwd: d, lastActiveAt: end }, { key: E, cwd: d, lastActiveAt: end }]);
        await tracker.idle();
        const ms = Number(process.hrtime.bigint() - t0) / 1e6;
        clock.t += 5 * MIN;
        const f = tracker.take().find((x) => x.kind === 'tree');
        return { ms, bytes: tracker.stats().hashed - h0, files: f ? f.files[k] : [] };
      };
      const cost = {};
      for (const [name, d] of [['vast', vast], ['plain', plain]]) {
        const tracker = overlap.create({ now: () => clock.t });
        await turnIn(tracker, d, E, (t) => { fs.writeFileSync(path.join(d, 'a.js'), 'a by E\n'); stampIn(d, 'a.js', t); });
        cost[name] = await turnIn(tracker, d, D, (t) => { if (d === vast) { stampIn(d, 'deps', t); stampIn(d, 'blob', t); } });
      }
      eq([cost.vast.files, cost.vast.bytes <= 64, overlap.UNDER_BYTES < 20 * 1024 * 1024], [['blob/', 'deps/'], true, true],
        'a folder past either limit counts as one entry by its own time, and nothing under it is read: only the small tracked file is', cost.vast);
      /* A record of the time, not a limit: a wall-clock limit fails now and then under load. */
      console.log(`  time  a turn end read a working tree with an untracked folder of 50k files and one holding a 20 MiB file in ${cost.vast.ms.toFixed(1)} ms, `
        + `the same working tree without them in ${cost.plain.ms.toFixed(1)} ms`);
    }

    /* ── What it costs ── */
    if (!tracker) { eq('no src/supervisors/overlap.js', 'a tracker of changed files', 'git runs only at the end of a turn'); return; }
    const runs = tracker.stats().runs;
    for (let i = 0; i < 5; i++) await pass(3000);
    eq(tracker.stats().runs, runs, 'passes with no turn ending run no git');
    await turn(X);
    eq(tracker.stats().runs, runs, 'a folder in no repository is not tried again at once');
    const opts = overlap.gitOptions();
    eq([opts.shell === undefined || opts.shell === false, opts.timeout > 0 && opts.timeout <= 30000, opts.env.GIT_OPTIONAL_LOCKS], [true, true, '0'],
      'git runs with no shell, a timeout and no optional index lock');
    const many = path.join(base, 'many');
    fs.mkdirSync(many);
    git(many, 'init', '-q');
    for (let i = 0; i < 8; i++) fs.writeFileSync(path.join(many, `f${i}.txt`), 'x');
    const cut = await overlap.filesOf(many, { maxFiles: 5 });
    eq([cut && cut.files.length, cut && cut.truncated, overlap.MAX_FILES >= 1000 && overlap.MAX_FILES <= 10000], [5, true, true], 'a list of files is cut at its limit, a few thousand');
  } finally { svc.dispose(); }
};
