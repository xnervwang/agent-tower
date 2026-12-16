// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* Turns of the stand-in claude program (../claude-stand-in.js) for lib/t3-replies-markdown.js. `[turn:t3-replies-markdown]
   tables` answers with REPLY: a paragraph and a wide table, a heading and a narrow table, then a Mermaid flowchart and a
   last line. `[turn:t3-replies-markdown] short` answers with SHORT, one line. Each is one answer of the model, its text
   streamed in two halves as the program streams a reply. */

/* Cells of long words with no hyphen or space to break at, so that the first table is wider than any panel and
   scrolls in its box. */
const WIDE_HEAD = ['Runner', 'Suite', 'Build', 'Artifact', 'Commit', 'Branch', 'Started', 'Status'];
const WIDE_ROWS = [
  ['RunnerFastNorthZero1', 'ParserSuiteUnitTests', 'BuildDecemberFirstNo1', 'ArtifactParserLinuxX64', 'Commit1a2b3c4d5e6f7a8b', 'BranchFeatureParserRework', 'StartedAt08h15m03s', 'PassedAllTwelveHundred'],
  ['RunnerSlowSouthZero2', 'RendererSuiteUiTests', 'BuildDecemberFirstNo2', 'ArtifactRendererLinuxX64', 'Commit6f5e4d3c2b1a0f9e', 'BranchFeatureRendererFix', 'StartedAt08h21m47s', 'FailedTwoOfEightHundred'],
];
const row = (cells) => `| ${cells.join(' | ')} |`;
const REPLY = [
  'Here are the builds of the week, then the totals and a diagram.',
  '',
  row(WIDE_HEAD),
  row(WIDE_HEAD.map(() => '---')),
  ...WIDE_ROWS.map(row),
  '',
  '## Totals by runner',
  '| Runner | Builds |',
  '| --- | --- |',
  '| fast | 24 |',
  '| slow | 12 |',
  '',
  '```mermaid',
  'flowchart TD',
  '  A[T3-START] --> B[T3-END]',
  '```',
  '',
  'That is the week.',
].join('\n');
const SHORT = 'Copy me: the words T3-COPY-WORDS end this reply.';

function play(ctx, words) {
  const text = words.trim() === 'short' ? SHORT : REPLY;
  ctx.answer([{ type: 'text', text }], 'end_turn');
  ctx.end(text);
}

module.exports = { play, REPLY, SHORT, WIDE_HEAD, WIDE_ROWS };
