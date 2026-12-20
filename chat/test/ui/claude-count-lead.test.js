// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The words a change's count has before its numbers on a Claude Code or OpenCode page, as the Claude Code panel's new
 * look writes them, and the data each comes from (media/claude-count-lead.js; media/chat.js changeLabel and the request
 * card's file line; src/ui/view-model.js lineOps, changeOf, changeOfTexts, changeOfPatch; src/engines/claude/
 * edit-patch.js):
 * - "Up to " before the numbers of a change whose lines were too many to compare in full while some line is on both
 *   sides, on the call's row and on its request card, and "up to" in the name a screen reader gives its lines. A
 *   change whose two sides have no line in common is counted exactly and has none.
 * - "3 lines · " before both numbers of a Write over a file whose name says it may hold secrets, or whose result a
 *   plugin screened: its row shows the text written, numbered from 1, with none of the file's earlier lines, live and
 *   replayed from a transcript; "3 lines" alone where the hunks give no counts. A Write over another file, and an
 *   Edit, show the lines they changed as before.
 * A Codex page writes neither. Ids are made up.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const CL = require('../../media/claude-count-lead.js');
const RC = require('../../media/claude-request-card.js');
const WF = require('../../media/claude-whole-file.js');
const DN = require('../../media/claude-diff-name.js');
const vm = require('../../src/ui/view-model.js');
const { STYLES, SCRIPTS } = require('../../src/ui/page-files');
const { at } = require('./page-order');
const { el, fakeEl } = require('./codex-fake-page');

const ROOT = path.join(__dirname, '..', '..', '..');
const M = require(path.join(ROOT, 'src', 'engines', 'claude', 'mapper.js'));
const H = require(path.join(ROOT, 'src', 'engines', 'claude', 'history.js'));
const P = require(path.join(ROOT, 'src', 'engines', 'claude', 'edit-patch.js'));
const PAGE = fs.readFileSync(path.join(__dirname, '..', '..', 'media', 'chat.js'), 'utf8');
const SHEET = fs.readFileSync(path.join(__dirname, '..', '..', 'media', 'claude-count-lead.css'), 'utf8');
const T = 1700000000000;
const SID = 'c0a7c0a7-0000-4000-8000-00000000f013';
const MINUS = '−';

/* The Write Claude Code's panel draws as a file's whole text: three lines written over four, one line added and two
   removed, the account of the call as the program gives it. */
const BEFORE = 'API_HOST=localhost\nAPI_PORT=8080\nDEBUG=true\nLOG_LEVEL=info\n';
const AFTER = 'API_HOST=localhost\nAPI_PORT=9090\nLOG_LEVEL=info\n';
const HUNKS = [{ oldStart: 1, oldLines: 4, newStart: 1, newLines: 3, lines: [' API_HOST=localhost', '-API_PORT=8080', '-DEBUG=true', '+API_PORT=9090', ' LOG_LEVEL=info'] }];
const account = (file, over = {}) => ({ type: 'update', filePath: file, content: AFTER, structuredPatch: HUNKS, originalFile: BEFORE, userModified: false, ...over });
const reversed = (n) => ({ before: Array.from({ length: n }, (_, i) => `line ${i + 1}`).join('\n'), after: Array.from({ length: n }, (_, i) => `line ${n - i}`).join('\n') });
const different = (n) => ({ before: Array.from({ length: n }, (_, i) => `old ${i + 1}`).join('\n'), after: Array.from({ length: n }, (_, i) => `new ${i + 1}`).join('\n') });

/* chat.js's changeLabel, with the countRole it calls, on a page of `agent`, with the request card's helpers and this
   file's as the page sets them: the row's state's text, its parts, and the role and name a screen reader is given. */
