// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Three rows of a Claude Code conversation drawn as the Claude Code panel draws them: the editor's getDiagnostics call
 * ("Ide MCP · get diagnostics", "No problems reported" a link at its end), a ReportFindings call (the Report findings
 * card) and a WebFetch call (its address a link, Fetched underlined at the end of the row). A Codex page keeps its own.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const P = require('../../media/chat.js');
const O = require('../../media/agent-own.js');
const chatText = require('./page-text');
const { pageHook } = require('./page-hook');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = chatText.script();
const CSS = chatText.style();

/* Just enough of a document for P.findingsInto and P.foldFindings. */
function makeDoc() {
  const doc = {};
  const node = (tag, text) => {
    const n = { tagName: tag, ownerDocument: doc, kids: [], attrs: {}, dataset: {}, className: '', _text: text || '' };
    Object.defineProperty(n, 'textContent', {
      get() { return n.tagName === '#text' ? n._text : n._text + n.kids.map((k) => k.textContent).join(''); },
      set(v) { n.kids = []; n._text = String(v); },
    });
    n.classList = {
      contains: (c) => n.className.split(/\s+/).includes(c),
      toggle: (c, on) => {
        const set = new Set(n.className.split(/\s+/).filter(Boolean));
        if (on === undefined ? !set.has(c) : on) set.add(c); else set.delete(c);
        n.className = [...set].join(' ');
      },
    };
    n.append = (...cs) => { for (const c of cs) n.kids.push(c); };
    n.setAttribute = (k, v) => { n.attrs[k] = String(v); };
    n.getAttribute = (k) => (k in n.attrs ? n.attrs[k] : null);
    return n;
  };
  doc.createElement = (tag) => node(tag.toUpperCase());
  doc.createTextNode = (t) => node('#text', t);
  return doc;
}
const all = (n, out = []) => { out.push(n); for (const k of n.kids || []) all(k, out); return out; };
const byClass = (n, c) => all(n).filter((k) => k.classList && k.classList.contains(c));

/* ---------- the editor's getDiagnostics call ---------- */

const diag = (input, files, over = {}) => ({ kind: 'tool', name: 'mcp__ide__getDiagnostics', state: 'done', input: JSON.stringify(input),
  result: JSON.stringify(files), ...over });

