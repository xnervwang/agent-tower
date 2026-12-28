// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The Claude Code engine's record of what its list read of each transcript (src/engines/claude/list-store.js): an
 * entry is given back only for the size and modification time it was read at; a file of another format or another
 * build's code is taken as empty; a write waits a while after a change, goes through a temporary file renamed into
 * place, keeps what another process wrote meanwhile and the newer of two entries for one transcript, waits for a lock
 * another process holds and takes over one left long ago; the file keeps at most its limit of entries, the most
 * recently written transcripts', leaves out those whose transcripts are gone, and removes other builds' files no one has
 * written for long. The clock, the timers and whether a transcript is there are stand-ins; the files are real.
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, bad, tmp, root }) => {
  const file = path.join(root, 'src', 'engines', 'claude', 'list-store.js');
  if (!fs.existsSync(file)) { bad('the engine keeps no record of what its list read (src/engines/claude/list-store.js is missing)'); return; }
  const L = require(file);
  let clock = Date.parse('2026-12-20T10:00:00.000Z');
  const now = () => clock;
  const timers = [];
  const setTimer = (fn, ms) => { const t = { fn, ms, done: false }; timers.push(t); return t; };
  const clearTimer = (t) => { if (t) t.done = true; };
  const pending = () => timers.filter((t) => !t.done);
  const fire = () => { for (const t of pending()) { t.done = true; t.fn(); } };
  const there = new Set();
  const make = (dir, extra = {}) => L.createListStore({ dir, code: 'c0ffee00', now, setTimer, clearTimer, exists: (f) => there.has(f), ...extra });
  const projects = path.join(tmp('list-store-config'), 'projects');
  const T = (n) => path.join(projects, '-w', `${String(n).padStart(8, '0')}-1a1a-4b4b-8c8c-${String(n).padStart(12, '0')}.jsonl`);
  for (let n = 1; n <= 9; n++) there.add(T(n));
  const fact = (title) => ({ s: { createdAt: 1, custom: title } });
  const onDisk = (store) => { try { return JSON.parse(fs.readFileSync(store.file(), 'utf8')); } catch (_) { return null; } };
  const titles = (store) => { const d = onDisk(store); const out = {}; for (const list of Object.values((d && d.files) || {})) for (const [rel, e] of Object.entries(list)) out[path.basename(rel).slice(0, 8)] = e.s ? e.s.custom : e.k; return Object.fromEntries(Object.entries(out).sort()); };

  /* ---------- an entry is given for the size and time it was read at ---------- */
  {
    const dir = tmp('list-store-one');
    const a = make(dir);
    a.put(T(1), 100, 5000.5, fact('One'));
    a.put(T(1), 100, 5000.5, { k: '' });
    eq([a.get(T(1), 100, 5000.5), a.get(T(1), 101, 5000.5), a.get(T(1), 100, 5001), a.get(T(2), 100, 5000.5)],
      [{ size: 100, mtimeMs: 5000.5, s: { createdAt: 1, custom: 'One' }, k: '' }, undefined, undefined, undefined],
      'an entry holds the summary and the kind read at one size and time, and is given for those alone');
    eq([pending().map((t) => t.ms), fs.existsSync(a.file())], [[L.SAVE_MS], false], 'a change is written a while later, not at once');
    const writes = [], renames = [];
    const { writeFileSync, renameSync } = fs;
    fs.writeFileSync = function (p, ...rest) { writes.push(String(p)); return writeFileSync.call(fs, p, ...rest); };
    fs.renameSync = function (from, to, ...rest) { renames.push([String(from), String(to)]); return renameSync.call(fs, from, to, ...rest); };
    try { fire(); } finally { fs.writeFileSync = writeFileSync; fs.renameSync = renameSync; }
    eq([writes.includes(a.file()), renames.some(([from, to]) => to === a.file() && writes.includes(from))], [false, true],
      'the file is written whole to another name and renamed into place, so a reader finds the old file or the new one');
    eq([path.dirname(a.file()) === dir, /^1-c0ffee00\.json$/.test(path.basename(a.file())), onDisk(a).format, onDisk(a).code], [true, true, 1, 'c0ffee00'],
      'the file is named by the format and the code that read the transcripts, and says both');
    a.put(T(1), 120, 6000, fact('One grown'));
    eq(a.get(T(1), 100, 5000.5), undefined, 'a transcript read again at another size or time replaces its entry');
    a.flush();
    const b = make(dir);
    eq([b.get(T(1), 120, 6000) && b.get(T(1), 120, 6000).s.custom, b.get(T(1), 120, 6000).k], ['One grown', undefined], 'another process takes the entry up from the file, the kind read at the old size not with it');
    a.dispose();
  }

  /* ---------- files it does not take up ---------- */
  {
    const dir = tmp('list-store-other');
    const a = make(dir);
    a.put(T(1), 10, 10, fact('Kept'));
    a.flush();
    const body = fs.readFileSync(a.file(), 'utf8');
    eq(make(dir, { code: 'feedface' }).get(T(1), 10, 10), undefined, 'a build of other code keeps a file of its own and takes nothing from this one');
    fs.writeFileSync(a.file(), body.replace('"format":1', '"format":2'));
    eq(make(dir).get(T(1), 10, 10), undefined, 'a file of a format this build does not know is taken as empty');
    fs.writeFileSync(a.file(), body.replace('"code":"c0ffee00"', '"code":"0ther"'));
    eq(make(dir).get(T(1), 10, 10), undefined, 'so is one that names other code');
    fs.writeFileSync(a.file(), body.slice(0, body.length >> 1));
    eq(make(dir).get(T(1), 10, 10), undefined, 'and one cut short');
    fs.writeFileSync(a.file(), body);
    eq(make(dir).get(T(1), 10, 10).s.custom, 'Kept', 'the whole file reads');
  }

  /* ---------- two processes ---------- */
  {
    const dir = tmp('list-store-two');
    const a = make(dir), b = make(dir);
    a.put(T(1), 10, 10, fact('A one'));
    a.put(T(3), 10, 10, fact('A three old'));
    a.flush();
    eq(b.get(T(1), 10, 10).s.custom, 'A one', 'the second process reads what the first wrote');
    b.put(T(2), 10, 10, fact('B two'));
    b.put(T(3), 20, 30, fact('B three newer'));
    a.put(T(4), 10, 10, fact('A four'));
    a.put(T(3), 15, 20, fact('A three between'));
    b.flush();
    a.flush();
    eq(titles(a), { '00000001': 'A one', '00000002': 'B two', '00000003': 'B three newer', '00000004': 'A four' },
      'a process that writes after another keeps what the other added, and of two entries for one transcript the one read later');
    b.put(T(5), 10, 10, fact('B five'));
    b.flush();
    eq(titles(b)['00000004'], 'A four', 'and so does the other, reading the file again since it changed');
  }

  /* ---------- the lock ---------- */
  {
    const dir = tmp('list-store-lock');
    const a = make(dir);
    a.put(T(1), 10, 10, fact('Locked out'));
    fs.mkdirSync(dir, { recursive: true });
    fs.mkdirSync(`${a.file()}.lock`);
    fire();
    eq([fs.existsSync(a.file()), pending().length], [false, 1], 'while another process holds the lock nothing is written, and the write is tried again');
    const retry = pending()[0].ms;
    eq(retry < L.SAVE_MS, true, 'soon');
    const old = (clock - L.LOCK_STALE_MS - 1000) / 1000;
    fs.utimesSync(`${a.file()}.lock`, old, old);
    fire();
    eq([onDisk(a) && Object.keys(onDisk(a).files).length, fs.existsSync(`${a.file()}.lock`)], [1, false], 'a lock left longer than a process takes to write is taken over, and given back');
  }

  /* ---------- limits ---------- */
  {
    const dir = tmp('list-store-limits');
    const a = make(dir, { kept: 3 });
    for (let n = 1; n <= 5; n++) a.put(T(n), 10, 1000 * n, fact(`T${n}`));
    there.delete(T(5));
    a.flush();
    eq(Object.keys(titles(a)).sort(), ['00000002', '00000003', '00000004'], 'past the limit the transcripts written to longest ago are left out, and one that is gone is left out at the first write');
    there.add(T(5));
    a.put(T(6), 10, 9000, fact('T6'));
    a.flush();
    eq(Object.keys(titles(a)).sort(), ['00000003', '00000004', '00000006'], 'after that the limit still holds');
    there.delete(T(3));
    a.put(T(7), 10, 100, fact('T7 old'));
    a.flush();
    eq(Object.keys(titles(a)).includes('00000003'), true, 'a transcript gone since is looked for again only after a while');
    clock += L.SWEEP_MS;
    a.put(T(8), 10, 9500, fact('T8'));
    a.flush();
    eq(Object.keys(titles(a)).sort(), ['00000004', '00000006', '00000008'], 'and then left out');
    a.drop(T(8));
    a.flush();
    eq(Object.keys(titles(a)).sort(), ['00000004', '00000006'], 'a transcript the engine deleted is dropped');
    there.add(T(3));
  }

  /* ---------- other builds' files ---------- */
  {
    const dir = tmp('list-store-prune');
    fs.mkdirSync(dir, { recursive: true });
    const stale = path.join(dir, '1-0decade0.json'), fresh = path.join(dir, '1-0ddba110.json'), left = path.join(dir, '1-c0ffee00.json.4242.ab12cd34.tmp'), mine = path.join(dir, 'notes.txt');
    for (const f of [stale, fresh, left, mine]) fs.writeFileSync(f, '{}');
    const long = (clock - L.PRUNE_MS - 1000) / 1000;
    for (const f of [stale, left, mine]) fs.utimesSync(f, long, long);
    const a = make(dir);
    a.put(T(1), 10, 10, fact('Mine'));
    a.flush();
    eq([fs.existsSync(stale), fs.existsSync(left), fs.existsSync(fresh), fs.existsSync(mine)], [false, false, true, true],
      'a file another build has not written for long is removed, and a temporary file left behind; one written lately, and what is not the record\'s, stay');
  }

  /* ---------- a new build takes the kinds an earlier one kept ---------- */
  {
    const dir = tmp('list-store-kinds');
    const earlier = make(dir, { code: 'eaa1e700' });
    earlier.put(T(1), 10, 10, { k: 'bg', ...fact('Earlier') });
    earlier.put(T(2), 20, 20, { k: '' });
    earlier.put(T(3), 30, 30, fact('No kind yet'));
    earlier.flush();
    const d = JSON.parse(fs.readFileSync(earlier.file(), 'utf8'));
    eq(d.kinds, L.KINDS, 'a file says which way of reading kinds it kept them by');
    const next = make(dir, { code: 'ba5eba11' });
    eq([next.get(T(1), 10, 10), next.get(T(2), 20, 20), next.get(T(3), 30, 30), next.get(T(1), 11, 11)],
      [{ size: 10, mtimeMs: 10, k: 'bg' }, { size: 20, mtimeMs: 20, k: '' }, undefined, undefined],
      'a build with no file of its own takes each kind kept by the earlier one, at the size and time it was kept at, and nothing else of it');
    fire();
    const mine = JSON.parse(fs.readFileSync(next.file(), 'utf8'));
    eq([mine.code, Object.keys(Object.values(mine.files)[0] || {}).length], ['ba5eba11', 2], 'and keeps them in its own file');
    const older = JSON.parse(fs.readFileSync(earlier.file(), 'utf8'));
    delete older.kinds;
    const other = tmp('list-store-kinds-older');
    fs.mkdirSync(other, { recursive: true });
    fs.writeFileSync(path.join(other, '1-eaa1e700.json'), JSON.stringify(older));
    eq(make(other, { code: 'ba5eba11' }).get(T(1), 10, 10), undefined, 'a file that does not say how its kinds were read gives none');
  }

  /* ---------- a folder it cannot write ---------- */
  {
    const base = tmp('list-store-blocked');
    const dir = path.join(base, 'not-a-folder');
    fs.writeFileSync(dir, 'a file where the folder would be');
    const logs = [];
    const a = make(dir, { log: (l) => logs.push(l) });
    a.put(T(1), 10, 10, fact('Nowhere'));
    eq([a.flush(), a.get(T(1), 10, 10).s.custom], [false, 'Nowhere'], 'where the folder cannot be made nothing is written, and what was read is still given in this process');
    a.put(T(2), 10, 10, fact('Nowhere either'));
    a.flush();
    eq(logs.length <= 1, true, 'and the log says so at most once');
  }
};
