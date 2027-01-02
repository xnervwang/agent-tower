// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * On a Claude Code page, the rows of these calls are headed as in Claude Code's panel (media/claude-call-head.js):
 *
 *   - a Bash or PowerShell command with no description in the main conversation: the panel's words for what it does,
 *     or the tool's name alone, never the command (chat.js rowPlainHead);
 *   - a call of a tool Claude Code does not have: its name and its subject, the first of the panel's fields that is one
 *     short line, or its name alone, and the rest of its input listed in its box;
 *   - the steps a subagent shows under its Agent call's row: each gets the head the agent map's details give that call
 *     (claude-agent-steps.js with `head`);
 *   - the line of a running subagent's details: "Now" and the head of the call still waiting for its result. Failing
 *     that, "Last" and the head of its last call, if that call is not a command without a description. Failing that,
 *     the latest step in the program's progress report, or nothing. While one of the subagent's own requests waits,
 *     the line says it is waiting for the user's permission (chat.js subActivity).
 *
 * And the words the user gives with a refusal, which the page reads back from the call's result in either of the
 * program's forms: one space after the colon, as Agent Tower sent them before, or two, as the panel sends them.
 * The page's own code is cut from chat.js and run alone; the calls are made up.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vmod = require('vm');
const H = require('../../media/claude-call-head.js');
const TN = require('../../media/claude-tool-names.js');
const O = require('../../media/agent-own.js');
const NB = require('../../media/claude-notebook-row.js');
const RL = require('../../media/claude-read-lines.js');
const AS = require('../../media/claude-agent-steps.js');
const EW = require('../../media/claude-ended-words.js');
const SP = require('../../media/claude-subagent-progress.js');
const P = require('../../media/chat.js');
const chatText = require('./page-text');

const MEDIA = path.join(__dirname, '..', '..', 'media');
const PAGE = chatText.script();
const STEPS_CSS = fs.readFileSync(path.join(MEDIA, 'claude-agent-steps.css'), 'utf8');
const MAP_CSS = fs.readFileSync(path.join(MEDIA, 'claude-map-look.css'), 'utf8');
const CWD = '/w/proj';
const inFolder = (p) => String(p).replace(new RegExp(`(^|[\\s'"(=])${CWD.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}[\\\\/]`, 'g'), '$1');
/* What chat.js gives the module (callHeadOf), with the page's own helpers. */
const D = {
  name: (tool, step) => TN.stepName(tool, null, step),
  relative: inFolder,
  cwd: (p) => inFolder(`${String(p).replace(/[\\/]+$/, '')}/`) === '',
  parts: (p) => P.pathParts(p),
  mcpHead: (n, input) => O.mcpHead(n, input),
  notebookHead: (input) => NB.head(input),
  readWords: (item) => RL.headWords(item),
  known: (tool) => TN.TOOLS.includes(tool) || TN.toolName(tool) !== tool || TN.OWN_ROWS.has(tool) || Object.prototype.hasOwnProperty.call(TN.CALLED, tool),
};

/* chat.js from the first `from` up to the `to` after it. */
function cut(from, to) {
  const a = PAGE.indexOf(from);
  const b = a >= 0 ? PAGE.indexOf(to, a) : -1;
  assert.ok(a >= 0 && b > a, `chat.js has the part from ${JSON.stringify(from)}`);
  return PAGE.slice(a, b);
}

/* Just enough of a document for the page's el() and for claude-agent-steps.js paint(): elements with classes, a
   dataset, a title, children in order (a string for a run of text) and a frame. */
