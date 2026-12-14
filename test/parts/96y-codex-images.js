// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The images of a Codex conversation's user messages, against the stand-in app-server with test/fake-codex/images.js:
 * each attachment of a userMessage event carries what the chat page draws the image from, live and when the
 * conversation is opened again (thread/turns/list, and thread/read on an app-server without it), and an image another
 * client sent comes the same way: a local file by its path, an inline image by its data: URL, a web image by its
 * address, and one Codex keeps by an uploaded file's id, or too large to carry, by its name alone.
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, bad, tmp, root }) => {
  const dir = path.join(root, 'src', 'engines', 'codex');
  const fake = path.join(root, 'test', 'fake-codex-app-server.js');
  const extra = path.join(root, 'test', 'fake-codex', 'images.js');
  const F = require(extra);
  const { createEngine } = require(path.join(dir, 'index.js'));
  const log = path.join(tmp('codex-images-log'), 'requests.jsonl');
  const file = path.join(tmp('codex-images-fake'), 'fake.json');
  const requests = (method) => (fs.existsSync(log) ? fs.readFileSync(log, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)) : [])
    .filter((r) => r.method === method).map((r) => r.params);
  const section = async (name, d, fn) => {
    fs.writeFileSync(log, '');
    if (d !== undefined) fs.writeFileSync(file, JSON.stringify(d));
    try { await fn(); } catch (e) { bad(`${name} threw: ${(e && e.stack) || e}`); }
  };
  const given = (d) => fs.writeFileSync(file, JSON.stringify(d));
  const engineWith = () => createEngine({ pendingCheckMs: 50,
    channels: () => [{ name: 'Test', program: process.execPath, args: [fake], env: { FAKE_CODEX_EXTRA: extra, FAKE_CODEX_LOG: log, FAKE_IMAGES_FILE: file } }],
    env: process.env });
  const watch = (conv) => { const evs = []; conv.on((ev) => evs.push(ev)); return evs; };
  const users = (evs) => evs.filter((e) => e.type === 'userMessage' && !e.synthetic);
  /* A data: URL of megabytes is compared by its start and length. */
  const brief = (a) => (a && typeof a.url === 'string' && a.url.length > 200 ? { ...a, url: `${a.url.slice(0, 22)}... ${a.url.length} chars` } : a);
  const attached = (ev) => (ev && Array.isArray(ev.attachments) ? ev.attachments.map(brief) : ev && ev.attachments);
  const unnamed = (list) => (Array.isArray(list) ? list.map(({ name, ...rest }) => rest) : list);

  const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DwHwAFAAH/iZk9HQAAAABJRU5ErkJggg==';
  const JPEG = '/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAEBAQ==';
  const PNG_URL = `data:image/png;base64,${PNG}`;
  const JPEG_URL = `data:image/jpeg;base64,${JPEG}`;
  const NOTES = { kind: 'file', name: 'notes.md', path: '/w/notes.md' };
  let id = '';
  let live = null;

  await section('images sent with a message, live', {}, async () => {
    const engine = engineWith();
    try {
      const conv = await engine.createSession('/w', { model: 'codex/gpt-test' });
      id = conv.id;
      const evs = watch(conv);
      await conv.send('Look at these.', { images: [{ mediaType: 'image/png', data: PNG, name: 'shot.png' }, { mediaType: 'image/jpeg', data: JPEG, name: '' }],
        files: [{ path: '/w/notes.md', name: 'notes.md' }] });
      const sent = requests('turn/start').map((p) => (p.input || []).filter((c) => c.type === 'image'));
      eq(sent, [[{ type: 'image', url: PNG_URL }, { type: 'image', url: JPEG_URL }]], 'the images go to Codex as data: URLs, as Codex\'s own panel sends one pasted');
      live = users(evs);
      eq(live.map(attached), [[NOTES, { kind: 'image', name: 'shot.png', url: PNG_URL }, { kind: 'image', name: 'image', url: JPEG_URL }]],
        'the message\'s userMessage event gives each image once, with the data: URL it went as and the name the page gave it, "image" without one');
      conv.dispose();
    } finally { await engine.dispose(); }
  });

  const replayed = [NOTES, { kind: 'image', name: 'image', url: PNG_URL }, { kind: 'image', name: 'image', url: JPEG_URL }];
  /* The file keeps the turn the live section ran. */
  await section('the same message opened again', undefined, async () => {
    if (!id) { bad('no conversation was started to open again'); return; }
    let engine = engineWith();
    try {
      const conv = await engine.session(id, { cwd: '/w' });
      const evs = await conv.history();
      eq(users(evs).map(attached), [replayed], 'a replay gives the images with their data: URLs, named "image": Codex keeps no name of an image');
      eq(users(evs).map((e) => unnamed(e.attachments)), live.map((e) => unnamed(e.attachments)), 'so a replay\'s attachments are those that came live, the names aside');
      eq(users(await engine.readHistory(id)).map(attached), [replayed], 'as does reading the conversation without opening it');
      conv.dispose();
    } finally { await engine.dispose(); }
    const d = JSON.parse(fs.readFileSync(file, 'utf8'));
    given({ ...d, noTurnsList: true });
    engine = engineWith();
    try {
      const conv = await engine.session(id, { cwd: '/w' });
      eq(users(await conv.history()).map(attached), [replayed], 'and so does an app-server without thread/turns/list, read with thread/read');
      eq(requests('thread/read').some((p) => p.includeTurns === true), true, 'which it was');
      conv.dispose();
    } finally { await engine.dispose(); }
  });

  const T = '01a2cccc-0000-7000-8000-000000000001';
  const own = path.join(tmp('codex-images-files'), 'dot.png');
  fs.writeFileSync(own, Buffer.from(PNG, 'base64'));
  const other = (content) => ({ threads: { [T]: [{ id: 'ta', items: [{ type: 'userMessage', id: 'u-ta', clientId: null, content: [{ type: 'text', text: 'From elsewhere.', text_elements: [] }, ...content] },
    { type: 'agentMessage', id: 'm-ta', text: 'Seen.', phase: 'final_answer' }] }] } });
  const elsewhere = async (name, content) => {
    let out = null;
    await section(name, other(content), async () => {
      const engine = engineWith();
      try {
        const conv = await engine.session(T, { cwd: '/w' });
        out = users(await conv.history()).map(attached);
        conv.dispose();
      } finally { await engine.dispose(); }
    });
    return out;
  };

  eq(await elsewhere('local images another client sent', [{ type: 'localImage', path: own, detail: null }, { type: 'localImage', path: 'dot.png', detail: null }]),
    [[{ kind: 'image', name: 'dot.png', path: own }, { kind: 'image', name: 'dot.png', path: 'dot.png' }]],
    'an image another client sent as a local file comes by its path; a relative one as it is, since Codex reads it from its own folder, not the conversation\'s');
  eq(await elsewhere('inline and web images another client sent', [{ type: 'image', url: PNG_URL, detail: 'high' }, { type: 'image', url: 'https://example.com/chart.png', detail: null },
    { type: 'image', url: F.BIG, detail: null }]),
  [[{ kind: 'image', name: 'image', url: PNG_URL }, { kind: 'image', name: 'image', url: 'https://example.com/chart.png' }, brief({ kind: 'image', name: 'image', url: F.dataUrlOf(F.MAX_BYTES) })]],
  'an inline image comes by its data: URL, up to 8 MB of image, and a web image by its address');
  eq(await elsewhere('images a page cannot draw', [{ type: 'image', url: F.BIGGER, detail: null }, { type: 'image', fileId: 'file-1', detail: null },
    { type: 'image', url: 'data:text/plain;base64,aGk=', detail: null }]),
  [[{ kind: 'image', name: 'image' }, { kind: 'image', name: 'image' }, { kind: 'image', name: 'image' }]],
  'an inline image over 8 MB, one Codex keeps as an uploaded file\'s id and a data: URL that is not an image come by their name alone');
};
