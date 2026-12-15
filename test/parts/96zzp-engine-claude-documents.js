// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * PDFs and text files sent with a Claude Code message (send's extra.documents; src/engines/claude/conversation.js
 * contentOf(), attachments.js, history.js, mapper.js), as Claude Code's own panel sends them: a document block each,
 * after the editor's block and the images and before the words, in the order given. A PDF goes as its base64, a text
 * file as the text its bytes decode to (a byte order mark picks UTF-16BE or UTF-16LE, else UTF-8, or windows-1252 for
 * bytes that look single-byte), each titled with the file's name. The userMessage carries a 'document' attachment for
 * each, with its name, media type and size and none of the file, live, held and replayed alike. The messages are shaped
 * like those of Claude Code 2.1.347 run with stream-json, with made-up ids; the program is a stand-in in this process.
 */
const fs = require('fs');
const path = require('path');
const { EventEmitter } = require('events');
const { PassThrough } = require('stream');

const SID = '7a6b5c4d-3e2f-4a1b-9c8d-0e1f2a3b4c5d';
const MODEL = 'claude-fake-1';
const T0 = Date.parse('2026-12-15T09:00:00.000Z');
const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';
const b64 = (bytes) => Buffer.from(bytes).toString('base64');
const PDF_BYTES = Buffer.from('%PDF-1.4\n%\xe2\xe3\xcf\xd3\n1 0 obj\n<<>>\nendobj\n%%EOF\n', 'latin1');
const PDF = b64(PDF_BYTES);
/* A UTF-8 file with Chinese and accented letters, which stays UTF-8. */
const UTF8 = 'Notes: 你好, naïve café\n';
/* The same words in UTF-16, little-endian and big-endian, each after its byte order mark. */
const WIDE = 'Wide: 你好 é\n';
const LE = Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(WIDE, 'utf16le')]);
const BE = Buffer.from(LE).swap16();
/* "café €5" written in windows-1252: single bytes E9 and 80, which are no UTF-8. */
const CP1252 = Buffer.from([0x63, 0x61, 0x66, 0xe9, 0x20, 0x80, 0x35, 0x0a]);

/*
 * A spawn that starts stand-in programs in this process. A message that comes while no turn runs begins one: started,
 * its replay, then "ok" and the result, unless its words hold WAIT, when the turn calls Bash and waits for toolDone().
 * A message that comes while a turn runs is queued and taken into the turn after the call's result. What each message
 * gave the program is in `got`, its content blocks.
 */
function standIn() {
  const st = { kids: [], got: [] };
  st.kid = () => st.kids[st.kids.length - 1];
  st.spawn = () => {
    const c = new EventEmitter();
    c.stdin = new PassThrough(); c.stdout = new PassThrough(); c.stderr = new PassThrough(); c.pid = 64100 + st.kids.length;
    const out = (m) => { if (!c.stdout.writableEnded) c.stdout.write(`${JSON.stringify(m)}\n`); };
    const answer = (id, response) => out({ type: 'control_response', response: { subtype: 'success', request_id: id, response } });
    const life = (uuid, state) => out({ type: 'command_lifecycle', command_uuid: uuid, state, session_id: SID });
    const replay = (uuid, content) => out({ type: 'user', message: { role: 'user', content }, session_id: SID, parent_tool_use_id: null, uuid, isReplay: true });
    let seq = 0;
    const say = (content, stop) => {
      seq++;
      out({ type: 'assistant', message: { model: MODEL, id: `msg-${c.pid}-${seq}`, role: 'assistant', content, stop_reason: stop, usage: { input_tokens: 1, output_tokens: 1 } },
        parent_tool_use_id: null, session_id: SID, uuid: `a-${c.pid}-${seq}` });
    };
    const k = { waiting: [], current: null };
    const words = (m) => m.message.content.filter((b) => b && b.type === 'text').map((b) => b.text).join('');
    const finish = () => {
      say([{ type: 'text', text: 'ok' }], 'end_turn');
      out({ type: 'result', subtype: 'success', is_error: false, stop_reason: 'end_turn', num_turns: 1, total_cost_usd: 0, usage: {}, session_id: SID });
      for (const m of k.current || []) life(m.uuid, 'completed');
      k.current = null;
    };
    const begin = (m) => {
      k.current = [m];
      life(m.uuid, 'started');
      out({ type: 'system', subtype: 'init', session_id: SID, model: MODEL, permissionMode: 'default', tools: [], cwd: '/w', capabilities: ['lifecycle_idle_v1', 'interrupt_send_now_v1'] });
      replay(m.uuid, m.message.content);
      if (!words(m).includes('WAIT')) { finish(); return; }
      say([{ type: 'tool_use', id: `tu-${c.pid}`, name: 'Bash', input: { command: 'sleep 30' } }], 'tool_use');
    };
    k.toolDone = () => {
      out({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: `tu-${c.pid}`, content: 'slept' }] }, parent_tool_use_id: null, session_id: SID, uuid: `r-${c.pid}` });
      const taken = k.waiting.splice(0);
      for (const m of taken) { life(m.uuid, 'started'); replay(m.uuid, m.message.content); }
      k.current = [...k.current, ...taken];
      finish();
    };
    let buf = '';
    c.stdin.on('data', (d) => {
      buf += d;
      let i;
      while ((i = buf.indexOf('\n')) >= 0) {
        const m = JSON.parse(buf.slice(0, i));
        buf = buf.slice(i + 1);
        const req = m.type === 'control_request' ? m.request : null;
        if (req && req.subtype === 'initialize') answer(m.request_id, { commands: [], models: [{ value: 'default', resolvedModel: MODEL }], current_permission_mode: 'default' });
        else if (req && req.subtype === 'get_settings') answer(m.request_id, { applied: { model: MODEL, effort: 'medium' }, effective: {} });
        else if (req) answer(m.request_id, {});
        else if (m.type === 'user') {
          st.got.push(m.message.content);
          if (k.current) { k.waiting.push(m); life(m.uuid, 'queued'); } else begin(m);
        }
      }
    });
    c.stdin.on('finish', () => { c.stdout.end(); c.stderr.end(); setImmediate(() => c.emit('exit', 0, null)); });
    c.kill = () => { c.stdout.end(); c.stderr.end(); setImmediate(() => c.emit('exit', null, 'SIGTERM')); };
    st.kids.push(k);
    return c;
  };
  return st;
}

