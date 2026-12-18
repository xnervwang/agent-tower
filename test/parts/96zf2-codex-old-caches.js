// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Codex's cache of the copies of the work plan plugin that the extensions Agent Tower replaces installed
 * (src/engines/codex/plugin-strays.js dropOldCaches): their last releases take the registration out of config.toml and
 * leave <CODEX_HOME>/plugins/cache/<marketplace>, which a conversation started before that still runs its hooks from.
 * It goes once config.toml names nothing of that marketplace and every codex program of the user running then started
 * after the first time that was seen; while the starts cannot be told, or a codex program started before, it stays. And
 * the starts themselves, as each system gives them (src/engines/codex/codex-starts.js).
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, tmp, root }) => {
  const dir = path.join(root, 'src', 'engines', 'codex');
  const strays = require(path.join(dir, 'plugin-strays.js'));
  const names = require(path.join(dir, 'plugin-names.js'));
  const S = require(path.join(dir, 'codex-starts.js'));
  const write = (f, text) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, text); };

  const home = tmp('codex-old-caches');
  const cache = (m) => path.join(home, 'plugins', 'cache', m);
  const record = (m) => path.join(names.planDir(home), strays.cacheLeftFile(m));
  for (const m of ['codex-plus', 'codex-extras', 'someone-else']) write(path.join(cache(m), 'agent-work-plan', '1.0.0', 'hooks', 'run-event.py'), 'import sys\n');
  const none = { plugins: {}, marketplaces: {} };
  const named = { plugins: { 'agent-work-plan@codex-plus': { enabled: true } }, marketplaces: { 'codex-plus': { source: '/x' }, 'codex-extras': { source: '/y' } } };
  const asked = [];
  const starts = (list) => async () => { asked.push(list); return list; };

  eq([await strays.dropOldCaches(home, named, { now: 1000, starts: starts([]) }), fs.existsSync(cache('codex-plus')), fs.existsSync(record('codex-plus'))],
    [[], true, false], 'while config.toml names Codex Plus\'s copy or its marketplace, its cache stays and nothing is written down');
  eq([await strays.dropOldCaches(home, none, { now: 1000, starts: starts([]) }), fs.existsSync(cache('codex-plus')), JSON.parse(fs.readFileSync(record('codex-plus'), 'utf8')).at,
    fs.existsSync(record('codex-extras')), asked.length], [[], true, 1000, true, 0],
  'the first time config.toml names nothing of it, the time is written beside the plans and the cache stays, with no processes looked at');
  eq([await strays.dropOldCaches(home, none, { now: 5000, starts: starts([2000, 999]) }), fs.existsSync(cache('codex-plus'))], [[], true],
    'while a codex program started before that time runs, it stays');
  eq([await strays.dropOldCaches(home, none, { now: 5000, starts: starts(null) }), fs.existsSync(cache('codex-plus'))], [[], true],
    'and while the starts cannot be told');
  eq([await strays.dropOldCaches(home, none, { now: 5000, starts: starts([1001, 4000]) }), fs.existsSync(cache('codex-plus')), fs.existsSync(cache('codex-extras')),
    fs.existsSync(record('codex-plus')), fs.existsSync(cache('someone-else'))], [['codex-plus', 'codex-extras'], false, false, false, true],
  'once every codex program running started after it, the caches of both marketplaces go with their records, and another marketplace\'s stays');

  write(path.join(cache('codex-plus'), 'agent-work-plan', '1.0.1', 'x'), 'x');
  await strays.dropOldCaches(home, none, { now: 6000, starts: starts([]) });
  await strays.dropOldCaches(home, named, { now: 7000, starts: starts([]) });
  eq([fs.existsSync(record('codex-plus')), fs.existsSync(cache('codex-plus'))], [false, true], 'a marketplace named again loses its record, and its cache stays');
  const linked = tmp('codex-old-caches-link');
  const lhome = tmp('codex-old-caches-lhome');
  fs.mkdirSync(path.join(lhome, 'plugins', 'cache'), { recursive: true });
  let linkMade = true;
  try { fs.symlinkSync(linked, path.join(lhome, 'plugins', 'cache', 'codex-plus'), 'dir'); } catch (_) { linkMade = false; }
  if (linkMade) {
    await strays.dropOldCaches(lhome, none, { now: 1, starts: starts([]) });
    eq([await strays.dropOldCaches(lhome, none, { now: 2, starts: starts([]) }), fs.existsSync(linked)], [[], true], 'a cache folder that is a link is left alone');
  }

  /* Without config.toml read through Codex, as a window looks: its text, where any mention of the marketplace counts. */
  const thome = tmp('codex-old-caches-text');
  const tcache = path.join(thome, 'plugins', 'cache', 'codex-plus');
  const trecord = path.join(names.planDir(thome), strays.cacheLeftFile('codex-plus'));
  write(path.join(tcache, 'agent-work-plan', '1.0.0', 'x'), 'x');
  write(path.join(thome, 'config.toml'), '[marketplaces.codex-plus]\nsource = "/x"\n');
  await strays.dropOldCaches(thome, null, { now: 10, starts: starts([]) });
  eq(fs.existsSync(trecord), false, 'read from config.toml\'s text, a mention of the marketplace keeps the cache and writes nothing');
  write(path.join(thome, 'config.toml'), '[plugins."agent-work-plan@agent-tower"]\nenabled = true\n');
  await strays.dropOldCaches(thome, null, { now: 10, starts: starts([]) });
  eq([await strays.dropOldCaches(thome, null, { now: 20, starts: starts([11]) }), fs.existsSync(tcache)], [['codex-plus'], false],
    'with none, the time is written, and the cache goes at a later look once every codex program started after it');
  const nhome = tmp('codex-old-caches-noconfig');
  write(path.join(nhome, 'plugins', 'cache', 'codex-plus', 'x'), 'x');
  await strays.dropOldCaches(nhome, null, { now: 10, starts: starts([]) });
  eq(fs.existsSync(path.join(names.planDir(nhome), strays.cacheLeftFile('codex-plus'))), true, 'a CODEX_HOME with no config.toml names nothing');

  /* The time written is when config.toml was last written: a codex program started after that, before the first look,
     read a config.toml that names nothing of it and does not hold the cache back. */
  const mhome = tmp('codex-old-caches-mtime');
  const mcache = path.join(mhome, 'plugins', 'cache', 'codex-plus');
  write(path.join(mcache, 'x'), 'x');
  write(path.join(mhome, 'config.toml'), '[plugins."agent-work-plan@agent-tower"]\n');
  fs.utimesSync(path.join(mhome, 'config.toml'), new Date(5000), new Date(5000));
  await strays.dropOldCaches(mhome, null, { now: 9000, starts: starts([]) });
  eq(JSON.parse(fs.readFileSync(path.join(names.planDir(mhome), strays.cacheLeftFile('codex-plus')), 'utf8')).at, 5000,
    'the first look writes down when config.toml was last written');
  eq([await strays.dropOldCaches(mhome, null, { now: 9500, starts: starts([4000]) }), fs.existsSync(mcache)], [[], true], 'a program started before that holds it');
  eq([await strays.dropOldCaches(mhome, null, { now: 9500, starts: starts([6000]) }), fs.existsSync(mcache)], [['codex-plus'], false],
    'one started after config.toml was written and before the first look does not');

  /* The starts. */
  const proc = tmp('codex-old-caches-proc');
  write(path.join(proc, 'stat'), 'cpu 1 2 3\nbtime 1700000000\n');
  const stat = (pid, comm, ticks) => write(path.join(proc, String(pid), 'stat'), `${pid} (${comm}) S 1 1 1 0 -1 0 0 0 0 0 0 0 0 0 20 0 1 0 ${ticks} 0 0`);
  stat(10, 'codex', 500);
  stat(11, 'node', 600);
  stat(12, 'codex', 1000);
  eq(await S.codexStarts({ platform: 'linux', proc, uid: -1 }), [1700000005000, 1700000010000], 'on Linux, each codex process\'s start from its stat file and the boot time');
  eq(await S.codexStarts({ platform: 'linux', proc: path.join(proc, 'none'), uid: -1 }), null, 'and none when /proc cannot be read');
  eq(S.psStarts(' 501 Thu Dec 17 23:50:01 2026 /Applications/Visual Studio Code.app/x/bin/codex\n 501 Thu Dec 17 23:50:02 2026 node\n 502 Thu Dec 17 23:50:03 2026 codex\n', 501),
    [Date.UTC(2026, 11, 17, 23, 50, 1)], 'with ps, the codex programs of this user, their command paths with spaces in them too');
  eq([S.windowsStarts('{"ok":true,"list":["134104878010000000"]}'), S.windowsStarts('{"ok":true,"list":[]}'), S.windowsStarts('{"ok":false}'), S.windowsStarts('{"ok":true,"list":[""]}')],
    [[1766014201000], [], null, null], 'on Windows, from the creation times PowerShell gives, none when it fails or a time is missing');
  eq(await S.codexStarts({ platform: 'win32', powershell: async () => { throw new Error('no'); } }), null, 'and none when PowerShell does not answer');
};
