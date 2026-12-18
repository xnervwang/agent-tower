// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The patch text a Codex conversation's file change is drawn from (src/engines/codex/mapper.js patchTextOf), for the
 * shapes thread/read gives a fileChange item: a moved file's diff ends with Codex's "Moved to: <its new path>", which
 * is no line of the patch, and a deleted file's diff is the file's text, every line of which was removed.
 */
const path = require('path');

module.exports = async ({ eq, bad, root }) => {
  const mapper = require(path.join(root, 'src', 'engines', 'codex', 'mapper.js'));
  const vm = require(path.join(root, 'chat', 'src', 'ui', 'view-model.js'));
  const section = async (name, fn) => { try { await fn(); } catch (e) { bad(`${name} threw: ${(e && e.stack) || e}`); } };
  /* What the page's state machine counts of a fileChange item replayed in a turn: [added, removed] for each change. */
  const counted = (changes) => {
    const evs = mapper.historyEvents({ id: 'th', cwd: '/w', turns: [{ id: 't1', status: 'completed', items: [
      { type: 'userMessage', id: 'u1', content: [{ type: 'text', text: 'Tidy up.' }] },
      { type: 'fileChange', id: 'f1', status: 'completed', changes }] }] });
    const s = vm.reduceAll(evs, vm.reduce(vm.initialState(), { type: 'ui.agent', engine: 'codex' }), 1);
    const it = s.items.find((x) => x.kind === 'tool' && x.name === 'apply_patch');
    return it && it.change ? [it.change.added, it.change.removed] : null;
  };

  await section('a moved file', async () => {
    const changes = [{ path: '/w/a.txt', kind: { type: 'update', move_path: '/w/b.txt' }, diff: '@@ -1 +1 @@\n-alpha\n+beta\n\nMoved to: /w/b.txt\n' }];
    const text = mapper.patchTextOf(changes);
    eq(text.split('\n'), ['*** Begin Patch', '*** Update File: /w/a.txt', '*** Move to: /w/b.txt', '@@ -1 +1 @@', '-alpha', '+beta', '*** End Patch'],
      'a moved file\'s patch has its hunks and the move, and not Codex\'s "Moved to" note as a line of it');
    eq(counted(changes), [1, 1], 'and the page counts the line it added and the line it removed');
  });

  await section('a deleted file', async () => {
    const changes = [{ path: '/w/old.txt', kind: { type: 'delete' }, diff: 'first line\n+ a line that starts with a plus\nlast line\n' }];
    const text = mapper.patchTextOf(changes);
    eq(text.split('\n'), ['*** Begin Patch', '*** Delete File: /w/old.txt', '-first line', '-+ a line that starts with a plus', '-last line', '*** End Patch'],
      'a deleted file\'s text marks every line removed, whatever the line starts with');
    eq(counted(changes), [0, 3], 'and the page counts those three lines removed');
  });

  await section('an added file and a changed one', async () => {
    eq(mapper.patchTextOf([{ path: '/w/new.txt', kind: { type: 'add' }, diff: 'one\n@two\n' }]).split('\n'),
      ['*** Begin Patch', '*** Add File: /w/new.txt', '+one', '+@two', '*** End Patch'], 'an added file\'s text is lines it added, each one');
    eq(mapper.patchTextOf([{ path: '/w/c.txt', kind: { type: 'update', move_path: null }, diff: '@@ -2 +2 @@\n-x\n+y\n' }]).split('\n'),
      ['*** Begin Patch', '*** Update File: /w/c.txt', '@@ -2 +2 @@', '-x', '+y', '*** End Patch'], 'a changed file keeps its hunks as they are');
  });
};
