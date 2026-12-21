// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The host's copy (src/agent-host/install.js) when the folder it goes to is there but not a whole copy, as a removal
 * that stopped part way leaves one: without its main.js, without its manifest, with a manifest of another build, or
 * without one of its other files. install() puts a whole copy in its place and returns it. Two windows that make the
 * same copy at once are played by renames done between this one's own (fs.renameSync wrapped): a whole copy another
 * window put in place is kept. Windows refusing to move a folder a file in it is open in is played by a rename of the
 * broken folder that fails with EPERM: the copy goes beside it under a name main.js reads the build from, which the
 * next install() returns, and which a host that runs from neither removes. A host that removes the copies it does not
 * run from (main.js pruneHosts) moves each aside first, so one whose removal stops part way leaves no broken copy
 * under the name a window installs to.
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, bad, tmp, root }) => {
  const H = (f) => require(path.join(root, 'src', 'agent-host', f));
  const { install, COPY_NAME } = H('install.js');
  const { dirs } = H('dirs.js');
  const main = H('main.js');
  const V = '9.9.9';
  /* pruneHosts with no copy too young to remove. A copy made a moment ago can be younger than 0 ms: its time comes from
     the file system and Date.now() from the process, and on a virtual machine the two can disagree by a little. */
  const EVERY_AGE = { young: -Infinity };

  /* A stand-in extension with a few files of the places install.js copies. */
  const ext = tmp('copy-ext');
  const put = (rel, text) => { const f = path.join(ext, ...rel.split('/')); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, text); };
  put('package.json', JSON.stringify({ name: 'agent-tower', version: V }));
  put('src/agent-host/main.js', '// main\n');
  put('src/agent-host/host.js', '// host\n');
  put('src/engines/index.js', '// engines\n');
  put('chat/src/paths.js', '// paths\n');
  const OWN = ['chat/src/paths.js', 'package.json', 'src/agent-host/host.js', 'src/agent-host/main.js', 'src/engines/index.js'];

  const filesIn = (dir) => {
    const out = [];
    const walk = (rel) => {
      const abs = path.join(dir, ...rel);
      let st;
      try { st = fs.statSync(abs); } catch (_) { return; }
      if (st.isDirectory()) for (const n of fs.readdirSync(abs)) walk([...rel, n]);
      else out.push(rel.join('/'));
    };
    walk([]);
    return out.sort();
  };
  /* Whether `dir` holds the stand-in's files as they are and a manifest of build `build`, and nothing else but `extra`. */
  const wholeAt = (dir, build, extra = []) => {
    try {
      const m = JSON.parse(fs.readFileSync(path.join(dir, 'MANIFEST.json'), 'utf8'));
      const same = OWN.every((f) => fs.readFileSync(path.join(dir, ...f.split('/')), 'utf8') === fs.readFileSync(path.join(ext, ...f.split('/')), 'utf8'));
      return m.hash === build && same && JSON.stringify(filesIn(dir)) === JSON.stringify([...OWN, 'MANIFEST.json', ...extra].sort());
    } catch (_) { return false; }
  };
  const at = (name) => { const d = dirs(tmp(name)); return { d, hostDir: d.host }; };
  const installAt = (hostDir) => install({ root: ext, hostDir, version: V });
  const tried = (f) => { try { return { r: f() }; } catch (e) { return { threw: (e && e.code) || String(e) }; } };
  const left = (hostDir) => { try { return fs.readdirSync(hostDir).sort(); } catch (_) { return []; } };
  /* Runs `f` with fs[name] replaced by `wrap(real)`. */
  const withFs = (name, wrap, f) => {
    const real = fs[name];
    fs[name] = wrap(real);
    try { return f(); } finally { fs[name] = real; }
  };
  const refused = (code) => Object.assign(new Error(`${code}: refused`), { code });
  /* The build main.js reads from a copy's folder name. */
  const buildIn = (n) => (COPY_NAME ? (COPY_NAME.exec(n) || [])[1] : 'install.js has no COPY_NAME');

  /* ── A whole copy is found, not made again ── */
  let build = '';
  let name = '';
  try {
    const { hostDir } = at('copy-whole');
    const first = installAt(hostDir);
    build = first.build;
    name = path.basename(first.dir);
    const ino = fs.statSync(first.dir).ino;
    const again = installAt(hostDir);
    eq([name, buildIn(name), wholeAt(first.dir, build), first.main, again.dir, fs.statSync(again.dir).ino === ino, left(hostDir)],
      [`${V}-${build}`, build, true, path.join(first.dir, 'src', 'agent-host', 'main.js'), first.dir, true, [name]],
      'install() copies the files into <version>-<hash>, and a second install() returns that copy as it is');
  } catch (e) { bad(`a whole copy: ${(e && e.stack) || e}`); }

  /* ── A copy that lost files: replaced by a whole one under its own name ── */
  const broken = [
    ['without its main.js', (dir) => fs.rmSync(path.join(dir, 'src', 'agent-host', 'main.js'))],
    ['without its manifest', (dir) => fs.rmSync(path.join(dir, 'MANIFEST.json'))],
    ['with the manifest of another build', (dir) => { const f = path.join(dir, 'MANIFEST.json'); fs.writeFileSync(f, JSON.stringify({ ...JSON.parse(fs.readFileSync(f, 'utf8')), hash: '000000000000' })); }],
    ['without one of its other files, its main.js and manifest still there', (dir) => fs.rmSync(path.join(dir, 'chat'), { recursive: true })],
  ];
  for (const [what, breakIt] of broken) {
    try {
      const { hostDir } = at('copy-broken');
      const first = installAt(hostDir);
      breakIt(first.dir);
      const t = tried(() => installAt(hostDir));
      eq(t.r ? [t.r.dir, t.r.main, wholeAt(t.r.dir, build), left(hostDir)] : t,
        [first.dir, first.main, true, [name]],
        `a copy folder ${what} is replaced by a whole copy under the same name, and nothing else is left in the host folder`);
    } catch (e) { bad(`a copy ${what}: ${(e && e.stack) || e}`); }
  }

  /* ── Another window put its whole copy in place just before this one's rename ── */
  try {
    const { hostDir } = at('copy-race-first');
    const first = installAt(hostDir);
    fs.rmSync(first.main);
    const theirs = installAt(tmp('copy-race-other')).dir;
    fs.writeFileSync(path.join(theirs, 'theirs.txt'), '');
    const away = path.join(tmp('copy-race-away'), 'broken');
    let played = false;
    const t = withFs('renameSync', (real) => (a, b) => {
      if (!played && b === first.dir && String(a).endsWith('.tmp')) { played = true; real(first.dir, away); real(theirs, first.dir); }
      return real(a, b);
    }, () => tried(() => installAt(hostDir)));
    eq(t.r ? [played, t.r.dir, wholeAt(t.r.dir, build, ['theirs.txt']), left(hostDir)] : t, [true, first.dir, true, [name]],
      "a whole copy another window put in place while this one copied is kept: this one's copy is dropped");
  } catch (e) { bad(`another window's copy first: ${(e && e.stack) || e}`); }

  /* ── Another window moved the broken copy aside just before this one did ── */
  try {
    const { hostDir } = at('copy-race-aside');
    const first = installAt(hostDir);
    fs.rmSync(first.main);
    const away = path.join(tmp('copy-race-aside-away'), 'broken');
    let played = false;
    const t = withFs('renameSync', (real) => (a, b) => {
      if (!played && a === first.dir) { played = true; real(first.dir, away); }
      return real(a, b);
    }, () => tried(() => installAt(hostDir)));
    eq(t.r ? [played, t.r.dir, wholeAt(t.r.dir, build), left(hostDir)] : t, [true, first.dir, true, [name]],
      'a broken copy another window moved aside first is not looked for again: this one\'s copy goes in its place');
  } catch (e) { bad(`another window moved the broken copy: ${(e && e.stack) || e}`); }

  /* ── ...and put its whole copy in place between this one's two renames ── */
  try {
    const { hostDir } = at('copy-race-between');
    const first = installAt(hostDir);
    fs.rmSync(first.main);
    const theirs = installAt(tmp('copy-race-between-other')).dir;
    fs.writeFileSync(path.join(theirs, 'theirs.txt'), '');
    const away = path.join(tmp('copy-race-between-away'), 'broken');
    let stage = 0;
    const t = withFs('renameSync', (real) => (a, b) => {
      if (stage === 0 && a === first.dir) { stage = 1; real(first.dir, away); } else if (stage === 1 && b === first.dir && String(a).endsWith('.tmp')) { stage = 2; real(theirs, first.dir); }
      return real(a, b);
    }, () => tried(() => installAt(hostDir)));
    eq(t.r ? [stage, t.r.dir, wholeAt(t.r.dir, build, ['theirs.txt']), left(hostDir)] : t, [2, first.dir, true, [name]],
      "and a whole copy another window put in place after it moved the broken one aside is kept too, this one's dropped");
  } catch (e) { bad(`another window's copy between the renames: ${(e && e.stack) || e}`); }

  /* ── The broken copy cannot be moved (Windows, a file in it open): the copy goes beside it ── */
  try {
    const { d, hostDir } = at('copy-held');
    const first = installAt(hostDir);
    fs.rmSync(first.main);
    const brokenFiles = filesIn(first.dir);
    const held = (real) => (a, b) => { if (a === first.dir) throw refused('EPERM'); return real(a, b); };
    const t = withFs('renameSync', held, () => tried(() => installAt(hostDir)));
    if (!t.r) {
      eq(t, { r: 'a copy beside the broken one' }, 'a broken copy Windows does not let move: the copy goes beside it');
    } else {
      const beside = path.basename(t.r.dir);
      eq([path.dirname(t.r.dir), new RegExp(`^${V.replace(/\./g, '\\.')}\\.[0-9a-f]{8}-${build}$`).test(beside), buildIn(beside),
        wholeAt(t.r.dir, build), t.r.main, filesIn(first.dir), left(hostDir)],
      [hostDir, true, build, true, path.join(t.r.dir, 'src', 'agent-host', 'main.js'), brokenFiles, [name, beside].sort()],
      'a broken copy Windows does not let move stays as it is, and the copy goes beside it to <version>.<random>-<hash>, a name main.js reads the build from');
      const t2 = withFs('renameSync', held, () => tried(() => installAt(hostDir)));
      eq([t2.r && t2.r.dir, left(hostDir)], [t.r.dir, [name, beside].sort()], 'while the broken one stays, the next install() returns that copy and makes no other');
      main.pruneHosts(d, beside, () => {}, EVERY_AGE);
      const t3 = tried(() => installAt(hostDir));
      eq([left(hostDir), t3.r && t3.r.dir], [[beside], t.r.dir], 'a host that runs from it removes the broken one, and install() goes on returning it');
      main.pruneHosts(d, `${V}-000000000000`, () => {}, EVERY_AGE);
      eq(left(hostDir), [], 'and a host that runs from another copy removes it as it removes any copy');
    }
  } catch (e) { bad(`a broken copy that cannot be moved: ${(e && e.stack) || e}`); }

  /* ── Nowhere to put the copy at all: install() fails, and leaves no temporary folder ── */
  try {
    const { hostDir } = at('copy-nowhere');
    const first = installAt(hostDir);
    fs.rmSync(first.main);
    const t = withFs('renameSync', (real) => (a, b) => {
      if (a === first.dir || (String(a).endsWith('.tmp') && path.basename(b).endsWith(`-${build}`) && b !== first.dir)) throw refused('EPERM');
      return real(a, b);
    }, () => tried(() => installAt(hostDir)));
    eq([t.threw, left(hostDir)], ['EPERM', [name]], 'a copy that cannot be put beside the broken one either fails install(), its temporary folder removed');
  } catch (e) { bad(`nowhere to put the copy: ${(e && e.stack) || e}`); }
  try {
    const { hostDir } = at('copy-unwritten');
    const t = withFs('copyFileSync', (real) => { let n = 0; return (a, b) => { if (++n === 2) throw refused('EIO'); return real(a, b); }; }, () => tried(() => installAt(hostDir)));
    eq([t.threw, left(hostDir)], ['EIO', []], 'a copy that cannot be written fails install() and leaves no temporary folder behind');
  } catch (e) { bad(`a copy that cannot be written: ${(e && e.stack) || e}`); }

  /* ── The broken copy moved aside but not removed: install() returns all the same; a host removes it later ── */
  try {
    const { d, hostDir } = at('copy-aside-left');
    const first = installAt(hostDir);
    fs.rmSync(first.main);
    const t = withFs('rmSync', (real) => (p, o) => { if (String(p).includes('.stale-')) throw refused('EBUSY'); return real(p, o); }, () => tried(() => installAt(hostDir)));
    const there = left(hostDir);
    eq(t.r ? [t.r.dir, wholeAt(t.r.dir, build), there.length, there[0], /^\.stale-[0-9a-f]{8}$/.test((there[1] || '').slice(name.length))] : t,
      [first.dir, true, 2, name, true], 'a broken copy moved aside that cannot be removed is left there, and install() returns the new copy all the same');
    main.pruneHosts(d, name, () => {}, EVERY_AGE);
    eq(left(hostDir), [name], 'a host that starts removes what was left aside');
  } catch (e) { bad(`the broken copy left aside: ${(e && e.stack) || e}`); }

  /* ── A host's removal of a copy that stops part way leaves no broken copy under its name ── */
  try {
    const { d, hostDir } = at('copy-prune-stops');
    const first = installAt(hostDir);
    const own = `${V}-aaaaaaaaaaaa`;
    fs.mkdirSync(path.join(hostDir, own, 'src', 'agent-host'), { recursive: true });
    /* The removal takes the copy's main.js and stops, as one on Windows stops at a file another process holds open. */
    withFs('rmSync', (real) => (p, o) => {
      if (String(p).startsWith(hostDir + path.sep) && path.basename(String(p)) !== own) { real(path.join(String(p), 'src', 'agent-host', 'main.js'), { force: true }); throw refused('EBUSY'); }
      return real(p, o);
    }, () => main.pruneHosts(d, own, () => {}, EVERY_AGE));
    const under = left(hostDir).includes(name);
    const t = tried(() => installAt(hostDir));
    eq([under, t.r ? wholeAt(t.r.dir, build) : t], [false, true],
      'a copy whose removal stops part way is no longer under its own name, and the next install() makes a whole copy there');
    main.pruneHosts(d, name, () => {}, EVERY_AGE);
    eq(left(hostDir), [name], 'and the next host that starts removes what that removal left');
  } catch (e) { bad(`a removal that stops part way: ${(e && e.stack) || e}`); }
};
