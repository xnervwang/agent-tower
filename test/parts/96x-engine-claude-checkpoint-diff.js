// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What rewinding a Claude Code conversation's files to before one of its messages would do (src/engines/claude/
 * checkpoint-diff.js), the edit script and hunks it is shown with (line-diff.js), and the files a conversation changed
 * as session-changes.js reads them from the same checkpoints. The records are shaped like those of Claude Code 2.1.346
 * run with CLAUDE_CODE_ENABLE_SDK_FILE_CHECKPOINTING, with made-up ids, names and paths.
 */
const fs = require('fs');
const path = require('path');

const SID = '7d6c5b4a-3e2f-4a1b-9c8d-0e1f2a3b4c5d';
const U = (n) => `0b1c2d3e-4f50-4617-8293-a4b5c6d7e8${String(n).padStart(2, '0')}`;
const T0 = Date.parse('2026-12-11T10:00:00.000Z');
const iso = (ms) => new Date(T0 + ms).toISOString();

module.exports = async ({ eq, ok, bad, note, tmp, root }) => {
  const L = require(path.join(root, 'src', 'engines', 'claude', 'line-diff.js'));
  const C = require(path.join(root, 'src', 'engines', 'claude', 'checkpoint-diff.js'));
  const S = require(path.join(root, 'src', 'engines', 'claude', 'session-changes.js'));

  /* ---------- the edit script and its hunks ---------- */
  const ops = (a, b, o) => L.editScript(a, b, o).map((x) => x.op + x.line.replace(/\r/g, '\\r').replace(/\n$/, ''));
  eq(ops('a\nb\nc\n', 'a\nB\nc\nd\n'), [' a', '-b', '+B', ' c', '+d'], 'a changed line is removed and added, a new line added, the rest kept');
  eq([ops('t1\nt2\n', 't1\nt2'), ops('c1\r\nc2\r\n', 'c1\nc2\r\n')], [[' t1', '-t2', '+t2'], ['-c1\\r', '+c1', ' c2\\r']],
    'a line keeps its line end: a last line without one, and a CRLF line, are not the same as with LF');
  eq(ops('a\nb\nc\nd\n', 'w\nx\ny\nz\n', { maxEdits: 2 }), ['-a', '-b', '-c', '-d', '+w', '+x', '+y', '+z'], 'past the edit limit every line between the common ones is removed and added');
  {
    let seed = 11, wrong = 0;
    const rnd = (n) => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed % n; };
    const text = () => Array.from({ length: rnd(10) }, () => ['a\n', 'b\n', 'c\n', 'a'][rnd(4)]).join('');
    for (let t = 0; t < 400; t++) {
      const a = text(), b = text();
      const s = L.editScript(a, b);
      const la = L.linesWithEnds(a), lb = L.linesWithEnds(b);
      const lcs = Array.from({ length: la.length + 1 }, () => new Array(lb.length + 1).fill(0));
      for (let i = la.length - 1; i >= 0; i--) for (let j = lb.length - 1; j >= 0; j--) lcs[i][j] = la[i] === lb[j] ? lcs[i + 1][j + 1] + 1 : Math.max(lcs[i + 1][j], lcs[i][j + 1]);
      const edits = s.filter((x) => x.op !== ' ').length;
      if (s.filter((x) => x.op !== '+').map((x) => x.line).join('') !== a || s.filter((x) => x.op !== '-').map((x) => x.line).join('') !== b || edits !== la.length + lb.length - 2 * lcs[0][0]) wrong++;
    }
    eq(wrong, 0, 'the script gives back both texts and has as few edits as a longest common subsequence allows');
  }
  {
    const lines = (n, f) => Array.from({ length: n }, (_, i) => `${f(i)}\n`).join('');
    const a = lines(30, (i) => `l${i}`);
    const far = L.hunksOf(L.editScript(a, lines(30, (i) => (i === 3 || i === 20 ? `X${i}` : `l${i}`))));
    eq([far.hunks.split('\n').filter((l) => l.startsWith('@@')), far.added, far.removed], [['@@ -1,7 +1,7 @@', '@@ -18,7 +18,7 @@'], 2, 2], 'changes far apart are two hunks, each with three lines around it');
    const near = L.hunksOf(L.editScript(a, lines(30, (i) => (i === 3 || i === 9 ? `X${i}` : `l${i}`))));
    eq(near.hunks.split('\n').filter((l) => l.startsWith('@@')), ['@@ -1,13 +1,13 @@'], 'changes at most six lines apart share a hunk');
    eq(L.hunksOf(L.editScript('t1\nt2\n', 't1\nt2')).hunks, '@@ -1,2 +1,2 @@\n t1\n-t2\n+t2\n\\ No newline at end of file\n', 'a last line without a line end is followed by git\'s marker');
    eq([L.hunksOf(L.editScript('', 'a\nb\n')).hunks, L.hunksOf(L.editScript('a\n', '')).hunks, L.hunksOf(L.editScript('a\n', 'a\n'))], ['@@ -0,0 +1,2 @@\n+a\n+b\n', '@@ -1 +0,0 @@\n-a\n', { hunks: '', added: 0, removed: 0 }],
      'an empty side starts at line 0 with no lines, one line is written without a count, and no change has no hunks');
  }

  /* ---------- the checkpoint records ---------- */
  const b = (name, version, parentDir, at = 1) => ({ backupFileName: name, version, backupTime: iso(at), ...(parentDir ? { realParentDir: parentDir } : {}) });
  const snap = (message, files, update = false) => ({ type: 'file-history-snapshot', messageId: message, snapshot: { messageId: message, trackedFileBackups: files, timestamp: iso(0) }, isSnapshotUpdate: update });
  const delta = (message, p, backup) => ({ type: 'file-history-delta', messageId: `a-${message}`, snapshotMessageId: message, trackingPath: p, backup, timestamp: iso(2) });
  eq([C.checkpointOf(snap(U(1), { 'a.txt': b('aaaa@v1', 1), 'n.txt': b(null, 1), 'bad.txt': { backupFileName: '', version: 1 }, 'odd.txt': null })),
    C.checkpointOf(delta(U(1), 'd.txt', b('dddd@v1', 1, '/w'))), C.checkpointOf(snap(U(2), {}, true)).kind, C.checkpointOf({ type: 'user', uuid: U(3) }), C.checkpointOf({ type: 'file-history-delta', snapshotMessageId: U(1) })],
  [{ kind: 'snapshot', message: U(1), entries: [{ path: 'a.txt', name: 'aaaa@v1', version: 1, at: T0 + 1, parentDir: '' }, { path: 'n.txt', name: null, version: 1, at: T0 + 1, parentDir: '' }] },
    { kind: 'delta', message: U(1), entries: [{ path: 'd.txt', name: 'dddd@v1', version: 1, at: T0 + 1, parentDir: '/w' }] }, 'update', null, null],
  'a snapshot record gives each backup it names, a delta record its one, both for the message they belong to; a backup with no name, and any other record, give nothing');

  /* A conversation of four messages as the program records it: the first change of each file in a turn is a delta of
     that turn's message, and each later message's snapshot has every file tracked so far, as it is when it is sent. */
  const setup = (name) => {
    const w = path.join(tmp(name), 'work');
    const out = path.join(path.dirname(w), 'elsewhere');
    const config = path.join(path.dirname(w), 'config');
    const fh = path.join(config, 'file-history', SID);
    for (const d of [w, out, fh, path.join(config, 'projects', 'p')]) fs.mkdirSync(d, { recursive: true });
    const transcript = path.join(config, 'projects', 'p', `${SID}.jsonl`);
    const keep = (n, text) => fs.writeFileSync(path.join(fh, n), text);
    const put = (f, text) => { const p = path.join(w, f); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, text); };
    const write = (records) => fs.writeFileSync(transcript, `${records.map((r) => (typeof r === 'string' ? r : JSON.stringify(r))).join('\n')}\n`);
    return { w, out, config, fh, transcript, keep, put, write };
  };
  {
    const s = setup('rewind');
    const { w, out } = s;
    s.keep('e@v1', 'e1\ne2\ne3\n'); s.keep('e@v2', 'e1\nE2\ne3\n'); s.keep('e@v3', 'e1\nE2\nE3\n');
    s.keep('n@v2', 'n1\n'); s.keep('n@v3', 'N1\n');
    s.keep('o@v1', 'o1\n'); s.keep('o@v2', 'O1\n');
    s.keep('d@v1', 'd1\nd2\n'); s.keep('d@v2', 'D1\nd2\n');
    s.keep('x@v1', 'x1\nx2\n'); s.keep('x@v2', 'X1\nx2\n');
    s.keep('m@v2', 'n2\n');
    s.keep('l@v1', 'no newline'); s.keep('l@v2', 'NO newline');
    const O = '../elsewhere/o.txt';
    s.write([
      { type: 'user', uuid: U(1), message: { role: 'user', content: 'one' } },
      snap(U(1), {}),
      delta(U(1), 'edit.txt', b('e@v1', 1, w)), delta(U(1), 'new1.txt', b(null, 1, w)), delta(U(1), O, b('o@v1', 1, out)),
      snap(U(2), { 'edit.txt': b('e@v2', 2, w), 'new1.txt': b('n@v2', 2, w), [O]: b('o@v2', 2, out) }),
      delta(U(2), 'del.txt', b('d@v1', 1, w)),
      '{"type":"file-history-delta", not json',
      snap(U(3), { 'edit.txt': b('e@v3', 3, w), 'new1.txt': b('n@v2', 2, w), [O]: b('o@v2', 2, out), 'del.txt': b('d@v2', 2, w) }),
      delta(U(3), 'bashed.txt', b('x@v1', 1, w)), delta(U(3), 'new2.txt', b(null, 1, w)), delta(U(3), 'nonl.txt', b('l@v1', 1, w)),
      snap(U(4), { 'edit.txt': b('e@v3', 3, w), 'new1.txt': b('n@v3', 3, w), [O]: b('o@v2', 2, out), 'del.txt': b(null, 3, w), 'bashed.txt': b('x@v2', 2, w), 'new2.txt': b('m@v2', 2, w), 'nonl.txt': b('l@v2', 2, w) }),
    ]);
    s.put('edit.txt', 'e1\nE2\nE3\n'); s.put('new1.txt', 'N1\n'); s.put('bashed.txt', 'X1\nx2\n'); s.put('new2.txt', 'n2\n'); s.put('nonl.txt', 'NO newline');
    s.put('by-a-command.txt', 'made by a shell command\n');
    fs.writeFileSync(path.join(out, 'o.txt'), 'O1\n');
    const at = (n) => C.filesAt({ configDir: s.config, sessionId: SID, transcript: s.transcript, messageUuid: U(n), cwd: w });
    const rows = (files) => files.map((f) => [f.file, f.status, f.additions, f.deletions]);
    eq(await at(4), [], 'before the last message nothing would change: the files are as its checkpoint has them');
    const three = await at(3);
    eq(rows(three), [['new1.txt', 'modified', 1, 1], ['del.txt', 'added', 2, 0], ['bashed.txt', 'modified', 1, 1], ['new2.txt', 'deleted', 0, 1], ['nonl.txt', 'modified', 1, 1]],
      'a file is put back as the message\'s checkpoint has it, one first changed in its turn as it was before (a file that did not exist goes), in the order the files were first tracked; a file only a command made is not tracked');
    const one = await at(1);
    eq(rows(one), [['edit.txt', 'modified', 2, 2], ['new1.txt', 'deleted', 0, 1], [path.join(out, 'o.txt'), 'modified', 1, 1], ['del.txt', 'added', 2, 0], ['bashed.txt', 'modified', 1, 1], ['new2.txt', 'deleted', 0, 1], ['nonl.txt', 'modified', 1, 1]],
      'a file first changed after the message goes back to its lowest version; one outside the folder is named by its absolute path');
    const byName = Object.fromEntries(three.map((f) => [f.file, f.patch]));
    eq(byName['nonl.txt'], 'diff --git a/nonl.txt b/nonl.txt\nindex 05bd170..20cbb4d 100644\n--- a/nonl.txt\n+++ b/nonl.txt\n@@ -1 +1 @@\n-NO newline\n\\ No newline at end of file\n+no newline\n\\ No newline at end of file\n',
      'the patch goes from the file now to the file rewound, with git\'s header and blob names');
    eq([byName['del.txt'], byName['new2.txt']], ['diff --git a/del.txt b/del.txt\nnew file mode 100644\nindex 0000000..e6e85a3\n--- /dev/null\n+++ b/del.txt\n@@ -0,0 +1,2 @@\n+D1\n+d2\n',
      'diff --git a/new2.txt b/new2.txt\ndeleted file mode 100644\nindex 819d993..0000000\n--- a/new2.txt\n+++ /dev/null\n@@ -1 +0,0 @@\n-n2\n'], 'a file that comes back is new to the patch, one that goes is deleted from it');
    eq(one[2].patch.split('\n')[0], `diff --git a/${path.join(out, 'o.txt').split(path.sep).join('/').replace(/^\/+/, '')} b/${path.join(out, 'o.txt').split(path.sep).join('/').replace(/^\/+/, '')}`, 'a file outside the folder is named in the patch by its absolute path');
    for (const [n, want] of [[99, 'noCheckpoint'], ['', 'noCheckpoint']]) {
      try { await C.filesAt({ configDir: s.config, sessionId: SID, transcript: s.transcript, messageUuid: n === '' ? '' : U(n), cwd: w }); bad('a message with no checkpoint is refused'); } catch (e) { eq(e.code, want, `a message with no checkpoint is refused (${n === '' ? 'no id' : 'an id the transcript does not have'}), as the program refuses it`); }
    }
    try { await C.filesAt({ configDir: s.config, sessionId: SID, transcript: path.join(w, 'no-such.jsonl'), messageUuid: U(1), cwd: w }); bad('a transcript that is not there has no checkpoints'); } catch (e) { eq(e.code, 'noCheckpoint', 'a transcript that is not there has no checkpoints'); }

    /* session-changes reads the same records: each file is compared with its lowest version, from a delta. */
    const sc = S.createSessionChanges({ sessionId: () => SID, transcript: () => s.transcript, configDir: () => s.config, cwd: w });
    sc.dispose();
    const summary = await sc.count();
    eq(summary.files.map((f) => [path.relative(w, f.path), f.state, f.added, f.removed]),
      [['../elsewhere/o.txt', 'modified', 1, 1], ['bashed.txt', 'modified', 1, 1], ['del.txt', 'deleted', 0, 2], ['edit.txt', 'modified', 2, 2], ['new1.txt', 'created', 1, 0], ['new2.txt', 'created', 1, 0], ['nonl.txt', 'modified', 1, 1]],
      'the files a conversation changed are compared with their checkpoints from before its first change, which the program writes as delta records: a file made in an earlier turn is created, not changed since a later message');
  }
  {
    const s = setup('rewind-kinds');
    const { w } = s;
    const big = 'x'.repeat(C.MAX_BYTES + 10);
    s.keep('big@v1', `${big}\n`); s.keep('bin@v1', 'text\n'); s.keep('same@v1', 'same\n');
    s.write([snap(U(1), {}), delta(U(1), 'big.txt', b('big@v1', 1, w)), delta(U(1), 'bin.dat', b('bin@v1', 1, w)), delta(U(1), 'same.txt', b('same@v1', 1, w)),
      delta(U(1), 'lost.txt', b('lost@v1', 1, w)), delta(U(1), 'made.txt', b(null, 1, w)), delta(U(1), 'never.txt', b(null, 1, w))]);
    s.put('big.txt', `${big}y\n`); s.put('bin.dat', Buffer.from([116, 0, 1, 2])); s.put('same.txt', 'same\n'); s.put('lost.txt', 'now\n'); s.put('made.txt', 'made later\n');
    const files = await C.filesAt({ configDir: s.config, sessionId: SID, transcript: s.transcript, messageUuid: U(1), cwd: w });
    eq(files.map((f) => [f.file, f.status, f.additions, f.deletions, f.patch]), [['big.txt', 'modified', 0, 0, ''], ['bin.dat', 'modified', 0, 0, ''], ['lost.txt', 'unknown', 0, 0, ''], ['made.txt', 'skipped', 0, 0, '']],
      'a file larger than 4 MB or not text has its status only; one whose backup is gone is unknown, and while one is, a file that would go stays, as the program removes none then; unchanged files are left out');
  }
  {
    const s = setup('rewind-links');
    const { w } = s;
    const tracked = ['lk.txt', 'hl.txt', 'dir.txt', 'sub/y.txt', 'gone/x.txt', 'dangle.txt', 'same.txt', 'plain.txt', 'pf/q.txt', 'dl/s.txt', 'tl/deep/u.txt', '..dots.txt'];
    const keyOf = (p) => p.replace(/[/.]/g, '_');
    for (const p of tracked) s.keep(`${keyOf(p)}@v1`, `${keyOf(p)}1\n`);
    s.keep('same.txt@v1', 'same1\n');
    s.write([snap(U(1), {}), ...tracked.map((p) => delta(U(1), p, b(p === 'same.txt' ? 'same.txt@v1' : `${keyOf(p)}@v1`, 1, path.join(w, path.dirname(p))))), delta(U(1), 'made.txt', b(null, 1, w))]);
    s.put('target.txt', 'not lk\n'); s.put('same-target.txt', 'same1\n'); s.put('hl.txt', 'HL\n'); s.put('sub-real/y.txt', 'Y\n'); s.put('plain.txt', 'PLAIN\n'); s.put('made.txt', 'made\n');
    s.put('pf', 'a file where a folder was\n'); s.put('..dots.txt', 'DOTS\n');
    fs.mkdirSync(path.join(w, 'dir.txt'));
    fs.mkdirSync(path.join(w, 'tl-real'));
    let linked = true;
    try {
      fs.symlinkSync('target.txt', path.join(w, 'lk.txt'));
      fs.symlinkSync('same-target.txt', path.join(w, 'same.txt'));
      fs.symlinkSync('nothing-here.txt', path.join(w, 'dangle.txt'));
      fs.symlinkSync(path.join(w, 'sub-real'), path.join(w, 'sub'), 'dir');
      fs.linkSync(path.join(w, 'hl.txt'), path.join(w, 'hl-other.txt'));
      fs.symlinkSync(path.join(w, 'no-folder-here'), path.join(w, 'dl'), 'dir');
      fs.symlinkSync(path.join(w, 'tl-real'), path.join(w, 'tl'), 'dir');
    } catch (e) { linked = false; note(`links cannot be made here (${e.code}), so a rewind's refusals are not checked`); }
    if (linked) {
      const files = await C.filesAt({ configDir: s.config, sessionId: SID, transcript: s.transcript, messageUuid: U(1), cwd: w });
      eq(files.map((f) => [f.file, f.status, f.additions, f.deletions]), [['lk.txt', 'skipped', 0, 0], ['hl.txt', 'skipped', 0, 0], ['dir.txt', 'skipped', 0, 0], ['sub/y.txt', 'skipped', 0, 0], ['gone/x.txt', 'added', 1, 0], ['dangle.txt', 'skipped', 0, 0], ['plain.txt', 'modified', 1, 1],
        ['pf/q.txt', 'skipped', 0, 0], ['dl/s.txt', 'skipped', 0, 0], ['tl/deep/u.txt', 'skipped', 0, 0], ['..dots.txt', 'modified', 1, 1], ['made.txt', 'deleted', 0, 1]],
        'the program writes through no link: a symbolic link, a file with another hard link, a path that is not a file, a file whose folder is now a link elsewhere, a file where its folder was, a link to nothing as its folder, and a folder to make under a link elsewhere all stay; a folder that is gone is made again; a link that reads as the backup is left out; a name that starts with two dots is in the folder');
    }
  }
  {
    /* A copy of a conversation (the program's --fork-session) starts with a snapshot of each message it copies, its
       deltas folded in, and keeps its own backups: the same name can be another text in another conversation. */
    const s = setup('rewind-fork');
    const { w } = s;
    const FORK = '1a2b3c4d-5e6f-4071-8293-a4b5c6d7e8f9';
    const own = path.join(s.config, 'file-history', FORK);
    fs.mkdirSync(own, { recursive: true });
    s.keep('g@v2', 'G-of-the-original\n');
    fs.writeFileSync(path.join(own, 'g@v1'), 'g1\n'); fs.writeFileSync(path.join(own, 'g@v2'), 'G1\n');
    const transcript = path.join(s.config, 'projects', 'p', `${FORK}.jsonl`);
    fs.writeFileSync(transcript, `${[snap(U(1), {}), snap(U(3), { 'g.txt': b('g@v1', 1, w) }), snap(U(4), { 'g.txt': b('g@v2', 2, w) })].map((r) => JSON.stringify(r)).join('\n')}\n`);
    s.put('g.txt', 'G4\n');
    const at = (n) => C.filesAt({ configDir: s.config, sessionId: FORK, transcript, messageUuid: U(n), cwd: w });
    eq([(await at(4)).map((f) => f.patch.split('\n').slice(-3).join('|')), (await at(3)).map((f) => f.patch.split('\n').slice(-3).join('|')), (await at(1)).map((f) => f.file)],
      [['-G4|+G1|'], ['-G4|+g1|'], ['g.txt']], 'in a copy, a message of its own and one it copied go back to its own backups');
  }
  {
    /* A file a Write created in one turn and an Edit changed in the next: the program keeps its first version (no file)
       in a delta record and the next message's snapshot has its second. Without that delta, the Write's account says
       the file did not exist; a Write after the checkpoint does not. */
    const s = setup('rewind-created');
    const { w } = s;
    s.keep('g@v2', 'g1\n'); s.keep('g@v3', 'G1\n'); s.keep('h@v2', 'h-before\n');
    const create = (f, at) => ({ type: 'user', timestamp: iso(at), cwd: w, message: { role: 'user', content: [] }, toolUseResult: { type: 'create', filePath: path.join(w, f), content: 'x', structuredPatch: [], originalFile: null } });
    const later = (n, files) => ({ ...snap(U(n), files), snapshot: { messageId: U(n), trackedFileBackups: files, timestamp: iso(100 * n) } });
    const records = (withDelta) => [snap(U(1), {}), ...(withDelta ? [delta(U(1), 'g.txt', b(null, 1, w, 5))] : []), create('g.txt', 6),
      later(2, { 'g.txt': b('g@v2', 2, w, 200), 'h.txt': b('h@v2', 2, w, 200) }), create('h.txt', 250), later(3, { 'g.txt': b('g@v3', 3, w, 300), 'h.txt': b('h@v2', 2, w, 300) })];
    s.put('g.txt', 'G1\n'); s.put('h.txt', 'h-now\n');
    for (const withDelta of [true, false]) {
      s.write(records(withDelta));
      const sc = S.createSessionChanges({ sessionId: () => SID, transcript: () => s.transcript, configDir: () => s.config, cwd: w });
      sc.dispose();
      const summary = await sc.count();
      const g = await sc.text(path.join(w, 'g.txt'));
      const at = (n) => C.filesAt({ configDir: s.config, sessionId: SID, transcript: s.transcript, messageUuid: U(n), cwd: w });
      eq([summary.files.map((f) => [path.basename(f.path), f.state, f.added, f.removed]), [g.state, g.before, g.now], (await at(1)).map((f) => [f.file, f.status]), (await at(2)).map((f) => [f.file, f.status])],
        [[['g.txt', 'created', 1, 0], ['h.txt', 'modified', 1, 1]], ['created', null, 'G1\n'], [['g.txt', 'deleted'], ['h.txt', 'modified']], [['g.txt', 'modified'], ['h.txt', 'modified']]],
        `a file a Write created and a later turn changed is created, with nothing before it, and a rewind to before the Write removes it${withDelta ? '' : ', also when the delta record of its first version is missing'}; a Write after its checkpoint does not make it new`);
    }
  }
  {
    /* Before 2.1.346 a turn's first changes came as snapshot records of its message with isSnapshotUpdate. */
    const s = setup('rewind-older');
    const { w } = s;
    s.keep('a@v1', 'a1\n');
    s.write([snap(U(1), {}), snap(U(1), { 'a.txt': b('a@v1', 1, w), 'n.txt': b(null, 1, w) }, true), snap(U(2), { 'a.txt': b('a@v1', 1, w) })]);
    s.put('a.txt', 'A\n'); s.put('n.txt', 'new\n');
    const files = await C.filesAt({ configDir: s.config, sessionId: SID, transcript: s.transcript, messageUuid: U(1), cwd: w });
    eq(files.map((f) => [f.file, f.status]), [['a.txt', 'modified'], ['n.txt', 'deleted']], 'an older transcript\'s snapshot updates are a message\'s checkpoint too');
  }
};
