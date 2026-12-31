// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Installing the work plan plugin into Antigravity while its folder cannot be moved (src/engines/antigravity/plugin.js
 * install): on Windows a folder a process runs in cannot be renamed, and agy's process of the plugin's MCP server runs
 * in the plugin's folder, so moving the copy there aside fails with EBUSY while agy runs. The install then writes the
 * new copy over the old one file by file in that folder, its marker last: the copy is this build's afterwards, with the
 * files the old one alone had gone and nothing left beside the folder. One that fails part way leaves the old marker,
 * so the copy still counts as another build's and the next install puts it in place. The refusal is played by making
 * fs.renameSync fail as Windows does for that one rename.
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, tmp, root }) => {
  const plugin = require(path.join(root, 'src', 'engines', 'antigravity', 'plugin.js'));
  const L = '/home/u/.agent-tower/bin/run-node';
  const NO_AGY = Object.freeze({ list: () => [], running: () => false });
  const json = (f) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch (_) { return null; } };
  const read = (f) => { try { return fs.readFileSync(f, 'utf8'); } catch (_) { return null; } };
  /* While `fn` runs, moving `dir` aside fails as Windows fails it for a folder a process runs in. */
  const busy = async (dir, fn) => {
    const rename = fs.renameSync;
    fs.renameSync = function renameSync(from, to) {
      if (path.resolve(String(from)) === path.resolve(dir) && /\.old$/.test(String(to))) {
        throw Object.assign(new Error(`EBUSY: resource busy or locked, rename '${from}' -> '${to}'`), { code: 'EBUSY', syscall: 'rename' });
      }
      return rename.apply(this, arguments);
    };
    try { return await fn(); } finally { fs.renameSync = rename; }
  };
  /* A copy an older build put there: another marker digest, a hook script changed, and a file this build's copy lacks. */
  const older = (dir) => {
    const m = json(path.join(dir, plugin.MARKER));
    fs.writeFileSync(path.join(dir, plugin.MARKER), `${JSON.stringify({ ...m, digest: 'a-made-up-older-digest', build: { version: '2.28.0', installed: 1, id: 'made-up' } })}\n`);
    const hook = fs.readdirSync(path.join(dir, 'hooks')).find((n) => n.endsWith('.js'));
    fs.writeFileSync(path.join(dir, 'hooks', hook), '// an older script\n');
    fs.writeFileSync(path.join(dir, 'hooks', 'gone-in-this-build.js'), '// only the older copy has this\n');
    return hook;
  };

  {
    const home = path.join(tmp('agy-busy'), '.gemini');
    const dir = plugin.pluginDir(home);
    await plugin.install({ home, launcher: L, platform: 'linux', agy: NO_AGY });
    const hook = older(dir);
    const shipped = read(path.join(plugin.SOURCE, 'hooks', hook));
    eq(plugin.status({ home }).why, 'files differ', 'a copy an older build put there differs from this build\'s');
    let r = null, err = null;
    try { r = await busy(dir, () => plugin.install({ home, launcher: L, platform: 'linux', agy: NO_AGY })); } catch (e) { err = e; }
    const marker = json(path.join(dir, plugin.MARKER));
    eq([err && err.message, !!r && r.changed, plugin.status({ home }).current, !!marker && marker.digest === plugin.sourceDigest()],
      [null, true, true, true], 'with its folder held, the install still puts this build\'s copy in place');
    eq([read(path.join(dir, 'hooks', hook)) === shipped, fs.existsSync(path.join(dir, 'hooks', 'gone-in-this-build.js'))], [true, false],
      'its files are this build\'s, and the file only the older copy had is gone');
    eq(fs.readdirSync(path.dirname(dir)), ['agent-work-plan'], 'nothing is left beside the folder');
    eq(fs.readdirSync(path.join(dir, 'hooks')).filter((n) => /\.tmp$/.test(n)), [], 'nor any half-written file in it');
  }

  {
    const home = path.join(tmp('agy-busy-part'), '.gemini');
    const dir = plugin.pluginDir(home);
    await plugin.install({ home, launcher: L, platform: 'linux', agy: NO_AGY });
    older(dir);
    /* A file in the folder cannot be written either, as one a process holds open without letting it be replaced. */
    const copy = fs.copyFileSync;
    fs.copyFileSync = function copyFileSync(from, to) {
      if (path.dirname(path.resolve(String(to))) === path.join(dir, 'skills') || String(to).startsWith(path.join(dir, 'skills') + path.sep)) {
        throw Object.assign(new Error(`EBUSY: resource busy or locked, copyfile '${from}' -> '${to}'`), { code: 'EBUSY', syscall: 'copyfile' });
      }
      return copy.apply(this, arguments);
    };
    let err = null;
    try { await busy(dir, () => plugin.install({ home, launcher: L, platform: 'linux', agy: NO_AGY })); } catch (e) { err = e; } finally { fs.copyFileSync = copy; }
    const marker = json(path.join(dir, plugin.MARKER));
    eq([!!err && err.code, !!marker && marker.digest, plugin.status({ home }).current], ['EBUSY', 'a-made-up-older-digest', false],
      'one that fails part way says why and leaves the older marker, so the copy still counts as another build\'s');
    const r = await plugin.install({ home, launcher: L, platform: 'linux', agy: NO_AGY });
    eq([r.changed, plugin.status({ home }).current, fs.readdirSync(path.dirname(dir))], [true, true, ['agent-work-plan']], 'and the next install, the folder free, puts it in place');
  }
};
