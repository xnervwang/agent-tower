// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The folders' trust records for the scheduled tasks (src/agent-host/trust.js, trust-recorder.js).
 *
 * writeTrust() keeps { format, writer, folder, realPath, trusted, at } in schedules/trust/<key>.json, 0600 in 0700
 * folders, the key that of the folder's real path: a folder reached through a link has the same record. A newer format
 * is not replaced, and a link is not written through. trustOf() reads the nearest record, the folder's own or that of
 * the nearest folder above it; another machine's record is passed over, machines told apart on both sides by
 * src/schedules/machine.js machineId(); a newer format reads 'newer'; none, 'unknown'.
 *
 * A window records each of its folders on this machine, with its own trust, while scheduled tasks are on: when it
 * starts, when its folders change, when trust is granted and when the switch is turned on; with the switch off it writes
 * nothing.
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, tmp, root }) => {
  const H = (f) => require(path.join(root, 'src', 'agent-host', f));
  const T = H('trust.js');
  const { createTrustRecorder } = H('trust-recorder.js');
  const { folderKey } = H('folder-key.js');
  const { machineId } = require(path.join(root, 'src', 'schedules', 'machine.js'));
  const { writerStamp } = require(path.join(root, 'src', 'schedules', 'format.js'));
  const base = tmp('trust');
  const repo = path.join(base, 'code', 'repo');
  const sub = path.join(repo, 'packages', 'app');
  fs.mkdirSync(sub, { recursive: true });
  const link = path.join(base, 'repo-link');
  fs.symlinkSync(repo, link);
  const me = { build: 'b', version: '2.0.0', installed: 0, pid: process.pid, procStart: '1', machine: machineId(), at: 1 };

  {
    const r = T.writeTrust({ base, folder: repo, trusted: true, writer: me, now: () => 500 });
    const k = folderKey(repo);
    eq([r.written, r.file], [true, path.join(base, 'schedules', 'trust', `${k.key}.json`)], 'a folder\'s trust goes to schedules/trust/<key of its real path>.json');
    eq([fs.statSync(r.file).mode & 0o777, fs.statSync(path.dirname(r.file)).mode & 0o777, fs.statSync(path.join(base, 'schedules')).mode & 0o777], [0o600, 0o700, 0o700],
      'the file is 0600, its folders 0700');
    eq(JSON.parse(fs.readFileSync(r.file, 'utf8')), { format: 1, writer: me, folder: repo, realPath: k.realPath, trusted: true, at: 500 }, 'it is { format, writer, folder, realPath, trusted, at }');
    eq(T.writeTrust({ base, folder: link, trusted: true, writer: me }).file, r.file, 'the folder reached through a link has the same record');
  }

  {
    eq([T.trustOf(repo, { base }).state, T.trustOf(link, { base }).state], ['trusted', 'trusted'], 'trustOf() reads the folder\'s record, by its real path or a link to it');
    eq([T.trustOf(sub, { base }).state, T.trustOf(sub, { base }).realPath], ['trusted', folderKey(repo).realPath], 'a folder inside one with a record reads that record');
    T.writeTrust({ base, folder: sub, trusted: false, writer: me });
    eq(T.trustOf(sub, { base }).state, 'untrusted', 'a record of the folder itself comes before one of a folder above it');
    const outside = path.join(base, 'code', 'other');
    fs.mkdirSync(outside, { recursive: true });
    eq([T.trustOf(outside, { base }).state, T.trustOf(path.join(base, 'gone'), { base }).state], ['unknown', 'unknown'], 'with no record, or no such folder, it is unknown');
    eq(T.trustOf(repo, { base, machine: 'linux:another-machine' }).state, 'unknown', 'a record another machine wrote is passed over');
    const own = path.join(base, 'code', 'own');
    fs.mkdirSync(own, { recursive: true });
    T.writeTrust({ base, folder: own, trusted: true, writer: writerStamp({ build: 'w', version: '2.0.0', installed: 1 }) });
    eq([T.trustOf(own, { base }).state, T.trustOf(own, { base }).writer.machine], ['trusted', machineId()],
      'a record a window stamps with the scheduled tasks\' writer stamp is this machine\'s when the host reads it: both take the one machine id');
    const k = folderKey(repo);
    const file = path.join(base, 'schedules', 'trust', `${k.key}.json`);
    const v = JSON.parse(fs.readFileSync(file, 'utf8'));
    fs.writeFileSync(file, JSON.stringify({ ...v, format: 2, trusted: true }));
    eq(T.trustOf(repo, { base }).state, 'newer', 'a record of a newer format reads as newer, not as its answer');
    const w = T.writeTrust({ base, folder: repo, trusted: false, writer: me });
    eq([w.written, w.why, JSON.parse(fs.readFileSync(file, 'utf8')).format], [false, 'newer-format', 2], 'and it is not replaced');
    fs.unlinkSync(file);
    const elsewhere = path.join(base, 'elsewhere.json');
    fs.writeFileSync(elsewhere, '{}');
    fs.symlinkSync(elsewhere, file);
    const l = T.writeTrust({ base, folder: repo, trusted: true, writer: me });
    eq([l.written, l.why, fs.readFileSync(elsewhere, 'utf8'), T.trustOf(repo, { base }).state], [false, 'link', '{}', 'unknown'], 'a link in a record\'s place is neither written through nor read');
    fs.unlinkSync(file);
  }

  /* The window's part. */
  {
    const wbase = tmp('trust-window');
    const one = path.join(wbase, 'one'), two = path.join(wbase, 'two');
    fs.mkdirSync(one, { recursive: true });
    fs.mkdirSync(two, { recursive: true });
    let on = false;
    const fire = { grant: null, folders: null, config: null };
    const ws = {
      isTrusted: false,
      workspaceFolders: [{ uri: { scheme: 'file', fsPath: one } }, { uri: { scheme: 'vscode-remote', fsPath: '/elsewhere' } }],
      getConfiguration: (section) => ({ get: (k, dflt) => (section === 'agentTower.chat' && k === 'scheduledTasks' ? on : dflt) }),
      onDidGrantWorkspaceTrust: (fn) => { fire.grant = fn; return { dispose() {} }; },
      onDidChangeWorkspaceFolders: (fn) => { fire.folders = fn; return { dispose() {} }; },
      onDidChangeConfiguration: (fn) => { fire.config = fn; return { dispose() {} }; },
    };
    const state = (f) => T.trustOf(f, { base: wbase }).state;
    const rec = createTrustRecorder({ vscode: { workspace: ws }, setting: 'agentTower.chat.scheduledTasks', base: wbase, stamp: () => me });
    eq([state(one), fs.existsSync(path.join(wbase, 'schedules'))], ['unknown', false], 'with scheduled tasks off, a window writes nothing');
    on = true;
    fire.config({ affectsConfiguration: (s) => s === 'agentTower.chat.scheduledTasks' });
    eq(state(one), 'untrusted', 'once they are turned on, the window records its folder with its own trust');
    eq(fs.readdirSync(path.join(wbase, 'schedules', 'trust')).length, 1, 'a folder that is not on this machine is not recorded');
    ws.isTrusted = true;
    fire.grant();
    eq(state(one), 'trusted', 'when the user grants trust, the record says so');
    ws.workspaceFolders = [{ uri: { scheme: 'file', fsPath: one } }, { uri: { scheme: 'file', fsPath: two } }];
    fire.folders({});
    eq([state(one), state(two)], ['trusted', 'trusted'], 'a folder added to the window is recorded too');
    const before = fs.readFileSync(path.join(wbase, 'schedules', 'trust', `${folderKey(one).key}.json`), 'utf8');
    fire.config({ affectsConfiguration: () => false });
    eq(fs.readFileSync(path.join(wbase, 'schedules', 'trust', `${folderKey(one).key}.json`), 'utf8'), before, 'another setting changing writes nothing');
    rec.dispose();
  }
};