const document = { createTextNode: (t) => { const n = fakeEl('#text'); n._text = String(t); return n; } };
function pageLine(start) {
  const line = PAGE.split('\n').find((l) => l.startsWith(start));
  assert.ok(line, `chat.js has ${start.trim()}`);
  return line;
}
function labelOf(agent, change) {
  const from = PAGE.indexOf('  function changeLabel(');
  const to = PAGE.indexOf('\n  }\n', PAGE.indexOf('  function countRole(', from)) + 4;
  assert.ok(from > 0 && to > from, 'the page has changeLabel');
  const window = { ClaudeRequestCard: RC, ClaudeCountLead: CL };
  const MARKS = new Function('AGENT', 'window', `const LOOK = AGENT === 'Codex' ? 'codex' : 'panel';\n${pageLine('  const MARKS = ')}\nreturn MARKS;`)(agent, window);
  const LEAD = new Function('AGENT', 'window', `const LOOK = AGENT === 'Codex' ? 'codex' : 'panel';\n${pageLine('  const CLEAD = ')}\nreturn CLEAD;`)(agent, window);
  const changeLabel = new Function('document', 'el', 'AGENT', 'MARKS', 'CLEAD', `const LOOK = AGENT === 'Codex' ? 'codex' : 'panel';\n${PAGE.slice(from, to)}\nreturn changeLabel;`)(document, el, agent, MARKS, LEAD);
  const target = el('span', 'tool-state');
  changeLabel(target, change);
  return { text: target.textContent, parts: target.children.filter((c) => c.tagName !== '#TEXT').map((c) => [c.className, c.textContent]),
    role: target.getAttribute('role'), name: target.getAttribute('aria-label') };
}

/* The page's state once the Claude engine has given a Write of `file` and its result, `meta` its tool_use_result and
   `resultMeta` the program's tool_result_meta. */
function live(file, meta, resultMeta) {
  const m = M.createMapper({ now: () => T, jobs: null, durable: () => [] });
  const call = { type: 'assistant', message: { id: 'msg-f1', role: 'assistant', model: 'claude-x', content: [{ type: 'tool_use', id: 'toolu_f1', name: 'Write', input: { file_path: file, content: AFTER } }] },
    parent_tool_use_id: null, session_id: SID };
  const result = { type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'toolu_f1', content: `The file ${file} has been updated successfully.` }] },
    parent_tool_use_id: null, session_id: SID, tool_use_result: meta, ...(resultMeta ? { tool_result_meta: resultMeta } : {}) };
  m.startTurn('turn-1');
  const evs = [{ type: 'turnStart', turnId: 'turn-1', at: T }, ...m.feed(call), ...m.feed(result)];
  let s = vm.reduce(vm.initialState(), { type: 'ui.agent', engine: 'claude' });
  s = vm.reduceAll(evs, s, T + 2);
  return s.items.find((i) => i.kind === 'tool' && i.name === 'Write');
}

test('the words before the numbers: "3 lines · " for a whole text, "Up to " for a rough change, none else', () => {
  const parts = RC.countParts;
  assert.deepEqual(CL.labelOf({ added: 1, removed: 2 }, parts), { lead: '', parts: [{ k: 'add', t: '+1' }, { k: 'del', t: `${MINUS}2` }] });
  assert.deepEqual(CL.labelOf({ added: 8000, removed: 8000, rough: true }, parts), { lead: 'Up to ', parts: [{ k: 'add', t: '+8,000' }, { k: 'del', t: `${MINUS}8,000` }] });
  assert.deepEqual(CL.labelOf({ added: 1, removed: 2, whole: true, lines: 3 }, parts), { lead: '3 lines · ', parts: [{ k: 'add', t: '+1' }, { k: 'del', t: `${MINUS}2` }] });
  assert.equal(CL.labelOf({ added: 1, removed: 2, whole: true, lines: 3 }, parts).lead.codePointAt(8), 0xb7, 'a middle dot between the lines and the numbers');
  assert.deepEqual(CL.labelOf({ added: 2, removed: 0, whole: true, lines: 1 }, parts), { lead: '1 line · ', parts: [{ k: 'add', t: '+2' }, { k: 'del', t: `${MINUS}0` }] },
    'a whole text writes both numbers, a nought too');
  assert.deepEqual(CL.labelOf({ added: 0, removed: 0, whole: true, lines: 1204, uncounted: true }, parts), { lead: '1,204 lines', parts: [] });
  assert.deepEqual(CL.labelOf({ added: 3, removed: 1, rough: true, whole: true, lines: 12 }, parts).lead, '12 lines · Up to ');
  assert.deepEqual(CL.labelOf({ added: 1, removed: 0, whole: true, lines: 0 }, parts), { lead: '', parts: [{ k: 'add', t: '+1' }] }, 'no whole text without its lines');
  assert.deepEqual(CL.labelOf(null, parts), { lead: '', parts: [] });
});

