// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * PDF and text files sent with a message on OpenCode 2.4.1, tested against a recording (fixtures/v2-documents*.jsonl):
 * the embedded resources the engine sends, the text it decodes as Claude Code's panel does, the attachments its
 * userMessage names, and the documents a replay gives back.
 */
const nodeTest = require('node:test');
const test = (name, fn) => nodeTest(name, { timeout: 15000 }, fn);
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { createOpenCode, documentBlocks, documentText } = require('../../src/opencode');
const { fakeStarter, loadScript } = require('./fake-agent');

const V2 = { major: 2, minor: 4, patch: 1, text: '2.4.1' };
const CWD = '/work/project';
const SID = 'ses_d0c0a77ac4ffeDocAttach0001';
const FREE = 'opencode/muse-ember-1.1-free';

function setup(t, script) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-tower-documents-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const starter = fakeStarter(script);
  const oc = createOpenCode({ root, findOpenCode: () => ({ path: '/fake/bin/opencode', version: V2 }), startAcp: starter.start, idleStopMs: 0,
    execFile: (file, args, opts, cb) => cb(new Error('not expected')), ownQuietMs: 300, ownAfterTextMs: 40 });
  t.after(() => oc.dispose());
  return { oc, agents: starter.agents };
}
const prompts = (agent) => agent.received.filter((m) => m.method === 'session/prompt').map((m) => m.params.prompt);
/* The recording with OpenCode saying it takes no embedded context. */
const noEmbedded = () => loadScript('v2-documents.jsonl').map((l) => (l.on === 'initialize'
  ? { ...l, reply: { ...l.reply, agentCapabilities: { ...l.reply.agentCapabilities, promptCapabilities: { image: true } } } } : l));
const PDF = Buffer.from('%PDF-1.4\n1 0 obj\n<< >>\nendobj\n%%EOF\n');
const UTF16 = Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from('Notes file.\nThe text secret word is KIWI-17.\n', 'utf16le')]);

test('2.x: PDF and text files are taken where OpenCode takes embedded context', async (t) => {
  const { oc } = setup(t, 'v2-documents.jsonl');
  const s = await oc.createSession(CWD, { model: FREE });
  assert.deepEqual(s.attachments(), { images: true, files: true, selection: true, pdf: true, text: true });
  const off = setup(t, noEmbedded());
  const s2 = await off.oc.createSession(CWD, { model: FREE });
  assert.deepEqual(s2.attachments(), { images: true, files: true, selection: true, pdf: false, text: false });
});

test('2.x: a PDF and a text file go as embedded resources named by their files, the text in UTF-8, and the message names them', async (t) => {
  const { oc, agents } = setup(t, 'v2-documents.jsonl');
  const s = await oc.createSession(CWD, { model: FREE });
  const events = [];
  s.on((ev) => events.push(ev));
  const words = 'Two files are attached. Reply with the secret word of each, the PDF first, separated by a space, and nothing else. Do not use any tools.';
  await s.send(words, { documents: [
    { kind: 'pdf', name: 'secret report.pdf', mediaType: 'application/pdf', data: PDF.toString('base64') },
    { kind: 'text', name: 'notes.txt', mediaType: 'text/plain', data: UTF16.toString('base64') },
  ] });
  assert.equal(events.filter((e) => e.type === 'text').map((e) => e.delta).join(''), 'MANGO-42 KIWI-17', 'the recorded answer: the model read both');
  const [prompt] = prompts(agents[0]);
  assert.deepEqual(prompt, [
    { type: 'text', text: words },
    { type: 'resource', resource: { uri: 'secret report.pdf', mimeType: 'application/pdf', blob: PDF.toString('base64') } },
    { type: 'resource', resource: { uri: 'notes.txt', mimeType: 'text/plain', blob: Buffer.from('Notes file.\nThe text secret word is KIWI-17.\n', 'utf8').toString('base64') } },
  ], 'the words first, as before; the PDF as it is and the UTF-16 file in UTF-8');
  const user = events.find((e) => e.type === 'userMessage');
  assert.deepEqual(user.attachments, [
    { kind: 'document', name: 'secret report.pdf', mediaType: 'application/pdf', size: PDF.length },
    { kind: 'document', name: 'notes.txt', mediaType: 'text/plain', size: UTF16.length },
  ], 'named and sized, with none of the files in the event');
  assert.ok(!JSON.stringify(events).includes(PDF.toString('base64')), 'no event carries a file');
});

