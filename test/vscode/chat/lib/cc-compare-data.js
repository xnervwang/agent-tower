// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Made-up transcripts for the comparison of Claude Code's own panel with Agent Tower's Claude Code page
 * (lib/cc-compare.js), written where Claude Code keeps them (projects/<cwd with every character but letters and digits
 * made "-">/<id>.jsonl under the home's .claude), each record as Claude Code 2.1.35x writes it from the panel
 * (entrypoint claude-vscode, and a typed message with origin human, so that both session lists count it as the
 * user's own conversation).
 *
 *   entries(at)   every kind of entry that a transcript can hold and the log draws: messages with an image, a
 *                 file and a selection, a slash command, a reply in markdown, thinking, tool calls that succeed, fail
 *                 or are refused, a subagent, a command in the background, a todo list, an MCP tool, a plan, an
 *                 interruption and an error (no compaction: a page shows a compacted conversation from its last
 *                 compaction on)
 *   tools(at)     for each tool a successful, a failed and a refused call, one tool after another (TOOLS)
 *   long(at, n)   n turns of work, each a message, a reply with a list and code, and three calls with tens of lines of
 *                 output: some thousands of lines in the log
 *   writeRecent(home, cwd, now)  the conversations a new conversation's page lists as its latest (RECENT): each a
 *                 message and an answer in words of its own, all later than every other conversation of the folder both
 *                 by the time its file was last written and by the time of its newest record (Claude Code's panel lists
 *                 by the first, Agent Tower's page by the second); the newest is two seconds before `now` and each next
 *                 one a minute earlier, when the folder leaves room for that
 *
 * write(home, cwd, id, records) puts a transcript in place, dated by its records; copyAs(home, cwd, from, to) makes
 * `to` from conversation `from` (and its folder of subagent transcripts), every id in it changed; towerId(id) is the id
 * of Agent Tower's copy of a conversation, so that the two pages never open the same one; officialSideId(id) the copy
 * Claude Code's side bar opens.
 */
const fs = require('fs');
const path = require('path');

const VERSION = '2.1.351';
const MODEL = 'claude-sonnet-5-5';
/* A 4 by 4 PNG of one blue, for the message with an image. */
const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAQAAAAECAIAAAAmkwkpAAAAEklEQVR4nGNgYPiPhBgYGBgYAAA6CgL+gl4l5wAAAABJRU5ErkJggg==';

const projectDir = (home, cwd) => path.join(home, '.claude', 'projects', String(cwd).replace(/[^a-zA-Z0-9]/g, '-'));

/* The ids of a compared conversation's copies, its last group's first two digits made these: Agent Tower's, and the one
   Claude Code's side bar opens. Once that side bar has shown a conversation, opening the conversation anywhere shows it
   there, so the side bar has a copy of its own. */
const COPIES = Object.freeze({ tower: 'ee', officialSide: 'ed' });
const isCopy = (id) => Object.values(COPIES).includes(String(id).split('-')[4] ? String(id).split('-')[4].slice(0, 2).toLowerCase() : '');
function copyId(id, prefix) {
  const m = /^([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-)([0-9a-f]{2})([0-9a-f]{10})$/i.exec(String(id));
  if (!m || isCopy(id)) throw new Error(`a compared conversation's id must be a UUID whose last group does not start with ${Object.values(COPIES).join(' or ')}: ${id}`);
  return `${m[1]}${prefix}${m[3]}`;
}
const towerId = (id) => copyId(id, COPIES.tower);
const officialSideId = (id) => copyId(id, COPIES.officialSide);

/* Records in order, each chained to the one before, stamped `step` seconds apart from `at`. */
function chain(id, cwd, at, items, step = 7) {
  let parent = null, n = 0, t = at;
  return items.map((it) => {
    t += (it.after || step) * 1000;
    const uuid = `${id.slice(0, 8)}-0000-4000-8000-${String(++n).padStart(12, '0')}`;
    const { after, ...body } = it;
    const rec = { parentUuid: parent, isSidechain: false, userType: 'external', entrypoint: 'claude-vscode', cwd, sessionId: id, version: VERSION, gitBranch: 'main',
      ...body, uuid, timestamp: new Date(t).toISOString() };
    if (rec.type !== 'system' || rec.subtype !== 'compact_boundary') parent = uuid;
    else parent = null;
    return rec;
  });
}

let msgSeq = 0;
const said = (text) => ({ type: 'user', origin: { kind: 'human' }, message: { role: 'user', content: text } });
const saidBlocks = (blocks) => ({ type: 'user', origin: { kind: 'human' }, message: { role: 'user', content: blocks } });
const reply = (blocks, stop = 'end_turn') => ({ type: 'assistant', message: { id: `msg_cc_compare_${++msgSeq}`, model: MODEL, role: 'assistant', type: 'message',
  content: typeof blocks === 'string' ? [{ type: 'text', text: blocks }] : blocks, stop_reason: stop, stop_sequence: null,
  usage: { input_tokens: 1200, output_tokens: 180, cache_read_input_tokens: 24000, cache_creation_input_tokens: 600 } } });
const call = (id, name, input, text = '') => reply([...(text ? [{ type: 'text', text }] : []), { type: 'tool_use', id, name, input }], 'tool_use');
const done = (id, content, extra = {}, isError = false) => ({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: id, content, is_error: isError }] },
  toolUseResult: extra });
const lines = (n, f) => Array.from({ length: n }, (_, i) => f(i + 1)).join('\n');

/* Where to find each kind of entry in entries(): a word the step scrolls to, and a name for its picture. */
const ENTRY_MARKS = Object.freeze([['start', 'Look at the parser in src/parse.js'], ['markdown', 'Why it is slow'], ['image', 'Here is the profile I took'],
  ['selection', 'Fix these three lines'], ['edits', 'I will reuse the lines'], ['write', 'And a note for the docs'], ['bash', 'Run the parser tests'],
  ['bash-failed', 'Lint the sources'], ['bash-refused', 'Push the fix'], ['mention', 'before you change anything else'], ['command', '/review'],
  ['search', 'Looking for the other readers'], ['web', 'Reading the stream docs.'], ['web-search', 'Searching for numbers on readline.'], ['todo', 'Updating the task list.'],
  ['agent', 'Find other slow readers'], ['background', 'Benchmark the parser'], ['mcp', 'Looking up the issue in the tracker.'], ['notebook', 'Plotting the times in the notebook.'],
  ['plan', 'This is what I will do next.'], ['error', 'Internal server error']]);

function entries(id, cwd, at) {
  const f = (name) => path.join(cwd, name);
  const items = [
    said('Look at the parser in src/parse.js and tell me why it is slow on long files.'),
    reply([{ type: 'thinking', thinking: 'The parser reads the whole file and splits it twice; the second split is the slow part. I should read it first.', signature: 'sig' },
      { type: 'text', text: 'I will read the parser first.' }]),
    call('toolu_cc_read_1', 'Read', { file_path: f('src/parse.js') }),
    done('toolu_cc_read_1', lines(12, (i) => `${String(i).padStart(6)}\tconst part${i} = text.split("\\n").map((l) => l.trim());`),
      { type: 'text', file: { filePath: f('src/parse.js'), content: '', numLines: 12, startLine: 1, totalLines: 12 } }),
    reply('## Why it is slow\n\nThe parser splits the text **twice** for every block:\n\n1. once into lines, in `readBlocks()`;\n2. once more into words, for each line.\n\n'
      + '- The first split is fine.\n- The second allocates a new array per line.\n\n| Step | Time on 10 MB | Share |\n|---|---:|---:|\n| read | 40 ms | 8% |\n| split lines | 60 ms | 12% |\n| split words | 390 ms | 78% |\n| rest | 10 ms | 2% |\n\n'
      + '```js\nfunction readBlocks(text) {\n  return text.split("\\n").map((line) => line.split(/\\s+/));\n}\n```\n\nSee [the Node docs](https://nodejs.org/api/string_decoder.html) for a streaming decoder.'),
    saidBlocks([{ type: 'text', text: 'Here is the profile I took. Does it match?' }, { type: 'image', source: { type: 'base64', media_type: 'image/png', data: PNG } }]),
    reply('Yes: the tall bar in your profile is the word split.'),
    said('<ide_opened_file>The user opened the file ' + f('src/parse.js') + ' in the IDE. This may or may not be related to the current task.</ide_opened_file>'
      + '<ide_selection>The user selected the lines 3 to 5 from ' + f('src/parse.js') + ':\nconst part3 = text.split("\\n");\nconst part4 = text.split("\\n");\nconst part5 = text.split("\\n");\n</ide_selection>Fix these three lines.'),
    call('toolu_cc_edit_1', 'Edit', { file_path: f('src/parse.js'), old_string: 'const part3 = text.split("\\n");', new_string: 'const part3 = lines;' }, 'I will reuse the lines that were already split.'),
    done('toolu_cc_edit_1', `The file ${f('src/parse.js')} has been updated.`, { filePath: f('src/parse.js'), oldString: 'const part3 = text.split("\\n");', newString: 'const part3 = lines;',
      structuredPatch: [{ oldStart: 3, oldLines: 1, newStart: 3, newLines: 1, lines: ['-const part3 = text.split("\\n");', '+const part3 = lines;'] }], userModified: false, replaceAll: false }),
    call('toolu_cc_edit_2', 'Edit', { file_path: f('src/parse.js'), old_string: 'const part9 = x;', new_string: 'const part9 = y;' }),
    done('toolu_cc_edit_2', '<tool_use_error>String to replace not found in file.\nString: const part9 = x;</tool_use_error>', 'Error: String to replace not found in file.', true),
    call('toolu_cc_write_1', 'Write', { file_path: f('docs/parser.md'), content: '# Parser\n\nIt splits each file once.\n' }, 'And a note for the docs.'),
    done('toolu_cc_write_1', `File created successfully at: ${f('docs/parser.md')}`, { type: 'create', filePath: f('docs/parser.md'), content: '# Parser\n\nIt splits each file once.\n', structuredPatch: [], originalFile: null }),
    call('toolu_cc_bash_1', 'Bash', { command: 'npm test -- --grep parser', description: 'Run the parser tests' }),
    done('toolu_cc_bash_1', lines(8, (i) => `  ✓ parser case ${i} (${i * 3} ms)`) + '\n\n  8 passing (61 ms)', { stdout: '', stderr: '', interrupted: false, isImage: false }),
    call('toolu_cc_bash_2', 'Bash', { command: 'npm run lint', description: 'Lint the sources' }),
    done('toolu_cc_bash_2', 'src/parse.js\n  14:7  error  \'part9\' is assigned a value but never used  no-unused-vars\n\n✖ 1 problem (1 error, 0 warnings)\nError: Exit code 1', { stdout: '', stderr: '', interrupted: false, isImage: false }, true),
    call('toolu_cc_bash_3', 'Bash', { command: 'git push origin main', description: 'Push the fix' }),
    done('toolu_cc_bash_3', 'The user doesn\'t want to proceed with this tool use. The tool use was rejected (eg. if it was a file edit, the new_string was NOT written to the file). STOP what you are doing and wait for the user to tell you how to proceed.', {}, true),
    { ...said('[Request interrupted by user for tool use]') },
    said('Compare it with @src/read.js and @docs/parser.md before you change anything else.'),
    reply('Both read the whole file at once; src/read.js does it for the config only.'),
    said('<command-message>review</command-message>\n<command-name>/review</command-name>\n<command-args>src/parse.js</command-args>'),
    call('toolu_cc_glob_1', 'Glob', { pattern: 'src/**/*.js' }, 'Looking for the other readers.'),
    done('toolu_cc_glob_1', [f('src/parse.js'), f('src/read.js'), f('src/index.js')].join('\n'), { filenames: [f('src/parse.js'), f('src/read.js'), f('src/index.js')], numFiles: 3, durationMs: 4, truncated: false }),
    call('toolu_cc_grep_1', 'Grep', { pattern: 'split\\(', path: f('src'), output_mode: 'content', '-n': true }),
    done('toolu_cc_grep_1', `${f('src/read.js')}:7:  const rows = text.split("\\n");\n${f('src/index.js')}:21:  return name.split("/");`, { mode: 'content', numFiles: 2, filenames: [], content: '', numLines: 2 }),
    call('toolu_cc_fetch_1', 'WebFetch', { url: 'https://nodejs.org/api/stream.html', prompt: 'How do I read a file line by line?' }, 'Reading the stream docs.'),
    done('toolu_cc_fetch_1', 'Use readline.createInterface over a read stream.', { bytes: 120000, code: 200, codeText: 'OK', result: 'Use readline.createInterface over a read stream.', durationMs: 410, url: 'https://nodejs.org/api/stream.html' }),
    call('toolu_cc_search_1', 'WebSearch', { query: 'node readline performance large file' }, 'Searching for numbers on readline.'),
    done('toolu_cc_search_1', 'Web search results for query: "node readline performance large file"\n\nLinks: [{"title":"Reading large files in Node","url":"https://example.com/large-files"}]', { query: 'node readline performance large file', results: [], durationSeconds: 1.2 }),
    call('toolu_cc_todo_1', 'TodoWrite', { todos: [{ content: 'Split each file once', status: 'completed', activeForm: 'Splitting each file once' },
      { content: 'Stream files over 5 MB', status: 'in_progress', activeForm: 'Streaming files over 5 MB' }, { content: 'Update the docs', status: 'pending', activeForm: 'Updating the docs' }] }, 'Updating the task list.'),
    done('toolu_cc_todo_1', 'Todos have been modified successfully.', { oldTodos: [], newTodos: [] }),
    call('toolu_cc_agent_1', 'Agent', { description: 'Find other slow readers', prompt: 'Look through src/ for other places that split a whole file at once.', subagent_type: 'Explore' }),
    done('toolu_cc_agent_1', [{ type: 'text', text: 'Only src/read.js splits a whole file, at line 7.' }], { status: 'completed', prompt: 'Look through src/ for other places that split a whole file at once.',
      content: [{ type: 'text', text: 'Only src/read.js splits a whole file, at line 7.' }], totalDurationMs: 8200, totalTokens: 9100, totalToolUseCount: 3 }),
    call('toolu_cc_bg_1', 'Bash', { command: 'npm run bench -- --files 200', description: 'Benchmark the parser', run_in_background: true }),
    done('toolu_cc_bg_1', 'Command running in background with ID: bash_1. Output is being written to: /tmp/claude/bench.output', { stdout: '', stderr: '', interrupted: false, isImage: false, backgroundTaskId: 'bash_1' }),
    call('toolu_cc_mcp_1', 'mcp__tracker__get_issue', { id: 'PARSE-14' }, 'Looking up the issue in the tracker.'),
    done('toolu_cc_mcp_1', [{ type: 'text', text: '{"id":"PARSE-14","title":"Parser slow on long files","state":"open"}' }], {}),
    call('toolu_cc_nb_1', 'NotebookEdit', { notebook_path: f('bench/parse.ipynb'), cell_id: 'cell-2', new_source: 'plot(times)', edit_mode: 'replace' }, 'Plotting the times in the notebook.'),
    done('toolu_cc_nb_1', 'Updated cell cell-2 with plot(times)', {}),
    call('toolu_cc_plan_1', 'ExitPlanMode', { plan: '## Plan\n\n1. Split each file once.\n2. Stream files over 5 MB.\n3. Update the docs.' }, 'This is what I will do next.'),
    done('toolu_cc_plan_1', 'User has approved your plan. You can now start coding.', { plan: '', isAgent: false }),
    reply('The parser now splits each file once; files over 5 MB stream next.'),
    said('Now make it stream files over 5 MB.'),
    reply('API Error: 500 {"type":"error","error":{"type":"api_error","message":"Internal server error"}}'),
  ];
  return chain(id, cwd, at, items);
}

/* Each tool as tools() calls it: its input, its result on success and its result on failure. */
const REFUSED = 'The user doesn\'t want to proceed with this tool use. The tool use was rejected (eg. if it was a file edit, the new_string was NOT written to the file). STOP what you are doing and wait for the user to tell you how to proceed.';
function toolsOf(cwd) {
  const f = (name) => path.join(cwd, name);
  return [
    ['Read', { file_path: f('src/read.js') }, '     1\tconst rows = text.split("\\n");\n', 'File does not exist. Note: your current working directory is ' + cwd + '.'],
    ['Write', { file_path: f('docs/streaming.md'), content: '# Streaming\n\nFiles over 5 MB are read a line at a time.\n' }, `File created successfully at: ${f('docs/streaming.md')}`,
      '<tool_use_error>File has not been read yet. Read it first before writing to it.</tool_use_error>'],
    ['Edit', { file_path: f('src/read.js'), old_string: 'text.split("\\n")', new_string: 'lines(text)' }, `The file ${f('src/read.js')} has been updated.`,
      '<tool_use_error>String to replace not found in file.\nString: text.split("\\n")</tool_use_error>'],
    ['Glob', { pattern: 'test/**/*.spec.js' }, [f('test/parse.spec.js'), f('test/read.spec.js')].join('\n'), 'Error: Path does not exist: ' + f('tests')],
    ['Grep', { pattern: 'readFileSync', path: f('src'), output_mode: 'files_with_matches' }, `Found 2 files\n${f('src/read.js')}\n${f('src/index.js')}`, 'Error: regex parse error: unclosed group'],
    ['WebFetch', { url: 'https://nodejs.org/api/readline.html', prompt: 'What does createInterface take?' }, 'It takes an input stream and options such as crlfDelay.', 'Request failed with status code 404'],
    ['WebSearch', { query: 'node stream large file line by line' }, 'Web search results for query: "node stream large file line by line"\n\nLinks: [{"title":"Reading files line by line","url":"https://example.com/lines"}]', 'Web search failed: the search service did not answer'],
    ['Agent', { description: 'Check the other readers', prompt: 'Find each place that reads a whole file at once.', subagent_type: 'general-purpose' }, 'Only src/read.js reads a whole file at once.', 'Agent stopped: the subagent ran out of turns'],
    ['TodoWrite', { todos: [{ content: 'Stream large files', status: 'in_progress', activeForm: 'Streaming large files' }, { content: 'Update the docs', status: 'pending', activeForm: 'Updating the docs' }] },
      'Todos have been modified successfully.', 'InputValidationError: todos[0].status must be one of pending, in_progress, completed'],
    ['mcp__tracker__get_issue', { id: 'PARSE-15' }, '{"id":"PARSE-15","title":"Stream files over 5 MB","state":"open"}', 'MCP error -32603: issue PARSE-15 is not visible to this token'],
    ['NotebookEdit', { notebook_path: f('bench/read.ipynb'), cell_id: 'cell-1', new_source: 'plot(sizes)', edit_mode: 'replace' }, 'Updated cell cell-1 with plot(sizes)', 'Notebook file does not exist.'],
    ['Skill', { skill: 'changelog' }, 'Launching skill: changelog', 'Unknown skill: changelog'],
  ];
}

/* What the model says before each tool's calls in tools(), in plain words: a page may break a tool's name into parts
   (an identifier split where it may wrap, the underscores of an MCP tool's name read as markdown). */
const TOOL_WORDS = Object.freeze({ Read: 'Reading', Write: 'Writing', Edit: 'Editing', Glob: 'Globbing', Grep: 'Searching', WebFetch: 'Web fetch',
  WebSearch: 'Web search', Agent: 'Subagent', TodoWrite: 'Todo list', mcp__tracker__get_issue: 'Tracker tool', NotebookEdit: 'Notebook edit', Skill: 'Skill' });

/* Each tool of toolsOf() called three times in folder `cwd`: ending well, failing and refused. */
function tools(id, cwd, at) {
  const items = [said('Try each tool once on the streaming change, and show me what each gives.')];
  let n = 0;
  for (const [name, input, ok, failed] of toolsOf(cwd)) {
    const tid = () => `toolu_cc_tools_${++n}`;
    const a = tid(), b = tid(), c = tid();
    const w = TOOL_WORDS[name];
    items.push(call(a, name, input, `${w}: ending well.`), done(a, ok, {}));
    items.push(call(b, name, input, `${w}: failing.`), done(b, failed, `Error: ${failed}`, true));
    items.push(call(c, name, input, `${w}: refused.`), done(c, REFUSED, {}, true));
  }
  items.push(reply('That was every tool: each ended well once, failed once and was refused once.'));
  return chain(id, cwd, at, items, 4);
}

/* `n` turns of work in folder `cwd`: thousands of lines in the log. */
function long(id, cwd, at, n = 120) {
  const items = [];
  for (let i = 1; i <= n; i++) {
    const file = path.join(cwd, 'src', `module${i}.js`);
    items.push(said(`Step ${i}: tidy module${i}.js and run its tests.`));
    items.push(call(`toolu_long_${i}_r`, 'Read', { file_path: file }, `Reading module${i}.js.`));
    items.push(done(`toolu_long_${i}_r`, lines(30, (k) => `${String(k).padStart(6)}\texport function f${i}_${k}(x) { return x + ${k}; }`),
      { type: 'text', file: { filePath: file, content: '', numLines: 30, startLine: 1, totalLines: 30 } }));
    items.push(call(`toolu_long_${i}_e`, 'Edit', { file_path: file, old_string: `return x + 1;`, new_string: `return x + 1; // checked` }));
    items.push(done(`toolu_long_${i}_e`, `The file ${file} has been updated.`, { filePath: file, oldString: 'return x + 1;', newString: 'return x + 1; // checked',
      structuredPatch: [{ oldStart: 1, oldLines: 1, newStart: 1, newLines: 1, lines: ['-export function f1(x) { return x + 1; }', '+export function f1(x) { return x + 1; } // checked'] }], userModified: false, replaceAll: false }));
    items.push(call(`toolu_long_${i}_b`, 'Bash', { command: `npm test -- module${i}`, description: `Test module${i}` }));
    items.push(done(`toolu_long_${i}_b`, lines(20, (k) => `  ✓ module${i} case ${k}`) + `\n\n  20 passing`, { stdout: '', stderr: '', interrupted: false, isImage: false }));
    items.push(reply(`Step ${i} done:\n\n- read the module\n- marked the first function checked\n- 20 tests pass\n\n\`\`\`js\nexport function f${i}_1(x) { return x + 1; } // checked\n\`\`\``));
  }
  return chain(id, cwd, at, items, 3);
}

/* The conversations a new conversation's page lists, newest first, each with an id and the words of its message; as
   many as each page lists. */
const RECENT = Object.freeze([
  ['6c1e0a2b-3d4f-4a5b-8c6d-7e8f90a1b3c1', 'Rename the config loader to settings'],
  ['6c1e0a2b-3d4f-4a5b-8c6d-7e8f90a1b3c2', 'Add a retry to the uploader'],
  ['6c1e0a2b-3d4f-4a5b-8c6d-7e8f90a1b3c3', 'Explain the cache keys in the build'],
].map(([id, words]) => Object.freeze({ id, words })));
/* How far apart RECENT's conversations are written, at most and at least, in milliseconds. */
const RECENT_APART = 60000;
const RECENT_LEAST = 5000;

/* The time of the newest record of transcript `file` (read from its end), or 0. */
function newestRecordAt(file) {
  let fd = null;
  try {
    fd = fs.openSync(file, 'r');
    const size = fs.fstatSync(fd).size;
    const len = Math.min(size, 65536);
    const buf = Buffer.alloc(len);
    fs.readSync(fd, buf, 0, len, size - len);
    const lines = buf.toString('utf8').split('\n').filter(Boolean).reverse();
    for (const l of lines) {
      try { const t = Date.parse(JSON.parse(l).timestamp); if (Number.isFinite(t)) return t; } catch (_) { /* a line cut at the start of the read */ }
    }
    return 0;
  } catch (_) { return 0; } finally { if (fd !== null) fs.closeSync(fd); }
}

/* The ids of the conversations of folder `cwd` under `home`, other than RECENT, that are later than the oldest of
   RECENT as `recent` (writeRecent's answer) wrote it, by either of their times (those of the last hour read): ones a
   step earlier in the run made after RECENT was written. */
function newerThanRecent(home, cwd, recent, now = Date.now()) {
  if (!recent || !Array.isArray(recent.at) || !recent.at.length) return [];
  const ids = RECENT.map((r) => r.id);
  const oldest = recent.at[recent.at.length - 1];
  const dir = projectDir(home, cwd);
  if (!fs.existsSync(dir)) return [];
  const out = [];
  for (const n of fs.readdirSync(dir)) {
    if (!n.endsWith('.jsonl') || ids.includes(n.slice(0, -6))) continue;
    const file = path.join(dir, n);
    let st = null;
    try { st = fs.statSync(file); } catch (_) { continue; }
    if (!st.isFile()) continue;
    const at = st.mtimeMs > now - 3600000 ? Math.max(st.mtimeMs, newestRecordAt(file)) : st.mtimeMs;
    if (at >= oldest) out.push(n.slice(0, -6));
  }
  return out;
}

/* Writes RECENT in folder `cwd` under `home`, newest first, later than every other conversation of the folder by both
   of its times (those of the last hour read), the newest two seconds before `now` and the others RECENT_APART apart, or
   closer together when the latest other conversation leaves less room before the newest (never less than RECENT_LEAST
   apart), and later than `after` too, a time by which conversations the folder has no transcript of may have been
   active. Resolves to { ids, at, apart, latest, later }: their ids and times, how far apart they are, the latest time
   of any other conversation, and the ids of any other conversations later than the oldest of them, which there are only
   when the folder leaves no room. */
function writeRecent(home, cwd, now = Date.now(), after = 0) {
  const ids = RECENT.map((r) => r.id);
  const dir = projectDir(home, cwd);
  const others = [];
  if (fs.existsSync(dir)) {
    for (const n of fs.readdirSync(dir)) {
      if (!n.endsWith('.jsonl') || ids.includes(n.slice(0, -6))) continue;
      const file = path.join(dir, n);
      const st = fs.statSync(file);
      if (!st.isFile()) continue;
      const at = st.mtimeMs > now - 3600000 ? Math.max(st.mtimeMs, newestRecordAt(file)) : st.mtimeMs;
      others.push({ id: n.slice(0, -6), at });
    }
  }
  const latest = others.reduce((m, x) => Math.max(m, x.at), Number(after) || 0);
  const newest = now - 2000;
  const room = newest - latest - 2000;
  const apart = Math.max(RECENT_LEAST, Math.min(RECENT_APART, Math.floor(room / Math.max(1, RECENT.length - 1))));
  const at = RECENT.map((_, i) => newest - i * apart);
  RECENT.forEach(({ id, words }, i) => {
    write(home, cwd, id, chain(id, cwd, at[i] - 2000, [said(words), reply('Done: see the change in the diff.')], 1));
  });
  return { ids, at, apart, latest, later: others.filter((x) => x.at >= at[at.length - 1]).map((x) => x.id) };
}

/* Writes conversation `id` of folder `cwd` under `home`, its file dated by its last record; returns its path. */
function write(home, cwd, id, records) {
  const dir = projectDir(home, cwd);
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `${id}.jsonl`);
  fs.writeFileSync(file, records.map((r) => JSON.stringify(r)).join('\n') + '\n');
  const last = records.length ? new Date(records[records.length - 1].timestamp || Date.now()) : new Date();
  fs.utimesSync(file, last, last);
  return file;
}

