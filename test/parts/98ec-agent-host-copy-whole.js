// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Which copies of the host (src/agent-host/install.js) are taken for whole, and which a host that tidies removes.
 * wholeCopy() judges a copy of any build by its own MANIFEST.json; the claimed build's main.js (handoff.js claimedMain())
 * and what a build takes on from a host that hands over (handoff.js takesOf()) come only from a whole copy, a broken
 * one kept under its name beside a whole one on Windows passed over. A version with a hyphen in it (a pre-release) makes
 * a copy name main.js reads the build from. On Windows the temporary folder's move into place is tried again while a
 * program that scans new files holds one of its files (moveIn(), played by a stand-in rename and a platform of win32).
 * A host that tidies (main.js pruneHosts) keeps a copy a window has just made or found, which it may not have claimed
 * yet, and removes a temporary folder an install() killed part way left, once it is old enough to be no copy in the
 * making.
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, bad, tmp, root }) => {
  const H = (f) => require(path.join(root, 'src', 'agent-host', f));
  const I = H('install.js');
  const handoff = H('handoff.js');
  const main = H('main.js');
  const { dirs } = H('dirs.js');

  /* A stand-in extension with a few files of the places install.js copies; `body` makes another build of it. */
  const extOf = (name, version, body = '') => {
    const ext = tmp(name);
    const put = (rel, text) => { const f = path.join(ext, ...rel.split('/')); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, text); };
    put('package.json', JSON.stringify({ name: 'agent-tower', version }));
    put('src/agent-host/main.js', `// main${body}\n`);
    put('src/agent-host/host.js', '// host\n');
    put('chat/src/paths.js', '// paths\n');
    return { ext, version };
  };
  const installOf = (e, hostDir) => I.install({ root: e.ext, hostDir, version: e.version });
  const left = (dir) => { try { return fs.readdirSync(dir).sort(); } catch (_) { return []; } };
  const tried = (f) => { try { return { r: f() }; } catch (e) { return { threw: (e && e.code) || String(e) }; } };
  const refused = (code) => Object.assign(new Error(`${code}: refused`), { code });
  const withFs = (name, wrap, f) => {
    const real = fs[name];
    fs[name] = wrap(real);
    try { return f(); } finally { fs[name] = real; }
  };
  const asWindows = (f) => {
    const was = Object.getOwnPropertyDescriptor(process, 'platform');
    Object.defineProperty(process, 'platform', { ...was, value: 'win32' });
    try { return f(); } finally { Object.defineProperty(process, 'platform', was); }
  };
  const ago = (p, ms) => { const t = new Date(Date.now() - ms); fs.utimesSync(p, t, t); };
  const manifestOf = (dir) => JSON.parse(fs.readFileSync(path.join(dir, 'MANIFEST.json'), 'utf8'));
  const OLD = '9.9.9';
  const NEW = '9.9.10';
  const older = extOf('whole-ext-old', OLD);
  const newer = extOf('whole-ext-new', NEW, ' of the newer build');

  /* ── wholeCopy(): a copy judged by its own MANIFEST.json ── */
  try {
    const hostDir = dirs(tmp('whole-judged')).host;
    const c = installOf(older, hostDir);
    const spoilt = (name, spoil) => {
      const dir = path.join(tmp(`whole-judged-${name}`), path.basename(c.dir));
      fs.cpSync(c.dir, dir, { recursive: true });
      spoil(dir);
      return I.wholeCopy(dir, c.build);
    };
    const rewrite = (dir, change) => fs.writeFileSync(path.join(dir, 'MANIFEST.json'), JSON.stringify({ ...manifestOf(dir), ...change }));
    eq([I.wholeCopy(c.dir, c.build), I.wholeCopy(c.dir), I.wholeCopy(c.dir, '000000000000'),
      spoilt('lost', (dir) => fs.rmSync(path.join(dir, 'chat'), { recursive: true })),
      spoilt('main', (dir) => fs.rmSync(path.join(dir, 'src', 'agent-host', 'main.js'))),
      spoilt('no-manifest', (dir) => fs.rmSync(path.join(dir, 'MANIFEST.json'))),
      spoilt('no-files', (dir) => rewrite(dir, { files: undefined })),
      spoilt('outside', (dir) => rewrite(dir, { files: [...manifestOf(dir).files, '../outside.js'] })),
      spoilt('absolute', (dir) => rewrite(dir, { files: [...manifestOf(dir).files, '/etc/hostname'] }))],
    [true, true, false, false, false, false, false, false, false],
    'a copy is whole when its MANIFEST.json names the build asked for and every file it lists, all inside the copy, is there');
  } catch (e) { bad(`wholeCopy(): ${(e && e.stack) || e}`); }

  /* ── A version with a hyphen in it ── */
  try {
    const hostDir = dirs(tmp('whole-prerelease')).host;
    const pre = extOf('whole-ext-pre', '2.1.0-beta.1');
    const c = installOf(pre, hostDir);
    const n = path.basename(c.dir);
    eq([n, (I.COPY_NAME.exec(n) || [])[1], (I.COPY_NAME.exec(`2.1.0-beta.1.0123abcd-${c.build}`) || [])[1], I.COPY_NAME.test(`${n}.stale-0123abcd`),
      I.COPY_NAME.test(`${n}.42.0123abcd.tmp`)],
    [`2.1.0-beta.1-${c.build}`, c.build, c.build, false, false],
    'the copy of a version with a hyphen in it (2.1.0-beta.1) is named <version>-<hash>, a name main.js reads the build from, as is one beside it; a folder moved aside or a temporary folder is no copy');
  } catch (e) { bad(`a version with a hyphen: ${(e && e.stack) || e}`); }

  /* ── claimedMain(): the claimed build's main.js only from a whole copy ── */
  try {
    const d = dirs(tmp('whole-claimed'));
    const mine = installOf(older, d.host);
    const theirs = installOf(newer, d.host);
    const me = { build: mine.build, at: 1, main: mine.main, installed: 1, version: OLD };
    handoff.claim(d, { build: theirs.build, at: 2, main: theirs.main, installed: 2, version: NEW });
    const whole = handoff.claimedMain(d, me);
    fs.rmSync(path.join(theirs.dir, 'chat'), { recursive: true });
    const lost = handoff.claimedMain(d, me);
    fs.rmSync(theirs.dir, { recursive: true });
    eq([whole, lost, handoff.claimedMain(d, me)], [theirs.main, null, null],
      'a window starts the newer claimed build\'s main.js while its copy is whole; once a file of it is gone, as a removal that stopped part way leaves it, it installs and starts its own');
  } catch (e) { bad(`claimedMain(): ${(e && e.stack) || e}`); }

  /* ── takesOf(): what a build takes on, from a whole copy of it only ── */
  try {
    const d = dirs(tmp('whole-takes'));
    const c = installOf(newer, d.host);
    const want = { programs: [...handoff.TAKES.programs], carried: handoff.TAKES.carried };
    /* On Windows a broken copy that could not be moved stays under its name, a whole one beside it (install.js). */
    const beside = path.join(d.host, `${NEW}.0123abcd-${c.build}`);
    fs.cpSync(c.dir, beside, { recursive: true });
    fs.rmSync(path.join(c.dir, 'chat'), { recursive: true });
    fs.writeFileSync(path.join(c.dir, 'MANIFEST.json'), JSON.stringify({ ...manifestOf(c.dir), takes: { programs: ['none of these'], carried: 0 } }));
    handoff.claim(d, { build: c.build, at: 1, main: c.main, installed: 1, version: NEW });
    const claimed = handoff.takesOf(d, c.build);
    fs.rmSync(path.join(d.run, handoff.FILE));
    const unclaimed = handoff.takesOf(d, c.build);
    fs.rmSync(beside, { recursive: true });
    eq([claimed, unclaimed, handoff.takesOf(d, c.build)], [want, want, null],
      'with the claimed copy broken and a whole one beside it, what the build takes on is read from the whole one, claimed or not; with only the broken one, it is not known');
  } catch (e) { bad(`takesOf(): ${(e && e.stack) || e}`); }

  /* ── moveIn(): tried again on Windows while a scanner holds a file ── */
  try {
    const run = (platform, fail, to = path.join(tmp('whole-move'), 'none')) => {
      let n = 0;
      const waits = [];
      const t = tried(() => I.moveIn('from', to, { platform, rename: () => { n++; if (fail(n)) throw refused(fail(n)); }, wait: (ms) => waits.push(ms) }));
      return [t.threw || 'moved', n, waits];
    };
    eq([run('win32', (n) => (n <= 2 ? 'EPERM' : '')), run('win32', (n) => (n === 1 ? 'EBUSY' : n === 2 ? 'EACCES' : '')), run('win32', () => 'EBUSY'),
      run('linux', () => 'EPERM'), run('win32', () => 'ENOENT'), run('win32', () => 'EPERM', tmp('whole-move-there'))],
    [['moved', 3, [10, 20]], ['moved', 3, [10, 20]], ['EBUSY', 6, [10, 20, 40, 60, 80]], ['EPERM', 1, []], ['ENOENT', 1, []], ['EPERM', 1, []]],
    'on Windows a move refused as busy (EPERM, EACCES, EBUSY) is tried again, five times over about a fifth of a second; elsewhere, for any other reason, or with a folder at the place, it fails at once');
    const hostDir = dirs(tmp('whole-move-install')).host;
    let n = 0;
    const t = asWindows(() => withFs('renameSync', (real) => (a, b) => { if (String(a).endsWith('.tmp') && ++n <= 2) throw refused('EPERM'); return real(a, b); },
      () => tried(() => installOf(older, hostDir))));
    eq(t.r ? [n, path.basename(t.r.dir), I.wholeCopy(t.r.dir, t.r.build), left(hostDir)] : t,
      [3, `${OLD}-${t.r && t.r.build}`, true, [`${OLD}-${t.r && t.r.build}`]],
      'install() on Windows puts its copy in place once a scanner lets go of the temporary folder, under the copy\'s own name and with nothing beside it');
  } catch (e) { bad(`moveIn(): ${(e && e.stack) || e}`); }

  /* ── A host that tidies keeps the copies a window has just made or found ── */
  try {
    const d = dirs(tmp('whole-young'));
    const own = installOf(older, d.host);
    const other = installOf(newer, d.host);
    const ownName = path.basename(own.dir);
    const otherName = path.basename(other.dir);
    const lines = [];
    const log = (l) => lines.push(l);
    main.pruneHosts(d, ownName, log);
    const young = left(d.host);
    ago(other.dir, main.YOUNG_MS + 60 * 1000);
    installOf(newer, d.host);
    main.pruneHosts(d, ownName, log);
    const found = left(d.host);
    ago(other.dir, main.YOUNG_MS + 60 * 1000);
    main.pruneHosts(d, ownName, log);
    eq([young, found, left(d.host), lines.length], [[ownName, otherName].sort(), [ownName, otherName].sort(), [ownName], 1],
      'a host that tidies keeps a copy made in the last few minutes, and one install() has just found whole, which a window may not have claimed yet; one no host runs from that is older goes');
  } catch (e) { bad(`young copies: ${(e && e.stack) || e}`); }

  /* ── ...and removes the temporary folder of a copy left part made ── */
  try {
    const d = dirs(tmp('whole-part'));
    const own = installOf(older, d.host);
    const ownName = path.basename(own.dir);
    const part = (name) => { const p = path.join(d.host, name); fs.mkdirSync(path.join(p, 'src'), { recursive: true }); fs.writeFileSync(path.join(p, 'src', 'x.js'), ''); return p; };
    const stale = part(`${OLD}-${'a'.repeat(12)}.4242.0123abcd.tmp`);
    const fresh = part(`${OLD}-${'b'.repeat(12)}.4243.0123abcd.tmp`);
    const notCopy = part('notes.4244.0123abcd.tmp');
    for (const p of [stale, notCopy]) ago(p, main.PART_OLD_MS + 60 * 1000);
    ago(fresh, main.PART_OLD_MS - 60 * 1000);
    const lines = [];
    main.pruneHosts(d, ownName, (l) => lines.push(l));
    eq([left(d.host), lines.map((l) => l.replace(d.host, '<host>'))],
      [[ownName, path.basename(fresh), path.basename(notCopy)].sort(), [`removed ${path.join('<host>', path.basename(stale))}, a copy left part made`]],
      'a temporary folder of a copy older than an hour, as an editor killed in the middle of install() leaves it, is removed; a younger one, which another window may still be copying into, and one of no copy\'s name stay');
  } catch (e) { bad(`temporary folders: ${(e && e.stack) || e}`); }
};
