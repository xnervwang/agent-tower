// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A long paste sent with a Claude Code message (a DocumentAttachment marked `pasted`; src/engines/claude/
 * attachments.js, conversation.js contentOf() and its write, history.js, mapper.js, sessions.js), as Claude Code's own
 * panel sends one: not a document block but a text block of the paste in the document's place, the message listing
 * each paste in its inline_pastes, in order, so that the program marks them as pasted for the model; a message whose
 * last text block is a paste ends with an empty text block. The userMessage's 'document' attachment of a paste carries
 * its whole text, live and held. A kept message gives each paste back as Claude Code keeps it, wrapped in
 * <pasted_content> marks: while the message's text is over 50000 characters, the pastes that begin its text blocks are
 * Pasted text attachments with their text, and every other paste shows as its text alone; so does a message the
 * program replays that was not sent here (mapper.js), and the title a conversation takes from its first message has
 * each paste as its text, without the marks (sessions.js). A text file or an editor's text that is not a paste goes as
 * a document block, as before.
 * Records and messages are shaped like those of Claude Code 2.1.347 run with stream-json, with made-up ids and words;
 * the program is a stand-in in this process.
 */
const fs = require('fs');
const path = require('path');
const { EventEmitter } = require('events');
const { PassThrough } = require('stream');

const SID = '3c2b1a09-8f7e-4d6c-9b5a-4e3d2c1b0a99';
const MODEL = 'claude-fake-1';
const T0 = Date.parse('2026-12-16T05:00:00.000Z');
const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';
const b64 = (s) => Buffer.from(s, 'utf8').toString('base64');
/* Two long pastes and a short one, made-up words. */
const LONG = `LONG ${'kettle lantern meadow 你好\n'.repeat(2400)}`;
const SECOND = `SECOND ${'orchard pebble\n'.repeat(600)}`;
const SHORT = 'short paste line one\nline two\nline three';

/*
 * A spawn that starts stand-in programs in this process, as the one of 96zzp-engine-claude-documents.js does: a
 * message while no turn runs begins one (started, its replay, "ok", the result) unless its text holds WAIT, when the
 * turn calls Bash until toolDone(); one while a turn runs is queued and taken after the call's result. `got` holds each
 * message as the program read it, whole; got(n) resolves once n have come.
 */
