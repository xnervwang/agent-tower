// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* Checks what the Open diff window steps (lib/claude-open-diff.js, lib/claude-open-diff-wide.js) take for where the
   Claude Code panel draws the button on a log 700px wide or wider, and the stand-in turn of the wide step: an Edit in a
   short folder and one in folders long enough to run up to the row's end, both done before the turn ends. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const { drawsAt } = require('./lib/claude-open-diff');
const TURN = require('./helper/stand-in-turns/claude-open-diff-wide');

test('on a log under 700px wide the button is drawn whatever room the row leaves it', () => {
  assert.equal(drawsAt({ wide: false, room: 0 }), true);
  assert.equal(drawsAt({ wide: false, room: null }), true);
});

test('on a wider log it is drawn only where it has its 24px between the folder\'s words or the name and the state', () => {
  /* A short folder: its words end at 226.45, the state starts at 1144.77, less the button's 2px margin. */
  assert.equal(drawsAt({ wide: true, room: 1144.77 - 2 - 226.45 }), true);
  /* A long folder, cut at its start, whose words end at 1134.77. */
  assert.equal(drawsAt({ wide: true, room: 1144.77 - 2 - 1134.77 }), false);
  assert.equal(drawsAt({ wide: true, room: 24 }), true);
  assert.equal(drawsAt({ wide: true, room: 23.5 }), true);
  assert.equal(drawsAt({ wide: true, room: 23.4 }), false);
  assert.equal(drawsAt({ wide: true, room: null }), false);
  assert.equal(drawsAt(null), false);
});

test('the wide step\'s short folder is one short name, its long folders long enough to fill a row as wide as a window', () => {
  const short = path.posix.dirname(TURN.SHORT.file);
  const long = path.posix.dirname(TURN.LONG.file);
  assert.equal(short, 'expenses');
  assert.ok(long.startsWith('expenses/') && long.split('/').length >= 6, long);
  /* At the folder's 12px size these names take about 6px a character: 1560px or more, wider than the 1440px window the
     steps are written for, so that the folder is cut and runs up to the counts. */
  assert.ok(long.length >= 260, `${long.length} characters`);
  assert.notEqual(path.posix.basename(TURN.SHORT.file), path.posix.basename(TURN.LONG.file));
});

test('the stand-in turn edits the short file and then the long one, each with its result, and then ends', async () => {
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'open-diff-wide-'));
  try {
    for (const e of [TURN.SHORT, TURN.LONG]) {
      fs.mkdirSync(path.dirname(path.join(cwd, e.file)), { recursive: true });
      fs.writeFileSync(path.join(cwd, e.file), e.before);
    }
    const said = [];
    let n = 0;
    const ctx = {
      cwd,
      id: (p) => `${p}_${++n}`,
      answer: (content, stop) => said.push({ answer: content, stop }),
      result: (id, text, extra) => said.push({ result: id, text, extra }),
      end: (text) => said.push({ end: text }),
    };
    await TURN.play(ctx);
    const uses = said.filter((x) => x.answer && x.answer[0].type === 'tool_use').map((x) => x.answer[0]);
    assert.deepEqual(uses.map((u) => [u.name, path.relative(cwd, u.input.file_path).split(path.sep).join('/')]), [['Edit', TURN.SHORT.file], ['Edit', TURN.LONG.file]]);
    const results = said.filter((x) => x.result);
    assert.deepEqual(results.map((r) => r.result), uses.map((u) => u.id));
    for (const [r, e] of [[results[0], TURN.SHORT], [results[1], TURN.LONG]]) {
      assert.deepEqual(r.extra.structuredPatch[0].lines, [`-${e.old}`, `+${e.new}`]);
      assert.equal(fs.readFileSync(path.join(cwd, e.file), 'utf8'), e.before.replace(e.old, e.new));
    }
    assert.deepEqual(said[said.length - 1], { end: TURN.END });
    assert.deepEqual(said[said.length - 2], { answer: [{ type: 'text', text: TURN.END }], stop: 'end_turn' });
  } finally {
    fs.rmSync(cwd, { recursive: true, force: true });
  }
});