test('an edit too large to compare whose sides share lines is rough, counted as all removed and added', () => {
  const r = reversed(700);
  const c = vm.changeOf('Edit', { file_path: '/w/a.txt', old_string: r.before, new_string: r.after });
  assert.equal(c.rough, true);
  assert.deepEqual([c.added, c.removed], [700, 700]);
  const d = different(700);
  const e = vm.changeOf('Edit', { file_path: '/w/a.txt', old_string: d.before, new_string: d.after });
  assert.equal(e.rough, undefined, 'two sides with no line in common are counted exactly');
  assert.deepEqual([e.added, e.removed], [700, 700]);
  const small = vm.changeOf('Edit', { file_path: '/w/a.txt', old_string: 'a\nb\nc', new_string: 'c\nb\na' });
  assert.equal(small.rough, undefined, 'a change small enough to compare is exact');
  const multi = vm.changeOf('MultiEdit', { file_path: '/w/a.txt', edits: [{ old_string: 'x', new_string: 'y' }, { old_string: r.before, new_string: r.after }] });
  assert.equal(multi.rough, true, 'a multi-edit with one rough edit is rough');
  assert.equal(vm.changeOf('MultiEdit', { file_path: '/w/a.txt', edits: [{ old_string: 'x', new_string: 'y' }] }).rough, undefined);
  assert.equal(vm.changeOfTexts('/w/a.txt', r.before, r.after).rough, true, "a request's whole texts the same");
  assert.equal(vm.changeOfTexts('/w/a.txt', 'a\n', 'b\n').rough, undefined);
  assert.equal(vm.changeOf('Write', { file_path: '/w/a.txt', content: r.after }).rough, undefined, 'a new file is never rough');
});

test('the names Claude Code takes to say a file may hold secrets', () => {
  for (const f of ['.env', '/w/.env.local', 'C:\\w\\.env.production', '/w/app.env', '/w/.env-staging', '/w/.dev.vars', '/w/tls.KEY', '/w/server.pem', '/w/prod.tfvars',
    '/w/prod.tfvars.json', '/home/u/.ssh/id_rsa', '/home/u/.ssh/id_ed25519_work', '/w/.envrc', '/home/u/.netrc', '/home/u/.pypirc', '/home/u/.pgpass', '/home/u/.my.cnf',
    '/w/kubeconfig', '/w/credentials', '/w/credentials.json', '/w/aws_credentials', '/w/app-secrets.yaml', '/w/secret', '/w/secrets.toml', '/home/u/.aws/config',
    '/home/u/.ssh/config', '/home/u/.kube/config', '/home/u/.docker/config.json']) assert.equal(P.mayHoldSecrets(f), true, f);
  for (const f of ['/w/.env.example', '/w/.env.sample', '/w/example.env', '/w/.env.template', '/w/.env.dist', '/home/u/.ssh/id_rsa.pub', '/w/settings.txt', '/w/config',
    '/w/environment.ts', '/w/secretive.md', '/w/README.md', '/w/.npmrc', '/w/keys.txt', '']) assert.equal(P.mayHoldSecrets(f), false, f);
});

test("a Write over a file that may hold secrets gives the text written, numbered, with the hunks' counts", () => {
  const whole = P.patchOf('Write', account('/w/proj/.env'));
  assert.deepEqual(whole.rows, [{ k: ' ', t: 'API_HOST=localhost', o: 1, n: 1 }, { k: ' ', t: 'API_PORT=9090', o: 2, n: 2 }, { k: ' ', t: 'LOG_LEVEL=info', o: 3, n: 3 }]);
  assert.deepEqual([whole.whole, whole.lines, whole.added, whole.removed, whole.uncounted, whole.written], [true, 3, 1, 2, undefined, AFTER]);
  assert.ok(!whole.rows.some((r) => /8080|DEBUG/.test(r.t)), "none of the file's earlier lines");
  const plain = P.patchOf('Write', account('/w/proj/settings.txt'));
  assert.equal(plain.whole, undefined, 'another file shows the lines changed');
  assert.deepEqual(plain.rows.map((r) => r.k), [' ', '-', '-', '+', ' ']);
  assert.equal(P.patchOf('Write', account('/w/proj/settings.txt'), true).whole, true, 'a result a plugin screened too');
  /* Only lines added: every line of the hunk is in the text written, and the hunk is kept. */
  const grown = P.patchOf('Write', account('/w/proj/.env', { content: `${AFTER}DEBUG=false\n`,
    structuredPatch: [{ oldStart: 1, oldLines: 3, newStart: 1, newLines: 4, lines: [' API_HOST=localhost', ' API_PORT=9090', ' LOG_LEVEL=info', '+DEBUG=false'] }] }));
  assert.equal(grown.whole, undefined);
  assert.deepEqual([grown.rows.map((r) => r.k).join(''), grown.added, grown.removed], ['   +', 1, 0]);
  /* A removed line that is in the text written stays, an unchanged line that is not ends a piece. */
  assert.deepEqual(P.keptHunks([{ oldStart: 4, newStart: 4, lines: [' a', ' gone', '-b', '+c', '+b'] }], 'a\nb\nc\n'), [{ oldStart: 6, newStart: 6, lines: ['-b', '+c', '+b'] }],
    'the piece before "gone" changes nothing and is left out');
  assert.equal(P.keptHunks([{ oldStart: 1, newStart: 1, lines: ['-secret', '+b'] }], 'b\n'), null);
  assert.equal(P.patchOf('Edit', { ...account('/w/proj/.env'), type: undefined, oldString: 'x', newString: 'y' }).whole, undefined, 'an Edit shows its lines');
  assert.equal(P.patchOf('Write', account('/w/proj/.env', { type: 'create', originalFile: null })), null, 'a file made is drawn from the input');
});

