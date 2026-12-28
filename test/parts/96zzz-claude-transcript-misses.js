// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * src/engines/claude/sessions.js transcriptOf() for a session id whose transcript no project folder holds. While a
 * live watch keeps the projects folder (transcript-index.js), the miss is kept and the project folders are not each
 * looked at again; the transcript is looked for again once the watch hears of it or of a project folder, after the
 * index's full read (which finds what the watch did not report), once the projects folder's own modification time
 * changes (a project folder made or removed), and in every look once the index is disposed. With no watch, each look
 * reads every project folder, as before, and a transcript that appears is found at once. The watch and the timers are
 * stand-ins the check drives; the transcripts are empty files with made-up ids.
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, tmp, root }) => {
  const S = require(path.join(root, 'src', 'engines', 'claude', 'sessions.js'));
  const { createIndex, FULL_MS } = require(path.join(root, 'src', 'engines', 'claude', 'transcript-index.js'));
  const config = tmp('transcript-misses-config');
  const projects = path.join(config, 'projects');
  const K = 20;
  const dir = (i) => path.join(projects, `-p-${i}`);
  for (let i = 0; i < K; i++) fs.mkdirSync(dir(i), { recursive: true });
  const back = (p) => { const s = (Date.now() - 3600e3) / 1000; fs.utimesSync(p, s, s); };
  back(projects);
  const env = { CLAUDE_CONFIG_DIR: config };
  const ID = (n) => `${String(n).padStart(8, '0')}-7a7a-4b4b-8c8c-${String(n).padStart(12, '0')}`;
  const put = (id, d) => { const f = path.join(d, `${id}.jsonl`); fs.writeFileSync(f, ''); return f; };
  const find = (id) => S.transcriptOf(id, { env });
  /* How many times the transcript of `id` is looked at under the projects folder in `n` looks for it. */
  const looks = (id, n = 3) => {
    let got = 0;
    const { statSync } = fs;
    fs.statSync = function (p, ...rest) { const s = String(p); if (s.startsWith(projects) && s.endsWith(`${id}.jsonl`)) got++; return statSync.call(fs, p, ...rest); };
    try { for (let i = 0; i < n; i++) find(id); } finally { fs.statSync = statSync; }
    return got;
  };

  const [A, B, C, D, E, F] = [1, 2, 3, 4, 5, 6].map(ID);
  const plainA = looks(A);
  const appeared = put(A, dir(4));
  eq([plainA, find(A)], [3 * K, appeared], 'with no watch, each look for a transcript no project folder holds reads every project folder, and one that appears is found at once');

  const watches = [];
  const timers = [];
  const idx = createIndex({ root: projects, watch: (d, h) => { watches.push(h); return { dispose() {} }; }, setTimer: (fn, ms) => { const t = { fn, ms, done: false }; timers.push(t); return t; },
    clearTimer: (t) => { if (t) t.done = true; }, statfs: () => ({ type: 0xef53 }), platform: 'linux' });
  try {
    await idx.ready();
    eq([idx.live(), looks(B)], [true, K], 'while the watch keeps the projects folder, three looks for a missing transcript read the project folders once');

    const b = put(B, dir(5));
    const unheard = find(B);
    watches[0].onEvent('create', b);
    eq([unheard, find(B)], ['', b], 'a transcript that appears is found once the watch hears of it');
    fs.unlinkSync(b);
    watches[0].onEvent('delete', b);
    eq([find(B), looks(B)], ['', 0], 'removed and heard of, it is missing again, and kept so');

    find(C);
    const c = put(C, dir(7));
    const before = find(C);
    watches[0].onEvent('rename', dir(7));
    eq([before, find(C)], ['', c], 'a project folder the watch hears of has every missing transcript looked for again');

    find(D);
    fs.mkdirSync(dir(K), { recursive: true });
    const d = put(D, dir(K));
    eq(find(D), d, 'a project folder made, which changes the projects folder\'s modification time, has it looked for again without any event');
    back(projects);

    find(E);
    find(E);
    const e = put(E, dir(2));
    const missed = find(E);
    const full = timers.filter((t) => !t.done && t.ms === FULL_MS);
    for (const t of full) { t.done = true; await t.fn(); }
    eq([missed, full.length, find(E)], ['', 1, e], 'one the watch did not report is found after the index\'s next full read');

    find(F);
    idx.dispose();
    eq(looks(F), 3 * (K + 1), 'once the index is disposed, each look reads every project folder again');
  } finally {
    idx.dispose();
  }
};
