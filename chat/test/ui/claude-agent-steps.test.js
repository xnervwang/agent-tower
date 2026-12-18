// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for two parts of a Claude Code page's log, as the Claude Code panel's new look draws them:
 *
 *   - a subagent's steps under its Agent call's row, while the turn waiting on the subagent runs
 *     (media/claude-agent-steps.js, its sheet, its wiring in media/chat.js): the subagent's words and calls as rows on
 *     the log's line (the vertical line through the rows' dots), none for a subagent in the background or for steps
 *     read back from a transcript (history.js marks them `replayed`, the view model keeps the mark on each step);
 *   - the names the panel gives calls it has no dedicated row for, and the row of a call that moves the session into a
 *     worktree or out of it (media/claude-tool-names.js): "Enter worktree" or "Exit worktree" and the worktree name or
 *     exit action after it, its box open once the call ended, without the note the program adds to the result after
 *     moving the session.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const AS = require('../../media/claude-agent-steps.js');
const TN = require('../../media/claude-tool-names.js');
const O = require('../../media/agent-own.js');
const OC = require('../../src/host/open-content.js');
const vm = require('../../src/ui/view-model');
const { at } = require('./page-order');

const MEDIA = path.join(__dirname, '..', '..', 'media');
const CSS = fs.readFileSync(path.join(MEDIA, 'claude-agent-steps.css'), 'utf8');
const PAGE = fs.readFileSync(path.join(MEDIA, 'chat.js'), 'utf8');
const H = require('../../../src/engines/claude/history.js');

/* Just enough of a document for paint(): elements with classes, children in order, a parent, a style and a frame. */
function fakeDoc() {
  const frames = [];
  const doc = { defaultView: { requestAnimationFrame: (fn) => { frames.push(fn); return frames.length; } }, frames };
  doc.createElement = (tag) => {
    const node = {
      tagName: tag.toUpperCase(), ownerDocument: doc, kids: [], parentNode: null, hidden: false, open: false, dataset: {}, _text: '', classes: new Set(),
      props: new Map(), isConnected: true, offsetParent: {}, offsetTop: 0, offsetHeight: 0,
      style: { setProperty(k, v) { node.props.set(k, v); } },
      get className() { return [...this.classes].join(' '); },
      set className(v) { this.classes = new Set(String(v).split(/\s+/).filter(Boolean)); },
      get classList() {
        const n = this;
        return { add: (c) => n.classes.add(c), contains: (c) => n.classes.has(c),
          toggle: (c, on) => { const v = on === undefined ? !n.classes.has(c) : !!on; if (v) n.classes.add(c); else n.classes.delete(c); return v; } };
      },
      get children() { return this.kids; },
      get lastElementChild() { return this.kids[this.kids.length - 1] || null; },
      get textContent() { return this.kids.length ? this.kids.map((c) => c.textContent).join('') : this._text; },
      set textContent(v) { this.kids = []; this._text = String(v); },
      append(...more) { for (const k of more) { if (k.parentNode) k.parentNode.kids.splice(k.parentNode.kids.indexOf(k), 1); k.parentNode = this; this.kids.push(k); } },
      replaceChildren(...more) { this.kids.forEach((k) => { k.parentNode = null; }); this.kids = []; this.append(...more); },
    };
    return node;
  };
  return doc;
}
const textOf = (n) => n.textContent;
const callRow = (doc) => { const el = doc.createElement('div'); el.className = 'tool tl'; el.append(doc.createElement('div')); return { el }; };
const agentCall = (entries, extra = {}) => ({ kind: 'tool', name: 'Agent', child: { childId: 't1', title: 'Look around', status: 'done', entries, dropped: 0, ...extra } });

