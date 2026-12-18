// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A made-up MCP server over stdio for the window's comparisons (test/vscode/chat/compare/work-items.js). Its tools:
 *
 *   echo          answers with text
 *   picture       answers with an image
 *   broken        answers with a result marked as an error
 *   crash         answers with a protocol error
 *   table         answers with structured content and no text
 *   delete_rows   is marked destructive, so Codex asks before it runs it
 *   slow          answers after `ms` milliseconds, 1500 by default
 */
const PNG = 'iVBORw0KGgoAAAANSUhEUgAAADAAAABACAIAAADTQmMRAAAATklEQVR4nO3OQQ0AIAwAsclBDv6DGFxwPJpUQGft85XJB0JCQkL1QEhISKgeCAkJCdUDISEhoXogJCQkVA+EhISE6oGQkJBQPRASEnrsAqG68OKMUiNNAAAAAElFTkSuQmCC';
let buf = '';
const send = (m) => process.stdout.write(JSON.stringify(m) + '\n');
const tools = [
  { name: 'echo', title: 'Echo text', description: 'Echoes the text back', inputSchema: { type: 'object', properties: { text: { type: 'string' } }, required: ['text'] }, annotations: { readOnlyHint: true } },
  { name: 'picture', title: 'Draw a picture', description: 'Returns a small image', inputSchema: { type: 'object', properties: { color: { type: 'string' } } }, annotations: { readOnlyHint: true } },
  { name: 'broken', description: 'Always fails', inputSchema: { type: 'object', properties: {} }, annotations: { readOnlyHint: true } },
  { name: 'crash', description: 'Errors at the protocol level', inputSchema: { type: 'object', properties: {} }, annotations: { readOnlyHint: true } },
  { name: 'table', description: 'Returns structured rows', inputSchema: { type: 'object', properties: { n: { type: 'number' } } }, outputSchema: { type: 'object', properties: { rows: { type: 'array' } } }, annotations: { readOnlyHint: true } },
  { name: 'delete_rows', description: 'Deletes rows (destructive)', inputSchema: { type: 'object', properties: { table: { type: 'string' }, where: { type: 'string' } } }, annotations: { destructiveHint: true, readOnlyHint: false } },
  { name: 'slow', description: 'Takes a while', inputSchema: { type: 'object', properties: { ms: { type: 'number' } } }, annotations: { readOnlyHint: true } },
];
process.stdin.on('data', (d) => {
  buf += d;
  let nl;
  while ((nl = buf.indexOf('\n')) >= 0) {
    const line = buf.slice(0, nl); buf = buf.slice(nl + 1);
    if (!line.trim()) continue;
    const m = JSON.parse(line);
    if (m.method === 'initialize') send({ jsonrpc: '2.0', id: m.id, result: { protocolVersion: m.params.protocolVersion || '2025-06-18', capabilities: { tools: {} }, serverInfo: { name: 'demo', version: '1.0.0' } } });
    else if (m.method === 'tools/list') send({ jsonrpc: '2.0', id: m.id, result: { tools } });
    else if (m.method === 'tools/call') {
      const a = m.params.arguments || {};
      const n = m.params.name;
      if (n === 'echo') send({ jsonrpc: '2.0', id: m.id, result: { content: [{ type: 'text', text: `echo: ${a.text}` }] } });
      else if (n === 'picture') send({ jsonrpc: '2.0', id: m.id, result: { content: [{ type: 'text', text: 'Here is the picture.' }, { type: 'image', data: PNG, mimeType: 'image/png' }] } });
      else if (n === 'broken') send({ jsonrpc: '2.0', id: m.id, result: { isError: true, content: [{ type: 'text', text: 'The tool failed: the table "orders" does not exist.' }] } });
      else if (n === 'crash') send({ jsonrpc: '2.0', id: m.id, error: { code: -32603, message: 'internal error in the demo server' } });
      else if (n === 'table') send({ jsonrpc: '2.0', id: m.id, result: { content: [], structuredContent: { rows: Array.from({ length: a.n || 3 }, (_, i) => ({ id: i + 1, name: `row ${i + 1}` })) } } });
      else if (n === 'delete_rows') send({ jsonrpc: '2.0', id: m.id, result: { content: [{ type: 'text', text: 'Deleted 3 rows.' }] } });
      else if (n === 'slow') setTimeout(() => send({ jsonrpc: '2.0', id: m.id, result: { content: [{ type: 'text', text: 'done waiting' }] } }), a.ms || 1500);
    } else if (m.id != null && m.method) send({ jsonrpc: '2.0', id: m.id, result: {} });
  }
});
