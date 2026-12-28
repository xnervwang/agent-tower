// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * shared/host/patch-target.js when windows of two versions of an extension patch the same file in turn. A target that
 * gives its version and how to read the version of a patch found in the file patches again only over an older
 * version's patch: a newer one's, or another of its own version, is left in place, so the two do not take turns.
 */
const fs = require('fs');
const path = require('path');

function layout(root, dir) {
  fs.mkdirSync(dir, { recursive: true });
  fs.copyFileSync(path.join(root, 'src', 'files.js'), path.join(dir, 'files.js'));
  for (const f of fs.readdirSync(path.join(root, 'shared', 'host'))) fs.copyFileSync(path.join(root, 'shared', 'host', f), path.join(dir, f));
  return (name) => require(path.join(dir, name));
}

module.exports = async ({ eq, tmp, root }) => {
  const { patchTarget } = layout(root, path.join(tmp('ext'), 'src'))('patch-target.js');
  const MARK = /\/\* MARK v([0-9.]+)[^*]*\*\//;
  const target = (version, mark = `/* MARK v${version} */`, read = true) => patchTarget({
    file: (d) => path.join(d, 'main.js'), mark, anyMark: '/* MARK v', backupSuffix: '.bak',
    transform: (original) => ({ out: `${original}${mark}\n` }), usableBackup: (t) => t.startsWith('original'),
    ...(read ? { version, versionOf: (text) => (MARK.exec(text) || [])[1] || '' } : {}),
  });
  const fresh = (name) => { const d = tmp(name); fs.writeFileSync(path.join(d, 'main.js'), 'original\n'); return d; };
  const text = (d) => fs.readFileSync(path.join(d, 'main.js'), 'utf8');

  /* ── An older version and a newer one, 20 times each in turn ── */
  {
    const dir = fresh('patch-turns');
    const older = target('1.4.0'), newer = target('1.5.0');
    older.apply(dir);
    let newWrote = false, afterNew = 0;
    for (let i = 0; i < 20; i++) {
      for (const [who, t] of [['new', newer], ['old', older]]) {
        const r = t.apply(dir);
        if (r.changed && newWrote) afterNew++;
        if (r.changed && who === 'new') newWrote = true;
      }
    }
    eq([newWrote, afterNew, text(dir)], [true, 0, 'original\n/* MARK v1.5.0 */\n'],
      'the newer version patches over the older one\'s patch once, and nothing rewrites the file in the 39 applies after it');
    const left = older.apply(dir);
    eq([left.changed, left.current, left.newer, /1\.5\.0/.test(left.message)], [false, false, '1.5.0', true],
      'the older version says a newer version\'s patch is in place');
    eq(fs.readFileSync(path.join(dir, 'main.js.bak'), 'utf8'), 'original\n', 'and the backup is still the original');
  }

  /* ── Two patches of one version ── */
  {
    const dir = fresh('patch-tie');
    const a = target('1.5.0', '/* MARK v1.5.0 a */'), b = target('1.5.0', '/* MARK v1.5.0 b */');
    a.apply(dir);
    let changes = 0;
    for (let i = 0; i < 20; i++) for (const t of [b, a]) if (t.apply(dir).changed) changes++;
    eq([changes, text(dir)], [0, 'original\n/* MARK v1.5.0 a */\n'], 'of two patches of one version, neither replaces the other');
    eq(b.apply(dir).tie, '1.5.0', 'and the second is told it left one of its own version');
  }

  /* ── A patch whose version cannot be read, and a target that reads none ── */
  {
    const dir = fresh('patch-unread');
    fs.writeFileSync(path.join(dir, 'main.js.bak'), 'original\n');
    fs.writeFileSync(path.join(dir, 'main.js'), 'original\n/* MARK vold-form */\n');
    eq([target('1.5.0').apply(dir).changed, text(dir)], [true, 'original\n/* MARK v1.5.0 */\n'],
      'a patch whose version cannot be read counts as older and is patched over');
    eq([target('1.4.0', undefined, false).apply(dir).changed, text(dir)], [true, 'original\n/* MARK v1.4.0 */\n'],
      'a target that gives no version patches over another version\'s patch, as before');
  }
};