test('which of a subagent\'s steps its call\'s row draws: those that came live, and none for a subagent in the background', () => {
  const said = { kind: 'text', text: 'The folder holds README.md and src.' };
  const read = { kind: 'tool', id: 'c1', name: 'Read', summary: 'README.md', state: 'done', result: '# Demo' };
  assert.deepEqual(AS.steps({ entries: [said, read], dropped: 0 }, false), { entries: [said, read], dropped: 0 });
  assert.equal(AS.steps({ entries: [said], dropped: 0 }, true), null, 'none for a subagent in the background, whose messages the panel shows only in the subagent\'s details');
  assert.equal(AS.steps({ entries: [{ ...said, replayed: true }, { ...read, replayed: true }], dropped: 2 }, false), null,
    'none for steps read back from a transcript, as the panel shows none of a subagent\'s messages in a conversation it opens again');
  assert.deepEqual(AS.steps({ entries: [{ ...said, replayed: true }, read], dropped: 3 }, false), { entries: [read], dropped: 0 },
    'the steps that came live after those read back, with no count of steps dropped from the start');
  assert.deepEqual(AS.steps({ entries: [said], dropped: 3 }, false), { entries: [said], dropped: 3 }, 'steps dropped from the start are counted when every step came live');
  assert.equal(AS.steps({ entries: [{ kind: 'text', text: '  ' }], dropped: 0 }, false), null, 'no row for text that is only spaces');
  assert.equal(AS.steps(null, false), null);
});

test('paint() draws, keeps and hides the rows of a subagent\'s steps', () => {
  const doc = fakeDoc();
  const entry = callRow(doc);
  const name = (tool) => TN.stepName(tool, O.mcpHead);
  const said = { kind: 'text', text: 'The folder holds README.md and src.' };
  const fetch = { kind: 'tool', id: 'c1', name: 'WebFetch', summary: 'https://example.com', state: 'running', result: '' };
  assert.equal(AS.paint(entry, agentCall([said, fetch]), { doc, name, render: (target, text) => { target.textContent = text; } }), true);
  const box = entry.el.lastElementChild;
  assert.ok(box.classes.has(AS.BOX) && !box.hidden, 'a box at the end of the call\'s row');
  assert.ok(entry.el.classes.has(AS.ROW), 'the row is marked as one with steps');
  assert.deepEqual(box.children.map((r) => r.className), ['agent-step step-text', 'agent-step step-call state-running step-bare']);
  assert.equal(textOf(box.children[0]), said.text, 'the subagent\'s words, through the page\'s markdown');
  assert.equal(textOf(box.children[1]), 'Web fetchhttps://example.com', 'the call as "Web fetch", the panel\'s name for it, then its words');
  const first = box.children[0];
  AS.paint(entry, agentCall([said, { ...fetch, state: 'done', result: 'Fetched.' }]), { doc, name, render: (target, text) => { target.textContent = text; } });
  assert.equal(box.children[0], first, 'an unchanged step keeps its row');
  assert.deepEqual(box.children.map((r) => r.className), ['agent-step step-text', 'agent-step step-call state-done']);
  assert.equal(textOf(box.children[1]), 'Web fetchhttps://example.comFetched.', 'a call that ended has its result under it');
  assert.equal(doc.frames.length, 1, 'the line is measured once a frame, not each time the rows are drawn');
  box.offsetTop = 60;
  box.offsetHeight = 70;
  box.children[1].offsetTop = 40;
  doc.frames[0]();
  assert.deepEqual([box.props.get('--steps-up'), box.props.get('--steps-down')], [`${60 - AS.ROW_DOT}px`, `${70 - 40 - AS.STEP_DOT}px`],
    'the line runs from the call\'s dot to the last step\'s');
  assert.equal(AS.paint(entry, agentCall([said]), { doc, background: true }), false);
  assert.ok(box.hidden && !entry.el.classes.has(AS.ROW), 'none for a subagent in the background');
  assert.equal(AS.paint(entry, { kind: 'tool', name: 'Bash' }, { doc }), false, 'nor for a call that started no subagent');
});

