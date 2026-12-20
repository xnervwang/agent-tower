// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The work plan plugin's settings files (shared/host/hook-settings.js) when two editors, or two machines sharing a home
 * folder, write them in turn. config.json lists every editor's marker in the order of their names, so the editors
 * agree on the file and stop rewriting it. The reader's time zone is kept per machine, and the time-zone hook reads the
 * one of the machine it runs on, falling back to client-time-zone.json, which earlier versions write.
 */
const cp = require('child_process');
const fs = require('fs');
const path = require('path');

/* A folder laid out like an extension's src/, with this repository's copies of every shared host module in it. */
function layout(root, dir) {
  fs.mkdirSync(dir, { recursive: true });
  fs.copyFileSync(path.join(root, 'src', 'files.js'), path.join(dir, 'files.js'));
  for (const f of fs.readdirSync(path.join(root, 'shared', 'host'))) fs.copyFileSync(path.join(root, 'shared', 'host', f), path.join(dir, f));
  return (name) => require(path.join(dir, name));
}

module.exports = async ({ eq, note, tmp, root }) => {
  const settings = layout(root, path.join(tmp('ext'), 'src'))('hook-settings.js');
  const pythons = require(path.join(root, 'chat', 'src', 'claude-workplan', 'pythons'));

  /* ── Two editors' markers, 20 writes each in turn ── */
  {
    const dir = path.join(tmp('mix-data'), 'data');
    const storage = tmp('mix-storage');
    const a = path.join(storage, 'b-editor'), b = path.join(storage, 'a-editor');
    let writes = 0;
    for (let i = 0; i < 20; i++) for (const marker of [a, b]) if (settings.writeHookSettings(dir, { enabled: true }, { marker })) writes++;
    const listed = JSON.parse(fs.readFileSync(path.join(dir, 'config.json'), 'utf8')).extensionMarkers;
    eq([writes, listed], [2, [b, a]], 'two editors writing the same settings in turn write config.json twice, the markers in the order of their names');
  }

  /* ── Two machines' zones, 20 writes each in turn ── */
  const DOMAINS = ['linux:aaaa1111:pid:[4026531836]', 'linux:bbbb2222:pid:[4026531836]'];
  const ZONES = ['Asia/Tokyo', 'America/Los_Angeles'];
  const machines = DOMAINS.map((d) => pythons.nameOf(d));
  const dir = path.join(tmp('zone-data'), 'data');
  let writes = 0;
  for (let i = 0; i < 20; i++) for (const k of [0, 1]) if (settings.writeClientZone(dir, ZONES[k], { machine: machines[k] })) writes++;
  eq(writes, 2, 'two machines writing their own zones in turn write each once');
  eq(machines.map((m) => { try { return JSON.parse(fs.readFileSync(settings.zoneFile(dir, m), 'utf8')).timeZone; } catch (_) { return null; } }), ZONES,
    'each machine\'s zone is in a file of its own');

  /* ── The hook reads the zone of the machine it runs on ── */
  const python = ['python3', 'python'].find((p) => cp.spawnSync(p, ['-c', 'import sys; assert sys.version_info >= (3, 7)']).status === 0);
  if (!python) { note('no Python 3.7 or later here: the time-zone hook was not run'); return; }
  const probe = [
    'import importlib.util, sys',
    'sys.path.insert(0, sys.argv[1])',
    'spec = importlib.util.spec_from_file_location("tell_time_zone", sys.argv[1] + "/tell-time-zone.py")',
    'm = importlib.util.module_from_spec(spec)',
    'spec.loader.exec_module(m)',
    'print(m.reported_zone(sys.argv[2]))',
  ].join('\n');
  for (const agent of ['claude', 'codex', 'opencode']) {
    const hooks = path.join(root, 'chat', `${agent}-plugin`, 'agent-work-plan', 'hooks');
    const read = (domain, data = dir) => cp.spawnSync(python, ['-B', '-c', probe, hooks, data],
      { encoding: 'utf8', env: { ...process.env, PYTHONDONTWRITEBYTECODE: '1', [pythons.DOMAIN_ENV]: domain } }).stdout.trim();
    eq(DOMAINS.map((d) => read(d)), ZONES, `${agent}: the time-zone hook reads the zone of the machine it runs on`);
    const legacy = path.join(tmp(`zone-legacy-${agent}`), 'data');
    fs.mkdirSync(legacy, { recursive: true });
    fs.writeFileSync(path.join(legacy, 'client-time-zone.json'), JSON.stringify({ timeZone: 'Europe/Berlin' }));
    settings.writeClientZone(legacy, 'Asia/Tokyo', { machine: machines[0] });
    eq([read(DOMAINS[0], legacy), read(DOMAINS[1], legacy)], ['Asia/Tokyo', 'Europe/Berlin'],
      `${agent}: a machine's own zone comes before client-time-zone.json, which it falls back to when it has none`);
  }
};