test('2.x: without embedded context no file goes, and the words still do', async (t) => {
  const { oc, agents } = setup(t, noEmbedded());
  const s = await oc.createSession(CWD, { model: FREE });
  await s.send('hello', { documents: [{ kind: 'pdf', name: 'a.pdf', data: PDF.toString('base64') }] });
  assert.deepEqual(prompts(agents[0])[0], [{ type: 'text', text: 'hello' }]);
});

test('2.x: a replay gives the PDF and the text file back as documents of the message, by their names, and keeps their text out of its words', async (t) => {
  const { oc } = setup(t, 'v2-documents-load.jsonl');
  const s = await oc.openSession(SID, { cwd: CWD });
  const users = (await s.history()).filter((e) => e.type === 'userMessage');
  assert.equal(users.length, 1);
  assert.equal(users[0].text, 'Two files are attached. Reply with the secret word of each, the PDF first, separated by a space, and nothing else. Do not use any tools.');
  assert.deepEqual(users[0].attachments, [
    { kind: 'document', name: 'secret report.pdf', mediaType: 'application/pdf', size: 607 },
    { kind: 'document', name: 'notes.txt', mediaType: 'text/plain', size: 45 },
  ], 'a text file by the size of the UTF-8 OpenCode keeps of it');
});

test('the engine reads a text file as Claude Code\'s panel does: by its byte order mark, as UTF-8, or as windows-1252', () => {
  assert.equal(documentText(Buffer.from('naïve — 中文', 'utf8')), 'naïve — 中文');
  assert.equal(documentText(Buffer.from([0xef, 0xbb, 0xbf, 0x41])), 'A', 'a UTF-8 mark is dropped');
  assert.equal(documentText(Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from('Hi', 'utf16le')])), 'Hi');
  assert.equal(documentText(Buffer.concat([Buffer.from([0xfe, 0xff]), Buffer.from('Hi', 'utf16le').swap16()])), 'Hi');
  assert.equal(documentText(Buffer.from([0x63, 0x61, 0x66, 0xe9, 0x20, 0x80])), 'café €', 'lone high bytes: windows-1252');
  assert.equal(documentText(Buffer.from([0xc3, 0xa9, 0xe9])), 'é�', 'more UTF-8 than lone bytes: UTF-8');
  assert.equal(documentText(Buffer.from([0x81, 0xe9, 0x20])), '�� ', 'a byte windows-1252 leaves out: not windows-1252');
  assert.equal(documentText(Buffer.from([0xb1, 0xe0, 0xc2, 0xeb])), '����', 'four high letters in a row (another code page): not windows-1252');
});

test('documentBlocks names a file by its last part, and leaves out what it cannot send', () => {
  const b = documentBlocks([{ kind: 'text', name: '/w/x/a.txt', data: Buffer.from('a').toString('base64') }, { kind: 'pdf', name: 'b.pdf', data: '' },
    { kind: 'word', name: 'c.doc', data: 'YQ==' }, null, { kind: 'text', name: '', data: 'YQ==' }], true);
  assert.deepEqual(b.prompt.map((p) => p.resource.uri), ['a.txt', 'Document']);
  assert.deepEqual(b.shown, [{ kind: 'document', name: 'a.txt', mediaType: 'text/plain', size: 1 }, { kind: 'document', name: 'Document', mediaType: 'text/plain', size: 1 }]);
  assert.deepEqual(documentBlocks([{ kind: 'text', name: 'a.txt', data: 'YQ==' }], false), { prompt: [], shown: [] });
});

test('documentBlocks keeps the whole name of a text an editor command attached, slashes included', () => {
  const data = Buffer.from('x').toString('base64');
  const b = documentBlocks([{ kind: 'text', name: 'Problem: expected a/b here', context: 'editor', data }, { kind: 'text', name: '/w/x/c.txt', data }], true);
  assert.deepEqual(b.shown.map((s) => s.name), ['Problem: expected a/b here', 'c.txt']);
  assert.deepEqual(b.prompt.map((p) => p.resource.uri), ['Problem: expected a/b here', 'c.txt']);
});
