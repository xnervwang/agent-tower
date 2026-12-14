// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The editor's tools for the claude program: what Claude Code's own panel gives its program besides the files, here
 * the problems VS Code shows (getDiagnostics). The program reaches them as an MCP server named `ide` over its
 * stream-json channel (protocol.js serveMcp), so the model calls mcp__ide__getDiagnostics, the name a terminal's
 * claude has for the same tool once it is connected to VS Code.
 *
 * Only a window can read what VS Code shows, and the engine may run in the conversation host, apart from every window.
 * So a call goes out as an editor request and waits for a window's answer:
 *
 *   onEditorRequest(fn)      fn({ id, sessionId, cwd, tool, input }) for each call; `tool` is 'getDiagnostics' and
 *                            `input` { uri? }, uri a file:// URI or a path as the model gave it. In the host this is one
 *                            of the engine's remoteEvents: every window hears it, and the one that shows the
 *                            conversation answers.
 *   answerEditor(id, answer) the answer to request `id`, once; later ones are not used. `answer` is { diagnostics } with
 *                            diagnostics [{ uri, linesInFile?, diagnostics: [{ message, severity, range, source?, code? }] }]
 *                            (severity 'Error', 'Warning', 'Information' or 'Hint'; range { start, end } of zero-based
 *                            { line, character }), or { error } with what the model is told instead. False when no
 *                            request `id` is waiting.
 *
 * A request no window answers within ASK_MS gives the model an error that says so. minSeverity is applied here, and so
 * is the rule that without a uri only the files with at least one diagnostic are listed, whatever the window sends.
 */
const PACKAGE_VERSION = (() => { try { return String(require('../../../package.json').version || ''); } catch (_) { return ''; } })();

const SERVER = 'ide';
const ASK_MS = 8000;
const SEVERITIES = Object.freeze(['Error', 'Warning', 'Information', 'Hint']);
const PROTOCOL = '2025-06-18';
const MAX_TEXT = 2000;
const NO_ANSWER = 'No VS Code window answered with the editor\'s problems: open this conversation in a window of Agent Tower that has the folder open, then call the tool again.';

const TOOLS = Object.freeze([Object.freeze({
  name: 'getDiagnostics',
  description: 'Get the problems VS Code shows in its Problems panel: errors, warnings, information and hints, including '
    + 'those of unsaved changes in open editors. Returns a JSON array with one entry per file, its URI and its '
    + 'diagnostics, each with a message, a severity, a range of zero-based lines and characters, and the source and code '
    + 'the language extension gives. Pass `uri` for one file, whose entry comes back even when it has none; omit it for '
    + 'every file that has at least one. `minSeverity` keeps only the diagnostics at least that severe. Many language '
    + 'extensions check only the files that are open, so a file left out or an empty list does not mean the file is clean.',
  inputSchema: {
    type: 'object',
    properties: {
      uri: { type: 'string', description: 'The file:// URI of the one file to check. Omit it for every file that has a diagnostic.' },
      minSeverity: { type: 'string', enum: SEVERITIES.slice(), description: 'The least severe diagnostics to include, from Error (only errors) to Hint (all). Omit it for all.' },
    },
    additionalProperties: false,
  },
  annotations: { title: 'Get diagnostics', readOnlyHint: true },
})]);

const text = (v, max = MAX_TEXT) => (typeof v === 'string' ? v.slice(0, max) : '');
const int = (v) => (Number.isInteger(v) && v >= 0 ? v : 0);
const position = (p) => ({ line: int(p && p.line), character: int(p && p.character) });

/* One file's entry as the window sent it, with only the fields the tool gives; null when it has no uri. */
function fileOf(f) {
  if (!f || typeof f !== 'object' || !text(f.uri)) return null;
  const out = { uri: text(f.uri) };
  if (Number.isInteger(f.linesInFile) && f.linesInFile >= 0) out.linesInFile = f.linesInFile;
  out.diagnostics = (Array.isArray(f.diagnostics) ? f.diagnostics : []).filter((d) => d && typeof d === 'object').map((d) => {
    const r = d.range && typeof d.range === 'object' ? d.range : {};
    const one = { message: text(d.message), severity: SEVERITIES.includes(d.severity) ? d.severity : 'Error', range: { start: position(r.start), end: position(r.end || r.start) } };
    if (text(d.source, 200)) one.source = text(d.source, 200);
    if ((typeof d.code === 'string' && d.code) || Number.isFinite(d.code)) one.code = typeof d.code === 'string' ? text(d.code, 200) : d.code;
    return one;
  });
  return out;
}

