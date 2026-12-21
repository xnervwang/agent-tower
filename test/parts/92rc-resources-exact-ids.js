// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * src/resources.js where file ids are above 2^53, as NTFS gives a file whose record was reused many times: there two
 * neighbouring ids are one Number, as an lstat without bigint reads them, so the file renamed over a registered one
 * could pass for it. A registration's dev and ino are text, read and compared exactly. One from before the text has
 * numbers: those resources.py wrote as exact integers are compared exactly too, and those this extension's own rewrite
 * wrote as a Number's digits still compare as Numbers, so that what has not changed is not taken for changed; a rewrite
 * turns the exact ones into text and leaves the others as they were. A number with a Number's own digits is exact too
 * when the other of its entry's dev and ino is an exact integer above 2^53, as Python 3.12 writes a dev on Windows: the
 * rewrite wrote every integer of an entry as a Number's digits. On Windows a dev is compared by its low 32 bits:
 * Python from 3.12 gives a volume's 64-bit serial number where Node gives the 32-bit one, its low half.
 */
const fs = require('fs');
const path = require('path');

const A = '5e000000-0000-0000-0000-0000000000d1';
const B = '5e000000-0000-0000-0000-0000000000d2';
/* A volume's serial numbers, made up: the 32-bit one Node gives, and the 64-bit one Python 3.12 gives, whose low half it is. */
const DEV32 = 0x2a0b1c3dn;
const DEV64 = (0x9f3e5d71n << 32n) | DEV32;
/* Ids from here on, up to BASE + 511, are all one Number. */
const BASE = 0x7ffe000000000000n;
/* An id above 2^53 whose digits are its Number's own, and so those this extension's rewrite would have written. */
const CANON = BigInt(String(Number(BASE)));

