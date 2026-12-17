// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Where else a Codex conversation is open, as its row shows it (src/engines/codex/holders.js placeOf):
 * "another VS Code window in <folder>" for an app-server of another editor window, "<name> process <pid>" for a holder
 * of no kind known here; and the lock list read for the rows from the reading of /proc the machine's windows share
 * (src/engines/codex/elsewhere.js, background.js lockList()), every 12 seconds, so that a window does not read
 * /proc/locks again while another's reading is under 9 seconds old. Against folders standing in for /proc and
 * CODEX_HOME.
 */
const fs = require('fs');
const path = require('path');
const { fakePid } = require('../lib/fake-pids');

module.exports = async ({ eq, tmp, root }) => {
  const dir = path.join(root, 'src', 'engines', 'codex');
  const elsewhere = require(path.join(dir, 'elsewhere.js'));
  const bg = require(path.join(dir, 'background.js'));
  const H = require(path.join(dir, 'holders.js'));
  const FP = fakePid;
  const home = tmp('codex-locks-home');
  fs.mkdirSync(path.join(home, 'proj'), { recursive: true });
  const codexHome = tmp('codex-locks-codex');
  const lockDir = path.join(codexHome, 'thread-writer-locks');
  fs.mkdirSync(lockDir, { recursive: true });
  const proc = tmp('codex-locks-proc');
  fs.writeFileSync(path.join(proc, 'stat'), 'cpu 0 0 0\nbtime 1797000000\n');
  const put = (pid, { comm, ppid = 1, argv, cwd = '' }) => {
    const d = path.join(proc, String(pid));
    fs.mkdirSync(d, { recursive: true });
    fs.writeFileSync(path.join(d, 'stat'), `${pid} (${comm}) S ${ppid} ${pid} ${pid} 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 100 0 0\n`);
    fs.writeFileSync(path.join(d, 'cmdline'), `${argv.join('\0')}\0`);
    fs.writeFileSync(path.join(d, 'environ'), 'PATH=/usr/bin\0');
    if (cwd) fs.symlinkSync(cwd, path.join(d, 'cwd'));
  };
  const A = '01a2eeee-0000-7000-8000-00000000000a';
  const B = '01a2eeee-0000-7000-8000-00000000000b';
  const lockLine = (n, id, pid) => {
    const file = path.join(lockDir, `${id}.lock`);
    fs.writeFileSync(file, '');
    const [maj, min, ino] = H.keyOf(fs.statSync(file, { bigint: true })).split(':');
    return `${n}: FLOCK  ADVISORY  WRITE ${pid} ${Number(maj).toString(16)}:${Number(min).toString(16)}:${ino} 0 EOF`;
  };
  /* An app-server of Codex's own extension in another editor window, and a holder of no kind known here. */
  put(FP(199), { comm: 'code', argv: ['/usr/share/code/code', '--type=extensionHost'] });
  put(FP(200), { comm: 'codex', ppid: FP(199), argv: ['/opt/codex/codex', 'app-server'], cwd: path.join(home, 'proj') });
  put(FP(210), { comm: 'myd', argv: ['/opt/x/myd'] });
  const held = [lockLine(1, A, FP(200)), lockLine(2, B, FP(210))].join('\n') + '\n';
  fs.writeFileSync(path.join(proc, 'locks'), held);

  const storage = tmp('codex-locks-storage');
  let clock = 1797000600000;
  const apiOf = (features) => ({
    ctx: { proc, storageDir: storage, hostPid: FP(1), home, now: () => clock, timers: { setInterval: () => ({ unref() {} }), clearInterval: () => {} } },
    log: () => {}, open: new Map(), ownServers: () => [], codexHomeOf: () => codexHome, fireSessions: () => {}, subAgentsOf: async () => [],
    server: async () => ({ request: async () => ({ data: [] }) }), features,
  });
  const placeOf = async (part, id) => { const r = await part.sessionInfo({ id }, { id, updatedAt: 1797000500 }); return r && r.elsewhere ? r.elsewhere.map((p) => p.label) : []; };

  /* ── the labels ── */
  const alone = elsewhere.create(apiOf([]));
  try {
    eq([await placeOf(alone, A), await placeOf(alone, B)], [[`another VS Code window in ${path.join('~', 'proj')}`], [`myd process ${FP(210)}`]],
      'an app-server in another editor window is "another VS Code window in <folder>", and a holder of no kind known here "<name> process <pid>"');
  } finally {
    alone.dispose();
  }

  /* ── the lock list from the machine's shared reading ── */
  eq(elsewhere.LIST_SCAN_MS, 12000, 'the rows\' places are looked at again every 12 seconds');
  const firstApi = apiOf([]);
  const first = bg.create(firstApi);
  firstApi.features.push(first);
  await first.engine.scanLeftRunning();
  /* Another window reads after this one: the lock is let go of meanwhile. */
  fs.writeFileSync(path.join(proc, 'locks'), '');
  clock += 4000;
  const secondApi = { ...apiOf([]), isQuiet: () => true };
  const secondLeft = bg.create(secondApi);
  const second = elsewhere.create(secondApi);
  secondApi.features.push(secondLeft, second);
  /* A window's own listing, which is not in the background. */
  const thirdApi = apiOf([]);
  const thirdLeft = bg.create(thirdApi);
  const third = elsewhere.create(thirdApi);
  thirdApi.features.push(thirdLeft, third);
  try {
    eq(await placeOf(second, A), [`another VS Code window in ${path.join('~', 'proj')}`],
      'a listing in the background takes the lock list from the reading another window shared four seconds ago, rather than read /proc/locks itself');
    eq(await placeOf(third, A), [], 'a window\'s own listing reads /proc/locks itself, which no longer has the lock');
  } finally {
    third.dispose();
    thirdLeft.dispose();
    second.dispose();
    secondLeft.dispose();
    first.dispose();
  }
};