test('getDiagnostics: the row is named as the Claude Code panel names a server\'s tool, with this extension\'s server', () => {
  assert.deepEqual(O.diagnosticsView(diag({}, [])).head, { name: 'Ide MCP', summary: 'get diagnostics' },
    'the server this extension gives the program is `ide`, written with its first letter a capital');
  assert.deepEqual(O.diagnosticsView(diag({}, [], { name: 'mcp__claude-vscode__getDiagnostics' })).head.name, 'Claude-vscode MCP');
  assert.match(CSS, /body \.tool\.diag-row > \.tool-head \.tool-name::after \{\n\s*content: '\\00a0\\00b7\\0020';/, 'a dot before "get diagnostics", at the end of the name\'s text');
  assert.match(PAGE, /const problemsRow = hook\('problemsRow'\);\n\s*if \(problemsRow\) problemsRow\(entry, problems, review\);\n\s*else \{ entry\.el\.classList\.toggle\('diag-row', false\); entry\.el\.classList\.toggle\('tool-card', false\); \}/);
  assert.match(PAGE, /function problemsRow\(entry, problems, review\) \{\n\s*entry\.el\.classList\.toggle\('diag-row', !!problems\);/);
});

test('getDiagnostics: none is a line ending in an underlined "No problems reported" that opens the result in an editor', () => {
  const none = O.diagnosticsView(diag({}, []));
  assert.deepEqual([none.none, none.label, none.rows], [true, 'No problems reported', []]);
  assert.equal(O.diagnosticsView(diag({ uri: '/w/a.ts' }, [{ uri: 'file:///w/a.ts', diagnostics: [] }])).none, true);
  const one = O.diagnosticsView(diag({}, [{ uri: 'file:///w/a.ts', diagnostics: [{ message: 'x', severity: 'Error', range: { start: { line: 0, character: 6 }, end: { line: 0, character: 7 } } }] }]));
  assert.deepEqual([one.none, one.label, one.rows.length], [false, '1 problem', 2]);
  assert.equal(O.diagnosticsView(diag({ minSeverity: 'Error' }, [])).none, false, 'a call that asked for more than a file is not "none"');
  assert.match(PAGE, /const label = problems && problems\.label \? \(problems\.none \? problems\.label : ''\) :/, 'the count is not written when the problems are listed');
  assert.match(PAGE, /const oneLineOf = hook\('wholeRowLine'\);\n\s*const oneLine = item\.state === 'done' && !declined && !!oneLineOf && oneLineOf\(item, problems, own, review\);/);
  assert.match(PAGE, /function wholeRowLine\(item, problems, own, review\) \{\n\s*return \(!!problems && problems\.none\)/);
  assert.match(PAGE, /const opensWords = oneLine && problems \? 'output' : !!review && !!review\.view && !review\.view\.findings\.length \? 'input' : entersOpen \? 'output' : '';/,
    'No findings opens the input, also above a result of its own');
  assert.match(PAGE, /const part = entry\.state\.dataset\.opens;\n\s*if \(!part \|\| !entry\.item\) return;\n\s*e\.preventDefault\(\);\n\s*e\.stopPropagation\(\);\n\s*api\.postMessage\(\{ type: 'openToolPart', itemId: entry\.item\.id, part \}\);/,
    'the click opens that part of the call and does not open the row');
  assert.match(PAGE, /\|\| \(!!problems && problems\.none\) \|\|/, 'no empty box under it');
  assert.match(CSS, /\.tool-head \.tool-state\.fetched-open,\n\.tool-head \.tool-state\[data-opens\] \{\n\s*cursor: pointer;\n\s*text-decoration: underline;/);
  assert.match(CSS, /body \.tool\.tool-line > \.tool-head \.chev,\nbody \.tool\.tool-line > \.tool-body \{\n\s*display: none;/, 'no arrow and nothing to open');
  assert.match(PAGE, /if \(entry\.el\.classList\.contains\('tool-line'\) && !\(e\.target\.closest && e\.target\.closest\('a\[href\], \.file-link, \.fetched-open'\)\)\) e\.stopPropagation\(\);/,
    'a click on the line does not open it');
});

test('getDiagnostics: the problems show without a count or an OUT label, the arrow only while pointed at', () => {
  assert.match(CSS, /body \.tool\.diag-row \.tool-out > \.tool-row-label \{\n\s*position: absolute;\n\s*width: 1px;\n\s*height: 1px;\n\s*padding: 0;\n\s*overflow: hidden;\n\s*clip-path: inset\(50%\);/,
    'hidden from sight, still read by a screen reader');
  assert.match(PAGE, /entry\.el\.classList\.toggle\('tool-card', \(!!problems && problems\.rows\.length > 0\) \|\| \(!!review && !!review\.view\)\);/, "the panel look's hook (problemsRow)");
  assert.match(CSS, /body \.tool\.tool-card\.open > \.tool-head:not\(:hover\):not\(:focus-visible\) \.chev::before \{\n\s*opacity: 0;/);
});

/* ---------- a ReportFindings call ---------- */

const finding = (over = {}) => ({ file: 'bad.ts', line: 1, summary: 'The constant total is typed number but holds a string', failure_scenario: 'Importing total yields a string', ...over });
const review = (findings, result, over = {}) => ({ kind: 'tool', name: 'ReportFindings', state: 'done',
  input: JSON.stringify({ findings }, null, 2), result: result === undefined ? P.reviewResult(findings.length) : result, ...over });
const inFolder = (p) => p.replace(/^\/w\//, '');

test('ReportFindings: the input is read as the Claude Code panel reads it, or not at all', () => {
  assert.equal(P.readFindings(JSON.stringify({ findings: [finding()] })).length, 1);
  assert.equal(P.readFindings(JSON.stringify({ level: 'high', findings: [finding({ severity: 'nit', category: 'correctness', verdict: 'CONFIRMED', outcome: 'skipped', short_summary: 's' })] })).length, 1);
  for (const [bad, why] of [
    [{ findings: [finding({ failure_scenario: undefined })] }, 'a failure scenario is needed'],
    [{ findings: [finding({ severity: 'Important' })] }, 'a severity is one of the panel\'s, as written'],
    [{ findings: [finding({ line: '1' })] }, 'a line is a number'],
    [{ findings: [finding({ file: '' })] }, 'a file is named'],
    [{ findings: [finding({ file: 'x'.repeat(201) })] }, 'a file of at most 200 characters'],
    [{ findings: [finding({ category: 'c'.repeat(41) })] }, 'a category of at most 40'],
    [{ findings: [finding({ summary: null })] }, 'a summary is text'],
    [{ findings: Array.from({ length: 33 }, () => finding()) }, 'at most 32'],
    [{ level: 2, findings: [] }, 'a level is text'],
    [{ findings: 'x' }, 'findings are a list'],
  ]) assert.equal(P.readFindings(JSON.stringify(bad)), null, why);
  assert.equal(P.readFindings('{ "findings": [ {"file"'), null, 'an input cut short');
});

test('ReportFindings: the row is Report findings, its count at the right, and the card only once the call is done', () => {
  const r = P.codeReview(review([finding({ severity: 'nit' })]), inFolder, true);
  assert.deepEqual([r.head, r.view.label, r.view.output], [{ name: 'Report findings', summary: '' }, '1 finding', false]);
  assert.equal(P.codeReview(review([finding(), finding()]), inFolder, true).view.label, '2 findings');
  assert.deepEqual(P.codeReview(review([finding()], '', { state: 'running' }), inFolder, true), { head: { name: 'Report findings', summary: '' }, view: null });
  assert.equal(P.codeReview(review([finding()], 'boom', { state: 'error' }), inFolder, true).view, null);
  assert.equal(P.codeReview(review([finding({ severity: 'bogus' })]), inFolder, true).view, null, 'an input the panel does not read is the call\'s own row');
  assert.equal(P.codeReview({ name: 'Read', state: 'done' }), null);
  const none = P.codeReview(review([]), inFolder, true).view;
  assert.deepEqual([none.label, none.findings, none.output], ['No findings', [], false], 'No findings, a line that opens the input');
  assert.equal(P.codeReview(review([finding()], 'Reported to the user.'), inFolder, true).view.output, true, 'a result of its own shows under the findings');
  assert.equal(P.codeReview(review([{ ...finding(), outcome: 'fixed' }]), inFolder, true).view.findings[0].severity.word, 'Fixed', 'a report after fixes is a card too');
});

test('ReportFindings: each finding\'s number, place, folder and severity as the card writes them', () => {
  const v = P.findingsView([
    finding({ severity: 'nit' }),
    finding({ file: '/w/src/app.ts', line: 12, severity: 'important' }),
    finding({ file: '/elsewhere/x.ts', line: 0, severity: 'pre_existing', category: 'error_handling' }),
    finding({ file: 'src/a.js', category: 'security', severity: 'important' }),
    finding({ file: 'b.js', outcome: 'no_change_needed' }),
    finding({ file: 'c.js', outcome: 'skipped', verdict: 'PLAUSIBLE', category: 'REVIEW.md' }),
  ], P.reviewResult(6), inFolder, true);
  const f = v.findings;
  assert.deepEqual([f[0].number, f[0].place, f[0].path, f[0].line, f[0].folder], [1, 'bad.ts:1', 'bad.ts', 1, '']);
  assert.deepEqual([f[1].place, f[1].path, f[1].folder], ['app.ts:12', 'src/app.ts', 'src'], 'a file in the folder is named from it, its folder after it');
  assert.deepEqual([f[2].place, f[2].path, f[2].folder], ['x.ts', '', '/elsewhere'], 'one outside it is no link, and line 0 is no line');
  assert.deepEqual(f.map((x) => x.severity), [
    { word: 'Nit', also: [], kind: '' },
    null,
    { word: 'Pre-existing', also: [], kind: '' },
    { word: 'Security', also: [], kind: 'important' },
    { word: 'No change needed', also: [], kind: 'no_change_needed' },
    { word: 'REVIEW.md · Ungraded', also: ['skipped', 'plausible'], kind: '' },
  ], 'an important finding has no words, a security one a red dot, one dealt with how');
  assert.deepEqual([f[2].said.label, f[3].said.label, f[0].said.label], ['Error handling:', '', ''], 'a category before the summary, but not one the severity names');
  assert.equal(P.findingsView([finding()], 'x', inFolder, false).findings[0].path, '', 'a page with no folder links no file');
});

test('ReportFindings: the summary\'s Fix, and what folds behind Show more', () => {
  const [one] = P.findingsView([finding({ summary: 'Total is a string. Fix: `total = 12`', severity: 'nit' })], '', inFolder, true).findings;
  assert.deepEqual([one.said, one.fix], [{ label: '', text: 'Total is a string.' }, { label: 'Fix:', text: '`total = 12`' }]);
  assert.deepEqual([one.scenario, one.scenarioFolds], [{ label: 'Failure scenario:', text: 'Importing total yields a string' }, true]);
  assert.equal(P.findingsView([finding({ severity: 'important' })], '', inFolder, true).findings[0].scenarioFolds, false, 'an important one shows its failure scenario');
  const five = P.findingsView(Array.from({ length: 5 }, () => finding({ severity: 'nit' })), '', inFolder, true);
  assert.deepEqual([five.findings.map((x) => x.folded), five.more], [[false, false, false, true, true], '2 more findings']);
  const four = P.findingsView(Array.from({ length: 4 }, () => finding({ severity: 'nit' })), '', inFolder, true);
  assert.deepEqual([four.findings.some((x) => x.folded), four.more], [false, 'Show more'], 'one more is shown, not folded');
  const late = P.findingsView([...Array.from({ length: 5 }, () => finding({ severity: 'nit' })), finding({ severity: 'important' })], '', inFolder, true);
  assert.equal(late.findings.filter((x) => !x.folded).length, 6, 'every important one is shown');
});

test('ReportFindings: the card drawn: a row each, the place a link to the file at its line, and Show more with Open in editor', () => {
  const doc = makeDoc();
  const box = doc.createElement('div');
  const view = P.findingsView([finding({ severity: 'nit' })], P.reviewResult(1), inFolder, true);
  const more = P.findingsInto(box, view);
  const [link] = byClass(box, 'file-link');
  assert.deepEqual([link.tagName, link.textContent, link.dataset.path, link.dataset.line], ['A', 'bad.ts:1', 'bad.ts', '1']);
  assert.deepEqual(byClass(box, 'finding-severity').map((s) => [s.textContent, s.dataset.kind]), [['Nit', '']]);
  assert.equal(byClass(box, 'finding-number')[0].textContent, '1 ');
  const texts = byClass(box, 'finding-text');
  assert.deepEqual(texts.map((t) => t.textContent), ['The constant total is typed number but holds a string', 'Failure scenario: Importing total yields a string']);
  assert.deepEqual(texts.map((t) => t.classList.contains('finding-folded')), [false, true], 'the failure scenario folds');
  assert.equal(box.classList.contains('folds'), true);
  assert.equal(byClass(box, 'findings-open')[0].textContent, 'Open in editor');
  P.foldFindings(box, more, false);
  assert.deepEqual([more.textContent, more.kids[1].className, box.classList.contains('unfolded')], ['Show more', 'codicon codicon-chevron-down', false]);
  P.foldFindings(box, more, true);
  assert.deepEqual([more.textContent, more.kids[1].className, box.classList.contains('unfolded')], ['Show less', 'codicon codicon-chevron-up', true]);
  const code = all(box).find((n) => n.tagName === 'CODE');
  assert.equal(code, undefined);
  const plain = doc.createElement('div');
  assert.equal(P.findingsInto(plain, P.findingsView([finding({ severity: 'important', summary: 'Uses `any`' })], '', inFolder, false)), null, 'nothing folds: no line under it');
  assert.deepEqual([byClass(plain, 'file-link').length, byClass(plain, 'findings-foot').length, plain.classList.contains('folds')], [0, 0, false]);
  assert.equal(all(plain).find((n) => n.tagName === 'CODE').textContent, 'any', 'inline code is code');
});

test('ReportFindings: the page draws the card in place of the input, its clicks open the input, and the CSS folds it', () => {
  assert.match(PAGE, /const reviewOf = hook\('findingsCard'\);\n\s*const review = reviewOf \? reviewOf\(item\) : null;/);
  assert.match(PAGE, /function findingsCard\(item\) \{\n\s*return P\.codeReview\(item, inFolder, CWDS\.length > 0\);/);
  assert.match(PAGE, /else if \(review && review\.view\) entry\.state\.textContent = review\.view\.label;/);
  assert.match(PAGE, /entry\.findingsMore = P\.findingsInto\(entry\.reviewBox, findings\);\n\s*P\.foldFindings\(entry\.reviewBox, entry\.findingsMore, !!entry\.findingsOpen\);/);
  assert.match(PAGE, /if \(t\.closest\('\.findings-more'\)\) \{ entry\.findingsOpen = !entry\.findingsOpen; P\.foldFindings\(entry\.reviewBox, entry\.findingsMore, entry\.findingsOpen\); return; \}/);
  assert.match(PAGE, /api\.postMessage\(\{ type: 'openToolPart', itemId: entry\.item\.id, part: 'input' \}\);\n\s*\}\);/);
  assert.match(PAGE, /entry\.bodyBox\.append\(entry\.todoBox, entry\.diffBox, entry\.reviewBox, entry\.inBox, entry\.outBox, entry\.endLine\);/,
    'the card before the IN and OUT boxes, which stay side by side');
  assert.match(PAGE, /\(reviewed && !review\.view\.output\);/, 'a result of its own shows under the findings');
  assert.match(CSS, /\.review-findings\.folds:not\(\.unfolded\) \.finding-folded \{\n\s*display: none;/);
  assert.ok(CSS.indexOf('.review-findings.folds:not(.unfolded) .finding-folded {') > CSS.indexOf('.review-findings.folds:not(.unfolded) .finding-text {'),
    'the rule that hides what folds comes after the one that cuts a paragraph at three lines, which would show it again');
  assert.match(CSS, /\.review-findings \.finding-severity\[data-kind="important"\] \{\n\s*--dot: var\(--fail\);/);
  assert.match(CSS, /\.review-findings \.finding-severity\[data-kind=""\]::before \{\n\s*content: none;/);
  assert.match(CSS, /\.review-findings \.finding-place > \.file-link \{\n\s*margin-right: 2px;\n\s*color: var\(--vscode-textLink-foreground\);/);
});

/* ---------- a WebFetch call ---------- */

test('Web fetch: an http or https address is a link in the colour of links, which the page\'s links open outside', () => {
  assert.equal(P.webAddress('https://example.com'), 'https://example.com');
  assert.equal(P.webAddress('http://example.com/a?b=1'), 'http://example.com/a?b=1');
  for (const no of ['ftp://example.com', 'example.com', 'javascript:alert(1)', '', null, 7]) assert.equal(P.webAddress(no), '', String(no));
  assert.match(PAGE, /const href = own && item\.name === 'WebFetch' \? P\.webAddress\(item\.summary\) : '';/, 'only on a Claude Code page (ownRow)');
  assert.match(PAGE, /const a = el\('a', 'web-link', entry\.summary\.textContent\);\n\s*a\.setAttribute\('href', href\);\n\s*entry\.summary\.replaceChildren\(a\);/);
  assert.match(PAGE, /else api\.postMessage\(\{ type: 'openLink', href: link\.getAttribute\('href'\) \}\);/, 'a link to a web page goes to the extension, which opens it');
  assert.match(CSS, /body \.tool-head \.tool-summary > a\.web-link \{\n\s*color: var\(--vscode-textLink-foreground\);\n\s*text-decoration: none;/);
});

test('Web fetch and Web search: the state stays at the end of the first line and the words wrap beside it, the address at any character, over chat.css, which wraps other rows\' parts', () => {
  const LOOK = fs.readFileSync(path.join(ROOT, 'media', 'claude-row-look.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  const HEAD = 'body[data-look="panel"] .tool:is([data-tool="WebFetch" i], [data-tool="WebSearch" i]) > .tool-head:not(:has(> .tool-dir:not([hidden])))';
  const at = LOOK.indexOf(`${HEAD} {`);
  assert.ok(at >= 0, 'a rule for the two rows\' heads');
  assert.match(LOOK.slice(at), /^[^{]*\{\s*flex-wrap: nowrap;\s*\}/);
  assert.match(LOOK, /body\[data-look="panel"\] \.tool\[data-tool="WebFetch" i\] > \.tool-head > \.tool-lead > \.tool-summary \{\s*word-break: break-all;\s*\}/);
  /* As specific as chat.css's rule that wraps a row's parts, (0,6,1), and in a sheet that comes after it. */
  assert.match(CSS, /body\[data-look="panel"\] :is\(\.tool:not\(\.mcp-row, \.mcp-call, \.diag-row, \.cc-shell, \.agent-row, \.bg-runs, \.asking, \[data-tool="ExitPlanMode"\]\), \.tool\.mcp-call\) > \.tool-head:not\(:has\(> \.tool-dir:not\(\[hidden\]\)\)\) \{\s*flex-wrap: wrap;/);
  const { at: order } = require('./page-order');
  assert.ok(order('claude-row-look.css') > order('chat.css'));
});

test('Web fetch: Fetched is underlined at the right end of a line with nothing to open', () => {
  assert.match(PAGE, /\|\| \(!!own && item\.name === 'WebFetch' && item\.fetched === true\)/);
  assert.match(PAGE, /if \(oneLine\) \{ entry\.head\.title = ''; entry\.head\.removeAttribute\('aria-expanded'\); \}/);
  assert.match(CSS, /\.tool-head \.tool-state\.fetched-open,\n\.tool-head \.tool-state\[data-opens\] \{\n\s*cursor: pointer;\n\s*text-decoration: underline;/);
});

/* ---------- a Codex page keeps its own ---------- */

test('a Codex page draws these as before: no Claude Code card, link or line', () => {
  assert.equal(pageHook({ AGENT: 'Codex' })('findingsCard'), null, 'findings are a card on a Claude Code page only');
  assert.equal(pageHook({ AGENT: 'OpenCode' })('findingsCard'), null);
  assert.match(PAGE, /const ownOf = hook\('ownCallRow'\);\n\s*const own = NEW_LOOK && ownOf \? ownOf\(item\) : null;/, 'the web link and Fetched line hang on ownRow, a Claude Code page\'s');
  assert.equal(pageHook({ AGENT: 'OpenCode' })('ownCallRow'), null);
  assert.match(PAGE, /const CODEX_CALL_NAMES = Object\.freeze\(\{ shell: 'Shell', apply_patch: 'Edit', todowrite: 'Update plan', websearch: 'Web search',/, 'Codex\'s web search row keeps its name');
  assert.equal(pageHook({ AGENT: 'Codex' })('wholeRowLine'), null, "the panel look's line, not a Codex page's");
});