/* The tool's result from a window's answer, for `input`: the JSON text of the files, or an error. */
function diagnosticsResult(answer, input = {}) {
  if (!answer || typeof answer !== 'object') return { content: [{ type: 'text', text: NO_ANSWER }], isError: true };
  if (typeof answer.error === 'string' && answer.error) return { content: [{ type: 'text', text: text(answer.error) }], isError: true };
  const least = SEVERITIES.indexOf(SEVERITIES.includes(input.minSeverity) ? input.minSeverity : 'Hint');
  let files = (Array.isArray(answer.diagnostics) ? answer.diagnostics : []).map(fileOf).filter(Boolean)
    .map((f) => ({ ...f, diagnostics: f.diagnostics.filter((d) => SEVERITIES.indexOf(d.severity) <= least) }));
  if (!text(input.uri)) files = files.filter((f) => f.diagnostics.length);
  return { content: [{ type: 'text', text: JSON.stringify(files) }] };
}

/*
 * The editor tools of one engine. `askMs` is how long a call waits for a window; `log` hears what went wrong.
 * serverFor(conv) gives the MCP server for the program of one conversation ({ id, cwd }, read at each call).
 */
function createEditorTools({ askMs = ASK_MS, log = () => {} } = {}) {
  const listeners = new Set();
  const waiting = new Map();
  let seq = 0;

  const ask = (conv, tool, input, signal) => new Promise((resolve) => {
    const id = `editor-${Date.now().toString(36)}-${++seq}`;
    const done = (answer) => {
      const w = waiting.get(id);
      if (!w) return;
      waiting.delete(id);
      clearTimeout(w.timer);
      resolve(answer);
    };
    const timer = setTimeout(() => done(null), askMs);
    waiting.set(id, { done, timer });
    if (signal) signal.addEventListener('abort', () => done({ error: 'The call was withdrawn.' }));
    const req = { id, sessionId: String(conv && conv.id || ''), cwd: String(conv && conv.cwd || ''), tool, input };
    for (const fn of [...listeners]) { try { fn(req); } catch (e) { log(`an editor request listener failed: ${(e && e.message) || e}`); } }
  });

  const answerOf = (id, result) => ({ jsonrpc: '2.0', id, result });
  const failure = (id, code, message) => ({ jsonrpc: '2.0', id, error: { code, message } });

  const serverFor = (conv) => ({
    async handle(m, { signal } = {}) {
      const id = m && m.id;
      switch (m && m.method) {
        case 'initialize': {
          const asked = m.params && typeof m.params.protocolVersion === 'string' ? m.params.protocolVersion : '';
          return answerOf(id, { protocolVersion: asked || PROTOCOL, capabilities: { tools: {} }, serverInfo: { name: 'Agent Tower', version: PACKAGE_VERSION || '0' } });
        }
        case 'ping': return answerOf(id, {});
        case 'tools/list': return answerOf(id, { tools: TOOLS });
        case 'tools/call': {
          const p = m.params && typeof m.params === 'object' ? m.params : {};
          const args = p.arguments && typeof p.arguments === 'object' ? p.arguments : {};
          if (p.name !== 'getDiagnostics') return failure(id, -32602, `Unknown tool: ${text(p.name, 100)}`);
          const input = {};
          if (text(args.uri)) input.uri = text(args.uri);
          if (SEVERITIES.includes(args.minSeverity)) input.minSeverity = args.minSeverity;
          const got = await ask(conv, 'getDiagnostics', input.uri ? { uri: input.uri } : {}, signal);
          return answerOf(id, diagnosticsResult(got, input));
        }
        default:
          return id === undefined || id === null ? null : failure(id, -32601, `Method not found: ${text(m && m.method, 100)}`);
      }
    },
  });

  return {
    SERVER,
    /* The MCP servers for one conversation's program, for protocol.js serveMcp(). */
    serversFor: (conv) => ({ [SERVER]: serverFor(conv) }),
    serverFor,
    onEditorRequest(fn) {
      if (typeof fn !== 'function') return { dispose() {} };
      listeners.add(fn);
      return { dispose() { listeners.delete(fn); } };
    },
    answerEditor(id, answer) {
      const w = waiting.get(String(id || ''));
      if (!w) return false;
      w.done(answer && typeof answer === 'object' ? answer : null);
      return true;
    },
    /* The requests waiting for a window, for checks. */
    waiting: () => waiting.size,
    dispose() { for (const w of [...waiting.values()]) w.done(null); listeners.clear(); },
  };
}

module.exports = { createEditorTools, diagnosticsResult, TOOLS, SERVER, SEVERITIES, NO_ANSWER, ASK_MS };