test('the sheet draws the steps on the log\'s line and hides them with the main conversation only', () => {
  assert.match(CSS, /#log \.tool > \.agent-steps::before \{[^}]*top: calc\(-1 \* var\(--steps-up, 0px\)\);[^}]*bottom: var\(--steps-down, 0px\);/);
  assert.match(CSS, /body\.hide-subagents\[data-agent="Claude Code"\] #log \.tool > \.agent-steps \{\s*display: none;/);
  assert.match(CSS, /\.agent-steps > \.agent-step::before \{[^}]*left: -21px;[^}]*top: 6px;/, 'each step\'s dot under the call\'s');
  assert.ok(at('claude-agent-steps.css') > at('claude-running-rows.css'), 'after the sheet of the subagent\'s call row');
  assert.ok(at('claude-agent-steps.js') >= 0 && at('claude-agent-steps.js') < at('chat.js'), 'the script before chat.js');
  assert.ok(at('claude-tool-names.js') >= 0 && at('claude-tool-names.js') < at('chat.js'), 'and the names\' script');
  assert.match(PAGE, /if \(CAS\) CAS\.paint\(entry, item, \{ doc: document, background: \(!!sub && sub\.backgrounded === true\) \|\| P\.inputField\(item && item\.input, 'run_in_background'\) === true,/,
    'the subagent\'s call row draws them, unless the agent map or its call says it runs in the background');
});

test('the view model marks the steps read back from a transcript', () => {
  const base = [{ type: 'turnStart', turnId: 't1', at: 1 }, { type: 'toolCall', id: 't1', name: 'Agent', input: { description: 'Look around' }, at: 1 },
    { type: 'subagent', childId: 't1', title: 'Look around', status: 'running', toolId: 't1', at: 1 }];
  const step = (event, replayed) => ({ type: 'subagent', childId: 't1', title: 'Look around', status: 'running', toolId: 't1', event, ...(replayed ? { replayed: true } : {}) });
  const childOf = (s) => s.items.find((it) => it.kind === 'tool' && it.child).child;
  const live = childOf(vm.reduceAll([...base, step({ type: 'text', delta: 'Looking.' }), step({ type: 'toolCall', id: 'c1', name: 'Read', input: { file_path: '/w/a' } })]));
  assert.deepEqual(live.entries.map((e) => [e.kind, e.replayed === true]), [['text', false], ['tool', false]]);
  assert.ok(AS.steps(live, false), 'steps that came live are drawn');
  const back = childOf(vm.reduceAll([...base, step({ type: 'text', delta: 'Looking.' }, true), step({ type: 'toolCall', id: 'c1', name: 'Read', input: { file_path: '/w/a' } }, true),
    step({ type: 'toolResult', id: 'c1', content: 'x', isError: false }, true), step({ type: 'text', delta: 'Then this.' })]));
  assert.deepEqual(back.entries.map((e) => [e.kind, e.text || e.state, e.replayed === true]), [['text', 'Looking.', true], ['tool', 'done', true], ['text', 'Then this.', false]]);
  const runOn = childOf(vm.reduceAll([...base, step({ type: 'text', delta: 'Read ' }, true), step({ type: 'text', delta: 'live' })]));
  assert.deepEqual(runOn.entries.map((e) => [e.text, e.replayed === true]), [['Read ', true], ['live', false]], 'words that came live start a step of their own');
});

test('a replay marks each of a subagent\'s steps read from its own transcript', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'claude-agent-steps-'));
  try {
    const S = '00000000-0000-4000-8000-00000000a5e1';
    const file = path.join(dir, `${S}.jsonl`);
    const rec = (o) => JSON.stringify({ isSidechain: false, sessionId: S, ...o });
    const iso = (s) => new Date(Date.UTC(2026, 0, 1, 0, 0, s)).toISOString();
    fs.writeFileSync(file, [
      rec({ type: 'user', uuid: 'u-1', timestamp: iso(1), message: { role: 'user', content: [{ type: 'text', text: 'Look around' }] } }),
      rec({ type: 'assistant', uuid: 'a-1', timestamp: iso(2), message: { model: 'claude-x', id: 'm-1', role: 'assistant', stop_reason: 'tool_use',
        content: [{ type: 'tool_use', id: 'toolu_fake_s1', name: 'Agent', input: { description: 'Look around', prompt: 'p' } }] } }),
      rec({ type: 'user', uuid: 'r-1', timestamp: iso(4), toolUseResult: { status: 'completed', agentId: 'a0fake0000000001', content: [{ type: 'text', text: 'Two files.' }] },
        message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'toolu_fake_s1', content: [{ type: 'text', text: 'Two files.' }] }] } }),
      rec({ type: 'assistant', uuid: 'a-2', timestamp: iso(5), message: { model: 'claude-x', id: 'm-2', role: 'assistant', stop_reason: 'end_turn', content: [{ type: 'text', text: 'Done.' }] } }),
    ].join('\n') + '\n');
    const sub = path.join(dir, S, 'subagents');
    fs.mkdirSync(sub, { recursive: true });
    fs.writeFileSync(path.join(sub, 'agent-a0fake0000000001.meta.json'), JSON.stringify({ toolUseId: 'toolu_fake_s1', agentType: 'general-purpose' }));
    fs.writeFileSync(path.join(sub, 'agent-a0fake0000000001.jsonl'), [
      JSON.stringify({ isSidechain: true, sessionId: S, agentId: 'a0fake0000000001', type: 'user', uuid: 's-1', timestamp: iso(2), message: { role: 'user', content: 'p' } }),
      JSON.stringify({ isSidechain: true, sessionId: S, agentId: 'a0fake0000000001', type: 'assistant', uuid: 's-2', timestamp: iso(3),
        message: { model: 'claude-x', id: 'm-s2', role: 'assistant', stop_reason: 'end_turn', content: [{ type: 'text', text: 'The folder holds two files.' }] } }),
    ].join('\n') + '\n');
    const evs = await H.historyOf(file);
    const steps = evs.filter((ev) => ev.type === 'subagent' && ev.event);
    assert.ok(steps.length > 0, 'the subagent\'s steps follow its call');
    assert.ok(steps.every((ev) => ev.replayed === true), 'each marked as read back');
    const s = vm.reduceAll(evs);
    const child = s.items.find((it) => it.kind === 'tool' && it.child).child;
    assert.equal(AS.steps(child, false), null, 'so its call\'s row draws none of them');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('the panel\'s names for calls with no dedicated row: Enter worktree, Create task and the like', () => {
  assert.equal(TN.rowName('PowerShell'), '', 'a PowerShell call keeps its name and so the shell row the page draws for it, as a Bash call does');
  const cases = [['EnterWorktree', 'Enter worktree'], ['ExitWorktree', 'Exit worktree'], ['TaskCreate', 'Create task'], ['TaskUpdate', 'Update task'],
    ['TaskList', 'List tasks'], ['TaskGet', 'Read task'], ['SendMessage', 'Send message'], ['ListMcpResourcesTool', 'List resources'], ['PushNotification', 'Notify'],
    ['WaitForMcpServers', 'Wait for MCP servers'], ['propose_skills', 'Propose skills'], ['SubagentHandback', 'Send report'], ['RemoteTrigger', 'Remote trigger'],
    ['FindSymbols', 'Find symbols'], ['bash', '[bash]'], ['TodoWrite', 'Update todos'], ['EnterPlanMode', 'Plan mode'], ['ExitPlanMode', 'Claude\u2019s plan'],
    ['NotebookEdit', 'Edit notebook cell'], ['SendToProject', 'Send to project']];
  for (const [tool, named] of cases) assert.equal(TN.rowName(tool), named, tool);
  for (const tool of ['Bash', 'PowerShell', 'Read', 'Edit', 'Grep', 'Glob', 'Skill', 'LSP', 'Workflow', 'getDiagnostics', 'ToolSearch', 'AskUserQuestion', 'TaskOutput',
    'SandboxNetworkAccess', 'mcp__srv__tool', ''])
    assert.equal(TN.rowName(tool), '', `${tool || 'no name'} keeps the tool's own name or the row the page draws for it`);
  assert.match(PAGE, /const named = TN \? TN\.rowName\(item\.name\) : '';\n\s*return named \? \{ name: named, summary: String\(item\.summary \|\| ''\) \} : null;/,
    'a call\'s row takes such a name once no other part of the page names it');
});

