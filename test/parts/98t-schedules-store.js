// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The files of the scheduled tasks (src/schedules/store.js, format.js, machine.js): the format number and writer stamp
 * on every file, a newer format told apart, folders 0700 and files 0600, no symbolic link followed, the latest 200 run
 * records kept, the claim of a run, the windows' switch, and the machine's id.
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, note, tmp }) => {
  const S = (f) => require(path.join(__dirname, '..', '..', 'src', 'schedules', f));
  const { createStore, writeJson, RUNS_KEPT } = S('store.js');
  const { BASE_FORMAT, tooNew, writerStamp } = S('format.js');
  const { machineId, machineLabel } = S('machine.js');
  const posix = process.platform !== 'win32';
  const modeOf = (p) => fs.statSync(p).mode & 0o777;

  const base = tmp('sched-store');
  const store = createStore({ base, info: { build: 'b0123456789a', version: '9.9.9', installed: 5 }, now: () => 1000 });
  eq([store.ids(), store.task('a1b2c3d4e5f6'), fs.existsSync(path.join(base, 'schedules'))], [[], null, false], 'with no folder yet there are no tasks, and reading makes none');
  eq(store.ready(), '', 'ready() makes the folders');
  if (posix) eq([modeOf(store.root), modeOf(store.tasks)], [0o700, 0o700], 'only the user can open them');
  else note('folder modes are not checked on Windows');

  /* ── Format and writer ── */
  const id = 'a1b2c3d4e5f6';
  store.putTask({ id, revision: 1, name: 'n' });
  const doc = store.task(id);
  eq([doc.format, Object.keys(doc.writer).sort()], [BASE_FORMAT, ['at', 'build', 'installed', 'machine', 'pid', 'procStart', 'version']], 'a written task carries the format and the writer stamp');
  eq([doc.writer.build, doc.writer.version, doc.writer.installed, doc.writer.pid, doc.writer.at, doc.writer.machine === machineId()], ['b0123456789a', '9.9.9', 5, process.pid, 1000, true],
    'the stamp names this build, process, time and machine');
  if (posix) eq(modeOf(store.paths.fileOf(id)), 0o600, 'and only the user can read it');
  const own = writerStamp();
  eq([typeof own.build, own.build.length, typeof own.version], ['string', 12, 'string'], 'a stamp made without the build given reads this build\'s');
  eq([tooNew({ format: 1 }), tooNew({ format: 3 }), tooNew({ format: '1' }), tooNew({ format: 1.5 }), tooNew({}), tooNew(null)], [false, true, true, true, false, false],
    'a newer format, or one that is not a whole number, is not understood');

  /* ── States and runs ── */
  store.putState(id, { status: 'active' });
  eq([store.state(id).status, store.state(id).format], ['active', 1], 'a state is written and read');
  for (let i = 0; i < RUNS_KEPT + 5; i++) store.putRun(id, 1000 + i, 1, { runId: `${id}-${1000 + i}`, outcome: 'done' });
  const kept = store.runs(id);
  eq([kept.length, kept[0].slot, kept[kept.length - 1].slot], [RUNS_KEPT, 1005, 1000 + RUNS_KEPT + 4], `only the latest ${RUNS_KEPT} run records are kept`);
  store.putRun(id, 1204, 2, { runId: `${id}-1204`, outcome: 'unknown' });
  eq(store.runsOfSlot(id, 1204).map((r) => [r.n, r.doc.outcome]), [[1, 'done'], [2, 'unknown']], 'a slot can have more than one record, in their order');
  if (posix) eq(modeOf(store.paths.runsOf(id)), 0o700, 'the records\' folder is the user\'s alone');

  /* ── The claim ── */
  const owner = { pid: process.pid, runId: `${id}-5`, at: 1, heartbeatAt: 1 };
  eq([store.claimOf(id), store.claim(id, owner).ok], [undefined, true], 'a run is claimed by making its folder');
  const second = store.claim(id, { pid: 1 });
  eq([second.ok, second.owner && second.owner.runId], [false, `${id}-5`], 'a second claim fails and reads what the holder wrote');
  owner.heartbeatAt = 2;
  eq([store.heartbeat(id, owner), store.claimOf(id).heartbeatAt], [true, 2], 'the holder rewrites its heartbeat');
  eq([store.takeOver(id), store.takeOver(id), store.claimOf(id)], [true, false, undefined], 'a stale claim is moved aside by one taker only');
  store.claim(id, owner);
  store.release(id);
  eq(store.claimOf(id), undefined, 'and a released one is gone');

  /* ── The switch ── */
  eq(store.enabled(), { enabled: false, runInBackground: false, autostart: null, newConversations: false, commands: false, deleteAfterMinutes: 10, removeOneTimeAfterDays: 3, tooNew: false },
    'with no switch file the tasks are off, a temporary conversation of theirs kept the default 10 minutes');
  const sw = path.join(store.root, 'enabled.json');
  writeJson(sw, { format: 1, writer: {}, enabled: true });
  eq(store.enabled(), { enabled: true, runInBackground: true, autostart: null, newConversations: false, commands: false, deleteAfterMinutes: 10, removeOneTimeAfterDays: 3, tooNew: false }, 'the windows\' switch turns them on, the user not yet asked about the entry, those that start a new conversation not');
  writeJson(sw, { format: 1, writer: {}, enabled: true, runInBackground: false });
  eq(store.enabled().runInBackground, false, 'and says when agentTower.chat.runInBackground is off');
  writeJson(sw, { format: 1, writer: {}, enabled: true, autostart: false });
  eq(store.enabled().autostart, false, 'and the user\'s answer about the entry that runs tasks with VS Code closed');
  writeJson(sw, { format: 1, writer: {}, enabled: true, autostart: 'yes' });
  eq(store.enabled().autostart, null, 'an answer that is not true or false is none');
  writeJson(sw, { format: 1, writer: {}, enabled: true, newConversations: true });
  eq(store.enabled().newConversations, true, 'and whether the tasks that start a new conversation run');
  writeJson(sw, { format: 1, writer: {}, enabled: true, newConversations: 'yes' });
  eq(store.enabled().newConversations, false, 'anything but true leaves those off');
  writeJson(sw, { format: 1, writer: {}, enabled: true, deleteAfterMinutes: 25 });
  eq(store.enabled().deleteAfterMinutes, 25, 'and how many minutes a temporary conversation of such a task is kept once its turn has ended');
  const minutes = [0, 1441, 2.5, '5'].map((v) => { writeJson(sw, { format: 1, writer: {}, enabled: true, deleteAfterMinutes: v }); return store.enabled().deleteAfterMinutes; });
  eq(minutes, [10, 10, 10, 10], 'a number of minutes that is not a whole one from 1 to 1440 reads as the default 10');
  writeJson(sw, { format: 3, writer: {}, enabled: true });
  eq(store.enabled(), { enabled: false, runInBackground: false, autostart: null, newConversations: false, commands: false, deleteAfterMinutes: 10, removeOneTimeAfterDays: 3, tooNew: true }, 'a switch of a newer format leaves them off');

  /* ── The conversations to archive ── */
  eq(store.archiveDue(), [], 'no conversation waits to be archived at first');
  store.addArchive(id, ['codex:a', 'codex:b']);
  store.addArchive(id, ['codex:b', 'codex:c']);
  eq([store.archiveDue(), (fs.statSync(store.paths.archiveOf(id)).mode & 0o777).toString(8)], [[{ id, keys: ['codex:a', 'codex:b', 'codex:c'] }], '600'],
    'a task\'s conversations to archive are kept once each, in a file of its own readable by its owner only');
  store.putArchive(id, []);
  eq([store.archiveDue(), fs.existsSync(store.paths.archiveOf(id))], [[], false], 'an empty list removes the file');

  /* ── Removal ── */
  store.remove(id);
  eq([store.ids(), fs.existsSync(store.paths.runsOf(id)), fs.existsSync(store.paths.stateOf(id))], [[], false, false], 'removing a task removes its definition, state and records');

  /* ── Symbolic links are not followed ── */
  if (!posix) note('the symbolic link checks run on Linux and macOS');
  else {
    const elsewhere = tmp('sched-elsewhere');
    fs.writeFileSync(path.join(elsewhere, 'target.json'), '{"secret":1}');
    store.putTask({ id, revision: 1 });
    fs.unlinkSync(store.paths.fileOf(id));
    fs.symlinkSync(path.join(elsewhere, 'target.json'), store.paths.fileOf(id));
    eq(store.task(id), null, 'a task file that is a link reads as none');
    store.putTask({ id, revision: 2 });
    eq([fs.lstatSync(store.paths.fileOf(id)).isSymbolicLink(), fs.readFileSync(path.join(elsewhere, 'target.json'), 'utf8'), store.task(id).revision], [false, '{"secret":1}', 2],
      'writing over it replaces the link and leaves what it pointed at');
    const b2 = tmp('sched-linked');
    fs.mkdirSync(path.join(elsewhere, 'tasks'), { recursive: true });
    fs.writeFileSync(path.join(elsewhere, 'tasks', `${id}.json`), JSON.stringify({ id, revision: 9 }));
    fs.mkdirSync(path.join(b2, 'schedules'), { recursive: true });
    fs.symlinkSync(path.join(elsewhere, 'tasks'), path.join(b2, 'schedules', 'tasks'));
    const linked = createStore({ base: b2 });
    let threw = false;
    try { linked.putTask({ id, revision: 1 }); } catch (_) { threw = true; }
    eq([/symbolic link/.test(linked.ready()), linked.ids(), linked.task(id), threw], [true, [], null, true], 'a tasks folder that is a link leaves the store unusable: nothing read through it, nothing written');
    const b3 = tmp('sched-linked-root');
    fs.symlinkSync(elsewhere, path.join(b3, 'schedules'));
    eq([/symbolic link/.test(createStore({ base: b3 }).ready()), createStore({ base: b3 }).enabled().enabled], [true, false], 'and so does a schedules folder that is one');
    const b4 = tmp('sched-wide');
    fs.mkdirSync(path.join(b4, 'schedules', 'tasks'), { recursive: true, mode: 0o755 });
    fs.chmodSync(path.join(b4, 'schedules'), 0o755);
    createStore({ base: b4 }).ready();
    eq(modeOf(path.join(b4, 'schedules')), 0o700, 'a folder others could open is made the user\'s alone');
  }

  /* ── The machine ── */
  const read = (files) => (f) => { if (f in files) return files[f]; throw new Error('none'); };
  const linuxA = machineId({ platform: 'linux', readFile: read({ '/etc/machine-id': `${'ab'.repeat(16)}\n` }), hostName: () => 'h' });
  const linuxB = machineId({ platform: 'linux', readFile: read({ '/var/lib/dbus/machine-id': 'cd'.repeat(16) }), hostName: () => 'h' });
  const mac = machineId({ platform: 'darwin', run: () => '  "IOPlatformUUID" = "12345678-ABCD-ABCD-ABCD-1234567890AB"\n', hostName: () => 'h' });
  const win = machineId({ platform: 'win32', run: () => '\r\n    MachineGuid    REG_SZ    12345678-abcd-abcd-abcd-1234567890ab\r\n', hostName: () => 'h' });
  const none = machineId({ platform: 'linux', readFile: read({}), hostName: () => 'myhost' });
  eq([linuxA.split(':')[0], linuxB.split(':')[0], mac.split(':')[0], win.split(':')[0], none.split(':')[0]], ['machine-id', 'machine-id', 'platform-uuid', 'machine-guid', 'host-name'],
    'the machine is told by /etc/machine-id (or the D-Bus copy), the IOPlatformUUID, the MachineGuid, else the host name');
  eq([linuxA.includes('ab'.repeat(16)), linuxA === machineId({ platform: 'linux', readFile: read({ '/etc/machine-id': 'ab'.repeat(16) }), hostName: () => 'x' }), linuxA !== linuxB],
    [false, true, true], 'the id written is a hash, the same for the same machine, not the id itself');
  eq(typeof machineLabel(), 'string', 'the machine\'s label is its host name');
};