test('a whole text has no counts where the hunks cannot give them, and keeps its lines past what a row shows', () => {
  const crlf = P.patchOf('Write', account('/w/.env', { content: AFTER.replace(/\n/g, '\r\n') }));
  assert.deepEqual([crlf.whole, crlf.uncounted, crlf.added, crlf.removed, crlf.lines, crlf.rows[1].t], [true, true, 0, 0, 3, 'API_PORT=9090']);
  const astray = P.patchOf('Write', account('/w/.env', { structuredPatch: [{ oldStart: 7, oldLines: 2, newStart: 7, newLines: 1, lines: [' other', '-API_PORT=8080'] }] }));
  assert.equal(astray.uncounted, true, 'hunks whose lines are not where they say');
  const none = P.patchOf('Write', account('/w/.env', { structuredPatch: [] }));
  assert.deepEqual([none.whole, none.uncounted, none.lines], [true, true, 3], 'hunks that change nothing');
  const big = Array.from({ length: P.MAX_ROWS + 500 }, (_, i) => `K${i}=v`).join('\n');
  const long = P.patchOf('Write', account('/w/.env', { content: `${big}\n`, structuredPatch: [{ oldStart: 1, oldLines: 1, newStart: 1, newLines: 1, lines: ['-K0=old', '+K0=v'] }] }));
  assert.deepEqual([long.rows.length, long.more, long.lines, long.added, long.removed], [P.MAX_ROWS, 500, P.MAX_ROWS + 500, 1, 1]);
});

test('live: the row of a Write over .env is its whole text and counts "3 lines · +1 −2"; over settings.txt its lines', () => {
  const env = live('/w/proj/.env', account('/w/proj/.env'));
  assert.deepEqual([env.change.whole, env.change.lines, env.change.added, env.change.removed], [true, 3, 1, 2]);
  assert.ok(env.change.rows.every((r) => r.k === ' '));
  assert.equal(labelOf('Claude Code', env.change).text, `3 lines · +1 ${MINUS}2`);
  assert.deepEqual(labelOf('Claude Code', env.change).parts, [['n-lead', '3 lines · '], ['n-add', '+1'], ['n-del', `${MINUS}2`]]);
  const plain = live('/w/proj/settings.txt', account('/w/proj/settings.txt'));
  assert.equal(plain.change.whole, undefined);
  assert.equal(labelOf('Claude Code', plain.change).text, `+1 ${MINUS}2`);
  const screened = live('/w/proj/settings.txt', account('/w/proj/settings.txt'), [{ id: 'toolu_f1', screened_by_plugin: true }]);
  assert.equal(screened.change.whole, true, "a plugin's screening of the result, from tool_result_meta");
  const other = live('/w/proj/settings.txt', account('/w/proj/settings.txt'), [{ id: 'toolu_other', screened_by_plugin: true }]);
  assert.equal(other.change.whole, undefined, "another result's entry says nothing of this one");
  const crlf = live('/w/proj/.env', account('/w/proj/.env', { content: AFTER.replace(/\n/g, '\r\n') }));
  assert.equal(labelOf('Claude Code', crlf.change).text, '3 lines');
});

