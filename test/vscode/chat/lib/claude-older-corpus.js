// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The part of lib/claude-older-pages.js on a conversation corpus (test/vscode/lib/corpus.js): two of the corpus's
 * compacted Claude Code conversations in the window's folder, opened from their transcripts as Claude Code's panel
 * opens them. One of up to 5 MiB opens whole: its log has turns above its last compaction's line, and no row of the
 * turn before is drawn under that line. One over 5 MiB opens from its last compaction: its log begins with that line
 * under Show older messages; pressed once, the button brings older turns in above the line, and the row being read
 * stays in sight where the panel puts it (claude-older-pages.js olderPlace()). Of each size the one with the fewest
 * records after its last compaction is taken, so that what follows the compaction fits in the rows a page first
 * draws. A corpus with no compacted conversation of a size in the folder says so.
 */
const fs = require('fs');
const path = require('path');
const { idsOf, projectName } = require('../../lib/corpus');
const { pointerAway } = require('./pointer-away');

const EDITOR = '#workbench\\.parts\\.editor';
const FIVE = 5 * (1 << 20);

/* The size of transcript `file`, how many compactions it has and how many records follow its last one. */
function shapeOf(file) {
  const text = fs.readFileSync(file, 'utf8');
  const lines = text.split('\n').filter(Boolean);
  let last = -1, boundaries = 0;
  lines.forEach((l, i) => { if (l.includes('"subtype":"compact_boundary"')) { last = i; boundaries++; } });
  return { size: fs.statSync(file).size, boundaries, after: last < 0 ? lines.length : lines.length - 1 - last };
}

/* In the page: the log's rows in order, 'compaction' for a compaction's line and 'user' for a message of the user's. */
function rowsIn() {
  const log = document.getElementById('log');
  return [...(log ? log.querySelectorAll('.msg.user, .compaction') : [])].map((n) => (n.classList.contains('compaction') ? 'compaction' : 'user'));
}

/* t: claude-older-pages.js run()'s, with `corpus` (install()'s result) and that file's page helpers. */
async function run(t) {
  const { page, call, check, shot, until, frameWith, folder, home, corpus, closeTab, chatTabs, placeOf, toTop, pressOlder, olderPlace, stillPlace, afterLine, tabUri, ownId } = t;
  const dir = path.join(home, '.claude', 'projects', projectName(folder));
  const found = idsOf(corpus.manifest, 'compacted', 'claude').map((id) => ({ id, file: path.join(dir, `${id}.jsonl`) }))
    .filter((c) => fs.existsSync(c.file)).map((c) => ({ ...c, ...shapeOf(c.file) })).filter((c) => c.boundaries > 0);
  const fewest = (list) => list.sort((a, b) => a.after - b.after)[0] || null;
  const small = fewest(found.filter((c) => c.size <= FIVE));
  const big = fewest(found.filter((c) => c.size > FIVE));
  console.log(`  note  claude-older-pages on the corpus: ${found.length} compacted conversations in the folder, ${found.filter((c) => c.size > FIVE).length} over 5 MiB`);
  /* Opens conversation `c` in a tab as the conversation of claude-older-pages.js was opened again, by the address of
     that conversation's tab with `c`'s id in place of its own, and resolves with its frame once its log holds still. */
  const open = async (c) => {
    await call('await vscode.commands.executeCommand("workbench.action.closeAllEditors"); return true;').catch(() => {});
    await call('await vscode.commands.executeCommand("vscode.openWith", vscode.Uri.parse(arg), "agentTower.chat.chat", { preview: false }); return true;', tabUri.split(ownId).join(c.id)).catch(() => {});
    const f = await frameWith(page, '#input', 30000, c.id);
    if (!f) return null;
    let last = '';
    await until(async () => { const r = JSON.stringify(await f.evaluate(rowsIn)); const ok = r !== '[]' && r === last; last = r; return ok || null; }, 30000, 700);
    return f;
  };

  if (!small) console.log('  note  claude-older-pages on the corpus: no compacted conversation of up to 5 MiB in the folder');
  else {
    // OP5a. A compacted conversation of up to 5 MiB opens whole: turns above its last compaction's line.
    const f = await open(small);
    if (check(!!f, `a compacted corpus conversation of ${small.size} bytes opens`, small)) {
      const rows = await f.evaluate(rowsIn);
      const lastLine = rows.lastIndexOf('compaction');
      check(lastLine > 0 && rows.slice(0, lastLine).includes('user'),
        `the compacted corpus conversation of ${(small.size / (1 << 20)).toFixed(1)} MiB opens whole, with messages above its last compaction's line, as Claude Code's panel opens one`, { small, rows: rows.length, lastLine, head: rows.slice(0, 8) });
      const between = await f.evaluate(afterLine);
      check(Array.isArray(between) && !between.length, 'its last compaction\'s line comes between two turns: no row of the turn before is drawn under it', between);
      await closeTab(small.id);
    }
  }

  if (!big) { console.log('  note  claude-older-pages on the corpus: no compacted conversation over 5 MiB in the folder (make the corpus with a larger --size)'); return; }
  // OP5b. One over 5 MiB opens from its last compaction under Show older messages; pressed once, older turns come in
  // above the line, which stays in sight.
  const f = await open(big);
  if (!check(!!f, `a compacted corpus conversation of ${big.size} bytes opens`, big)) return;
  const opened = await f.evaluate(rowsIn);
  check(opened[0] === 'compaction' && opened.lastIndexOf('compaction') === 0 && opened.includes('user'),
    `the compacted corpus conversation of ${(big.size / (1 << 20)).toFixed(1)} MiB opens from its last compaction: the log begins with that line and has messages under it`, { big, rows: opened.length, head: opened.slice(0, 8) });
  await f.evaluate(toTop);
  const top = await until(async () => { const v = await f.evaluate(placeOf); return v && v.scroll === 0 && v.line !== null && v.button !== null ? v : null; }, 15000, 300) || await f.evaluate(placeOf);
  check(!!top && /^Show older messages$/.test(top.label) && top.line > top.button, 'scrolled to its top, the large corpus conversation shows Show older messages above its last compaction\'s line', top);
  check(await f.evaluate(pressOlder), 'Show older messages is pressed once in the large corpus conversation');
  const grown = await until(async () => { const r = await f.evaluate(rowsIn); return r.length > opened.length ? r : null; }, 60000, 500) || await f.evaluate(rowsIn);
  const at = grown.lastIndexOf('compaction');
  check(grown.length > opened.length && grown.slice(0, at).includes('user'), 'older turns come in above its last compaction\'s line', { before: opened.length, after: grown.length, lastLine: at });
  const placed = await stillPlace(f, until, top && top.read ? top.read.text : '');
  const where = olderPlace(top, placed);
  check(where.ok, `the row being read stays in sight: from ${top && top.read ? top.read.top : '?'}px to about half the log's height under the button (${where.want}px), as Claude Code's panel puts it`, { top, placed, want: where.want });
  await pointerAway(page, f, until);
  await shot('claude-older-pages-03-corpus', { features: ['claude-older-pages-corpus'], part: EDITOR,
    expect: 'A long compacted Claude Code conversation of the test corpus just after Show older messages was pressed: in the upper half of the log messages and replies that came in, and about half way down a line across the log that begins with "Compacted", with more messages under it. Not: an empty log above the line, the line at the very top or gone from the screen, or a message saying older messages could not be read.' });
  await closeTab(big.id);
  await until(async () => (((await chatTabs()) || []).some((x) => x.id === big.id) ? null : true), 15000, 300);
}

module.exports = { run, shapeOf };