test('the panel\'s name of a tool is the one the host titles its call\'s parts with: the panel\'s own words for a tool first', () => {
  /* TaskOutput's parts are titled "Task" and an MCP tool's "<tool> (<Server>)", which are the titles' alone. */
  for (const tool of [...TN.TOOLS, 'SandboxNetworkAccess', 'SendToProject', 'AgentOutputTool', 'Search', 'Task', 'bash', 'FindSymbols'])
    assert.equal(TN.panelName(tool), OC.claudeToolName(tool), tool);
  assert.equal(TN.panelName('PowerShell'), 'PowerShell', 'PowerShell keeps its name, as the panel writes it');
});

test('a subagent\'s step names its call as the panel names the row of that call', () => {
  const name = (tool) => TN.stepName(tool, O.mcpHead);
  const cases = [['PowerShell', 'PowerShell'], ['Bash', 'Bash'], ['Read', 'Read'], ['Agent', 'Agent'], ['Task', 'Agent'], ['TodoWrite', 'Update todos'],
    ['EnterPlanMode', 'Plan mode'], ['ExitPlanMode', 'Claude\u2019s plan'], ['NotebookEdit', 'Edit notebook cell'], ['WebFetch', 'Web fetch'], ['WebSearch', 'Web search'],
    ['SendMessage', 'Send message'], ['AskUserQuestion', 'Question'], ['ToolSearch', 'Search tools'], ['TaskOutput', 'TaskOutput'], ['Search', 'Search'],
    ['mcp__importer__import_details', 'Importer MCP \u00b7 import details'], ['FindSymbols', 'Find symbols'], ['bash', '[bash]'], ['', '']];
  for (const [tool, named] of cases) assert.equal(name(tool), named, tool || 'no name');
  assert.equal(TN.stepName('mcp__importer__import_details'), 'mcp__importer__import_details', 'an MCP tool by its own name where nothing names its server');
  assert.match(PAGE, /render: \(target, text\) => renderMarkdown\(target, text\), name: \(tool\) => \(TN \? TN\.stepName\(tool, O\.mcpHead\) : tool\) \}\);/,
    'the page names each step so');
});