test('replayed from a transcript: .env and a result the transcript keeps as screened are whole texts', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'count-lead-'));
  const file = path.join(dir, `${SID}.jsonl`);
  let n = 0;
  const rec = (ms, o) => JSON.stringify({ sessionId: SID, cwd: '/w/proj', uuid: `u-${++n}`, timestamp: new Date(T + ms).toISOString(), ...o });
  const write = (ms, id, target, extra) => [
    rec(ms, { type: 'assistant', message: { id: `msg-${id}`, model: 'claude-x', role: 'assistant', stop_reason: 'tool_use', content: [{ type: 'tool_use', id, name: 'Write', input: { file_path: target, content: AFTER } }],
      usage: { input_tokens: 1, output_tokens: 1, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 } } }),
    rec(ms + 50, { type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: id, content: `The file ${target} has been updated successfully.` }] },
      toolUseResult: account(target), ...extra }),
  ];
  fs.writeFileSync(file, [
    rec(0, { type: 'user', message: { role: 'user', content: [{ type: 'text', text: 'Write the settings.' }] }, origin: { kind: 'human' } }),
    ...write(100, 'toolu_h1', '/w/proj/.env', { toolResultScreened: false }),
    ...write(300, 'toolu_h2', '/w/proj/settings.txt', { toolResultScreened: true }),
    ...write(500, 'toolu_h3', '/w/proj/notes.txt', { toolResultScreened: false }),
  ].join('\n') + '\n');
  const evs = await H.historyOf(file);
  let s = vm.reduce(vm.initialState(), { type: 'ui.agent', engine: 'claude' });
  s = vm.reduceAll(evs, s, T + 900);
  const rows = s.items.filter((i) => i.kind === 'tool' && i.name === 'Write');
  assert.equal(rows.length, 3, 'the three Writes are replayed');
  assert.deepEqual(rows.map((r) => [!!r.change.whole, labelOf('Claude Code', r.change).text]),
    [[true, `3 lines · +1 ${MINUS}2`], [true, `3 lines · +1 ${MINUS}2`], [false, `+1 ${MINUS}2`]]);
});

test('the row writes "Up to " before a rough change on a Claude Code and an OpenCode page; a Codex page does not', () => {
  const r = reversed(8000);
  const rough = vm.changeOf('Edit', { file_path: '/w/big.txt', old_string: r.before, new_string: r.after });
  assert.equal(labelOf('Claude Code', rough).text, `Up to +8,000 ${MINUS}8,000`);
  assert.deepEqual(labelOf('Claude Code', rough).parts[0], ['n-lead', 'Up to ']);
  assert.equal(labelOf('OpenCode', rough).text, `Up to +8,000 ${MINUS}8,000`);
  assert.equal(labelOf('Codex', rough).text, '+8000 -8000');
  const exact = vm.changeOf('Edit', { file_path: '/w/big.txt', ...{ old_string: different(8000).before, new_string: different(8000).after } });
  assert.equal(labelOf('Claude Code', exact).text, `+8,000 ${MINUS}8,000`, 'no line in common: exact');
  assert.equal(labelOf('Codex', { kind: 'edit', added: 1, removed: 2, whole: true, lines: 3, rows: [] }).text, '+1 -2', 'a Codex page writes no lines before its numbers');
});

test('the request card writes "Up to" before the counts of a rough change, and its lines are read out with "up to"', () => {
  const r = reversed(700);
  const change = vm.changeOfTexts('/w/big.txt', `${r.before}\n`, `${r.after}\n`);
  const card = RC.fileCard({ tool: 'Write', path: '/w/big.txt', hasDiff: true }, change, null, false, (p) => p);
  assert.deepEqual(card.counts, { added: 700, removed: 700, rough: true });
  assert.equal(CL.labelOf(card.counts, RC.countParts).lead.trim(), 'Up to');
  const plain = RC.fileCard({ tool: 'Write', path: '/w/a.txt', hasDiff: true }, vm.changeOfTexts('/w/a.txt', 'a\n', 'b\n'), null, false, (p) => p);
  assert.deepEqual(plain.counts, { added: 1, removed: 1 });
  assert.match(PAGE, /const lead = typeof CLEAD !== 'undefined' && CLEAD && file\.counts \? CLEAD\.labelOf\(file\.counts, RC\.countParts\)\.lead\.trim\(\) : '';/);
  assert.match(PAGE, /\.\.\.\(file\.effect \? \[document\.createTextNode\(file\.effect\)\] : \[\]\), \.\.\.\(lead \? \[document\.createTextNode\(lead\)\] : \[\]\),/);
  assert.equal(DN.counts({ added: 8000, removed: 8000, rough: true }), 'up to 8,000 lines added, up to 8,000 removed');
  assert.equal(DN.nameOf({ path: '/w/big.txt', added: 8000, removed: 8000, rough: true }), 'Diff of big.txt: up to 8,000 lines added, up to 8,000 removed');
  assert.equal(DN.counts({ added: 1, removed: 2 }), '1 line added, 2 removed');
});