module.exports = async ({ eq, tmp, root, wait }) => {
  const C = require(path.join(root, 'src', 'engines', 'claude', 'conversation.js'));
  const H = require(path.join(root, 'src', 'engines', 'claude', 'history.js'));
  const M = require(path.join(root, 'src', 'engines', 'claude', 'mapper.js'));
  const withTimeout = (p, ms, what) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error(`${what} timed out`)), ms))]);
  const pdf = (name = 'spec.pdf', data = PDF) => ({ kind: 'pdf', name, mediaType: 'application/pdf', data });
  const text = (name, bytes) => ({ kind: 'text', name, mediaType: 'text/plain', data: b64(bytes) });
  const docs = (r) => r.blocks.filter((b) => b.type === 'document');

  /* ---------- the blocks: PDF as its base64, a text file as its decoded text, each titled with its name ---------- */
  {
    const r = C.contentOf('Read these.', { documents: [pdf(), text('notes.md', Buffer.from(UTF8, 'utf8'))] });
    eq(docs(r), [
      { type: 'document', source: { type: 'base64', media_type: 'application/pdf', data: PDF }, title: 'spec.pdf' },
      { type: 'document', source: { type: 'text', media_type: 'text/plain', data: UTF8 }, title: 'notes.md' },
    ], 'a PDF goes as its base64 unchanged and a UTF-8 text file as its text, Chinese and accents whole, each titled with the file\'s name');
    const decoded = (bytes) => docs(C.contentOf('x', { documents: [text('f.txt', bytes)] })).map((b) => b.source.data)[0];
    eq([decoded(LE), decoded(BE)], [WIDE, WIDE], 'a text file with the byte order mark of UTF-16LE or of UTF-16BE is decoded so, without the mark');
    eq(decoded(CP1252), 'café €5\n', 'one whose high bytes are no UTF-8 (café\'s E9 alone, 80) is decoded as windows-1252');
    eq([decoded(Buffer.from([0x63, 0xe9, 0x20, 0x81])), decoded(Buffer.from([0x63, 0x61, 0x66, 0xe9, 0xe9, 0xe9, 0xe9]))], ['c\ufffd \ufffd', 'caf\ufffd\ufffd\ufffd\ufffd'],
      'but one with a byte windows-1252 leaves unused (81), or with four high bytes in a row, stays UTF-8, as Claude Code\'s panel decides');
    eq(decoded(Buffer.from([0xef, 0xbb, 0xbf, 0x68, 0x69])), 'hi', 'a UTF-8 file\'s byte order mark is not part of its text');
    const kinds = (r) => r.blocks.map((b) => b.type);
    const img = { mediaType: 'image/png', data: 'iVBORw0KGgo=', name: 'a.png' };
    eq([kinds(C.contentOf('', { documents: [pdf()] })), kinds(C.contentOf('  ', { images: [img] })), kinds(C.contentOf('Look.', { documents: [pdf()] }))],
      [['document'], ['image'], ['document', 'text']],
      'a message of only documents or images has no empty text block after them, as Claude Code\'s panel sends it; one with words ends with them');
    const skipped = C.contentOf('x', { documents: [{ kind: 'zip', name: 'a.zip', mediaType: 'application/zip', data: 'UEsDBA==' }, pdf('empty.pdf', ''), text('ok.txt', Buffer.from('y')), null] });
    eq([docs(skipped).map((b) => b.title), skipped.attachments.map((a) => a.name)], [['ok.txt'], ['ok.txt']],
      'a document of a kind the engine does not know, or with no data, goes neither to the program nor on the message');
  }

  /* ---------- the order: the editor's block, the images, the documents, the words ---------- */
  {
    const r = C.contentOf('Compare them.', {
      images: [{ mediaType: 'image/png', data: PNG, name: 'shot.png' }],
      documents: [text('b.txt', Buffer.from('b')), pdf('a.pdf')],
      files: [{ path: '/w/src/app.js', name: 'app.js', opened: true }, { path: '/w/lib.js', name: 'lib.js' }],
    }, { cwd: '/w' });
    eq(r.blocks.map((b) => (b.type === 'text' ? (b.text.startsWith('<ide_opened_file>') ? 'editor' : b.text) : `${b.type}${b.title ? ` ${b.title}` : ''}`)),
      ['editor', 'image', 'document b.txt', 'document a.pdf', 'Compare them.\n\n@/w/lib.js'],
      'the editor\'s block first, then the images, then the documents in the order given, and the words last');
    eq(r.attachments.map((a) => `${a.kind} ${a.name}`), ['file app.js', 'image shot.png', 'document b.txt', 'document a.pdf', 'file lib.js'],
      'the message\'s attachments: the editor\'s file, the images, then the documents');
    eq(r.attachments.filter((a) => a.kind === 'document'), [
      { kind: 'document', name: 'b.txt', mediaType: 'text/plain', size: 1 },
      { kind: 'document', name: 'a.pdf', mediaType: 'application/pdf', size: PDF_BYTES.length },
    ], 'a document\'s attachment has its name, media type and size in bytes as sent, and none of the file');
    const sizes = C.contentOf('x', { documents: [text('le.txt', LE), text('', CP1252)] });
    eq([sizes.attachments.map((a) => [a.name, a.size]), docs(sizes).map((b) => b.title === undefined)], [[['le.txt', LE.length], ['Document', CP1252.length]], [false, true]],
      'the size is the file\'s own bytes, not its decoded text\'s; a document with no name is named Document on the message and goes untitled');
  }

  /* ---------- live: what the program gets, and the userMessage as written, held and taken ---------- */
  {
    const config = tmp('claude-documents-config');
    const cwd = tmp('claude-documents-cwd');
    const env = { ...process.env, CLAUDE_CONFIG_DIR: config };
    const fake = standIn();
    const c = C.createConversation({
      ctx: { env, channels: () => [{ name: 'Claude Code', program: '/fake/claude', args: [], env: {} }], claudeSettings: () => ({}) },
      cwd, spawn: fake.spawn, program: async () => '/fake/claude', elsewhere: () => null, now: () => T0,
    });
    const evs = [];
    c.on((ev) => evs.push(ev));
    eq(c.attachments(), { images: true, files: true, selection: true, pdf: true, text: true }, 'the conversation takes PDFs and text files besides images, files and selections');
    const file = path.join(cwd, 'app.js');
    const p1 = c.send('WAIT Summarize these.', { images: [{ mediaType: 'image/png', data: PNG, name: 'shot.png' }], documents: [pdf(), text('notes.md', Buffer.from(UTF8, 'utf8'))],
      files: [{ path: file, name: 'app.js', opened: true }] });
    await wait(120);
    eq(fake.got[0], [
      { type: 'text', text: `<ide_opened_file>The user opened the file ${file} in the IDE. This may or may not be related to the current task.</ide_opened_file>` },
      { type: 'image', source: { type: 'base64', media_type: 'image/png', data: PNG } },
      { type: 'document', source: { type: 'base64', media_type: 'application/pdf', data: PDF }, title: 'spec.pdf' },
      { type: 'document', source: { type: 'text', media_type: 'text/plain', data: UTF8 }, title: 'notes.md' },
      { type: 'text', text: 'WAIT Summarize these.' },
    ], 'the program gets the editor\'s block, the image, the PDF, the text file and then the words');
    const first = [
      { kind: 'file', name: 'app.js', path: file, opened: true },
      { kind: 'image', name: 'shot.png', mediaType: 'image/png', data: PNG },
      { kind: 'document', name: 'spec.pdf', mediaType: 'application/pdf', size: PDF_BYTES.length },
      { kind: 'document', name: 'notes.md', mediaType: 'text/plain', size: Buffer.byteLength(UTF8) },
    ];
    const users = () => evs.filter((e) => e.type === 'userMessage');
    eq(users().map((e) => [e.text, !!e.held, e.attachments]), [['WAIT Summarize these.', false, first]],
      'its userMessage, given as it is written, carries the documents after the image');
    const p2 = c.send('And this one.', { documents: [text('', CP1252), pdf('r.pdf')] });
    await wait(120);
    eq(fake.got[1].filter((b) => b.type === 'document'), [
      { type: 'document', source: { type: 'text', media_type: 'text/plain', data: 'café €5\n' } },
      { type: 'document', source: { type: 'base64', media_type: 'application/pdf', data: PDF }, title: 'r.pdf' },
    ], 'a message sent while the turn runs goes with its documents too');
    const second = [{ kind: 'document', name: 'Document', mediaType: 'text/plain', size: CP1252.length }, { kind: 'document', name: 'r.pdf', mediaType: 'application/pdf', size: PDF_BYTES.length }];
    eq(users().slice(1).map((e) => [e.text, !!e.held, e.attachments]), [['And this one.', true, second]], 'its held userMessage carries them');
    eq(c.queued().map((q) => q.attachments), [second], 'and so does the queue');
    fake.kid().toolDone();
    await withTimeout(Promise.all([p1, p2]), 5000, 'the turn');
    eq(users().slice(1).map((e) => [e.text, !!e.held, e.attachments]), [['And this one.', true, second], ['And this one.', false, second]],
      'once the program takes it up, the userMessage given again carries the same documents');
    c.dispose();

    /* ---------- replayed: the transcript keeps the blocks as sent ---------- */
    const project = path.join(config, 'projects', '-w');
    fs.mkdirSync(project, { recursive: true });
    const log = path.join(project, `${SID}.jsonl`);
    const at = (s) => `2026-12-15T09:00:${String(s).padStart(2, '0')}.000Z`;
    let parent = null;
    const lines = [];
    const user = (uuid, content, s) => { lines.push({ type: 'user', message: { role: 'user', content }, timestamp: at(s), cwd: '/w', sessionId: SID, uuid, parentUuid: parent }); parent = uuid; };
    const reply = (uuid, s) => { lines.push({ type: 'assistant', message: { role: 'assistant', model: MODEL, id: `m-${uuid}`, content: [{ type: 'text', text: 'ok' }] }, timestamp: at(s), cwd: '/w', sessionId: SID, uuid, parentUuid: parent }); parent = uuid; };
    user('u1', fake.got[0], 1);
    reply('a1', 2);
    user('u2', [{ type: 'document', source: { type: 'text', media_type: 'text/plain', data: 'café €5\n' } }], 3);
    reply('a2', 4);
    fs.writeFileSync(log, lines.map((l) => JSON.stringify(l)).join('\n') + '\n');
    const shown = (await H.historyOf(log)).filter((e) => e.type === 'userMessage');
    eq(shown.map((e) => [e.text, (e.attachments || []).filter((a) => a.kind === 'document')]), [
      ['WAIT Summarize these.', first.filter((a) => a.kind === 'document')],
      ['', [{ kind: 'document', name: 'Document', mediaType: 'text/plain', size: Buffer.byteLength('café €5\n') }]],
    ], 'replayed, a PDF and a UTF-8 text file carry what they did live; a message of a document alone is a message, its untitled document named Document and sized by its text in UTF-8');
    eq(shown[0].attachments.map((a) => a.kind), ['file', 'image', 'document', 'document'], 'the documents come after the editor\'s file and the image, as live');
    eq((await H.userMessagesOf(log)).map((m) => m.text), ['WAIT Summarize these.', ''], 'the list of messages to go back to has the message of a document alone');
  }

  /* ---------- a message the program replays that was not sent here, and a tool's result ---------- */
  {
    const m = M.createMapper({ now: () => T0, durable: () => [], newTurnId: () => 'own-1', claudeDir: () => '' });
    const content = [{ type: 'document', source: { type: 'base64', media_type: 'application/pdf', data: PDF }, title: 'spec.pdf' }, { type: 'text', text: 'And this?' }];
    const evs = m.feed({ type: 'user', message: { role: 'user', content }, session_id: SID, parent_tool_use_id: null, uuid: 'r1', isReplay: true });
    eq(evs.filter((e) => e.type === 'userMessage').map((e) => [e.text, e.attachments]),
      [['And this?', [{ kind: 'document', name: 'spec.pdf', mediaType: 'application/pdf', size: PDF_BYTES.length }]]],
      'a replayed message sent elsewhere carries its document as a replay of the transcript gives it');
    eq(M.resultText([{ type: 'text', text: 'Read it.' }, { type: 'document', source: { type: 'text', media_type: 'text/plain', data: 'x' } }, { type: 'image', source: {} }]),
      'Read it.\n[document]\n[image]', 'a tool\'s result shows a document in it as [document], as it shows an image as [image]');
  }
};
