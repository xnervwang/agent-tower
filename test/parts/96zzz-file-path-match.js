// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * How the window tests match a path a page row carries against one they build, and read what a screen reader hears
 * (test/vscode/chat/lib/file-path-match.js), on Windows and elsewhere, whatever system this runs on.
 */
const path = require('path');

module.exports = ({ eq, root }) => {
  const { samePath, unquoted, opensPath } = require(path.join(root, 'test', 'vscode', 'chat', 'lib', 'file-path-match.js'));
  const w = path.win32, x = path.posix;
  eq([samePath('c:\\w\\ws\\tips\\notes.txt', 'C:\\w\\ws\\tips\\notes.txt', w), samePath('C:/w/ws/tips/notes.txt', 'c:\\w\\ws\\tips\\notes.txt', w),
    samePath('c:\\w\\ws\\tips\\notes.txt', 'c:\\w\\ws\\tips\\new-notes.txt', w), samePath('c:\\w\\ws\\tips-top.txt', 'c:\\w\\ws\\tips\\notes.txt', w)],
  [true, true, false, false], 'on Windows a row\'s path matches the test\'s whatever the case of the drive and the kind of slash, and only the same file');
  eq([samePath('/w/ws/tips/notes.txt', '/w/ws/tips/notes.txt', x), samePath('/w/ws/Tips/notes.txt', '/w/ws/tips/notes.txt', x),
    samePath('', '', x), samePath(undefined, '/w/ws/tips/notes.txt', x)],
  [true, false, false, false], 'elsewhere the paths must be the same, letter for letter, and an empty or missing one matches nothing');
  const tree = '- button "Read outside.txt C:\\\\w\\\\a\\\\home\\\\tips-outside "';
  eq([unquoted(tree).includes('Read outside.txt C:\\w\\a\\home\\tips-outside'), tree.includes('Read outside.txt C:\\w\\a\\home\\tips-outside'),
    unquoted('- button "Say \\"hi\\" /w/ws"'), unquoted('- button "Read notes.txt tips"')],
  [true, false, '- button "Say "hi" /w/ws"', '- button "Read notes.txt tips"'],
  'the quoting of an accessibility tree\'s names is undone, so that a Windows folder in one is found as it is written');
  eq([opensPath('- button "Open /w/ws/tips/notes.txt"'), opensPath('- button "Open C:\\\\w\\\\ws\\\\notes.txt"'), opensPath('- button "Open \\\\\\\\host\\\\share\\\\a.txt"'),
    opensPath('- button "Read notes.txt tips"'), opensPath('- button "Open settings"')],
  [true, true, true, false, false], 'an "Open <path>" is caught with a path from the root on any system, and not in a row\'s own words');
  const { namesFileAt } = require(path.join(root, 'test', 'vscode', 'chat', 'lib', 'file-path-match.js'));
  const asked = (on) => `Please implement the code as described by the comment on ${on} The comment is: return the sum of a and b`;
  eq([namesFileAt(asked('c:\\w\\a\\ws\\todo-lens-sample.js:2'), 'C:\\w\\a\\ws\\todo-lens-sample.js', 2, w),
    namesFileAt(asked('C:\\w\\a\\ws\\todo-lens-sample.js:2'), 'c:\\w\\a\\ws\\todo-lens-sample.js', 2, w),
    namesFileAt(asked('C:/w/a/ws/todo-lens-sample.js:2'), 'C:\\w\\a\\ws\\todo-lens-sample.js', 2, w),
    namesFileAt(asked('c:\\w\\a\\ws\\todo-lens-sample.js:20'), 'C:\\w\\a\\ws\\todo-lens-sample.js', 2, w),
    namesFileAt(asked('c:\\w\\a\\ws\\todo-lens-sample.js:3'), 'C:\\w\\a\\ws\\todo-lens-sample.js', 2, w),
    namesFileAt(asked('c:\\w\\a\\ws\\other.js:2'), 'C:\\w\\a\\ws\\todo-lens-sample.js', 2, w)],
  [true, true, true, false, false, false],
  'on Windows a message names the file at its line whether its drive is in lower case and the test\'s in upper case or the other way, and whatever the kind of slash; not at another line or another file');
  eq([namesFileAt(asked('/w/a/ws/todo-lens-sample.js:2'), '/w/a/ws/todo-lens-sample.js', 2, x),
    namesFileAt(asked('/w/a/ws/Todo-lens-sample.js:2'), '/w/a/ws/todo-lens-sample.js', 2, x),
    namesFileAt(asked('/w/a/ws/todo-lens-sample.js:21'), '/w/a/ws/todo-lens-sample.js', 2, x),
    namesFileAt(asked('/w/a/ws/todo-lens-sample.js:2'), '', 2, x), namesFileAt(undefined, '/w/a/ws/todo-lens-sample.js', 2, x)],
  [true, false, false, false, false], 'elsewhere a message names the file only letter for letter, and an empty file or missing message names nothing');
  const { heardWords } = require(path.join(root, 'test', 'vscode', 'chat', 'lib', 'file-path-match.js'));
  eq([heardWords('- text: Read\n- link "notes.txt"\n- text: tips'), heardWords('- button "Read notes.txt tips "'),
    heardWords('- text: Read\n- link "outside.txt"\n- text: C:\\w\\a\\home\\tips-outside'), heardWords('- text: Read\n- link "tips-top.txt"'),
    heardWords('- text: "Read: \\"a\\""\n- link "b.txt":\n  - /url: "#"')],
  ['Read notes.txt tips', 'Read notes.txt tips', 'Read outside.txt C:\\w\\a\\home\\tips-outside', 'Read tips-top.txt', 'Read: "a" b.txt'],
  'what a screen reader hears of a row is its words in order, whether the row is a line of text and a link or one button');
};
