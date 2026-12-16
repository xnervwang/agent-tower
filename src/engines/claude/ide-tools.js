// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The editor's tools for the claude program: what Claude Code's own panel gives its program besides the files, here
 * the problems VS Code shows (getDiagnostics) and running Python in the notebook in front (executeCode). The program
 * reaches them as an MCP server named `claude-vscode` over its stream-json channel (protocol.js serveMcp), the name
 * Claude Code's panel gives its own editor server, so the model calls mcp__claude-vscode__getDiagnostics and
 * mcp__claude-vscode__executeCode. The program asks about a call as it asks about any MCP tool's (a can_use_tool
 * request, in the modes that ask), which Claude Code's panel heads "Allow MCP tool getDiagnostics from claude-vscode?",
 * and the page names the call's row "Claude-vscode MCP".
 *
 * The server also has the hooks Claude Code's panel gives its program for the problems an edit brings
 * (serverFor(conv).hooks, which conversation.js gives the program in its initialize request): before an Edit, MultiEdit
 * or Write it reads the file's problems, and after it the problems the editor shows once it has looked at the file
 * again; the ones that are new go back to the model as the tool's additional context, in an <ide_diagnostics> block of
 * the shape Claude Code's panel gives. When no window answers the first read, the hooks are left alone for a minute,
 * so that a conversation no window shows is not held up at every edit.
 *
 * Only a window can read what VS Code shows, and the engine may run in the conversation host, apart from every window.
 * So a call goes out as an editor request and waits for a window's answer:
 *
 *   onEditorRequest(fn)      fn({ id, sessionId, cwd, tool, input }) for each call. In the host this is one of the
 *                            engine's remoteEvents: every window hears it, and the one that shows the conversation
 *                            answers. `tool` and `input` are:
 *                              getDiagnostics   { uri? }, uri a file:// URI or a path as the model gave it
 *                              awaitDiagnostics { uri, baseline }: answered once the editor has had time to show the
 *                                               problems of the file just edited; `baseline` is the file's entries from
 *                                               before the edit, as getDiagnostics answered
 *                              executeCode      { code }: answered with { taken: true } at once, then with the outcome
 *                                               once the user has said whether to run it and it has run
 *                              withdraw         {}: request `id` is no longer waited for; the window drops it (a
 *                                               question it asked is closed) and does not answer
 *   answerEditor(id, answer) the answer to request `id`, once; later ones are not used. `answer` is { diagnostics } with
 *                            diagnostics [{ uri, linesInFile?, diagnostics: [{ message, severity, range, source?, code? }] }]
 *                            (severity 'Error', 'Warning', 'Information' or 'Hint'; range { start, end } of zero-based
 *                            { line, character }) for the diagnostics tools, { content } of MCP text and image items for
 *                            executeCode, or { error } with what the model is told instead. { taken: true } for
 *                            executeCode says a window has it: from then on the call waits for the answer however long
 *                            it takes. False when no request `id` is waiting.
 *
 * A request no window answers within ASK_MS gives the model an error that says so. minSeverity is applied here, and so
 * is the rule that without a uri only the files with at least one diagnostic are listed, whatever the window sends.
 */
const PACKAGE_VERSION = (() => { try { return String(require('../../../package.json').version || ''); } catch (_) { return ''; } })();

const SERVER = 'claude-vscode';
const ASK_MS = 8000;
const SEVERITIES = Object.freeze(['Error', 'Warning', 'Information', 'Hint']);
const PROTOCOL = '2025-06-18';
const MAX_TEXT = 2000;
const NO_ANSWER = 'No VS Code window answered with the editor\'s problems: open this conversation in a window of Agent Tower that has the folder open, then call the tool again.';
const NO_EXECUTE = 'No VS Code window took the code to run: open this conversation in a window of Agent Tower with the notebook in front, then call the tool again.';
/* The tools the edit hooks watch, and how long each of their two reads waits for a window: the first is answered at
   once, the second once the window has waited for the editor (at most 1.5 s there). */
