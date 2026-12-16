// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A turn of the stand-in claude program (../claude-stand-in.js) for lib/t3-replies-rows.js, `[turn:t3-replies-rows]`:
   the model says what it will do and calls an MCP tool (MCP), whose call runs until the file T3_REPLIES_GATE names
   exists, so that a window sees it running; then, one answer each, it calls the editor's getDiagnostics twice, once
   finding no problems and once one problem in src/sum.js whose message is long enough to wrap (PROBLEM), each time
   first asking the engine to allow the call, as the program does in its default permission mode; then ReportFindings
   with one finding on that file (FINDING), then WebFetch on an address (FETCH), each answered as Claude Code 2.1.347
   answers it; and a last answer ends the turn. The editor's tools are on the server the engine named in its
   initialize request (../stand-in-profiles/t3-replies-ide.js). The words and figures are made up. */
const fs = require('fs');
const path = require('path');
const { editorServer } = require('../stand-in-profiles/t3-replies-ide');

const OPENING = 'I will look the item up, check the editor and the docs, and report what I find.';
const MCP = Object.freeze({ name: 'mcp__importer__import_details', input: Object.freeze({ query: 'spring catalogue' }),
  output: 'Found 3 items in the spring catalogue.' });
const PROBLEM = Object.freeze({ file: path.join('src', 'sum.js'), line: 1, column: 7, source: 'ts', code: 2322,
  message: "Type 'string' is not assignable to type 'number'. The value comes from a form field and is never converted, so adding two of them joins their text instead of adding the numbers they hold." });
const FINDING = Object.freeze({ file: path.join('src', 'sum.js'), line: 1, severity: 'nit', summary: 'The sum does not check that it is given numbers.',
  failure_scenario: 'sum("1", 2) gives "12" and not 3.' });
const FETCH = Object.freeze({ url: 'https://example.com/guide', prompt: 'What does the guide say?', output: 'The guide says to run the tests first.' });
const CLOSING = 'All five calls ran.';
/* How long the MCP call waits for its file at most. */
const GATE_MS = 120000;

/* The name the model calls the editor's getDiagnostics by. */
const diagnosticsTool = () => `mcp__${editorServer() || 'ide'}__getDiagnostics`;

async function play(ctx) {
  const gate = process.env.T3_REPLIES_GATE || '';
  const text = (t) => [{ type: 'text', text: t }];

  const mcp = ctx.id('toolu');
  ctx.answer([{ type: 'text', text: OPENING }, { type: 'tool_use', id: mcp, name: MCP.name, input: MCP.input }], 'tool_use');
  for (const end = Date.now() + GATE_MS; gate && !fs.existsSync(gate) && Date.now() < end;) await new Promise((r) => setTimeout(r, 100));
  ctx.result(mcp, text(MCP.output), text(MCP.output));

  /* A getDiagnostics call that asks first and gives `found` once allowed. */
  const diagnostics = async (found) => {
    const tool = diagnosticsTool();
    const id = ctx.id('toolu');
    ctx.answer([{ type: 'tool_use', id, name: tool, input: {} }], 'tool_use');
    const answer = await ctx.ask({ subtype: 'can_use_tool', tool_name: tool, input: {}, tool_use_id: id,
      permission_suggestions: [{ type: 'addRules', rules: [{ toolName: tool }], behavior: 'allow', destination: 'session' }] });
    if (answer && answer.behavior === 'allow') ctx.result(id, text(found), text(found));
    else ctx.out({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: id, content: 'The user doesn\'t want to proceed with this tool use.', is_error: true }] },
      parent_tool_use_id: null, ...ctx.base() });
  };
  await diagnostics('[]');
  const uri = `file://${path.join(ctx.cwd, PROBLEM.file).replace(/\\/g, '/').replace(/^(?!\/)/, '/')}`;
  await diagnostics(JSON.stringify([{ uri, diagnostics: [{ message: PROBLEM.message, severity: 'Error',
    range: { start: { line: PROBLEM.line - 1, character: PROBLEM.column - 1 }, end: { line: PROBLEM.line - 1, character: PROBLEM.column + 2 } }, source: PROBLEM.source, code: PROBLEM.code }] }]));

  const review = ctx.id('toolu');
  ctx.answer([{ type: 'tool_use', id: review, name: 'ReportFindings', input: { findings: [{ ...FINDING, file: path.join(ctx.cwd, FINDING.file) }] } }], 'tool_use');
  ctx.result(review, '1 finding reported.', { findings: 1 });

  const fetch = ctx.id('toolu');
  ctx.answer([{ type: 'tool_use', id: fetch, name: 'WebFetch', input: { url: FETCH.url, prompt: FETCH.prompt } }], 'tool_use');
  ctx.result(fetch, FETCH.output, { bytes: 1256, code: 200, codeText: 'OK', result: FETCH.output, durationMs: 240, url: FETCH.url });

  ctx.answer(text(CLOSING), 'end_turn');
  ctx.end(CLOSING, { num_turns: 6 });
}

module.exports = { play, OPENING, MCP, PROBLEM, FINDING, FETCH, CLOSING };
