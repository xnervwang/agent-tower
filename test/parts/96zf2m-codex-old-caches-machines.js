// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Codex's cache of the plugin copies the extensions Agent Tower replaces had installed (src/engines/codex/plugin-strays.js
 * dropOldCaches), on a CODEX_HOME that two machines share, as a home on NFS. A machine reads the start times of its own
 * codex programs only, so each one writes down that none of its own started before the recorded time, and the cache
 * goes once every machine with a Python on record in the plan folder (chat/src/claude-workplan/pythons.js) has done so.
 * A record no machine rewrote within RECORD_TTL_MS is a machine no longer in use and is not waited for, and the
 * marketplace named again in config.toml voids what every machine wrote down.
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, tmp, root }) => {
  const dir = path.join(root, 'src', 'engines', 'codex');
  const strays = require(path.join(dir, 'plugin-strays.js'));
  const names = require(path.join(dir, 'plugin-names.js'));
  const pythons = require(path.join(root, 'chat', 'src', 'claude-workplan', 'pythons.js'));
  const HERE = pythons.nameOf('linux:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa:pid:[4026531836]');
  const THERE = pythons.nameOf('linux:bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb:pid:[4026531836]');
  const write = (f, text) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, text); };
  const none = { plugins: {}, marketplaces: {} };
  const named = { plugins: {}, marketplaces: { 'codex-plus': { source: '/x' } } };
  const shared = (name) => {
    const home = tmp(name);
    const cache = path.join(home, 'plugins', 'cache', 'codex-plus');
    write(path.join(cache, 'agent-work-plan', '1.0.0', 'hooks', 'run-event.py'), 'import sys\n');
    const plans = names.planDir(home);
    for (const m of [HERE, THERE]) pythons.writeRecord(plans, m, { launcher: ['python3'] });
    const look = (machine, list, now, config = none) => strays.dropOldCaches(home, config, { now, machine, starts: async () => list });
    const written = () => fs.readdirSync(plans).filter((n) => n.startsWith('cache-')).length;
    return { home, cache, plans, look, written };
  };

  {
    const h = shared('codex-old-caches-two');
    await h.look(HERE, [], 1000);
    eq([await h.look(HERE, [2000], 5000), fs.existsSync(h.cache)], [[], true],
      'every codex program of this machine started after the recorded time, and the cache stays: the other machine with a Python on record may still run that copy');
    eq([await h.look(THERE, [500], 6000), fs.existsSync(h.cache)], [[], true], 'and it stays while a codex program of the other machine started before that time');
    eq([await h.look(THERE, [5500], 7000), fs.existsSync(h.cache), h.written()], [['codex-plus'], false, 0],
      'once the other machine finds its own all started after it too, the cache goes, with what each machine wrote down');
  }

  {
    const h = shared('codex-old-caches-named');
    await h.look(HERE, [], 1000);
    await h.look(THERE, [2000], 3000);
    await h.look(HERE, [], 4000, named);
    eq([fs.existsSync(h.cache), h.written()], [true, 0], 'config.toml naming the marketplace again takes away what every machine wrote down');
    await h.look(HERE, [], 9000);
    eq([await h.look(HERE, [9500], 10000), fs.existsSync(h.cache)], [[], true],
      'so with a new recorded time, what the other machine found for the earlier one does not count');
    eq([await h.look(THERE, [9500], 11000), fs.existsSync(h.cache)], [['codex-plus'], false], 'it has to find it again');
  }

  {
    const h = shared('codex-old-caches-gone-machine');
    const now = Date.now();
    const old = (now - pythons.RECORD_TTL_MS - 60000) / 1000;
    fs.utimesSync(path.join(h.plans, pythons.DIR, THERE), old, old);
    await h.look(HERE, [], now);
    eq([await h.look(HERE, [now + 5], now + 10), fs.existsSync(h.cache)], [['codex-plus'], false],
      'a machine whose Python record no machine rewrote for a month is not waited for');
  }
};