const HOOKED = 'Edit|MultiEdit|Write';
const HOOKED_TOOLS = Object.freeze(['Edit', 'MultiEdit', 'Write']);
const BASELINE_MS = 1000;
const PROBLEMS_MS = 4000;
const NO_WINDOW_MS = 60000;
/* The hooks' ids, which only this host and the program it starts read. */
const BEFORE = 'ide_diagnostics_before';
const AFTER = 'ide_diagnostics_after';
const CONTINUE = Object.freeze({ continue: true });
const MAX_BASELINES = 50;
/* What a run's outcome may carry: text in all, images, and the size of one image's base64 data. */
const MAX_OUTPUT_TEXT = 200000;
const MAX_IMAGES = 8;
const MAX_IMAGE = 8 << 20;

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
}), Object.freeze({
  name: 'executeCode',
  description: 'Run Python code in the Jupyter kernel of the notebook in front in VS Code. The code goes into a new cell at '
    + 'the end of the notebook, and the user is asked whether to run it; the result has the cell\'s text, image and error '
    + 'output. The kernel keeps its state between calls until it restarts, so do not define variables or change the '
    + 'kernel\'s state unless the user asks for it.',
  inputSchema: {
    type: 'object',
    properties: { code: { type: 'string', description: 'The Python code to run in the kernel.' } },
    required: ['code'],
    additionalProperties: false,
  },
  annotations: { title: 'Execute code' },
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
const filesOf = (list) => (Array.isArray(list) ? list : []).map(fileOf).filter(Boolean);

/* The tool's result from a window's answer, for `input`: the JSON text of the files, or an error. */
function diagnosticsResult(answer, input = {}) {
  if (!answer || typeof answer !== 'object') return { content: [{ type: 'text', text: NO_ANSWER }], isError: true };
  if (typeof answer.error === 'string' && answer.error) return { content: [{ type: 'text', text: text(answer.error) }], isError: true };
  const least = SEVERITIES.indexOf(SEVERITIES.includes(input.minSeverity) ? input.minSeverity : 'Hint');
  let files = filesOf(answer.diagnostics).map((f) => ({ ...f, diagnostics: f.diagnostics.filter((d) => SEVERITIES.indexOf(d.severity) <= least) }));
  if (!text(input.uri)) files = files.filter((f) => f.diagnostics.length);
  return { content: [{ type: 'text', text: JSON.stringify(files) }] };
}

/* MCP content items of a run's output, within what a result may carry: text items, and image items with base64 data,
   of which those past the limits are left out with a line saying so. */
function capContent(items) {
  const out = [];
  let chars = 0, images = 0, cut = false;
  for (const c of Array.isArray(items) ? items : []) {
    if (!c || typeof c !== 'object') continue;
    if (c.type === 'text' && typeof c.text === 'string') {
      const room = MAX_OUTPUT_TEXT - chars;
      if (room <= 0) { cut = true; continue; }
      out.push({ type: 'text', text: c.text.slice(0, room) });
      chars += Math.min(room, c.text.length);
      if (c.text.length > room) cut = true;
    } else if (c.type === 'image' && typeof c.data === 'string' && typeof c.mimeType === 'string' && /^image\//.test(c.mimeType)) {
      if (images >= MAX_IMAGES || c.data.length > MAX_IMAGE) { cut = true; continue; }
      out.push({ type: 'image', data: c.data, mimeType: c.mimeType.slice(0, 100) });
      images++;
    }
  }
  if (cut) out.push({ type: 'text', text: '[Some of the output was left out: it was longer than a tool result may be.]' });
  return out;
}

/* executeCode's result from a window's answer. */
function executeResult(answer) {
  if (!answer || typeof answer !== 'object') return { content: [{ type: 'text', text: NO_EXECUTE }], isError: true };
  if (typeof answer.error === 'string' && answer.error) return { content: [{ type: 'text', text: text(answer.error) }], isError: true };
  return { content: capContent(answer.content) };
}

/* Two diagnostics that are one, the second's lines allowed to have moved by `slack`. */
const same = (a, b, slack) => a.message === b.message && a.severity === b.severity && (a.source || '') === (b.source || '')
  && String(a.code === undefined ? '' : a.code) === String(b.code === undefined ? '' : b.code)
  && Math.abs(a.range.start.line - b.range.start.line) <= slack && Math.abs(a.range.end.line - b.range.end.line) <= slack
  && a.range.start.character === b.range.start.character && a.range.end.character === b.range.end.character;

/* The diagnostics of `current` that `baseline` did not have, per file, as Claude Code's panel tells them apart: a
   diagnostic counts as the same when its message, severity, source, code and columns are, and its lines have moved by
   no more than the lines the file gained or lost. Files with none new are left out. */
function newDiagnostics(baseline, current) {
  const before = filesOf(baseline);
  const out = [];
  for (const f of filesOf(current)) {
    const was = before.find((b) => b.uri === f.uri);
    if (!was) { if (f.diagnostics.length) out.push(f); continue; }
    const slack = was.linesInFile !== undefined && f.linesInFile !== undefined ? Math.abs(was.linesInFile - f.linesInFile) : 0;
    const fresh = f.diagnostics.filter((d) => !was.diagnostics.some((k) => same(d, k, slack)));
    if (fresh.length) out.push({ ...f, diagnostics: fresh });
  }
  return out;
}

/* New problems in file `filePath` as Claude Code's panel lists them: [{ filePath, line, column, message, code,
   severity }], lines and columns from 1. */
const problemRows = (found, filePath) => found.flatMap((f) => f.diagnostics.map((d) => ({ filePath, line: d.range.start.line + 1,
  column: d.range.start.character + 1, message: d.message, code: d.code === undefined ? '' : d.code, severity: d.severity })));

/* The additional context of new problems in file `filePath`, as Claude Code's panel writes it. */
function problemsContext(found, filePath) {
  return `<ide_diagnostics>${JSON.stringify(problemRows(found, filePath), null, 2)}</ide_diagnostics>`;
}

const MARKS = Object.freeze({ error: '✖', warning: '⚠', information: 'ℹ', info: 'ℹ', hint: '•' });
/* problemRows() as the text Claude Code's panel opens from its Editor problems line: each file, then a line per problem. */
function problemsText(rows) {
  const by = new Map();
  for (const r of rows) by.set(r.filePath, (by.get(r.filePath) || []).concat([r]));
  const out = [];
  for (const [file, list] of by) {
    out.push(`${file}:`);
    for (const r of list) out.push(`  ${MARKS[String(r.severity).toLowerCase()] || '•'} [Line ${r.line}:${r.column}] ${r.message}${r.code !== '' ? ` [${r.code}]` : ''} (${r.severity})`);
    out.push('');
  }
  return out.join('\n');
}

/* The part of an `other` event (src/engines/contract.js) Claude Code's panel draws as its Editor problems line, for
   problemRows() `rows`: { kind: 'ideDiagnostics', title, text, detail: { problems } }. */
function problemsFound(rows) {
  return { kind: 'ideDiagnostics', title: `Found ${rows.length} new problem${rows.length === 1 ? '' : 's'}`, text: problemsText(rows), detail: { problems: rows } };
}

/* The problems an additional context `text` gives in its <ide_diagnostics> block (problemsContext()), as problemRows()
   gives them; [] for a text without one. A transcript keeps the context so, which its replay reads back. */
function problemsOfContext(text) {
  const m = /<ide_diagnostics>([\s\S]*?)<\/ide_diagnostics>/.exec(String(text || ''));
  if (!m) return [];
  let list = null;
  try { list = JSON.parse(m[1]); } catch (_) { return []; }
  return (Array.isArray(list) ? list : []).filter((x) => x && typeof x === 'object' && typeof x.filePath === 'string' && typeof x.message === 'string')
    .map((x) => ({ filePath: x.filePath, line: Number(x.line) || 0, column: Number(x.column) || 0, message: x.message,
      code: typeof x.code === 'string' || typeof x.code === 'number' ? x.code : '', severity: String(x.severity || '') }));
}

/*
 * The editor tools of one engine. `askMs` is how long a call waits for a window; `log` hears what went wrong.
 * serverFor(conv) gives the MCP server for the program of one conversation ({ id, cwd }, read at each call).
 */
function createEditorTools({ askMs = ASK_MS, baselineMs = BASELINE_MS, problemsMs = PROBLEMS_MS, noWindowMs = NO_WINDOW_MS, now = Date.now, log = () => {} } = {}) {
  const listeners = new Set();
  const waiting = new Map();
  let seq = 0;

  const tell = (req) => { for (const fn of [...listeners]) { try { fn(req); } catch (e) { log(`an editor request listener failed: ${(e && e.message) || e}`); } } };

  /* `ms` how long to wait for a window; `held` that a window's { taken: true } makes it wait for the answer as long as
     it takes. */
  const ask = (conv, tool, input, signal, { ms = askMs, held = false } = {}) => new Promise((resolve) => {
    if (signal && signal.aborted) { resolve({ error: 'The call was withdrawn.' }); return; }
    const id = `editor-${Date.now().toString(36)}-${++seq}`;
    const req = { id, sessionId: String(conv && conv.id || ''), cwd: String(conv && conv.cwd || ''), tool, input };
    const withdrawn = () => { if (waiting.has(id)) { done({ error: 'The call was withdrawn.' }); tell({ ...req, tool: 'withdraw', input: {} }); } };
    const done = (answer) => {
      const w = waiting.get(id);
      if (!w) return;
      waiting.delete(id);
      clearTimeout(w.timer);
      if (signal) signal.removeEventListener('abort', withdrawn);
      resolve(answer);
    };
    const timer = setTimeout(() => done(null), ms);
    waiting.set(id, { done, timer, take: () => { if (held) clearTimeout(timer); } });
    if (signal) signal.addEventListener('abort', withdrawn);
    tell(req);
  });

  const answerOf = (id, result) => ({ jsonrpc: '2.0', id, result });
  const failure = (id, code, message) => ({ jsonrpc: '2.0', id, error: { code, message } });

  const serverFor = (conv) => {
    /* The problems of each file before its edit, until the edit is done. */
    const baselines = new Map();
    let leftUntil = 0;
    const pathOf = (input) => (input && HOOKED_TOOLS.includes(input.tool_name) && input.tool_input && typeof input.tool_input.file_path === 'string'
      ? input.tool_input.file_path : '');
    const before = async (input, signal) => {
      const file = pathOf(input);
      if (!file || input.hook_event_name !== 'PreToolUse' || now() < leftUntil || !listeners.size) return CONTINUE;
      baselines.delete(file);
      const got = await ask(conv, 'getDiagnostics', { uri: file }, signal, { ms: baselineMs });
      if (!got) { leftUntil = now() + noWindowMs; return CONTINUE; }
      if (typeof got.error === 'string' || (signal && signal.aborted)) return CONTINUE;
      baselines.set(file, filesOf(got.diagnostics));
      while (baselines.size > MAX_BASELINES) baselines.delete(baselines.keys().next().value);
      return CONTINUE;
    };
    const after = async (input, signal, found) => {
      const file = pathOf(input);
      if (!file || input.hook_event_name !== 'PostToolUse' || !baselines.has(file)) return CONTINUE;
      const base = baselines.get(file);
      baselines.delete(file);
      const got = await ask(conv, 'awaitDiagnostics', { uri: file, baseline: base }, signal, { ms: problemsMs });
      if (!got || typeof got.error === 'string' || (signal && signal.aborted)) return CONTINUE;
      const fresh = newDiagnostics(base, got.diagnostics);
      if (!fresh.length) return CONTINUE;
      if (typeof found === 'function') {
        try { found(problemsFound(problemRows(fresh, file))); } catch (e) { log(`an edit's problems could not be shown: ${(e && e.message) || e}`); }
      }
      return { continue: true, hookSpecificOutput: { hookEventName: 'PostToolUse', additionalContext: problemsContext(fresh, file) } };
    };
    return {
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
            if (p.name === 'executeCode') {
              if (typeof args.code !== 'string' || !args.code.trim()) return answerOf(id, { content: [{ type: 'text', text: 'Give the Python code to run as `code`.' }], isError: true });
              const got = await ask(conv, 'executeCode', { code: args.code }, signal, { held: true });
              return answerOf(id, executeResult(got));
            }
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
      /* The hooks for the program's initialize request (`payload`, by hook event) and the answers to its hook_callback
         requests: call(callbackId, input, { signal, found }) resolves to the hook's output. found(ev), when given, hears
         the new problems an edit brought, for the page, as the part of an `other` event (src/engines/contract.js)
         Claude Code's panel draws as its Editor problems line: { kind: 'ideDiagnostics', title, text, detail:
         { problems } }, `problems` problemRows(), `text` problemsText(). */
      hooks: {
        payload: { PreToolUse: [{ matcher: HOOKED, hookCallbackIds: [BEFORE] }], PostToolUse: [{ matcher: HOOKED, hookCallbackIds: [AFTER], contextOnly: true }] },
        owns: (callbackId) => callbackId === BEFORE || callbackId === AFTER,
        async call(callbackId, input, { signal, found } = {}) {
          try {
            if (callbackId === BEFORE) return await before(input, signal);
            if (callbackId === AFTER) return await after(input, signal, found);
          } catch (e) { log(`an edit's problems could not be read: ${(e && e.message) || e}`); }
          return CONTINUE;
        },
      },
    };
  };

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
      if (answer && typeof answer === 'object' && answer.taken === true) { w.take(); return true; }
      w.done(answer && typeof answer === 'object' ? answer : null);
      return true;
    },
    /* The requests waiting for a window, for checks. */
    waiting: () => waiting.size,
    dispose() { for (const w of [...waiting.values()]) w.done(null); listeners.clear(); },
  };
}

module.exports = {
  createEditorTools, diagnosticsResult, executeResult, capContent, newDiagnostics, problemsContext, problemsText, problemsFound, problemsOfContext, TOOLS, SERVER, SEVERITIES,
  NO_ANSWER, NO_EXECUTE, ASK_MS, HOOKED,
};
