// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A message with PDF and text files at the page's limits, through the conversation host (src/agent-host/): the
 * window's line of it, about 139 MB in base64, reaches the conversation's send() whole, and the host writes none of the
 * files into its log. The host's line reader (wire.js lineReader) reads such a line in time that grows with its length,
 * and puts back together a character a chunk boundary splits.
 */
const path = require('path');

module.exports = async ({ eq, tmp, root, wait }) => {
  const H = (f) => require(path.join(root, 'src', 'agent-host', f));
  const { dirs } = H('dirs.js');
  const { createHost } = H('host.js');
  const { lineReader, FRAME_MAX } = H('wire.js');
  const remote = H('remote.js');
  const { createFakeEngine } = require(path.join(root, 'test', 'fake-host-engine.js'));
  const { createBackend: createRouter } = require(path.join(root, 'src', 'engines', 'index.js'));
  const MB = 1024 * 1024;

  /* The reader. */
  {
    const got = [];
    const bad = [];
    const read = lineReader((m) => got.push(m), (why) => bad.push(why), 64);
    const line = Buffer.from(`${JSON.stringify({ t: 'héllo 中文' })}\n`, 'utf8');
    const cut = line.indexOf(0xe4) + 1;
    read(line.subarray(0, cut));
    read(line.subarray(cut));
    read(`${JSON.stringify({ t: 'x'.repeat(80) })}\n`);
    eq([got, bad], [[{ t: 'héllo 中文' }], ['a line too long']], 'a character cut between chunks reads whole, and a line past the limit ends the reading');
    eq(FRAME_MAX >= Math.ceil(((8 * 5 + 64) * MB * 4) / 3) + 8 * MB, true, "the host's limit covers a page's 8 images of 5 MB and 64 MB of files, in base64, with its words");
    const long = `${JSON.stringify({ data: 'A'.repeat(48 * MB) })}\n`;
    const many = [];
    const at = Date.now();
    const big = lineReader((m) => many.push(m.data.length), () => many.push(-1), FRAME_MAX);
    for (let i = 0; i < long.length; i += 65536) big(long.slice(i, i + 65536));
    const ms = Date.now() - at;
    eq([many, ms < 4000], [[48 * MB], true], `a 48 MB line in 64 KB chunks is read in time that grows with its length (${ms} ms)`);
  }

  /* A message through the host. */
  const base = tmp('host-documents');
  const d = dirs(base);
  const logs = [];
  const fake = createFakeEngine();
  const host = createHost({ d, version: 't', log: (l) => logs.push(l), idleConversationMs: 60000, idleHostMs: 600000,
    makeBackend: () => createRouter({ engines: { opencode: { channels: () => [] } }, loadEngine: () => ({ createEngine: () => fake.engine }) }) });
  await host.listen();
  const w = remote.createBackend({ dirs: d, version: 't', build: '', reconnectMs: 100, connectMs: 5000, start: () => {},
    engines: { opencode: { channels: () => [], storageDir: base } } });
  try {
    const c = await w.createSession(base, {});
    await c.history();
    const conv = fake.live.get(c.id);
    const extras = [];
    const send = conv.send;
    conv.send = (text, extra) => { extras.push(extra); return send(text); };
    const pdf = Buffer.alloc(32 * MB, 0x25).toString('base64');
    const text = Buffer.alloc(32 * MB, 0x61).toString('base64');
    const image = Buffer.alloc(5 * MB, 0x89).toString('base64');
    const documents = [{ kind: 'pdf', name: 'a.pdf', mediaType: 'application/pdf', data: pdf }, { kind: 'text', name: 'b.txt', mediaType: 'text/plain', data: text }];
    const images = Array.from({ length: 8 }, (_, i) => ({ mediaType: 'image/png', data: image, name: `${i}.png` }));
    let failed = null;
    const end = await c.send('read these', { images, documents }).catch((e) => { failed = e; return null; });
    eq([failed && failed.message, end && end.type], [null, 'turnEnd'], 'the send goes and its turn ends');
    const got = extras[0] || {};
    eq([extras.length, (got.documents || []).map((x) => [x.kind, x.name, x.data.length === (x.kind === 'pdf' ? pdf : text).length && x.data === (x.kind === 'pdf' ? pdf : text)]), (got.images || []).length],
      [1, [['pdf', 'a.pdf', true], ['text', 'b.txt', true]], 8], 'the conversation is sent the files and images as they were, once');
    eq(logs.filter((l) => l.length > 4096).length, 0, 'the host logs none of them');
    await wait(10);
  } finally {
    await w.dispose();
    await host.close();
  }
};