test('the whole text is drawn as a whole file, numbered, and named as the text of the file, not a new one', () => {
  const change = live('/w/proj/.env', account('/w/proj/.env')).change;
  const w = WF.wholeFile(change);
  assert.ok(w, 'drawn as a whole file');
  assert.deepEqual([w.digits, w.change.rows.map((r) => r.n).join(',')], [2, '1,2,3']);
  assert.equal(WF.wholeFile({ kind: 'edit', whole: true, rows: [{ k: ' ', t: 'a', o: 1, n: 1 }, { k: '+', t: 'b', n: 2 }] }), null, 'not with a changed line in it');
  assert.equal(WF.wholeFile({ kind: 'edit', rows: [{ k: ' ', t: 'a', o: 1, n: 1 }] }), null, 'not without `whole`');
  const box = el('div', 'tool-diff');
  DN.nameRow(box, change, { state: 'done' }, { wf: WF, claude: true });
  assert.equal(box.attrs['aria-label'], 'Text of .env');
  const made = { kind: 'write', path: '/w/new.js', rows: [{ k: '+', t: 'x' }], added: 1, removed: 0 };
  DN.nameRow(box, made, { state: 'done' }, { wf: WF, claude: true });
  assert.equal(box.attrs['aria-label'], 'New file new.js', 'a file made is still a new file');
});

test('the page loads the count words before chat.js, its sheet after the colours of the counts, and takes it on every page but Codex', () => {
  assert.ok(at('claude-count-lead.js') > 0 && at('claude-count-lead.js') < at('chat.js'));
  assert.ok(SCRIPTS.some((e) => e[1] === 'claude-count-lead.js') && STYLES.some((e) => e[1] === 'claude-count-lead.css'));
  assert.ok(at('claude-count-lead.css') > at('claude-diff-colors.css'));
  assert.equal(pageLine('  const CLEAD = '), "  const CLEAD = LOOK === 'panel' && window.ClaudeCountLead ? window.ClaudeCountLead : null;");
  assert.match(SHEET, /body:not\(\[data-agent="Codex"\]\) \.tool-state > \.n-lead \{\n  color: var\(--cc-quiet, var\(--muted\)\);\n  font-size: calc\(var\(--vscode-chat-font-size, 13px\) \* 12 \/ 13\);\n  font-variant-numeric: tabular-nums;\n\}/);
});

test('a screen reader hears the words before the numbers, as the panel names its count', () => {
  assert.equal(CL.spokenOf({ added: 1, removed: 2, whole: true, lines: 3 }, RC.countLabel), '3 lines, 1 line added, 2 removed');
  assert.equal(CL.spokenOf({ added: 8000, removed: 8000, rough: true }, RC.countLabel), 'Up to 8,000 lines added, up to 8,000 removed');
  assert.equal(CL.spokenOf({ added: 3, removed: 1, rough: true, whole: true, lines: 12 }, RC.countLabel), '12 lines, up to 3 lines added, up to 1 removed');
  assert.equal(CL.spokenOf({ kind: 'edit', added: 1, removed: 1 }, RC.countLabel), RC.countLabel({ kind: 'edit', added: 1, removed: 1 }), 'any other as the card says it');
  const env = live('/w/proj/.env', account('/w/proj/.env')).change;
  assert.deepEqual([labelOf('Claude Code', env).role, labelOf('Claude Code', env).name], ['img', '3 lines, 1 line added, 2 removed']);
  const r = reversed(8000);
  const rough = vm.changeOf('Edit', { file_path: '/w/big.txt', old_string: r.before, new_string: r.after });
  assert.deepEqual([labelOf('OpenCode', rough).role, labelOf('OpenCode', rough).name], ['img', 'Up to 8,000 lines added, up to 8,000 removed']);
  const crlf = live('/w/proj/.env', account('/w/proj/.env', { content: AFTER.replace(/\n/g, '\r\n') })).change;
  assert.deepEqual([labelOf('Claude Code', crlf).role, labelOf('Claude Code', crlf).name], [null, null], '"3 lines" alone is read as its words');
  assert.equal(labelOf('Claude Code', { kind: 'edit', added: 1, removed: 1, rows: [] }).name, '1 line added, 1 removed');
});
