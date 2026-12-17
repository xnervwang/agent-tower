// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A turn of the stand-in claude program (../claude-stand-in.js) for `[turn:claude-mcp-form-card]`, used by the window
   test of an MCP server's form on a Claude Code page (lib/claude-mcp-form-card.js). The model calls the MCP tool
   FORM.tool, whose server asks for the statement's currency through the program's elicitation request, and waits for
   the answer. When the form is sent with a currency, the call's result includes it and the turn ends with FORM.done
   and that currency; a declined or cancelled form ends the turn with FORM.declined. */
const FORM = Object.freeze({
  server: 'ledger',
  tool: 'mcp__ledger__import_statement',
  message: 'Which currency is the statement in?',
  field: 'currency',
  title: 'Currency',
  choices: Object.freeze(['USD', 'EUR']),
  done: 'Imported the statement in',
  declined: 'The statement was not imported.',
});

async function play(ctx) {
  const toolId = ctx.id('toolu');
  ctx.answer([{ type: 'tool_use', id: toolId, name: FORM.tool, input: { file: 'a.csv' } }], 'tool_use');
  const answer = await ctx.ask({ subtype: 'elicitation', mcp_server_name: FORM.server, message: FORM.message,
    requested_schema: { type: 'object', properties: { [FORM.field]: { type: 'string', title: FORM.title, enum: FORM.choices.slice() } }, required: [FORM.field] } });
  const picked = answer && answer.action === 'accept' && answer.content && typeof answer.content[FORM.field] === 'string' ? answer.content[FORM.field] : '';
  ctx.result(toolId, picked ? `Form answered: ${picked}` : 'Form declined');
  const words = picked ? `${FORM.done} ${picked}.` : FORM.declined;
  ctx.answer([{ type: 'text', text: words }], 'end_turn');
  ctx.end(words);
}

module.exports = { play, FORM };