module.exports = async ({ eq, tmp, root }) => {
  const R = require(path.join(root, 'src', 'resources.js'));
  const base = fs.realpathSync(tmp('res-ids'));
  const home = path.join(base, 'chat-home');
  const temp = path.join(base, 'temp');
  const small = path.join(base, 'small');
  const windev = path.join(base, 'windev');
  for (const d of [home, temp, small, windev]) fs.mkdirSync(d, { recursive: true });
  const ME = 'this-machine';
  const make = (over = {}) => R.createResources({ home: () => home, hostname: () => ME, tmpdirs: () => [temp, small, windev], uid: () => 'u', ...over });
  eq([Number(BASE), Number(BASE + 1n) === Number(BASE), String(Number(BASE)) === String(BASE)], [Number(BASE + 7n), true, false],
    'two such ids are one Number, whose digits are not those of the id');

  /* Each file in `temp` reads with an id of BASE + n, n counting the files as they are first read: a bigint with
     { bigint: true }, else the Number of it. Files in `small` keep their own ids; those in `windev` are on DEV32, and
     those of them named big* read with CANON + n. */
  const lstat = fs.lstatSync;
  const ids = new Map();
  const idOf = (p) => {
    const own = lstat(p, { bigint: true });
    const key = `${own.dev}:${own.ino}`;
    if (!ids.has(key)) ids.set(key, BASE + BigInt(ids.size));
    return ids.get(key);
  };
  const winIds = new Map();
  const winIdOf = (p) => {
    const own = lstat(p, { bigint: true });
    const key = `${own.dev}:${own.ino}`;
    if (!winIds.has(key)) winIds.set(key, CANON + BigInt(winIds.size));
    return winIds.get(key);
  };
  fs.lstatSync = (p, o) => {
    const st = lstat(p, o);
    if (typeof p === 'string' && p.startsWith(temp + path.sep)) { const id = idOf(p); st.ino = o && o.bigint ? id : Number(id); }
    if (typeof p === 'string' && p.startsWith(windev + path.sep)) {
      st.dev = o && o.bigint ? DEV32 : Number(DEV32);
      if (path.basename(p).startsWith('big')) { const id = winIdOf(p); st.ino = o && o.bigint ? id : Number(id); }
    }
    return st;
  };
  try {
    const dev = (p) => lstat(p, { bigint: true }).dev;
    const file = (dir, name) => { const p = path.join(dir, name); fs.writeFileSync(p, `${name}\n`); return p; };
    const fresh = file(temp, 'fresh');
    const exact = file(temp, 'exact');
    const rounded = file(temp, 'rounded');
    const extra = file(temp, 'extra');
    const plain = file(small, 'plain');
    /* As written: resources.py now writes text; before, it wrote the exact integers; this extension's rewrite wrote what
       JSON.parse made of them, the digits of their Number. "#<digits>" below is written as the bare integer. */
    const entry = (p, stat) => ({ path: p, kind: 'file', added: '2026-12-20T02:10:00+00:00', machine: ME, stat });
    const exactId = idOf(exact);
    const list = [
      entry(fresh, { dev: String(dev(fresh)), ino: String(idOf(fresh)) }),
      entry(exact, { dev: `#${dev(exact)}`, ino: `#${exactId}` }),
      entry(rounded, { dev: `#${dev(rounded)}`, ino: `#${String(Number(idOf(rounded)))}` }),
      entry(extra, { dev: String(dev(extra)), ino: String(idOf(extra)) }),
      entry(plain, { dev: `#${dev(plain)}`, ino: `#${lstat(plain).ino}` }),
    ];
    const f = path.join(home, 'resources', 'claude-code', `${A}.json`);
    fs.mkdirSync(path.dirname(f), { recursive: true });
    fs.writeFileSync(f, JSON.stringify({ format: 1, resources: list }, null, 2).replace(/"#([0-9]+)"/g, '$1') + '\n');
    const verdicts = async () => {
      const [p] = await make().plan([{ sourceId: 'claude-code', sessionId: A }]);
      return Object.fromEntries(p.items.map((i) => [path.basename(i.path), i.picked ? 'ticked' : i.why]));
    };

    eq(await verdicts(), { fresh: 'ticked', exact: 'ticked', rounded: 'ticked', extra: 'ticked', plain: 'ticked' },
      'nothing replaced: each is still the thing registered, whichever way its dev and ino were written');

    /* Both made before either is renamed, so that neither takes the inode the other's rename frees. */
    for (const p of [fresh, exact]) fs.writeFileSync(`${p}.new`, 'replaced\n');
    for (const p of [fresh, exact]) fs.renameSync(`${p}.new`, p);
    eq([Number(idOf(fresh)) === Number(BASE), Number(idOf(exact)) === Number(BASE), ids.size], [true, true, 6],
      'the files renamed over two of them have ids of their own, with the same Number as those registered');
    eq(await verdicts(), { fresh: 'changed since it was registered', exact: 'changed since it was registered', rounded: 'ticked', extra: 'ticked', plain: 'ticked' },
      'the two replaced are told apart from what was registered, written as text or as the exact integer, and the others are not taken for changed');
    const kept = await make().remove({ path: fresh, kind: 'file', entry: R.readFile(f).entries.find((e) => e.path === fresh) });
    eq([kept.outcome, kept.reason, fs.existsSync(fresh)], ['kept', 'it changed since it was registered', true], 'and removing one that was replaced keeps it');

    /* A rewrite: what is exact is written as text, a Number's digits are left as they were. */
    const marked = () => JSON.parse(fs.readFileSync(f, 'utf8').replace(/("(?:dev|ino)":\s*)([0-9]+)/g, '$1"#$2"'));
    const statOf = (data, p) => data.resources.find((r) => r.path === p).stat;
    const before = marked();
    eq(await make().unregister('claude-code', A, [extra]), 1, 'unregister rewrites the registration');
    const after = marked();
    eq([statOf(after, fresh), statOf(after, exact), statOf(after, rounded), statOf(after, plain)], [
      statOf(before, fresh),
      { dev: String(dev(exact)), ino: String(exactId) },
      { dev: String(dev(rounded)), ino: statOf(before, rounded).ino },
      { dev: String(dev(plain)), ino: String(lstat(plain).ino) },
    ], 'text is written back as it was, an exact integer as its text, one a Number holds as its text, and a Number\'s digits above 2^53 as the number they were');
    eq(statOf(before, rounded).ino, `#${String(Number(BASE))}`, 'that one was a number before the rewrite as well');
    eq(await verdicts(), { fresh: 'changed since it was registered', exact: 'changed since it was registered', rounded: 'ticked', plain: 'ticked' },
      'and read back, each is judged as before the rewrite');
    eq(R.readFile(f).entries.map((e) => [path.basename(e.path), e.stat && typeof e.stat.dev, e.stat && typeof e.stat.ino]),
      [['fresh', 'string', 'string'], ['exact', 'string', 'string'], ['rounded', 'string', 'number'], ['plain', 'string', 'string']],
      'entries read with their dev and ino as text, but for the Number\'s digits');
    eq(R.entryOf({ path: plain, kind: 'file', stat: { dev: '12', ino: '1e3' } }).stat, null, 'text that is not an integer\'s digits is no stat');

    /* ── the volume's serial number on Windows ── */
    const ino = (p) => lstat(p, { bigint: true }).ino;
    const w = ['text64', 'exact64', 'node32', 'other64'].map((n) => file(windev, n));
    const g = path.join(home, 'resources', 'codex', `${B}.json`);
    fs.mkdirSync(path.dirname(g), { recursive: true });
    fs.writeFileSync(g, JSON.stringify({ format: 1, resources: [
      entry(w[0], { dev: String(DEV64), ino: String(ino(w[0])) }),
      entry(w[1], { dev: `#${DEV64}`, ino: `#${ino(w[1])}` }),
      entry(w[2], { dev: `#${DEV32}`, ino: `#${ino(w[2])}` }),
      entry(w[3], { dev: String(DEV64 + 1n), ino: String(ino(w[3])) }),
    ] }, null, 2).replace(/"#([0-9]+)"/g, '$1') + '\n');
    const on = async (platform) => {
      const [p] = await make({ platform }).plan([{ sourceId: 'codex', sessionId: B }]);
      return Object.fromEntries(p.items.map((i) => [path.basename(i.path), i.picked ? 'ticked' : i.why]));
    };
    eq(await on('win32'), { text64: 'ticked', exact64: 'ticked', node32: 'ticked', other64: 'changed since it was registered' },
      'on Windows a dev written as the 64-bit serial number, as text or as the exact integer, is the 32-bit one Node reads, and so is the 32-bit one; another volume\'s is not');
    eq(await on('linux'), { text64: 'changed since it was registered', exact64: 'changed since it was registered', node32: 'ticked', other64: 'changed since it was registered' },
      'elsewhere a dev is compared whole');
    const removed = await make({ platform: 'win32' }).remove({ path: w[0], kind: 'file', entry: R.readFile(g).entries[0] });
    eq([removed.outcome, fs.existsSync(w[0])], ['removed', false], 'and on Windows one registered with the 64-bit serial number is removed');

    /* An earlier resources.py on Windows with Python 3.12: the 64-bit dev and an ino whose digits are its Number's own. */
    const bigOld = file(windev, 'big-old');
    const bigId = winIdOf(bigOld);
    const h = path.join(home, 'resources', 'codex', `${A}.json`);
    fs.writeFileSync(h, JSON.stringify({ format: 1, resources: [entry(bigOld, { dev: `#${DEV64}`, ino: `#${bigId}` }), entry(w[1], { dev: `#${DEV64}`, ino: `#${ino(w[1])}` })] }, null, 2)
      .replace(/"#([0-9]+)"/g, '$1') + '\n');
    const onOld = async () => {
      const [p] = await make({ platform: 'win32' }).plan([{ sourceId: 'codex', sessionId: A }]);
      return Object.fromEntries(p.items.map((i) => [path.basename(i.path), i.picked ? 'ticked' : i.why]));
    };
    eq([bigId === CANON, String(Number(bigId)) === String(bigId), (await onOld())['big-old']], [true, true, 'ticked'],
      'an ino written exactly whose digits are its Number\'s own, beside a dev above 2^53: unchanged, it is the thing registered');
    fs.writeFileSync(`${bigOld}.new`, 'replaced\n');
    fs.renameSync(`${bigOld}.new`, bigOld);
    eq([Number(winIdOf(bigOld)) === Number(bigId), winIdOf(bigOld) === bigId, (await onOld())['big-old']], [true, false, 'changed since it was registered'],
      'and the file renamed over it, its id the same Number, is told apart from it');
    await make({ platform: 'win32' }).unregister('codex', A, [w[1]]);
    eq(JSON.parse(fs.readFileSync(h, 'utf8')).resources[0].stat, { dev: String(DEV64), ino: String(bigId) }, 'and a rewrite writes both as text');
  } finally {
    fs.lstatSync = lstat;
  }
};
