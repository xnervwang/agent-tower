// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The OpenCode work plan plugin's copy under the chat home (chat/src/workplan install()) when windows of two builds
 * copy it in turn. The build that put the copy there is noted beside it: an older build leaves a newer one's copy, of two
 * builds neither of which is newer neither replaces the other's, and a copy is replaced whole, so no reader sees part of
 * one build's files beside part of another's. A note whose plugin is not what the folder holds, as when a release that
 * keeps no note rewrote the files in place, counts as none.
 */
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const OLD = Object.freeze({ version: '1.4.0', installed: 1000, build: 'b-old', root: '/ext/old', machine: 'm1' });
const NEW = Object.freeze({ version: '1.5.0', installed: 2000, build: 'b-new', root: '/ext/new', machine: 'm1' });

module.exports = async ({ eq, tmp, root }) => {
  const workplan = require(path.join(root, 'chat', 'src', 'workplan'));
  const shipped = path.join(root, 'chat', 'opencode-plugin');
  /* A build's opencode-plugin/ folder: this repository's, with `edit(dir)` applied. */
  const source = (name, edit) => {
    const dir = path.join(tmp(`oc-source-${name}`), 'opencode-plugin');
    fs.cpSync(shipped, dir, { recursive: true, filter: (p) => path.basename(p) !== '__pycache__' });
    edit(dir);
    return dir;
  };
  const oldSource = source('old', (d) => {
    fs.appendFileSync(path.join(d, 'agent-work-plan', 'index.js'), '\n// old build\n');
    fs.writeFileSync(path.join(d, 'agent-work-plan', 'hooks', 'only-old.js'), 'process.exit(1);\n');
  });
  const newSource = source('new', (d) => {
    fs.appendFileSync(path.join(d, 'agent-work-plan', 'index.js'), '\n// new build\n');
    fs.appendFileSync(path.join(d, 'agent-work-plan', 'hooks', 'plan-row.js'), '\n// new build\n');
    fs.appendFileSync(path.join(d, 'skills', 'supervisor', 'SKILL.md'), '\nnew build\n');
  });
  /* What a window does at the start of its chat part. A build before install() made the four copies in place. */
  const copy = (home, from, build) => {
    if (typeof workplan.install === 'function') return workplan.install({ root: home, from, build });
    const p = workplan.installPlugin({ root: home, source: path.join(from, 'agent-work-plan', 'index.js') });
    const s = workplan.installScripts({ root: home, source: path.join(from, 'agent-work-plan', 'hooks') });
    const k = workplan.installSkills({ root: home, source: path.join(from, 'skills') });
    const v = workplan.installVendor({ root: home, source: path.join(from, 'agent-work-plan', 'vendor') });
    return { changed: p.changed || s.changed.length > 0 || k.changed.length > 0 || v.changed.length > 0 };
  };
  const group = (home) => path.join(home, 'opencode-plugin');
  /* The files of the copy and their bytes, leaving out the note and the machines' Python records; for a build's source
     (`source`), the files a copy of it holds, which leave out its *.py: the plugin runs the scripts on Node. */
  const contentOf = (dir, { source = false } = {}) => {
    const h = crypto.createHash('sha256');
    const walk = (rel) => {
      let names = [];
      try { names = fs.readdirSync(path.join(dir, rel), { withFileTypes: true }); } catch (_) { return; }
      for (const e of names.sort((a, b) => (a.name < b.name ? -1 : 1))) {
        const r = rel ? `${rel}/${e.name}` : e.name;
        if (e.isDirectory()) { if (e.name !== '__pycache__' && r !== 'agent-work-plan/hooks/pythons') walk(r); }
        else if (r !== '.staged-by.json' && !(source && r.endsWith('.py'))) h.update(r).update('\0').update(fs.readFileSync(path.join(dir, r)));
      }
    };
    walk('');
    return h.digest('hex');
  };
  const want = { old: contentOf(oldSource, { source: true }), new: contentOf(newSource, { source: true }) };
  const noteOf = (home) => { try { return JSON.parse(fs.readFileSync(path.join(group(home), '.staged-by.json'), 'utf8')); } catch (_) { return null; } };

  /* ── An older build and a newer one, 20 starts each in turn ── */
  {
    const home = tmp('oc-turns');
    copy(home, oldSource, OLD);
    const firstOld = contentOf(group(home));
    const seen = [];
    let newWrote = false, afterNew = 0, oldAfterNew = 0;
    for (let i = 0; i < 20; i++) {
      for (const [who, from, build] of [['new', newSource, NEW], ['old', oldSource, OLD]]) {
        const before = contentOf(group(home));
        copy(home, from, build);
        const now = contentOf(group(home));
        if (now !== before) {
          if (newWrote) afterNew++;
          if (newWrote && who === 'old') oldAfterNew++;
          if (who === 'new') newWrote = true;
        }
        seen.push(now);
      }
    }
    eq(firstOld, want.old, 'the first build to start puts its copy in an empty chat home');
    eq([afterNew, oldAfterNew], [0, 0], 'once the newer build has put its copy in place, nothing rewrites it in 40 starts');
    eq(seen[seen.length - 1], want.new, 'and the copy in place is the newer build\'s');
    const note = noteOf(home);
    eq([note && note.version, note && note.build], ['1.5.0', 'b-new'], 'the copy is noted as the newer build\'s');
    eq(fs.existsSync(path.join(workplan.scriptsDir(home), 'only-old.js')), false,
      'the newer build\'s copy holds only its own files: a script only the older build ships is gone with its copy');
    const left = copy(home, oldSource, OLD);
    eq([left.changed, left.newer && left.newer.build], [false, 'b-new'], 'the older build is told whose copy it left in place');
  }

  /* ── Two builds neither of which is newer ── */
  {
    const home = tmp('oc-tie');
    const A = { version: '1.5.0', installed: 0, build: 'b-a', root: '/ext/a', machine: 'm1' };
    const B = { version: '1.5.0', installed: 0, build: 'b-b', root: '/ext/b', machine: 'm1' };
    copy(home, oldSource, A);
    let changes = 0;
    for (let i = 0; i < 20; i++) {
      for (const [from, build] of [[newSource, B], [oldSource, A]]) {
        const before = contentOf(group(home));
        copy(home, from, build);
        if (contentOf(group(home)) !== before) changes++;
      }
    }
    eq([changes, contentOf(group(home))], [0, want.old], 'of two builds of one version without an install time, neither replaces the other\'s copy');
    const tie = copy(home, newSource, B);
    eq([tie.changed, tie.tie && tie.tie.build], [false, 'b-a'], 'and the second is told it left the first one\'s copy');
  }

  /* ── The whole copy at once, the machines' Python records kept ── */
  {
    const home = tmp('oc-whole');
    copy(home, oldSource, OLD);
    const pythons = path.join(workplan.scriptsDir(home), 'pythons');
    fs.mkdirSync(pythons, { recursive: true });
    fs.writeFileSync(path.join(pythons, 'm2'), 'python3\n');
    const inode = fs.statSync(group(home)).ino;
    const r = copy(home, newSource, NEW);
    eq([r.changed, fs.statSync(group(home)).ino !== inode, contentOf(group(home))], [true, true, want.new],
      'a newer build replaces the copy as one folder, renamed into place');
    eq(fs.readFileSync(path.join(pythons, 'm2'), 'utf8'), 'python3\n', 'and takes over the Python record another machine left in it');
    eq(fs.readdirSync(home).filter((n) => n !== 'opencode-plugin'), [], 'and leaves no folder of its own beside it');
    const placed = fs.statSync(group(home)).ino;
    const again = copy(home, newSource, NEW);
    eq([again.changed, fs.statSync(group(home)).ino === placed], [false, true], 'the same build again changes nothing');
  }

  /* ── A copy rewritten in place under a newer build's note ── */
  {
    const home = tmp('oc-rewritten');
    copy(home, newSource, NEW);
    /* What a release that keeps no note does: write its files over the ones there. */
    fs.writeFileSync(path.join(workplan.pluginDir(home), 'index.js'), fs.readFileSync(path.join(shipped, 'agent-work-plan', 'index.js')));
    const r = copy(home, oldSource, OLD);
    const note = noteOf(home);
    eq([r.changed, contentOf(group(home)), note && note.build], [true, want.old, 'b-old'],
      'a note whose plugin is no longer what the folder holds counts as none: an older build puts its own copy in place');
    const back = copy(home, newSource, NEW);
    eq([back.changed, contentOf(group(home))], [true, want.new], 'and the newer build then puts its own back');
    fs.writeFileSync(path.join(workplan.scriptsDir(home), 'plan-row.js'), 'process.exit(0);\n');
    eq([copy(home, newSource, NEW).changed, contentOf(group(home))], [true, want.new], 'a build mends its own copy when a file in it was changed');
  }

  /* ── This build's own note ── */
  {
    const home = tmp('oc-own');
    const r = copy(home, shipped);
    const note = noteOf(home);
    const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
    eq([r.changed, note && note.version, typeof (note && note.plugin) === 'string' && note.plugin !== '', contentOf(group(home))],
      [true, pkg.version, true, contentOf(shipped, { source: true })], 'without a build given, the copy is this build\'s, noted with its version and the digest of what it put there');
    eq(note && note.id, require(path.join(root, 'src', 'build-id.js')).id(root), 'and with its package\'s build id, none for a copy run from its source folder');
  }

  /* ── A build that names its package's build id ── */
  {
    const home = tmp('oc-id');
    const id = '34db0a2da164.20261220T031512345Z';
    copy(home, newSource, { ...NEW, id });
    const note = noteOf(home);
    eq([note && note.id, note && note.build], [id, 'b-new'], 'the note keeps the build id beside the rest');
    const left = copy(home, oldSource, { ...OLD, id: '34db0a2da164.20261220T041512345Z' });
    eq([left.changed, left.newer && left.newer.id], [false, id], 'a build of a later id but an older version still leaves the newer one\'s copy, and is told its id');
  }
};