function fakeDoc() {
  const frames = [];
  const doc = { defaultView: { requestAnimationFrame: (fn) => { frames.push(fn); return frames.length; } }, frames };
  doc.createElement = (tag) => {
    const node = {
      tagName: tag.toUpperCase(), ownerDocument: doc, kids: [], parentNode: null, hidden: false, open: false, dataset: {}, title: '', href: '', _text: '',
      classes: new Set(), isConnected: true, offsetParent: {}, offsetTop: 0, offsetHeight: 0, style: { setProperty() {} },
      get className() { return [...this.classes].join(' '); },
      set className(v) { this.classes = new Set(String(v).split(/\s+/).filter(Boolean)); },
      get classList() {
        const n = this;
        return { add: (c) => n.classes.add(c), contains: (c) => n.classes.has(c),
          toggle: (c, on) => { const v = on === undefined ? !n.classes.has(c) : !!on; if (v) n.classes.add(c); else n.classes.delete(c); return v; } };
      },
      get children() { return this.kids.filter((k) => typeof k !== 'string'); },
      get lastElementChild() { const c = this.children; return c[c.length - 1] || null; },
      get textContent() { return this.kids.length ? this.kids.map((c) => (typeof c === 'string' ? c : c.textContent)).join('') : this._text; },
      set textContent(v) { this.kids = []; this._text = String(v); },
      append(...more) {
        for (const k of more) {
          if (typeof k === 'string') { this.kids.push(k); continue; }
          if (k.parentNode) k.parentNode.kids.splice(k.parentNode.kids.indexOf(k), 1);
          k.parentNode = this;
          this.kids.push(k);
        }
      },
      replaceChildren(...more) { this.kids.forEach((k) => { if (typeof k !== 'string') k.parentNode = null; }); this.kids = []; this.append(...more); },
      querySelector(sel) {
        const cls = sel.replace(/^\./, '');
        for (const k of this.children) { if (k.classes.has(cls)) return k; const d = k.querySelector(sel); if (d) return d; }
        return null;
      },
    };
    return node;
  };
  return doc;
}
const elOf = (doc) => (tag, cls, text) => { const n = doc.createElement(tag); if (cls) n.className = cls; if (text !== undefined) n.textContent = text; return n; };

/* chat.js rowPlainHead, run on a Claude Code page (`claude`) or another. */
function plainHeadOf(claude = true) {
  const ctx = { CALLHEAD: claude ? H : null, callHeadOf: claude ? D : null, P };
  vmod.runInNewContext(`${cut("  /* On a Claude Code page, a row the panel heads by its call's input alone", '  /* The words of the call that started background task')}\nthis.rowPlainHead = rowPlainHead;`, ctx);
  /* As plain objects of this realm, which the assertions compare. */
  return (item) => { const h = ctx.rowPlainHead(item); return h ? JSON.parse(JSON.stringify(h)) : h; };
}
const call = (name, input) => ({ kind: 'tool', name, input: typeof input === 'string' ? input : JSON.stringify(input), summary: 'the summary' });

test('a command with no description has the panel\'s words for what it does after Bash, or none, never the command', () => {
  const plainHead = plainHeadOf();
  const CASES = [
    [call('Bash', { command: 'ls -la src' }), 'List src'],
    [call('Bash', { command: 'cat a.txt' }), 'Read a.txt'],
    [call('Bash', { command: 'grep -rn foo src' }), 'Search for foo in src'],
    [call('Bash', { command: 'npm test && git status' }), 'Run tests and check for changes'],
    [call('Bash', { command: 'git diff && git log --oneline && ls' }), 'Read the diff, read the commit history, and 1 more'],
    [call('Bash', { command: 'cd src && pwd' }), ''],
    [call('Bash', { command: 'rm -rf build' }), ''],
    [call('Bash', { command: 'cat .env' }), ''],
    [call('Bash', { command: 'ls src', description: '   ' }), 'List src'],
    [call('PowerShell', { command: 'Get-ChildItem src' }), 'List src'],
    [call('PowerShell', { command: 'Remove-Item build' }), ''],
    [call('Bash', '{"command":"ls -la sr'), ''],
    [call('Bash', ''), ''],
  ];
  for (const [item, words] of CASES) {
    const h = plainHead(item);
    assert.ok(h, `${item.input} is headed by the panel's words`);
    assert.equal(h.words, words, item.input);
    assert.equal(h.unknown, false);
  }
  assert.equal(plainHead(call('Bash', { command: 'ls src', description: 'List the sources' })), null, 'a command with a description keeps it');
  assert.equal(plainHead(call('Bash', '{"command":"ls -la sr", "description":"List the sour')), null, 'and so does a command cut short whose input already has a description');
  assert.equal(plainHeadOf(false)(call('Bash', { command: 'ls -la src' })), null, 'on another agent\'s page the row keeps its own words');
  assert.match(PAGE, /const plain = !asking \? rowPlainHead\(item\) : null;\n(?:.*\n){0,2}\s*const said = inFolder\(P\.superviseWords\(item\.name, \(plain \? plain\.words : named \? named\.summary : item\.summary\) \|\| '', titleBy\)\);/,
    'the row writes those words after its name');
});