test('a worktree call\'s row: name, words, other fields and result, without the program\'s note that it moved the session', () => {
  const result = `Created worktree at /w/.claude/worktrees/wt-follow on branch wt-follow.${TN.ENTERED_TAIL}`;
  assert.deepEqual(TN.worktreeRow({ kind: 'tool', name: 'EnterWorktree', state: 'done', input: '{"name":"wt-follow"}', result }),
    { name: 'Enter worktree', summary: 'wt-follow', fields: '', said: 'Created worktree at /w/.claude/worktrees/wt-follow on branch wt-follow.', cut: true });
  assert.equal(TN.worktreeRow({ kind: 'tool', name: 'EnterWorktree', state: 'done', input: {}, result: 'Switched to worktree wt at /w.' }).said, 'Switched to worktree wt at /w.',
    'a result without that sentence is shown whole');
  assert.equal(TN.worktreeRow({ kind: 'tool', name: 'EnterWorktree', state: 'error', input: {}, result }).said, result, 'as is the result of one that failed');
  assert.deepEqual(TN.worktreeRow({ kind: 'tool', name: 'ExitWorktree', state: 'done', input: { action: 'remove', discard_changes: true }, result: 'Removed.' }),
    { name: 'Exit worktree', summary: 'remove', fields: '{"discard_changes":true}', said: 'Removed.', cut: false });
  assert.equal(TN.worktreeRow({ kind: 'tool', name: 'Bash', input: {} }), null);
  assert.match(PAGE, /if \(own && own\.worktree && item\.state !== 'running' && !entry\.shownOnce && prompt == null && !asking\) \{ entry\.shownOnce = true; setOpen\(entry, true\); \}/,
    'its box opens once the call ended');
  assert.match(PAGE, /if \(own && own\.worktree && !own\.worktree\.fields\) entry\.inBox\.hidden = true;/, 'and no input box when the call has no other field');
  assert.match(PAGE, /: own && own\.worktree \? own\.worktree\.said : P\.resultShown\(AGENT, item, null\);/, 'the result it shows');
  assert.match(PAGE, /entry\.el\.classList\.toggle\('worktree-row', !!own && !!own\.worktree && !asking\);/, 'the row gets the worktree-row class');
  const WT = fs.readFileSync(path.join(MEDIA, 'claude-tool-names.css'), 'utf8');
  assert.match(WT, /#log \.tool\.worktree-row \.tool-out > \.tool-row-label \{[^}]*clip-path: inset\(50%\);/, 'its OUT label for a screen reader only');
  assert.match(WT, /#log \.tool\.worktree-row \.tool-out pre \{[^}]*font-family: inherit;/, 'its result in the page text\'s font');
  assert.ok(at('claude-tool-names.css') > at('chat.css'), 'after chat.css, whose rules for the box it replaces');
});
