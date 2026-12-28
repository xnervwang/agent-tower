// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Claude Code transcript read again for the user's messages (history.js userMessagesOf, without `through`) is read
 * only from where the last reading stopped when it has only grown: a line added at its end is the one read, and the
 * messages are those a reading of the whole file gives. A last line still being written waits for its line end. A
 * transcript that is another file now, or was written again in place, is read again from its start; so is one read
 * with `through`, as before. Two readings at once add each line once.
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, tmp, root }) => {
  const H = require(path.join(root, 'src', 'engines', 'claude', 'history.js'));
  const dir = tmp('claude-reads');
  const at = (n) => `2026-12-01T10:${String(n).padStart(2, '0')}:00.000Z`;
  const line = (o) => JSON.stringify(o) + '\n';
  const user = (n, text, parent) => line({ type: 'user', message: { role: 'user', content: [{ type: 'text', text }] }, uuid: `u-${n}`, parentUuid: parent, timestamp: at(n), sessionId: 'S' });
  const reply = (n, text, parent) => line({ type: 'assistant', message: { role: 'assistant', model: 'claude-x', content: [{ type: 'text', text }] }, uuid: `a-${n}`, parentUuid: parent, timestamp: at(n), sessionId: 'S' });
  const texts = (list) => list.map((m) => [m.messageId, m.text]);
  /* Where the last reading of a file began and stopped; null from a build that does not say, so that each check below
     fails on its own there. */
  const readOf = (f) => (typeof H.typedReadOf === 'function' ? H.typedReadOf(f) : null);
  /* What a reading of the whole file gives: the same lines in a file of its own. */
  const whole = async (file) => {
    const copy = path.join(dir, `whole-${Math.random().toString(36).slice(2)}.jsonl`);
    fs.copyFileSync(file, copy);
    return texts(await H.userMessagesOf(copy));
  };

  const file = path.join(dir, 'S.jsonl');
  fs.writeFileSync(file, user(1, 'One', null) + reply(2, 'Yes.', 'u-1') + user(3, 'Two', 'a-2') + reply(4, 'Done.', 'u-3'));
  const first = texts(await H.userMessagesOf(file));
  const size1 = fs.statSync(file).size;
  eq([first, readOf(file)], [[['u-1', 'One'], ['u-3', 'Two']], { from: 0, pos: size1, size: size1 }], 'the first reading reads the whole transcript');

  fs.appendFileSync(file, user(5, 'Three', 'a-4'));
  const size2 = fs.statSync(file).size;
  const second = texts(await H.userMessagesOf(file));
  eq([second, readOf(file), second], [[['u-1', 'One'], ['u-3', 'Two'], ['u-5', 'Three']], { from: size1, pos: size2, size: size2 }, await whole(file)],
    'a message added at its end is read alone, from where the last reading stopped, and the messages are those of the whole file');

  const late = user(7, 'Four', 'a-6');
  fs.appendFileSync(file, reply(6, 'Ok.', 'u-5') + late.slice(0, 40));
  const size3 = fs.statSync(file).size;
  const partial = texts(await H.userMessagesOf(file));
  eq([partial, (readOf(file) || {}).pos < size3], [second, true], 'a last line still being written is left until its line end');
  fs.appendFileSync(file, late.slice(40));
  eq(texts(await H.userMessagesOf(file)), [['u-1', 'One'], ['u-3', 'Two'], ['u-5', 'Three'], ['u-7', 'Four']], 'and read once it has one');

  /* A rewind or a copy writes another file in its place. */
  const next = path.join(dir, 'S.next');
  fs.writeFileSync(next, user(1, 'One', null) + reply(2, 'Yes.', 'u-1') + user(9, 'Instead', 'a-2'));
  fs.renameSync(next, file);
  eq([texts(await H.userMessagesOf(file)), (readOf(file) || {}).from], [[['u-1', 'One'], ['u-9', 'Instead']], 0], 'another file in its place is read from its start');

  /* Written again in place, longer: the same file, grown, with other lines. */
  fs.writeFileSync(file, user(1, 'Again', null) + reply(2, 'Yes.', 'u-1') + user(3, 'Rewritten in place', 'a-2') + reply(4, 'Done.', 'u-3'));
  eq([texts(await H.userMessagesOf(file)), (readOf(file) || {}).from], [[['u-1', 'Again'], ['u-3', 'Rewritten in place']], 0],
    'one written again in place is read from its start, though it grew');

  /* Two readings at once. */
  fs.appendFileSync(file, user(5, 'Both', 'a-4'));
  const [a, b] = await Promise.all([H.userMessagesOf(file), H.userMessagesOf(file)]);
  eq([texts(a), texts(b)], [[['u-1', 'Again'], ['u-3', 'Rewritten in place'], ['u-5', 'Both']], [['u-1', 'Again'], ['u-3', 'Rewritten in place'], ['u-5', 'Both']]],
    'two readings at once add the new message once');

  /* Two answers after the same reply are two branches, kept apart over readings as in one. */
  fs.appendFileSync(file, reply(6, 'Ok.', 'u-5') + user(7, 'Left branch', 'a-6'));
  await H.userMessagesOf(file);
  fs.appendFileSync(file, user(8, 'Kept branch', 'a-6'));
  eq(texts(await H.userMessagesOf(file)), await whole(file), 'a branch that grows over two readings is chosen as in a reading of the whole file');

  eq(texts(await H.userMessagesOf(file, { through: 'u-3' })), [['u-1', 'Again'], ['u-3', 'Rewritten in place']], 'a reading with `through` stops there, as before');

  /* A last line that is a whole record with no line end after it counts, as in a reading of the whole file. */
  const bare = path.join(dir, 'bare.jsonl');
  fs.writeFileSync(bare, user(1, 'One', null) + reply(2, 'Yes.', 'u-1') + user(3, 'No line end', 'a-2').trimEnd());
  eq(texts(await H.userMessagesOf(bare)), [['u-1', 'One'], ['u-3', 'No line end']], 'a last whole record with no line end after it is listed');
  fs.appendFileSync(bare, '\n' + reply(4, 'Done.', 'u-3') + user(5, 'After it', 'a-4'));
  eq(texts(await H.userMessagesOf(bare)), [['u-1', 'One'], ['u-3', 'No line end'], ['u-5', 'After it']], 'and once its line end comes, it is listed once, with what follows');
};
