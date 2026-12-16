// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A runner (src/agent-host/runner.js) sends its program's output as frames, the bytes as they are after a short line,
 * to a host that asks for them, and as base64 lines to one that does not, as a runner from before frames does to
 * every host. The host (runners.js) asks a runner that says it sends frames for them, and one that does not say so it
 * follows as before; either way the program's output reaches it byte for byte, however the socket cuts it, and with
 * frames it decodes no base64. The program writes every byte value, newlines among them, and characters of two to
 * four bytes, about 3 MB in all.
 */
const crypto = require('crypto');
const fs = require('fs');
const net = require('net');
const path = require('path');

/* The program's output: `rounds` blocks of every byte value, a newline and characters of several bytes. */
const block = () => Buffer.concat([Buffer.from(Array.from({ length: 256 }, (_, i) => i)), Buffer.from('\né☃😀 a line\n', 'utf8')]);
const expected = (rounds) => Buffer.concat(Array.from({ length: rounds }, block));

module.exports = async ({ eq, note, tmp, root, wait }) => {
  if (process.platform === 'win32') { note('the runner checks run on Linux and macOS here; the window test covers Windows'); return; }
  const H = (f) => require(path.join(root, 'src', 'agent-host', f));
  const { dirs, runnerDirs } = H('dirs.js');
  const { createRunners, connectRunner, CHECKPOINT_FORMAT } = H('runners.js');
  const { fakePid } = require(path.join(root, 'test', 'lib', 'fake-pids.js'));
  const until = async (f, ms = 10000) => { const end = Date.now() + ms; for (;;) { const v = await f(); if (v) return v; if (Date.now() > end) return v; await wait(20); } };
  const ROUNDS = 11000;
  const want = expected(ROUNDS);
  const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');

  /* ── The runner ── */
  {
    const rd = dirs(tmp('runner-frames'));
    const runners = createRunners({ d: rd });
    const prog = path.join(rd.base, 'bytes.js');
    fs.writeFileSync(prog, `'use strict';\nconst block = ${block.toString()};\nfor (let i = 0; i < ${ROUNDS}; i += 500) process.stdout.write(Buffer.concat(Array.from({ length: Math.min(500, ${ROUNDS} - i) }, block)));\nprocess.stdin.resume();\nprocess.stdin.on('end', () => process.exit(0));\n`);
    const child = runners.spawn(process.execPath, [prog], { cwd: rd.base, env: process.env });
    const got = [];
    child.stdout.on('data', (b) => got.push(Buffer.from(b)));
    await until(() => got.reduce((n, b) => n + b.length, 0) >= want.length);
    eq(sha(Buffer.concat(got)), sha(want), 'the host that started the program reads its output byte for byte');
    /* Two more connections to the same runner, one asking for frames and one not, each from the first byte. */
    const meta = JSON.parse(fs.readFileSync(path.join(rd.runners, child.runnerId, 'runner.json'), 'utf8'));
    const key = fs.readFileSync(path.join(rd.runners, child.runnerId, 'key'), 'utf8').trim();
    const read = async (frames) => {
      const conn = await connectRunner(meta.socket, key);
      const msgs = [];
      conn.onMessage((m) => { if (m.t === 'out') msgs.push(m); });
      conn.send({ t: 'follow', from: 0, ...(frames ? { frames: true } : {}) });
      await until(() => msgs.reduce((n, m) => n + (Buffer.isBuffer(m.raw) ? m.raw.length : Buffer.from(String(m.data || ''), 'base64').length), 0) >= want.length);
      conn.sock.end();
      let at = 0;
      const inOrder = msgs.every((m) => { const ok = m.at === at; at += Buffer.isBuffer(m.raw) ? m.raw.length : Buffer.from(String(m.data || ''), 'base64').length; return ok; });
      return { hello: conn.hello, raw: msgs.every((m) => Buffer.isBuffer(m.raw) && m.data === undefined), base64: msgs.every((m) => typeof m.data === 'string' && m.raw === undefined), inOrder,
        sha: sha(Buffer.concat(msgs.map((m) => (Buffer.isBuffer(m.raw) ? m.raw : Buffer.from(String(m.data || ''), 'base64'))))) };
    };
    const framed = await read(true);
    const plain = await read(false);
    eq(framed.hello.frames, 1, 'the runner says that it sends frames');
    eq([framed.raw, framed.inOrder, framed.sha === sha(want)], [true, true, true], 'followed with frames, it sends the output as frames, each at its place, byte for byte');
    eq([plain.base64, plain.inOrder, plain.sha === sha(want)], [true, true, true], 'followed without, it sends base64 lines as before, byte for byte');
    child.stdin.end();
    await until(() => child.exitCode !== null, 5000);
    await runners.stopAll({ waitMs: 3000 });
  }

  /* ── The host, with runners that do and do not say they send frames ── */
  /*
   * A stand-in runner on a socket of its own: it says hello (with frames: 1 or without), takes any auth, answers ready,
   * keeps the follow it is asked, and sends the output as frames or as base64 as that follow asks, in writes cut at
   * odd places: a frame's line and the start of its bytes in one write, a frame's bytes over several.
   */
  const standIn = (sock, { frames }) => new Promise((resolve) => {
    const asked = [];
    const server = net.createServer((c) => {
      let buf = '';
      c.setEncoding('utf8');
      c.on('error', () => {});
      c.write(`${JSON.stringify({ t: 'hello', protocol: 1, id: 'x', nonce: 'n', carries: 8, ...(frames ? { frames: 1 } : {}) })}\n`);
      c.on('data', (d) => {
        buf += d;
        let nl;
        while ((nl = buf.indexOf('\n')) >= 0) {
          const m = JSON.parse(buf.slice(0, nl));
          buf = buf.slice(nl + 1);
          if (m.t === 'auth') c.write(`${JSON.stringify({ t: 'ready', pid: fakePid(1), size: want.length, exit: null })}\n`);
          else if (m.t === 'follow') {
            asked.push(m);
            const out = [];
            for (let at = Number(m.from) || 0, k = 0; at < want.length; k++) {
              const n = Math.min([70000, 1, 4096, 1 << 20][k % 4], want.length - at);
              const bytes = want.subarray(at, at + n);
              out.push(m.frames ? Buffer.concat([Buffer.from(`{"t":"out","at":${at},"bytes":${n}}\n`), bytes]) : Buffer.from(`${JSON.stringify({ t: 'out', at, data: bytes.toString('base64') })}\n`));
              at += n;
            }
            const all = Buffer.concat(out);
            for (let i = 0, k = 0; i < all.length; k++) { const n = [1, 7, 333, 65536, 9][k % 5]; c.write(all.subarray(i, i + n)); i += n; }
          }
        }
      });
    });
    server.listen(sock, () => resolve({ server, asked }));
  });
  for (const frames of [true, false]) {
    const rd = dirs(tmp(`runner-frames-host-${frames ? 'new' : 'old'}`));
    const id = frames ? 'a1b2c3d4e5f60718' : 'b1b2c3d4e5f60718';
    const r = runnerDirs(rd, id);
    fs.mkdirSync(r.dir, { recursive: true });
    const sock = path.join(rd.base, 's.sock');
    fs.writeFileSync(r.key, 'k\n');
    fs.writeFileSync(r.meta, JSON.stringify({ id, protocol: 1, pid: fakePid(2), childPid: fakePid(1), command: 'program', startedAt: 1, socket: sock }));
    fs.writeFileSync(r.checkpoint, JSON.stringify({ format: CHECKPOINT_FORMAT, at: 1, state: { engine: 'claude' } }));
    const { server, asked } = await standIn(sock, { frames });
    const runners = createRunners({ d: rd });
    const found = await runners.inventory();
    const child = found.length === 1 ? found[0].child : null;
    if (!child) { eq(found.length, 1, 'the host finds the stand-in runner'); server.close(); continue; }
    const got = [];
    child.stdout.on('data', (b) => got.push(Buffer.from(b)));
    /* Base64 the host decodes while it reads: none when the runner sends frames. */
    const real = Buffer.from;
    let decoded = 0;
    Buffer.from = function (v, enc, ...rest) { if (enc === 'base64') decoded += 1; return real.call(Buffer, v, enc, ...rest); };
    try {
      child.follow(0);
      await until(() => got.reduce((n, b) => n + b.length, 0) >= want.length);
    } finally { Buffer.from = real; }
    const who = frames ? 'a runner that says it sends frames' : 'a runner from before frames';
    eq(asked.map((m) => m.frames === true), [frames], frames ? `the host asks ${who} for them` : `the host follows ${who} as before, asking for none`);
    eq([sha(Buffer.concat(got)) === sha(want), child.position], [true, want.length], `from ${who}, the host reads the output byte for byte, however the socket cuts it`);
    eq(decoded > 0, !frames, frames ? 'and decodes no base64' : 'decoding its base64');
    child.detach();
    await new Promise((res) => server.close(res));
  }
};
