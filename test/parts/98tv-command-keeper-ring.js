// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The rings in which the keeper of a scheduled command keeps the end of its output (src/agent-host/command-run.js
 * byteRing): fed more than they hold, in pieces as small as a line a program flushes or as large as a pipe's read, each
 * gives exactly its last bytes, in order; a piece larger than the ring leaves its own end; and feeding one tens of
 * thousands of small pieces takes a time that does not grow with how many it holds.
 */
const path = require('path');

module.exports = async ({ eq }) => {
  const K = require(path.join(__dirname, '..', '..', 'src', 'agent-host', 'command-run.js'));
  const cap = K.TAIL_CAP;
  /* Pieces of `size` bytes, each different, `count` of them. */
  const pieces = (size, count) => Array.from({ length: count }, (_, i) => Buffer.from(`${String(i).padStart(10, '0')}:`.padEnd(size, String.fromCharCode(97 + (i % 26)))));
  const fed = (size, count) => {
    const all = pieces(size, count);
    const r = K.byteRing(cap);
    for (const p of all) r.add(p);
    const want = Buffer.concat(all);
    return { got: r.bytes(), want: want.subarray(want.length - cap), size: r.size };
  };
  const small = fed(80, Math.ceil(cap / 80) + 3000);
  eq([small.got.length, small.size, small.got.equals(small.want)], [cap, cap, true], 'fed 80-byte pieces past what it holds, it gives exactly its last bytes, in order');
  const large = fed(64 * 1024, Math.ceil(cap / 65536) + 7);
  eq([large.got.length, large.got.equals(large.want)], [cap, true], 'and so with 64 KB pieces');
  const short = K.byteRing(cap);
  short.add(Buffer.from('one\n'));
  short.add(Buffer.from('two\n'));
  eq([short.bytes().toString(), short.size], ['one\ntwo\n', 8], 'under what it holds, it gives all it was fed');
  eq(K.byteRing(cap).bytes().length, 0, 'fed nothing, it gives nothing');
  const big = Buffer.alloc(cap + 500, 7);
  big.write('end', big.length - 3);
  const r = K.byteRing(cap);
  r.add(Buffer.from('before'));
  r.add(big);
  eq([r.bytes().length, r.bytes().subarray(-3).toString(), r.bytes().equals(big.subarray(big.length - cap))], [cap, 'end', true], 'a piece larger than it holds leaves its own end');
  const tiny = K.byteRing(5);
  for (const s of ['ab', 'cd', 'ef', 'g']) tiny.add(Buffer.from(s));
  eq(tiny.bytes().toString(), 'cdefg', 'it wraps round at any length');

  /* The time: 30k pieces of 80 bytes, the ring full for most of them. */
  const lines = pieces(80, 30000);
  const ring = K.byteRing(cap);
  for (const p of pieces(4096, Math.ceil(cap / 4096))) ring.add(p);
  const t0 = process.hrtime.bigint();
  for (const p of lines) ring.add(p);
  const ms = Number(process.hrtime.bigint() - t0) / 1e6;
  eq(ms < 100, true, `30k pieces of 80 bytes into a full ring take under 100 ms (${ms.toFixed(1)} ms)`);
};