test('a tool Claude Code does not have is named with its subject, or alone, and its other fields go in its box', () => {
  const plainHead = plainHeadOf();
  assert.deepEqual(plainHead(call('LS', { path: `${CWD}/src` })), { words: '', fields: { path: `${CWD}/src` }, unknown: true }, 'LS: the name alone, its path listed below');
  assert.deepEqual(plainHead(call('FetchRows', { description: 'Fetch the rows', table: 'items', limit: 3 })),
    { words: 'Fetch the rows', fields: { table: 'items', limit: 3 }, unknown: true }, 'the description is the subject');
  assert.equal(plainHead(call('PushNotification', { message: 'Build done' })), null, 'a tool that Claude Code has keeps its own row');
  assert.deepEqual(plainHead(call('Notify', { subject: 'Build done', summary: 'All green' })), { words: 'Build done', fields: { summary: 'All green' }, unknown: true },
    'a call named Notify, the panel\'s label for PushNotification, is still a tool Claude Code does not have (its row is "[Notify]", TN.rowName)');
  assert.deepEqual(plainHead(call('Ping', { message: 'hello' })), { words: 'hello', fields: null, unknown: true }, 'nothing left for its box');
  assert.equal(plainHead(call('Ping', { reason: 'a\nb', name: 'second' })).words, 'second', 'a field of more than one line is passed over');
  assert.equal(plainHead(call('Ping', { subject: 'x'.repeat(81) })).words, '', 'and so is one longer than the panel shows');
  assert.equal(plainHead(call('Ping', { subject: 'x'.repeat(80) })).words, 'x'.repeat(80));
  assert.equal(plainHead(call('Ping', { subject: '   ', prompt: 'say hi' })).words, 'say hi', 'and a blank one');
  for (const known of ['Grep', 'Read', 'TodoWrite', 'Agent', 'Task', 'AskUserQuestion', 'mcp__importer__import_details']) {
    assert.equal(plainHead(call(known, { pattern: 'x', description: 'y' })), null, `${known} keeps its row`);
  }
  assert.equal(H.head({ kind: 'tool', name: 'FetchRows', summary: 'items', head: { description: 'Fetch the rows', table: 'items' } }, D).words, 'Fetch the rows',
    'the agent map\'s details name a subagent\'s call of such a tool the same way');
  assert.equal(H.head({ kind: 'tool', name: 'LS', summary: `${CWD}/src`, head: { path: `${CWD}/src` } }, D).words, '');
  assert.match(PAGE, /if \(plain && plain\.unknown && !plain\.fields\) entry\.inBox\.hidden = true;/, 'its box is hidden with no field left');
  assert.match(PAGE, /if \(plain && plain\.unknown && item\.state !== 'running' && !entry\.shownOnce && prompt == null\) \{ entry\.shownOnce = true; setOpen\(entry, true\); \}/,
    'the row opens once the call ended, its fields and result under it, as the panel draws it');
  assert.match(PAGE, /if \(HD && plain && plain\.unknown && plain\.fields && prompt == null\) \{\n.*\n\s*HD\.fields\(entry\.inPre, JSON\.stringify\(plain\.fields\), document,/,
    'and lists the fields left, as an MCP call\'s are listed');
});

test('a subagent\'s steps under its Agent call\'s row are headed as the agent map\'s details head its calls', () => {
  const doc = fakeDoc();
  const row = doc.createElement('div');
  row.className = 'tool tl';
  const entry = { el: row };
  const step = (id, name, head, more = {}) => ({ kind: 'tool', id, name, summary: 'raw words', state: 'done', result: '', head, ...more });
  const steps = [
    step('s1', 'Read', { file_path: `${CWD}/src/lib/deep/c.js`, offset: 10, limit: 5 }, { path: `${CWD}/src/lib/deep/c.js` }),
    step('s2', 'Edit', { file_path: `${CWD}/src/a.js`, old_string: 'a', new_string: 'b' }),
    step('s3', 'Bash', { command: 'ls -la src' }),
    step('s4', 'Bash', { command: 'rm -rf build' }),
    step('s5', 'mcp__importer__import_details', { source: 'items.csv' }),
    step('s6', 'LS', { path: `${CWD}/src` }),
    step('s7', 'Grep', { pattern: 'TODO', path: `${CWD}/src` }),
    step('s8', 'WebFetch', { url: 'https://example.com/docs', prompt: 'Sum it up.' }, { state: 'running' }),
  ];
  const item = { kind: 'tool', name: 'Agent', child: { childId: 'c1', title: 'Look around', status: 'running', entries: steps, dropped: 0 } };
  assert.equal(AS.paint(entry, item, { doc, name: (tool) => TN.stepName(tool, O.mcpHead), head: (s) => H.head(s, D) }), true);
  const box = row.lastElementChild;
  const heads = box.children.map((r) => r.children[0]);
  assert.deepEqual(heads.map((h) => h.textContent), ['Readc.js (lines 10-14)src/lib/deep', 'Edita.jssrc', 'BashList src', 'Bash', 'Importer MCPimport details', 'LS',
    'Grep"TODO" (in\u00a0src)', 'Web fetchhttps://example.com/docs'], 'each step has the head the panel gives the call\'s row, with no raw words');
  const file = heads[0].children[1];
  assert.ok(file.classes.has('file-link') && file.classes.has('step-file'), 'a file\'s name is a link the log opens');
  assert.equal(file.dataset.path, `${CWD}/src/lib/deep/c.js`, 'to the whole path');
  assert.deepEqual(heads[0].children.map((c) => c.className), ['step-name', 'step-words step-file file-link', 'step-after', 'step-dir']);
  assert.deepEqual(heads[3].children.map((c) => c.className), ['step-name'], 'a command the panel has no description for is headed by its name alone');
  assert.deepEqual(heads[4].children.map((c) => c.className), ['step-name step-mcp', 'step-words'], 'an MCP call\'s server and words have the panel\'s dot between them');
  assert.match(STEPS_CSS, /\.agent-steps \.step-name\.step-mcp::after \{\s*content: '\\00a0\\00b7' \/ ':';/, 'drawn after the server\'s name, read as a colon');
  assert.match(PAGE, /head: CALLHEAD \? \(step\) => CALLHEAD\.head\(step, callHeadOf\) : null,/, 'the page heads the steps with the function the details use');
  assert.match(STEPS_CSS, /\.agent-steps \.step-file \{[^}]*color: var\(--cm-link, var\(--vscode-textLink-foreground\)\)/, 'the file\'s name in the colour of links');
  assert.match(STEPS_CSS, /\.agent-steps :is\(\.step-after, \.step-dir\) \{[^}]*color: var\(--cc-quiet, var\(--muted\)\)/, 'what follows it and its folder in the quiet ink');
  const plainDoc = fakeDoc();
  const plainRow = plainDoc.createElement('div');
  AS.paint({ el: plainRow }, item, { doc: plainDoc, name: (tool) => TN.stepName(tool, O.mcpHead) });
  assert.equal(plainRow.lastElementChild.children[2].children[0].textContent, 'Bashraw words', 'without heads the steps keep their own words');
});

/* chat.js callHeadInto and subActivity, on a Claude Code page (`claude`) or another, with the requests in `asks`. */
function activityOf(claude, asks = []) {
  const doc = fakeDoc();
  const nodes = new Map(asks.map((it, i) => [`n${i}`, { item: it }]));
  const ctx = { CALLHEAD: claude ? H : null, callHeadOf: claude ? D : null, SPROG: claude ? SP : null, TN, nodes, el: elOf(doc), stepShown: (step, text) => text };
  vmod.runInNewContext(`${cut('  /* Writes call head `h` (CALLHEAD.head) into `words`', "  /* The kinds of subagent the Claude Code panel's details leave unnamed.")}\nthis.subActivity = subActivity;`, ctx);
  return (e, child) => {
    const line = ctx.subActivity(e, child);
    return line ? { cls: line.className, text: line.textContent.replace(/\u00a0/g, ' '), line } : null;
  };
}

test('a running subagent\'s details show Now and its running call, or else Last and its last call, as the panel\'s do', () => {
  const at = activityOf(true);
  const sub = { id: 'c1', ended: false };
  const tool = (name, head, state = 'done') => ({ kind: 'tool', id: name, name, summary: 'raw', state, result: '', head });
  const read = tool('Read', { file_path: `${CWD}/src/a.js` });
  const child = (entries, last = 'raw last') => ({ childId: 'c1', entries, last });
  assert.deepEqual(at(sub, child([read, tool('Bash', { command: 'npm test', description: 'Run the tests' }, 'running')])).text, 'NowBash Run the tests', 'Now: the call with no result yet');
  assert.deepEqual(at(sub, child([tool('Grep', { pattern: 'x' }, 'running'), read])).text, 'NowGrep "x"', 'the last of the calls that have no result yet');
  const last = at(sub, child([{ kind: 'text', text: 'Reading.' }, read]));
  assert.equal(last.text, 'LastRead a.js', 'Last: its last call once none runs, the file by its name only, since the panel\'s rows draw the folder apart from the head');
  assert.equal(at(sub, child([tool('Read', { file_path: `${CWD}/src/lib/c.js`, offset: 10, limit: 5 })])).text, 'LastRead c.js (lines 10-14)', 'and with the lines read');
  assert.ok(last.cls.includes('map-sub-call'));
  const link = last.line.querySelector('.map-tool-file');
  assert.ok(link && link.dataset.path === `${CWD}/src/a.js`, 'its file linked, as in its list of calls');
  assert.equal(at(sub, child([read, tool('Bash', { command: 'ls -la src' })])), null, 'no Last for a command it gave no description of');
  assert.equal(at(sub, child([read, tool('Bash', { command: 'ls -la src', description: '' })])), null);
  assert.equal(at(sub, child([read, tool('Bash', { command: 'ls -la src' }, 'running')])).text, 'NowBash List src', 'but Now for one that runs');
  const mcp = at(sub, child([tool('mcp__importer__import_details', { source: 'items.csv' }, 'running')]));
  assert.equal(mcp.text, 'NowImporter MCP import details');
  assert.ok(mcp.line.querySelector('.map-tool-mcp'), 'an MCP call with the panel\'s dot after its server\'s name');
  assert.match(MAP_CSS, /:is\(\.map-calls, \.map-sub-call\) \.map-tool-name\.map-tool-mcp::after \{\s*content: '\\00a0\\00b7' \/ ':';/, 'in the line and in the list of calls');
  assert.equal(at(sub, child([{ kind: 'text', text: 'Looking.' }], 'Looking around first.')), null, 'before any call, nothing: the panel says its latest step from the program\'s progress, and there is none yet');
  assert.equal(at({ ...sub, progress: { step: 'Reading src/a.js', tool: 'Read', toolUses: 1 } }, child([{ kind: 'text', text: 'Looking.' }])).text, 'Reading src/a.js',
    'when the progress report gives a step, that step on its own, without a label');
  assert.equal(at(sub, child([], '')), null, 'and nothing before the subagent says anything');
  assert.equal(at(sub, null), null);

  const asking = { kind: 'permission', request: { tool: 'Bash' }, decision: null, subagent: { childId: 'c1' } };
  const other = { kind: 'permission', request: { tool: 'Edit' }, decision: null };
  assert.equal(activityOf(true, [asking])(sub, child([read])).text, 'Waiting for your permission to run Bash. Close the agent map to answer.', 'while its request waits');
  assert.equal(activityOf(true, [other, asking])(sub, child([read])).text, 'Waiting for your permission to run Bash. Its request is queued.', 'behind another request');
  assert.equal(activityOf(true, [{ kind: 'question', decision: null, subagent: { childId: 'c1' } }])(sub, child([read])).text,
    'Waiting for your permission to run AskUserQuestion. Close the agent map to answer.', 'a question it asks');
  assert.equal(activityOf(true, [{ ...asking, decision: 'deny' }])(sub, child([read])).text, 'LastRead a.js', 'not once the request is answered');
  assert.equal(activityOf(true, [{ ...asking, subagent: { childId: 'other' } }])(sub, child([read])).text, 'LastRead a.js', 'nor for another subagent\'s');

  assert.equal(activityOf(false)(sub, child([read], 'Read /w/proj/src/a.js')).text, 'NowRead /w/proj/src/a.js', 'another agent\'s page keeps "Now" and the last step\'s words');
  assert.match(PAGE, /const now = !e\.ended \? subActivity\(e, child\) : null;\n\s*if \(now\) out\.push\(now\);/, 'the details draw the line for a running subagent only');
  assert.match(MAP_CSS, /\.map-sub-call \.map-tool-file \{\s*color: var\(--cm-link, var\(--vscode-textLink-foreground\)\);/, 'the line\'s file is a link as in the list of calls');
  assert.match(MAP_CSS, /\.map-sub-call \.map-tool-after \{\s*color: var\(--cc-dialog-quiet, var\(--cc-quiet\)\);/, 'the lines after the name in the quiet ink');
});

test('chat.js declares each of its functions once', () => {
  /* A second declaration of a name in the same scope takes the first one's place everywhere, unseen by a check that runs
     the first one alone: the page then draws every call row with the other function. Each of the files chat.js is cut
     into is a scope of its own (a page part's create is not chat.js's). */
  const texts = PAGE.split(/(?=^\/\/ BSD 3-Clause License$)/m);
  const files = chatText.files('script');
  assert.equal(texts.length, files.length, 'each file starts with its licence');
  for (const [i, file] of files.entries()) {
    const text = texts[i];
    const names = [...text.matchAll(/^ {2}function ([\w$]+)\(/gm)].map((m) => m[1]);
    const twice = names.filter((n, i) => names.indexOf(n) !== i);
    assert.deepEqual(twice, [], `functions declared twice in ${file}: ${twice.join(', ')}`);
  }
  const names = [...PAGE.matchAll(/^ {2}function ([\w$]+)\(/gm)].map((m) => m[1]);
  for (const n of ['rowPlainHead', 'callHeadInto', 'subActivity']) assert.equal(names.filter((x) => x === n).length, 1, n);
});

test('the reason given with a refusal is read back whether the result has one space or two after the colon', () => {
  const REFUSED = "The user doesn't want to proceed with this tool use. The tool use was rejected (eg. if it was a file edit, the new_string was NOT written to the file).";
  const LEAD = `${REFUSED} The user provided the following reason for the rejection:`;
  for (const said of [`${LEAD} use tabs`, `${LEAD}  use tabs`]) {
    assert.deepEqual(P.declineOf('Claude Code', 'error', said), { label: 'Declined', reason: 'use tabs' }, JSON.stringify(said));
    assert.equal(EW.reasonOf(said), 'use tabs');
    assert.equal(EW.shown(said), 'use tabs');
  }
});