/* Copies conversation `from` of folder `cwd` under `home` as `to`: its transcript and its folder of subagent
   transcripts, every `from` in them made `to`, modification times kept. Returns the copy's path, '' when `from` has no
   transcript there. */
function copyAs(home, cwd, from, to) {
  const dir = projectDir(home, cwd);
  const src = path.join(dir, `${from}.jsonl`);
  if (!fs.existsSync(src)) return '';
  const swap = (file, dest) => {
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.writeFileSync(dest, fs.readFileSync(file, 'utf8').split(from).join(to));
    const st = fs.statSync(file);
    fs.utimesSync(dest, st.atime, st.mtime);
  };
  swap(src, path.join(dir, `${to}.jsonl`));
  const sub = path.join(dir, from);
  if (fs.existsSync(sub)) {
    const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]));
    for (const file of walk(sub)) swap(file, path.join(dir, to, path.relative(sub, file)));
  }
  return path.join(dir, `${to}.jsonl`);
}

/* The text of the first, the middle and the last message the user typed in transcript `file`, its line count and its
   byte size. */
function shapeOf(file) {
  const text = fs.readFileSync(file, 'utf8');
  const recs = text.split('\n').filter(Boolean).map((l) => { try { return JSON.parse(l); } catch (_) { return null; } }).filter(Boolean);
  const typed = recs.filter((r) => r.type === 'user' && r.message && !r.isCompactSummary && (typeof r.message.content === 'string'
    ? !/^<|^\[Request interrupted/.test(r.message.content) : r.message.content.some((b) => b && b.type === 'text')));
  const words = (r) => {
    if (!r) return '';
    const c = r.message.content;
    const s = typeof c === 'string' ? c : c.filter((b) => b && b.type === 'text').map((b) => b.text).join(' ');
    return s.replace(/<[^>]+>[^<]*<\/[^>]+>/g, '').trim().split('\n')[0].slice(0, 40);
  };
  return { first: words(typed[0]), middle: words(typed[Math.floor(typed.length / 2)]), last: words(typed[typed.length - 1]), lines: recs.length, bytes: Buffer.byteLength(text) };
}

module.exports = { entries, ENTRY_MARKS, tools, toolsOf, TOOL_WORDS, long, write, copyAs, towerId, officialSideId, isCopy, shapeOf, projectDir, VERSION, RECENT, RECENT_APART, writeRecent, newerThanRecent };