function standIn() {
  const st = { kids: [], msgs: [], waiters: [] };
  st.kid = () => st.kids[st.kids.length - 1];
  st.got = (n) => new Promise((resolve) => { if (st.msgs.length >= n) resolve(); else st.waiters.push({ n, resolve }); });
  st.spawn = () => {
    const c = new EventEmitter();
    c.stdin = new PassThrough(); c.stdout = new PassThrough(); c.stderr = new PassThrough(); c.pid = 64700 + st.kids.length;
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
          st.msgs.push(m);
          for (const w of st.waiters.splice(0)) { if (st.msgs.length >= w.n) w.resolve(); else st.waiters.push(w); }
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

/* How Claude Code 2.1.347 keeps a paste listed in inline_pastes in the text block that held it: two line breaks, the
   opening mark with an id of four hex digits, the paste without its last line break, the closing mark and one line
   break; a paste in the midst of words has two line breaks on either side. */
const kept = (id, body) => `\n\n<pasted_content id="${id}">\n${body.replace(/\n$/, '')}\n</pasted_content id="${id}">\n`;
const keptBody = (body) => body.replace(/\n$/, '');

module.exports = async ({ eq, tmp, root }) => {
  const A = require(path.join(root, 'src', 'engines', 'claude', 'attachments.js'));
  const C = require(path.join(root, 'src', 'engines', 'claude', 'conversation.js'));
  const H = require(path.join(root, 'src', 'engines', 'claude', 'history.js'));
  const withTimeout = (p, ms, what) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error(`${what} timed out`)), ms))]);
  const paste = (text) => ({ kind: 'text', name: 'Pasted text', mediaType: 'text/plain', data: b64(text), pasted: true });
  const file = (name, text) => ({ kind: 'text', name, mediaType: 'text/plain', data: b64(text) });
  const pasted = (text) => ({ kind: 'document', name: 'Pasted text', mediaType: 'text/plain', size: Buffer.byteLength(text), text });
  const wire = (r) => A.wireContentOf(r.blocks);
  const label = (b) => (b.type === 'text' ? (b.text === LONG ? 'text LONG' : b.text === SECOND ? 'text SECOND' : b.text.startsWith('<ide_') ? 'editor' : `text ${JSON.stringify(b.text)}`)
    : `${b.type}${b.title ? ` ${b.title}` : ''}${b.context === A.EDITOR_CONTEXT ? ' (editor)' : b.context === A.PASTED_CONTEXT ? ' (pasted)' : b.context ? ' (?)' : ''}`);

  /* ---------- what the program is given: the paste as a text block in its place, listed in inline_pastes ---------- */
  {
    const r = C.contentOf('Summarize it.', { documents: [paste(LONG)] });
    eq([wire(r).content, wire(r).pastes], [[{ type: 'text', text: LONG }, { type: 'text', text: 'Summarize it.' }], [LONG]],
      'a paste goes to the program as a text block of the whole paste before the words, not as a document, and the message lists it in its inline_pastes');
    eq([r.shown, r.attachments], ['Summarize it.', [pasted(LONG)]],
      'the message shows the words alone, and its Pasted text attachment carries the whole paste in `text` with its size in bytes');
    const alone = C.contentOf('', { documents: [paste(LONG)] });
    eq([wire(alone).content, wire(alone).pastes, alone.shown], [[{ type: 'text', text: LONG }, { type: 'text', text: '' }], [LONG], ''],
      'a message of a paste alone ends with an empty text block after the paste, as Claude Code\'s panel sends one');
    const img = { mediaType: 'image/png', data: PNG, name: 'shot.png' };
    const editor = { kind: 'text', name: 'Cell 1 of nb.ipynb', mediaType: 'text/plain', data: b64('x = 1'), context: 'editor' };
    const mixed = C.contentOf('Compare.', { images: [img], documents: [paste(LONG), file('notes.md', 'notes\n'), paste(SECOND), editor],
      files: [{ path: '/w/src/app.js', name: 'app.js', opened: true }] }, { cwd: '/w' });
    eq([wire(mixed).content.map(label), wire(mixed).pastes.length, wire(mixed).pastes[0] === LONG && wire(mixed).pastes[1] === SECOND],
      [['editor', 'image', 'text LONG', 'document notes.md', 'text SECOND', 'document Cell 1 of nb.ipynb (editor)', 'text "Compare."'], 2, true],
      'with the editor\'s file, an image, a text file and an editor\'s text, each paste is a text block in its place among the documents, and inline_pastes lists the pastes in that order');
    eq(mixed.attachments.map((a) => [a.kind, a.name, 'text' in a]),
      [['file', 'app.js', false], ['image', 'shot.png', false], ['document', 'Pasted text', true], ['document', 'notes.md', false], ['document', 'Pasted text', true],
        ['document', 'Cell 1 of nb.ipynb', false]],
      'only the attachments of the pastes carry their text');
    eq(wire(mixed).content.filter((b) => b.type === 'document'), [
      { type: 'document', source: { type: 'text', media_type: 'text/plain', data: 'notes\n' }, title: 'notes.md' },
      { type: 'document', source: { type: 'text', media_type: 'text/plain', data: 'x = 1' }, title: 'Cell 1 of nb.ipynb', context: A.EDITOR_CONTEXT },
    ], 'a text file not marked pasted still goes as a document block titled with its name, and an editor\'s text with the editor\'s context, as before');
    const notPaste = C.contentOf('x', { documents: [{ ...file('a.txt', 'aaa'), pasted: 'yes' }, { kind: 'pdf', name: 'p.pdf', mediaType: 'application/pdf', data: 'JVBERi0=', pasted: true }] });
    eq([wire(notPaste).content.map(label), wire(notPaste).pastes, notPaste.attachments.some((a) => 'text' in a)], [['document a.txt', 'document p.pdf', 'text "x"'], [], false],
      'a document is a paste only when marked `pasted: true` and a text: other marks, and a PDF, go as documents');
    const words = C.contentOf('Just words.', {});
    eq(wire(words), { content: [{ type: 'text', text: 'Just words.' }], pastes: [] }, 'a message with no paste is given as it was');
  }

  /* ---------- live: the message the program reads, and the userMessage as written, held and queued ---------- */
  {
    const config = tmp('claude-pasted-config');
    const cwd = tmp('claude-pasted-cwd');
    const fake = standIn();
    const c = C.createConversation({
      ctx: { env: { ...process.env, CLAUDE_CONFIG_DIR: config }, channels: () => [{ name: 'Claude Code', program: '/fake/claude', args: [], env: {} }], claudeSettings: () => ({}) },
      cwd, spawn: fake.spawn, program: async () => '/fake/claude', elsewhere: () => null, now: () => T0,
    });
    const evs = [];
    c.on((ev) => evs.push(ev));
    const users = () => evs.filter((e) => e.type === 'userMessage');
    const p1 = c.send('WAIT Summarize it.', { documents: [paste(LONG)] });
    await withTimeout(fake.got(1), 5000, 'the first message');
    const m1 = fake.msgs[0];
    eq([m1.message.content, m1.inline_pastes], [[{ type: 'text', text: LONG }, { type: 'text', text: 'WAIT Summarize it.' }], [LONG]],
      'the program reads the paste as a text block before the words, and the message\'s inline_pastes lists it');
    eq(users().map((e) => [e.text, !!e.held, e.attachments]), [['WAIT Summarize it.', false, [pasted(LONG)]]],
      'its userMessage shows the words and a Pasted text attachment that carries the whole paste');
    const p2 = c.send('', { documents: [paste(SECOND)] });
    await withTimeout(fake.got(2), 5000, 'the second message');
    eq([fake.msgs[1].message.content, fake.msgs[1].inline_pastes], [[{ type: 'text', text: SECOND }, { type: 'text', text: '' }], [SECOND]],
      'a paste alone sent while the turn runs goes as the paste and an empty text block, listed in inline_pastes');
    eq([users().slice(1).map((e) => [e.text, !!e.held, e.attachments]), c.queued().map((q) => q.attachments)], [[['', true, [pasted(SECOND)]]], [[pasted(SECOND)]]],
      'its held userMessage and the queue carry the paste\'s text');
    fake.kid().toolDone();
    await withTimeout(Promise.all([p1, p2]), 5000, 'the turn');
    const p3 = c.send('Read this file.', { documents: [file('notes.md', 'notes\n')] });
    await withTimeout(fake.got(3), 5000, 'the third message');
    await withTimeout(p3, 5000, 'the third turn');
    eq([fake.msgs[2].message.content.map(label), 'inline_pastes' in fake.msgs[2]], [['document notes.md', 'text "Read this file."'], false],
      'a message with a text file and no paste goes with its document block and no inline_pastes');
    c.dispose();
  }

  /* ---------- replayed: the pastes Claude Code kept wrapped, as Claude Code's panel shows them ---------- */
  {
    const config = tmp('claude-pasted-history');
    const project = path.join(config, 'projects', '-w');
    fs.mkdirSync(project, { recursive: true });
    const log = path.join(project, `${SID}.jsonl`);
    const at = (s) => `2026-12-16T05:00:${String(s).padStart(2, '0')}.000Z`;
    let parent = null;
    const lines = [];
    const user = (uuid, content, s) => { lines.push({ type: 'user', message: { role: 'user', content }, timestamp: at(s), cwd: '/w', sessionId: SID, uuid, parentUuid: parent, promptSource: 'sdk' }); parent = uuid; };
    const reply = (uuid, s) => { lines.push({ type: 'assistant', message: { role: 'assistant', model: MODEL, id: `m-${uuid}`, content: [{ type: 'text', text: 'ok' }] }, timestamp: at(s), cwd: '/w', sessionId: SID, uuid, parentUuid: parent }); parent = uuid; };
    /* Pastes of 45000 and 10000 characters, together over 50000. */
    const BIG = `BIG ${'x'.repeat(44996)}`;
    const MID = `MID ${'y'.repeat(9996)}`;
    user('u1', [{ type: 'text', text: kept('a1b2', LONG) }, { type: 'text', text: 'Summarize it.' }], 1); reply('a1', 2);
    user('u2', [{ type: 'text', text: kept('c3d4', LONG) }, { type: 'text', text: '' }], 3); reply('a2', 4);
    user('u3', [{ type: 'text', text: kept('e5f6', SHORT) }, { type: 'text', text: 'What is it?' }], 5); reply('a3', 6);
    user('u4', [{ type: 'text', text: kept('0a0b', BIG) }, { type: 'text', text: kept('0a0b', MID) }, { type: 'text', text: 'Compare.' }], 7); reply('a4', 8);
    user('u5', [{ type: 'text', text: kept('9e9f', LONG) }, { type: 'text', text: kept('9e9f', SECOND + LONG) }, { type: 'text', text: 'Both.' }], 9); reply('a5', 10);
    user('u6', [{ type: 'text', text: `Look at this: ${kept('1d2e', LONG)}\n thanks` }], 11); reply('a6', 12);
    user('u7', [{ type: 'image', source: { type: 'base64', media_type: 'image/png', data: PNG } }, { type: 'text', text: kept('7a7b', LONG) }, { type: 'text', text: 'Look.' }], 13); reply('a7', 14);
    user('u8', [{ type: 'text', text: 'see <pasted_content id="zz99">\nnot hex\n</pasted_content id="zz99">, and <pasted_content id="abcd">\nnever closed' }], 15); reply('a8', 16);
    fs.writeFileSync(log, lines.map((l) => JSON.stringify(l)).join('\n') + '\n');
    const shown = (await H.historyOf(log)).filter((e) => e.type === 'userMessage');
    const brief = (e) => [e.text.length > 60 ? `${e.text.slice(0, 20)}…${e.text.slice(-20)}` : e.text, (e.attachments || []).map((a) => (a.kind === 'document' ? `${a.name}:${a.text === undefined ? 'no text' : a.text.length}` : a.kind))];
    eq(shown.map((e) => e.messageId), ['u1', 'u2', 'u3', 'u4', 'u5', 'u6', 'u7', 'u8'], 'every kept message is replayed');
    eq([shown[0].text, shown[0].attachments], ['Summarize it.', [pasted(keptBody(LONG))]],
      'a kept message over 50000 characters shows its words, and its paste as a Pasted text attachment that carries the paste\'s whole text, without the marks');
    eq(brief(shown[1]), ['', [`Pasted text:${keptBody(LONG).length}`]], 'a paste kept alone is a message of the attachment alone');
    eq([shown[2].text, shown[2].attachments], [`${SHORT}\nWhat is it?`, undefined],
      'in a message of 50000 characters or fewer the paste stays in the words, shown as its text without the marks, as Claude Code\'s panel shows it');
    eq([brief(shown[3])[1], shown[3].attachments[0].text === keptBody(BIG), shown[3].text === `${keptBody(MID)}\nCompare.`], [[`Pasted text:${keptBody(BIG).length}`], true, true],
      'pastes become attachments, first to last, only while the text left is over 50000 characters: the second, left in the words, shows as its text alone before them');
    eq(brief(shown[4]), ['Both.', [`Pasted text:${keptBody(LONG).length}`, `Pasted text:${keptBody(SECOND + LONG).length}`]], 'two long pastes are two attachments, in order');
    eq([shown[5].text, shown[5].attachments], [`Look at this: ${keptBody(LONG)} thanks`, undefined],
      'a paste in the midst of the words stays in them, shown as its text without the marks or the line breaks the marks brought');
    eq(brief(shown[6]), ['Look.', ['image', `Pasted text:${keptBody(LONG).length}`]], 'an image comes before the Pasted text, as live');
    eq(shown[7].text, 'see <pasted_content id="zz99">\nnot hex\n</pasted_content id="zz99">, and <pasted_content id="abcd">\nnever closed',
      'marks with an id that is not four hex digits, or with no end, are words');
    eq((await H.userMessagesOf(log)).map((m) => m.text), shown.map((e) => e.text), 'the list of messages to go back to shows each one\'s words as its userMessage does');
  }

  /* ---------- pastesRestored(): the editor's text before a paste, the lines selected, content that is no list ---------- */
  {
    const opened = '<ide_opened_file>The user opened the file /w/a.js in the IDE. This may or may not be related to the current task.</ide_opened_file>';
    const r = A.pastesRestored([{ type: 'text', text: `${opened}${kept('abcd', LONG)}` }, { type: 'text', text: 'Go.' }]);
    eq(r.map(label), ['editor', 'document Pasted text (pasted)', 'text "Go."'], 'the editor\'s text that begins a block stays a block of its own before the paste\'s document');
    eq(A.pastedTextOf(r[1]), keptBody(LONG), 'and the document is a paste\'s, with the paste\'s text');
    const sel = `<ide_selection>The user selected the lines 1 to 2 from /w/a.js:\n${kept('abcd', LONG)}\n\nThis may or may not be related to the current task.</ide_selection>`;
    eq(A.pastesRestored([{ type: 'text', text: sel }, { type: 'text', text: 'Hm.' }]).map((b) => b.text === sel), [true, false], 'the lines selected in the editor are not looked into');
    eq([A.pastesRestored(`x${kept('abcd', SHORT)}y`), A.pastesRestored(undefined)], [`x${SHORT}y`, undefined], 'words kept as a string show each paste as its text; no content is none');
  }

  /* ---------- a message the program replays that was not sent here: its pastes as a replay of the transcript ---------- */
  {
    const M = require(path.join(root, 'src', 'engines', 'claude', 'mapper.js'));
    /* A fresh mapper for each replay, so that each is the first message it sees. */
    const replayed = (uuid, content) => M.createMapper({ now: () => T0, durable: () => [], newTurnId: () => 'own-1', claudeDir: () => '' })
      .feed({ type: 'user', message: { role: 'user', content }, session_id: SID, parent_tool_use_id: null, uuid, isReplay: true })
      .filter((e) => e.type === 'userMessage').map((e) => [e.text, e.attachments]);
    eq(replayed('x1', [{ type: 'text', text: kept('a1b2', LONG) }, { type: 'text', text: 'Summarize it.' }]), [['Summarize it.', [pasted(keptBody(LONG))]]],
      'a replayed message sent elsewhere, over 50000 characters, shows its words and its paste as a Pasted text attachment with the paste\'s text, as a replay of the transcript does');
    eq(replayed('x2', [{ type: 'text', text: kept('c3d4', SHORT) }, { type: 'text', text: 'What is it?' }]), [[`${SHORT}\nWhat is it?`, undefined]],
      'one of 50000 characters or fewer shows its paste in the words, without the marks');
    eq(replayed('x3', [{ type: 'text', text: `Look at this: ${kept('1d2e', LONG)}\n thanks` }]), [[`Look at this: ${keptBody(LONG)} thanks`, undefined]],
      'and a paste in the midst of the words stays in them, without the marks');
    eq(replayed('x4', [{ type: 'image', source: { type: 'base64', media_type: 'image/png', data: PNG } }, { type: 'text', text: kept('7a7b', LONG) }, { type: 'text', text: 'Look.' }])
      .map(([t, a]) => [t, a.map((x) => `${x.kind} ${x.name}`)]), [['Look.', ['image image 1', 'document Pasted text']]], 'its image comes before the Pasted text');
  }

  /* ---------- the title a conversation takes from its first message: a paste as its text, without the marks ---------- */
  {
    const S = require(path.join(root, 'src', 'engines', 'claude', 'sessions.js'));
    const dir = tmp('claude-pasted-titles');
    let n = 0;
    /* The title of a transcript whose first message has `content`, and where it comes from. */
    const titleOf = (content) => {
      const id = `5d4c3b2a-1f0e-4d9c-8b7a-6e5d4c3b2a${String(++n).padStart(2, '0')}`;
      const file = path.join(dir, `${id}.jsonl`);
      const recs = [
        { type: 'user', message: { role: 'user', content }, timestamp: '2026-12-16T05:10:00.000Z', cwd: '/w', sessionId: id, uuid: `${id.slice(0, 30)}aaaaaa`, parentUuid: null },
        { type: 'assistant', message: { role: 'assistant', model: MODEL, id: `m-${n}`, content: [{ type: 'text', text: 'ok' }] }, timestamp: '2026-12-16T05:10:05.000Z', cwd: '/w',
          sessionId: id, uuid: `${id.slice(0, 30)}bbbbbb`, parentUuid: `${id.slice(0, 30)}aaaaaa` },
      ];
      fs.writeFileSync(file, recs.map((r) => JSON.stringify(r)).join('\n') + '\n');
      const s = S.summarize(file);
      return s ? [s.title, s.titleFrom] : null;
    };
    eq(titleOf([{ type: 'text', text: kept('abcd', SHORT) }, { type: 'text', text: 'What is it?' }]), ['short paste line one line two line three What is it?', 'prompt'],
      'a first message with a paste is titled with the paste\'s text and then the words, as Claude Code\'s panel takes a title, not with the words alone');
    eq(titleOf([{ type: 'text', text: kept('abcd', 'a <= b\nc') }, { type: 'text', text: 'Check.' }]), ['a <= b c Check.', 'prompt'],
      'a paste with a < in it leaves none of the marks in the title');
    eq(titleOf([{ type: 'text', text: kept('abcd', SHORT) }, { type: 'text', text: '' }]), ['short paste line one line two line three', 'prompt'],
      'a first message of a paste alone is titled with the paste');
    const MEDIUM = `MEDIUM ${'river stone '.repeat(400)}`;
    const [long] = titleOf([{ type: 'text', text: kept('abcd', MEDIUM) }, { type: 'text', text: 'Go.' }]);
    eq([long.length, long.startsWith('MEDIUM river stone river'), long.endsWith('\u2026'), long.includes('pasted_content')], [200, true, true, false],
      'a long paste gives the title its start, cut at 200 characters with an ellipsis, and no mark');
    eq(titleOf([{ type: 'text', text: `Look at ${kept('abcd', SHORT)}\n please` }]), ['Look at short paste line one line two line three please', 'prompt'],
      'a paste in the midst of the words is its text in the title');
    eq(titleOf([{ type: 'text', text: 'Fix the <b>build</b> now' }]), ['Fix the now', 'prompt'],
      'words without a paste are titled as before: a tag and what it holds are left out');
  }
};
