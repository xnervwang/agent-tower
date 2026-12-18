// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What a Claude Code message carries besides its words (src/engines/claude/conversation.js contentOf(), attachments.js,
 * history.js, mapper.js): a file the words name with @ goes with the words alone, as Claude Code's own panel sends it,
 * since the program reads the file from the mention (with #L<lines>, those lines of it); an image's attachment carries
 * its media type and base64 data, live and replayed alike, for the page to draw it small, and lines of a file the words
 * do not name carry the lines they are. The messages are shaped like those
 * of Claude Code 2.1.346 run with stream-json, with made-up ids; the program is a stand-in in this process.
 */
const fs = require('fs');
const path = require('path');
const { EventEmitter } = require('events');
const { PassThrough } = require('stream');

const SID = '5d4c3b2a-1f0e-4d9c-8b7a-6f5e4d3c2b1a';
const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';

/* A spawn that starts a stand-in program in this process, which answers the control requests and runs each message as
   a turn that replies "ok", replaying the message as the program does. The lines the conversation writes are in `seen`. */
function scripted() {
  const seen = [];
  const spawn = () => {
    const c = new EventEmitter();
    c.stdin = new PassThrough(); c.stdout = new PassThrough(); c.stderr = new PassThrough(); c.pid = 62000;
    const out = (m) => { if (!c.stdout.writableEnded) c.stdout.write(`${JSON.stringify(m)}\n`); };
    const answer = (id, response) => out({ type: 'control_response', response: { subtype: 'success', request_id: id, response } });
    let buf = '';
    c.stdin.on('data', (d) => {
      buf += d;
      let i;
      while ((i = buf.indexOf('\n')) >= 0) {
        const m = JSON.parse(buf.slice(0, i));
        buf = buf.slice(i + 1);
        seen.push(m);
        const sub = m.type === 'control_request' ? m.request.subtype : '';
        if (sub === 'initialize') answer(m.request_id, { commands: [], models: [{ value: 'default', resolvedModel: 'claude-fake-1' }], current_permission_mode: 'default' });
        else if (sub === 'get_settings') answer(m.request_id, { applied: { model: 'claude-fake-1', effort: null }, effective: {} });
        else if (sub) answer(m.request_id, {});
        else if (m.type === 'user') {
          out({ type: 'command_lifecycle', command_uuid: m.uuid, state: 'started', session_id: SID });
          out({ type: 'system', subtype: 'init', session_id: SID, model: 'claude-fake-1', permissionMode: 'default', tools: [], cwd: '/w' });
          out({ type: 'user', message: m.message, session_id: SID, parent_tool_use_id: null, uuid: m.uuid, isReplay: true });
          out({ type: 'assistant', message: { model: 'claude-fake-1', id: `m-${seen.length}`, role: 'assistant', content: [{ type: 'text', text: 'ok' }] }, parent_tool_use_id: null, session_id: SID });
          out({ type: 'result', subtype: 'success', is_error: false, stop_reason: 'end_turn', num_turns: 1, total_cost_usd: 0, usage: {}, session_id: SID });
        }
      }
    });
    c.stdin.on('finish', () => { c.stdout.end(); c.stderr.end(); setImmediate(() => c.emit('exit', 0, null)); });
    c.kill = () => { c.stdout.end(); c.stderr.end(); setImmediate(() => c.emit('exit', null, 'SIGTERM')); };
    return c;
  };
  return { spawn, seen };
}

module.exports = async ({ eq, tmp, root }) => {
  const C = require(path.join(root, 'src', 'engines', 'claude', 'conversation.js'));
  const A = require(path.join(root, 'src', 'engines', 'claude', 'attachments.js'));
  const H = require(path.join(root, 'src', 'engines', 'claude', 'history.js'));
  const M = require(path.join(root, 'src', 'engines', 'claude', 'mapper.js'));
  const VM = require(path.join(root, 'chat', 'src', 'ui', 'view-model.js'));
  const withTimeout = (p, ms, what) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error(`${what} timed out`)), ms))]);
  const T0 = Date.parse('2026-12-15T08:00:00.000Z');
  const textOf = (r) => r.blocks.find((b) => b.type === 'text').text;

  /* ---------- a file the words name with @ goes with the words alone ---------- */
  {
    const report = { path: '/w/expenses/report.py', name: 'report.py' };
    const r = C.contentOf('Why is @expenses/report.py slow?', { files: [report] }, { cwd: '/w' });
    eq([textOf(r), r.attachments, r.shown], ['Why is @expenses/report.py slow?', [], 'Why is @expenses/report.py slow?'],
      'a file the words mention from the folder the program runs in goes as the words name it: no line of its own, no card beside the mention');
    const lines = C.contentOf('What does @b.js#L3-4 do?', { files: [{ path: '/w/b.js', name: 'b.js', text: 'x = 1', startLine: 3, endLine: 4 }] }, { cwd: '/w' });
    eq([textOf(lines), lines.attachments], ['What does @b.js#L3-4 do?', []], 'and so do lines of a file the words name with #L, which the program reads itself');
    eq(textOf(C.contentOf('Look at @b.js#L7', { files: [{ path: '/w/b.js', name: 'b.js', text: 'y', startLine: 7, endLine: 7 }] }, { cwd: '/w' })), 'Look at @b.js#L7',
      'one line as #L<line>');
    const shapes = [
      ['Explain @expenses/report.py.', report], ['@expenses/report.py, @x', report], ['See @/opt/lib/x.js', { path: '/opt/lib/x.js' }],
      ['List @src/ please', { path: '/w/src', name: 'src' }], ['Open @"notes/My File.txt"', { path: '/w/notes/My File.txt' }],
    ];
    eq(shapes.map(([t, f]) => textOf(C.contentOf(t, { files: [f] }, { cwd: '/w' }))), shapes.map(([t]) => t),
      'a mention before punctuation, at the start, by an absolute path, of a folder, or quoted for a space is read by the program, so nothing is added');
    const elsewhere = C.contentOf('Look at @lib/x.js', { files: [{ path: '/other/lib/x.js', name: 'x.js' }] }, { cwd: '/w' });
    eq([textOf(elsewhere), elsewhere.shown, elsewhere.attachments], ['Look at @lib/x.js\n\n@/other/lib/x.js', 'Look at @lib/x.js', []],
      'a file mentioned from a folder other than the one the program runs in still gets its line, which the message does not show');
    const plain = C.contentOf('Look.', { files: [{ path: '/w/a.js', name: 'a.js' }] }, { cwd: '/w' });
    eq([textOf(plain), plain.shown, plain.attachments], ['Look.\n\n@/w/a.js', 'Look.', [{ kind: 'file', name: 'a.js', path: '/w/a.js' }]],
      'a file the words do not name still goes as a mention after the words, and the message shows it as a card beside them');
    eq(textOf(C.contentOf('Fix it (@a.js)', { files: [{ path: '/w/a.js', name: 'a.js' }] }, { cwd: '/w' })), 'Fix it (@a.js)\n\n@/w/a.js',
      'an @ right after a bracket is not one the program reads');
  }

  /* ---------- an image carries what its card is drawn from ---------- */
  {
    const r = C.contentOf('What is this?', { images: [{ mediaType: 'image/png', data: PNG, name: 'shot.png' }, { mediaType: 'image/jpeg', data: 'A'.repeat(A.IMAGE_DATA_MAX + 4) }] });
    eq(r.attachments, [{ kind: 'image', name: 'shot.png', mediaType: 'image/png', data: PNG }, { kind: 'image', name: 'image 2' }],
      'an image\'s attachment carries its media type and base64 data, unless the data is over IMAGE_DATA_MAX');
    eq(r.blocks.map((b) => b.type), ['image', 'image', 'text'], 'the images still go to the program whole, before the text as in Claude Code\'s panel');
    eq(A.imageAttachmentsOf([{ type: 'image', source: { type: 'url', url: 'https://example.com/a.png' } }, { type: 'image', source: { type: 'base64', media_type: 'text/plain', data: 'x' } }]),
      [{ kind: 'image', name: 'image 1', url: 'https://example.com/a.png' }, { kind: 'image', name: 'image 2' }], 'an image sent by its web address carries that address, and a block that is no image carries nothing');
    eq(A.imageAttachmentsOf([{ type: 'image', source: { type: 'base64', media_type: 'image/png', data: 'iVBO\nRw0K\r\nGgo=' } }]),
      [{ kind: 'image', name: 'image 1', mediaType: 'image/png', data: 'iVBORw0KGgo=' }], 'an image\'s data is base64 with no line breaks in it');
    const sel = C.contentOf('Why?', { files: [{ path: '/w/b.js', name: 'b.js', text: 'x = 1', startLine: 3, endLine: 4 }, { path: '/w/c.js', name: 'c.js', text: 'y', startLine: 7 }] });
    eq(sel.attachments, [{ kind: 'selection', name: 'b.js', path: '/w/b.js', startLine: 3, endLine: 4, text: '/w/b.js:3-4:\n```\nx = 1\n```' },
      { kind: 'selection', name: 'c.js', path: '/w/c.js', startLine: 7, endLine: 7, text: '/w/c.js:7:\n```\ny\n```' }],
      'lines of a file the words do not name carry the lines they are, and the text that went for them after the words');
  }

  /* ---------- live: what the program gets and what the page shows ---------- */
  {
    const cwd = tmp('claude-attachments-cwd');
    const config = tmp('claude-attachments-config');
    const env = { ...process.env, CLAUDE_CONFIG_DIR: config };
    const fake = scripted();
    const c = C.createConversation({ ctx: { env, channels: () => [{ name: 'Claude Code', program: '/fake/claude', args: [], env: {} }] },
      cwd, spawn: fake.spawn, program: async () => '/fake/claude', elsewhere: () => null });
    const evs = [];
    c.on((ev) => evs.push(ev));
    const file = path.join(cwd, 'expenses', 'report.py');
    await withTimeout(c.send('Why is @expenses/report.py slow?', { images: [{ mediaType: 'image/png', data: PNG, name: 'image.png' }], files: [{ path: file, name: 'report.py' }] }), 5000, 'the message');
    const sent = fake.seen.filter((m) => m.type === 'user').map((m) => m.message.content);
    eq(sent.map((content) => content.map((b) => (b.type === 'text' ? b.text : b.type))), [['image', 'Why is @expenses/report.py slow?']],
      'the program gets the image and then the words as typed');
    const shown = evs.filter((e) => e.type === 'userMessage');
    eq(shown.map((e) => [e.text, e.attachments]), [['Why is @expenses/report.py slow?', [{ kind: 'image', name: 'image.png', mediaType: 'image/png', data: PNG }]]],
      'the message shows as typed, with the image to draw');
    const items = VM.reduceAll([{ type: 'ui.agent', engine: 'claude' }, ...evs], null, () => T0).items.filter((it) => it.kind === 'user');
    eq(items.map((it) => (it.attachments || []).map((a) => [a.kind, a.url])), [[['image', `data:image/png;base64,${PNG}`]]], 'and the page draws it from a data: URL of them');
    c.dispose();
  }

  /* ---------- replayed: the same shape, and the words as typed ---------- */
  {
    const config = tmp('claude-attachments-replay');
    const project = path.join(config, 'projects', '-w');
    fs.mkdirSync(project, { recursive: true });
    const file = path.join(project, `${SID}.jsonl`);
    const at = (s) => `2026-12-15T00:00:${String(s).padStart(2, '0')}.000Z`;
    let parent = null;
    const lines = [];
    const user = (uuid, content, s) => { lines.push({ type: 'user', message: { role: 'user', content }, timestamp: at(s), cwd: '/w', sessionId: SID, uuid, parentUuid: parent }); parent = uuid; };
    const reply = (uuid, s) => { lines.push({ type: 'assistant', message: { role: 'assistant', model: 'claude-fake-1', id: `m-${uuid}`, content: [{ type: 'text', text: 'ok' }] }, timestamp: at(s), cwd: '/w', sessionId: SID, uuid, parentUuid: parent }); parent = uuid; };
    user('u1', [{ type: 'text', text: 'What is this?' }, { type: 'image', source: { type: 'base64', media_type: 'image/png', data: PNG } }], 1);
    reply('a1', 2);
    user('u2', [{ type: 'text', text: 'Why is @expenses/report.py slow?\n\n@/w/expenses/report.py' }], 3);
    reply('a2', 4);
    user('u3', [{ type: 'text', text: 'What does @b.js#L3-4 do?\n\n/w/b.js:3-4:\n```\nx = 1\n```' }], 5);
    reply('a3', 6);
    user('u4', [{ type: 'text', text: 'Look.\n\n@/w/a.js' }], 7);
    reply('a4', 8);
    fs.writeFileSync(file, lines.map((l) => JSON.stringify(l)).join('\n') + '\n');
    const events = await H.historyOf(file);
    const shown = events.filter((e) => e.type === 'userMessage');
    eq(shown.map((e) => [e.text, e.attachments || []]), [
      ['What is this?', [{ kind: 'image', name: 'image 1', mediaType: 'image/png', data: PNG }]],
      ['Why is @expenses/report.py slow?', []], ['What does @b.js#L3-4 do?', []], ['Look.', [{ kind: 'file', name: 'a.js', path: '/w/a.js' }]],
    ], 'a replayed image carries its media type and data as it did live, and a message shows without the line or the lines of a file its words mention, and shows a file they do not name as a card');
    eq((await H.userMessagesOf(file)).map((m) => m.text), ['What is this?', 'Why is @expenses/report.py slow?', 'What does @b.js#L3-4 do?', 'Look.'],
      'the list of messages to go back to shows them so too');
  }

  /* ---------- a message the program replays that was not sent here ---------- */
  {
    const m = M.createMapper({ now: () => T0, durable: () => [], newTurnId: () => 'own-1', claudeDir: () => '' });
    const content = [{ type: 'text', text: '<ide_opened_file>The user opened the file /w/cli.py in the IDE. This may or may not be related to the current task.</ide_opened_file>' },
      { type: 'text', text: 'And this?' }, { type: 'image', source: { type: 'base64', media_type: 'image/png', data: PNG } }];
    const evs = m.feed({ type: 'user', message: { role: 'user', content }, session_id: SID, parent_tool_use_id: null, uuid: 'r1', isReplay: true });
    eq(evs.filter((e) => e.type === 'userMessage').map((e) => [e.text, e.attachments]),
      [['And this?', [{ kind: 'file', name: 'cli.py', path: '/w/cli.py', opened: true }, { kind: 'image', name: 'image 1', mediaType: 'image/png', data: PNG }]]],
      'carries the editor\'s file and the image as a replay of the transcript gives them');
  }

  /* ---------- the mentions the words hold ---------- */
  eq(A.mentionsIn('See @a.txt. Then @b.txt#L2-3, (@c.txt) and @"d e.txt" x@f.txt'), [{ path: 'a.txt', lines: '' }, { path: 'b.txt', lines: '2-3' }, { path: 'd e.txt', lines: '' }],
    'a mention starts the words or follows whitespace, and the punctuation after a bare one is not part of it');
};
