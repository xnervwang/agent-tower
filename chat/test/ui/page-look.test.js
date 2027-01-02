// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for what the chat page shows as the Claude Code panel does: a failed command's exit code, a long output folded
 * to its first lines, a file named with its folder, a call's input as name and value lines, Copy and Bookmark
 * under a reply, a reply's time and figures before its words, and the bookmarks listed with the user's messages on
 * a page with no Bookmarks panel (one in the sidebar).
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const P = require('../../media/chat.js');
const C = require('../../media/composer.js');
const chatText = require('./page-text');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = chatText.script();
const CSS = chatText.style();

test('a shell call that failed names its exit code from the first or last line of its output, as each agent writes it', () => {
  assert.equal(P.exitCode('Bash', 'Exit code 2\nls: cannot access x'), 2, 'Claude Code');
  assert.equal(P.exitCode('bash', 'ls: cannot access x\n\nExit code: 2\n'), 2, 'OpenCode');
  assert.equal(P.exitCode('exec_command', 'boom\nExit code 127'), 127, 'Codex');
  assert.equal(P.exitCode('shell', 'Error: Exit code 1\n'), 1);
  assert.equal(P.exitCode('Bash', 'Exit code 0'), null, 'zero is no failure');
  assert.equal(P.exitCode('Bash', 'a\nExit code 3 was printed by the test\nb'), null, 'a line in the middle of the output is output');
  assert.equal(P.exitCode('Read', 'Exit code 2'), null, 'only a shell call');
  assert.ok(P.isShell('Bash') && P.isShell('local_shell') && !P.isShell('Grep'));
  assert.match(PAGE, /const code = item\.state === 'error' \? \(given != null \? given : P\.exitCode\(item\.name, item\.result\)\) : null;/);
  assert.match(CSS, /\.exit-code \{[\s\S]*?margin-left: auto;[\s\S]*?color: var\(--vscode-errorForeground\);/);
  assert.match(CSS, /\nbody \.tool-head \.exit-code \{\n\s*order: 8;\n\s*margin-left: 0;/,
    'on every page it ends the row, after the arrow and the buttons');
});

test("a failed command's output leaves out the exit code its row ends with, on every page", () => {
  assert.equal(P.exitLess('Bash', 'Exit code 3'), '', 'that line was all of it');
  assert.equal(P.exitLess('Bash', 'Exit code 1\nls: cannot access x'), 'ls: cannot access x', 'Claude Code, first');
  assert.equal(P.exitLess('bash', 'ls: cannot access x\n\nExit code: 2\n'), 'ls: cannot access x', 'OpenCode, last, with the blank line before it');
  assert.equal(P.exitLess('Bash', 'a\nExit code 3 was printed by the test\nb'), 'a\nExit code 3 was printed by the test\nb', 'a line in the middle is output');
  assert.equal(P.exitLess('Bash', 'Exit code 0\nok'), 'Exit code 0\nok', 'zero is no failure');
  assert.equal(P.exitLess('Read', 'Exit code 2'), 'Exit code 2', 'only a shell call');
  assert.match(PAGE, /entry\.exitAtEnd = code != null;/, "a Codex page's too");
  assert.match(PAGE, /if \(entry\.exitAtEnd\) result = P\.exitLess\(it\.name, result\);/, 'the output shown leaves it out, also once all of it shows');
  assert.match(PAGE, /const output = entry\.exitAtEnd \? P\.exitLess\(item\.name, result\) : result;/);
  assert.match(PAGE, /entry\.outBox\.hidden = !\(output \|\| feedback\) \|\| \(!!todos && item\.state !== 'error'\) \|\| silent \|\| quiet \|\|/,
    'and the row shows only its command when that was all, or all but the sentence an agent gives for printing nothing');
  assert.match(PAGE, /const SILENT_SHELL = Object\.freeze\(\{ 'Claude Code': \/\^\\\(\(\?:Bash\|PowerShell\) completed with no output\\\)\$\/, OpenCode: \/\^\\\(no output\\\)\$\/, Codex: \/\^\$\/ \}\);/, "each agent's sentence for it, Codex's none");
});

test('a command row starts open, closed while its permission request waits, as the Claude Code panel\'s new look draws a Bash row, on every page', () => {
  assert.equal(P.outputFold, undefined, 'no fold of its own that keeps the last lines');
  assert.match(PAGE, /if \(!shut && P\.isShell\(item\.name\) && !named && !entry\.shownOnce && prompt == null && !asking\) \{ entry\.shownOnce = true; setOpen\(entry, true\); \}/, 'a command row starts open');
  assert.match(PAGE, /const shut = P\.isShell\(item\.name\) && !named && prompt == null && !asking;\n[^\n]*\n\s*const heldShut = waiting && !\(HR && HR\.waitsFolded\(card\)\);\n\s*if \(shut && entry\.held !== heldShut\) \{ entry\.held = heldShut; setOpen\(entry, !heldShut\); \}/,
    'in the new look it is open but while its permission request waits with its card open, and opens again once that is answered or folded');
  assert.match(PAGE, /else if \(shut && \(!entry\.open \|\| \(EFOLD && heldShut\)\) && \(waiting \|\| item\.state === 'running'\)\) entry\.state\.textContent = 'Command';/,
    '"Command ›" on a closed one while it waits or runs; on a Claude Code or OpenCode page also on an open one while it waits with its card open (claude-command-fold.test.js)');
  assert.match(PAGE, /if \(\(item\.name === 'Write' \|\| item\.name === 'Edit'\) && PLAN_FILE\.test\(path\)\) return \{ name: item\.name, summary: 'plan', planFile: true \};/, "a plan's file is \"Write plan\" in the new look");
  assert.match(PAGE, /entry\.shownOnce = true; if \(!\(own && own\.planFile\)\) setOpen\(entry, true\);/, 'and its row stays closed');
  assert.match(PAGE, /if \(item\.name === 'ExitPlanMode'\) return planRow\(item\);/, 'the call that presents it is "Claude’s plan" and its title (planRow)');
});

test("a long command output shows its first five lines, a count of the rest and Open in editor, on every page", () => {
  const lines = (n) => Array.from({ length: n }, (_, i) => `l${i + 1}`).join('\n');
  assert.equal(P.headFold(lines(P.HEAD_SHOWN + 3)), null, 'up to three lines past the five it shows whole');
  assert.deepEqual(P.headFold(`${lines(29)}\n`), { head: 'l1\nl2\nl3\nl4\nl5', hidden: 24 }, 'as the Claude Code panel shows a grep of 29 lines: 24 more lines');
  /* A Claude Code or OpenCode page folds a command that did not fail as the Claude Code panel does (claude-out-fold.test.js). */
  assert.match(PAGE, /const foldOf = \(text\) => \{\n\s*if \(!CF\) return P\.headFold\(text\);\n\s*const base = OH \? OH\.fold\(command, text, CF\.foldOf\(command, text, ps\)\) : CF\.foldOf\(command, text, ps\);\n\s*return diffKinds \? OD\.fold\(command, text, base\) : base;\n\s*\};/, "any other page's, and a failed command's");
  assert.match(PAGE, /let fold = shell && !entry\.outAll && !live \? foldOf\(result\) : null;/, "a Codex page's too, only a command, until the button shows it all");
  assert.ok(!PAGE.includes('outTail'), 'no last lines after the count');
  assert.match(PAGE, /entry\.outOpen = el\('button', 'out-open', 'Open in editor'\);/);
  assert.match(PAGE, /if \(entry\.item\) api\.postMessage\(\{ type: 'openToolPart', itemId: entry\.item\.id, part: 'output' \}\);/, 'it opens the whole output, as a click on a cut box does');
  assert.match(PAGE, /entry\.outOpen\.hidden = !\(shell && \(fold \|\| \(entry\.outAll && foldOf\(result\)\)\)\);/, 'only on a long one, and still once it all shows');
  assert.match(CSS, /\.out-open \{[\s\S]*?margin: 0 4px 0 auto;[\s\S]*?text-decoration: underline;/, 'at the right, underlined');
  assert.match(CSS, /\nbody:not\(\.vscode-high-contrast\) \.tool\.cc-shell > \.tool-body \{\n\s*border-color: transparent;/, 'in one well without a frame');
});

test('a file on a row is named by its name and then its folder', () => {
  assert.deepEqual(P.pathParts('expenses/report.py'), { name: 'report.py', dir: 'expenses' });
  assert.deepEqual(P.pathParts('report.py'), { name: 'report.py', dir: '' });
  assert.deepEqual(P.pathParts('/etc/hosts'), { name: 'hosts', dir: '/etc' });
  assert.deepEqual(P.pathParts('/hosts'), { name: 'hosts', dir: '/' });
  assert.deepEqual(P.pathParts('C:\\work\\a\\b.txt'), { name: 'b.txt', dir: 'C:\\work\\a' });
  assert.match(PAGE, /put\(entry\.summary, \(ccShell \? commandShown : String\)\(parts \? parts\.name \+ parts\.rest : said\)\);/);
});

test("the folder a command's request runs in is written whole on its card, not as a file's name and then its folder", () => {
  assert.equal(P.folderLine('/w'), 'in /w', 'a folder at the top of the disk reads as its path, not "in w /"');
  assert.equal(P.folderLine('/home/u/budget/'), 'in /home/u/budget');
  assert.equal(P.folderLine('C:\\work\\budget'), 'in C:\\work\\budget');
  assert.equal(P.folderLine('/'), 'in /');
  assert.match(PAGE, /if \(!req\.path && req\.cwd && req\.command && !decided\) \{\n\s*entry\.path\.replaceChildren\(document\.createTextNode\(P\.folderLine\(inFolder\(req\.cwd\)\)\)\);/,
    'the card writes it so');
});

test("a call's input shows a command as typed and one-line arguments as name: value lines, anything else as its JSON", () => {
  assert.equal(P.inputText('{"command":"ls -la"}'), 'ls -la');
  assert.equal(P.inputText('{\n  "file_path": "/a/b.py",\n  "offset": 10\n}'), 'file_path: /a/b.py\noffset: 10');
  const multi = '{\n  "content": "a\\nb"\n}';
  assert.equal(P.inputText(multi), multi, 'a value of several lines keeps the JSON');
  assert.equal(P.inputText('{"edits":[1,2]}'), '{"edits":[1,2]}');
  assert.equal(P.inputText('not json…'), 'not json…', 'a clipped input as it is');
});

test('a reply has Copy and Bookmark under it once its turn has ended, and the bookmarks given to the list of your messages are listed there', () => {
  assert.match(PAGE, /host\.copyBtn = actButton\('reply-copy', 'copy', REPLY_COPY\);/);
  assert.match(PAGE, /const replyCopy = hook\('replyCopy'\);\n\s*const REPLY_COPY = replyCopy \? replyCopy\(\) : 'Copy response', REPLY_COPY_NAME = replyCopy \? REPLY_COPY : `\$\{REPLY_COPY\} to clipboard`;/);
  assert.match(PAGE, /function replyCopy\(\) \{\n\s*return 'Copy the reply';/, "an OpenCode page's words (opencode-chat.js)");
  assert.match(PAGE, /const markTip = hook\('markTip'\);\n\s*host\.markBtn = actButton\('reply-mark', 'bookmark', markTip \? markTip\(false\) : 'Bookmark the reply'\);/);
  assert.match(PAGE, /function markTip\(on\) \{\n\s*return on \? 'Remove bookmark' : 'Bookmark response';/);
  assert.match(PAGE, /keep\(\{ bookmarks: \[\.\.\.marked\]\.slice\(-200\) \}\);/, 'the page state keeps the bookmarks');
  const items = [{ id: 'i1', kind: 'user', text: 'hi', at: 1 }, { id: 'i2', kind: 'text', text: '## Why it failed\nThe float.', at: 2 },
    { id: 'i3', kind: 'text', text: 'not marked', at: 3 }];
  assert.deepEqual(C.outlineRows(items, new Set(['i2'])).map((r) => [r.kind, r.label]), [['user', 'hi'], ['bookmark', 'Why it failed']]);
  assert.deepEqual(C.outlineRows(items).map((r) => r.kind), ['user'], 'no bookmarks, no rows for replies');
  assert.deepEqual(C.outlineRows(items, ['i3']).map((r) => r.kind), ['user', 'bookmark'], 'an array works too');
});

test("on every agent's page a reply's time, and on the turn's last reply its figures, form one line under the reply's text", () => {
  const block = CSS.slice(CSS.indexOf('\nbody .msg.reply.tl {'));
  assert.ok(!CSS.includes('body[data-look="panel"] .msg.reply.tl'), 'a Codex page too');
  assert.match(block, /^\nbody \.msg\.reply\.tl \{\n  padding: 10px 0 8px;\n\}/);
  assert.match(block, /body \.msg\.reply\.tl:not\(\.remark\) > \.meta \{\n  float: none;\n  display: block;\n  box-sizing: border-box;\n  height: 20px;\n  margin: 3px 0 0;\n  overflow: hidden;\n  font-family: var\(--mono\);\n  font-size: var\(--at-stamp-size\);\n  line-height: 20px;\n  color: var\(--at-ink-read\);\n  opacity: var\(--at-stamp-opacity\);\n  white-space: nowrap;\n  text-overflow: ellipsis;\n\}/,
    'one line 20px high, 3px under the words, in the stamp\'s type and ink, ending in an ellipsis rather than wrap');
  assert.match(block, /body \.msg\.reply\.tl:not\(\.remark\) > \.meta :is\(\.stamp, \.time, \.elapsed, \.figures, \.call-figures, \.fig, \.dur, \.fig-sep, \.dur-sep\) \{\n  opacity: 1;\n  white-space: nowrap;\n\}/,
    'its parts at full opacity, as the line itself is faded, and kept on one line');
  assert.ok(!/--meta-drop/.test(CSS.replace(/\/\*[\s\S]*?\*\//g, '')), 'nothing drops it onto a heading\'s baseline');
  assert.match(block, /body \.msg\.reply\.tl > \.reply-acts \{\n  margin-top: 4px;/, 'Copy and Bookmark under the reply');
  assert.match(block, /body \.msg\.reply\.tl\.remark > \.meta \{\n  float: left;\n  display: block;\n  height: 19\.5px;\n  margin: 0 6px 0 0;\n  line-height: 19\.5px;\n\}/,
    'a remark\'s time comes first on the first line of its text, one line high');
  assert.match(PAGE, /const stampLine = words && n\.querySelector\(':scope > \.meta'\);\n\s*const said = words && words\.previousElementSibling;\n\s*const head = said && said\.getAttribute\('data-conversation-role'\) != null \? said : words;\n\s*if \(stampLine && stampLine\.nextElementSibling !== head\) head\.before\(stampLine\);/,
    'chat.js puts a reply\'s time line before its words, a remark\'s too, on every page, and on a Codex page before the heading only a screen reader reads right before them');
  assert.doesNotMatch(PAGE, /META_OVER/, 'whatever the agent');
  assert.match(PAGE, /entry\.el = el\('div', 'msg reply tl'\);\n\s*const \{ meta, time, stamp \} = metaRow\('', true\);\n\s*entry\.meta = meta;\n\s*entry\.time = time;\n\s*entry\.stamp = stamp \|\| null;\n\s*entry\.body = el\('div', 'md'\);[\s\S]{0,340}\n\s*entry\.el\.append\(meta, entry\.body\);\n\s*break;/,
    'the time comes before the words in the row on a Claude Code, OpenCode or Codex page');
});

test('an answered request leaves no row once its call has a row of its own', () => {
  assert.match(PAGE, /entry\.el\.hidden = decided && \(item\.decision === 'allowOnce' \|\| item\.decision === 'allowSession' \|\| \(!!item\.toolItem && nodes\.has\(item\.toolItem\)\)\);/);
});

test('the message box and an open request grow with the panel up to 1280px on the three agents\' pages', () => {
  assert.match(CSS, /--dock: 960px;/);
  assert.match(CSS, /#dock \{\n\s*position: relative;\n\s*max-width: var\(--box-dock, var\(--dock\)\);/);
  assert.match(CSS, /\nbody \{\n\s*--dock: 1280px;\n\s*--ask-w: min\(var\(--box-dock, var\(--dock\)\), calc\(100% \+ 35px - var\(--page-side\) \+ var\(--sb, 0px\)\)\);/, 'a Codex page\'s too');
});

test('a page fills the panel: the log from the message box\'s left edge to its right padding, the open request over the message box, and replies as wide as the log', () => {
  assert.match(CSS, /\nbody #log \{\n\s*padding-left: max\(var\(--page-side\), calc\(\(100% - var\(--dock\)\) \/ 2\)\);\n\}/, 'on a Codex page too');
  assert.match(CSS, /\nbody #pinned \{\n\s*left: max\(var\(--page-side\), calc\(\(100% - var\(--dock\)\) \/ 2\)\);\n\}/);
  assert.match(CSS, /\nbody \.question:not\(\.settled\) \{\n\s*align-self: flex-start;\n\s*width: var\(--ask-w\);\n\s*max-width: none;\n\s*margin-left: var\(--ask-l\);\n\s*margin-right: calc\(100% - var\(--ask-w\) - var\(--ask-l\)\);/);
  assert.doesNotMatch(CSS, /--at-measure/, 'no cap on a reply\'s line length but the log\'s');
  assert.match(CSS, /\nbody \.msg\.reply \.md > :is\(p, ul, ol, h1, h2, h3, h4, h5, h6, blockquote\) \{\n {2}max-width: none;\n\}/, 'on every agent\'s page, a Codex page\'s too');
  assert.doesNotMatch(CSS, /@container middle \(min-width: 1050px\)/, 'no centred column at any width');
});

test('a quiet reply shows as written, a SendMessage sender is no link, and the ring\'s hover lists the context by kind of token', () => {
  assert.match(PAGE, /if \(e\.item && e\.item\.quiet === true && !CM\) \{ e\.body\.textContent = e\.text; e\.body\.classList\.add\('plain'\); \}/);
  assert.match(PAGE, /const link = !!s\.sessionId \|\| s\.kind === 'subagent' \|\| s\.kind === 'job';\n\s*if \(link && p\.name\.getAttribute\('href'\) !== '#'\) p\.name\.setAttribute\('href', '#'\);\n\s*else if \(!link && p\.name\.getAttribute\('href'\) !== null\) p\.name\.removeAttribute\('href'\);/);
  assert.match(PAGE, /return d\.session \? \{ post: \{ type: 'openConversation', sourceId: d\.source \|\| '', sessionId: d\.session \} \} : null;/, 'a click opens only a sender with a session, or a subagent\'s card or a session\'s row on the map');
  assert.match(PAGE, /const peer = target\.closest\('a\.peer-name'\);\n\s*if \(peer\) \{\n\s*e\.preventDefault\(\);\n\s*openSender\(peer\);/);
  assert.match(CSS, /a\.peer-name:not\(\[href\]\) \{\n\s*color: var\(--vscode-foreground\);\n\s*cursor: default;/);
  /* The box over the ring lists them (media/composer.js contextBox, chat/test/ui/bottom-bar-cc.test.js), for an agent
     that gives no account of its context (chat/test/ui/context-usage-dialog.test.js). */
  assert.match(PAGE, /if \(m\.kinds\.length && !\(usage && caps\.contextUsage\)\) \{\n\s*const kinds = el\('div', 'ctx-kinds'\);/);
});

test("an open edit request shows the call's change in the card, and names the file and then its folder", () => {
  assert.match(PAGE, /const change = decided \? null : item\.change \|\| \(call && call\.item && call\.item\.change\) \|\| null;/);
  assert.match(PAGE, /entry\.el\.append\(meta, entry\.heading, entry\.what, entry\.boxes, entry\.desc, entry\.reason, entry\.detail, entry\.path, entry\.cardDiff, entry\.actions,/, 'above the answers');
  assert.match(CSS, /\.perm-diff \.diff-rows \{\n\s*max-height: 180px;/);
  assert.match(PAGE, /const asked = P\.pathParts\(inFolder\(req\.path \|\| ''\)\);/);
});

test('the model pill names the model and the effort, and the effort is picked under the models in the same popup', () => {
  assert.match(PAGE, /modelSel\.replaceChildren\(el\('span', 'model-name', name\), \.\.\.\(effort \? \[el\('span', 'model-effort', ` \$\{effort\.name\}`\)\] : \[\]\),/,
    'the effort after a space, as the Claude Code panel\'s pill writes "Opus 5.5 Medium"');
  assert.match(PAGE, /optionSels\.effort\.hidden = true;/, 'the drop-down list beside the pill is gone');
  assert.match(PAGE, /modelList\.replaceChildren\(\.\.\.titled\(out\)\);\n\s*renderEffort\(\);/, 'the popup draws the efforts with its models');
  assert.match(PAGE, /modelList\.replaceChildren\(\.\.\.titled\(CH\.listRows\([^\n]*\n\s*renderEffort\(\);/, 'a Codex page\'s too');
  assert.match(PAGE, /pickEffort\(b\.dataset\.effort\);/);
  assert.match(CSS, /#modelMenu \{\n\s*box-sizing: border-box;\n\s*width: min\(100%, 376px\);/);
});

test('a file picked with @ is marked in the box wherever its token stands as a word of its own', () => {
  const files = [{ rel: 'a/b.py' }, { rel: 'c.py' }, { rel: 'x.py', token: '@x.py#L3-5' }];
  assert.deepEqual(C.mentionRanges('see @a/b.py and @c.py, not x@a/b.py or @c.pyc', files), [{ start: 4, end: 11 }, { start: 16, end: 21 }]);
  assert.deepEqual(C.mentionRanges('@x.py#L3-5 here', files), [{ start: 0, end: 10 }], 'a range of lines keeps its token whole');
  assert.deepEqual(C.mentionRanges('no files', []), []);
  assert.match(PAGE, /const marked = CX \? \[\.\.\.picked, \.\.\.CX\.marks\(\)\] : picked;\n {4}const mentions = marked\.length \? C\.mentionRanges\(text, marked\) : \[\];/);
  assert.match(PAGE, /const ranges = command \? \[command, \.\.\.mentions\.filter\(\(r\) => r\.start >= command\.end\)\] : mentions;/, 'after the slash command at the start of the text, if there is one');
  assert.match(PAGE, /function saveDraft\(\) \{\n\s*clearTimeout\(draftTimer\);\n\s*draftTimer = 0;\n\s*paintMarks\(\);/, 'every change saved to the draft redraws the marks');
  assert.match(CSS, /\.input-marks \{[\s\S]*?color: transparent;[\s\S]*?pointer-events: none;/, 'the layer shows only its marks and never takes the pointer');
});

test('the pinned message shows two lines and an arrow that opens it, with a band of the page under it', () => {
  assert.match(PAGE, /pinMore\.hidden = !pinOpen && pinText\.scrollHeight <= pinText\.clientHeight \+ 1;/, 'the arrow only for a longer message');
  assert.match(PAGE, /if \(pinnedId !== e\.item\.id\) pinOpen = false;/, 'another message pinned starts folded');
  assert.match(CSS, /#pinned::after \{[^}]*height: 16px;\s*background: linear-gradient\(var\(--page-bg\) 50%, transparent\);/);
});

test('Esc closes the list of your messages before it stops the turn, a click elsewhere closes it, and the buttons move out from under it', () => {
  assert.equal(C.escapeAction({ outline: true, status: 'working' }), 'closeOutline');
  assert.equal(C.escapeAction({ menu: true, outline: true, status: 'working' }), 'closeMenu', 'an open list under the box first');
  assert.equal(C.escapeAction({ outline: false, status: 'working' }), 'abort');
  assert.match(PAGE, /if \(outlineOpen && !outlineEl\.contains\(e\.target\) && !navBtn\.contains\(e\.target\)\) closeOutline\(\);/);
  assert.match(CSS, /body\.outline-open \.user-actions \{\n\s*right: auto;\n\s*left: 8px;/);
});

test('the empty page stays put while a list opens over the message box, and its recent conversations say how long ago', () => {
  assert.match(CSS, /#welcome \{\n\s*position: absolute;\n\s*inset: 0 0 var\(--box-h, /);
  assert.ok(PAGE.includes("if (b.height && f.height) putVar(e, '--box-h', `${Math.round(b.bottom - f.top)}px`);"));
  assert.match(PAGE, /const ago = it\.at && KIT && typeof KIT\.age === 'function' \? KIT\.age\(it\.at, hostNow\(\)\) : '';/);
});

test('the / and @ lists show the letters typed so far in bold', () => {
  assert.match(PAGE, /row\.append\(matchName\(title \? '' : '\/', title \|\| it\.name, menu\.token\.query\), /);
  assert.match(PAGE, /box\.append\(`\$\{lead\}\$\{n\.slice\(0, at\)\}`, el\('b', 'menu-match', n\.slice\(at, at \+ q\.length\)\), n\.slice\(at \+ q\.length\)\);/);
  assert.match(CSS, /\.menu-match \{\n\s*font-weight: 700;/);
});

test("the empty page shows the mark of the conversation's own agent, and on Claude Code's page its official wordmark", () => {
  const { ChatPanel } = require('../../src/ui/chat-panel');
  const uri = (p) => ({ fsPath: p });
  const page = (engine) => ChatPanel.prototype.html.call({ vscode: { Uri: { joinPath: (b, ...q) => uri(path.join(b.fsPath, ...q)) } }, extensionUri: uri(ROOT),
    conversation: { engine, cwd: '' }, parentOf: () => null }, { asWebviewUri: (u) => `x://${u.fsPath}`, cspSource: 'x:' }, uri('/none'), uri('/none'), uri('/none'));
  const mark = (html) => /<div id="welcome"><div class="welcome-words"><div class="wordmark"><svg[^>]*>([\s\S]*?)<\/svg><span class="wordmark-name">/.exec(html)[1];
  /* The agents' official logos packed with Agent Tower, and Claude Code's official wordmark
     (chat/test/host/packed-logos.test.js checks the full drawings). */
  assert.match(page('claude'), /<div class="wordmark"><svg class="wordmark-graphic" role="img" aria-label="Claude Code" width="172" height="24" viewBox="0 0 172 24" fill="none"><path d="M4\.65938 16\.2682[^"]*" fill="#D97757"\/><path d="M49\.7578 4\.98526/, "Claude Code's wordmark, its starburst then its name");
  assert.doesNotMatch(page('claude'), /class="wordmark-name"/, 'with no name set in a font beside it');
  assert.match(mark(page('codex')), /^<svg class="mark-light" [^>]*><path\s+d="M13\.795 23\.856[^"]*"\s+fill="black"/, "a Codex page Codex's knot, black in a light theme");
  assert.match(mark(page('codex')), /<svg class="mark-dark" [^>]*><path\s+d="M13\.795 23\.856[^"]*"\s+fill="white"/, 'and white in a dark one');
  /* OpenCode's official logo packed with Agent Tower, the light theme's file and the dark one's, each shown in its own
     theme (chat.css .mark-light, .mark-dark). */
  const oc = mark(page('opencode'));
  for (const theme of ['light', 'dark']) {
    const file = fs.readFileSync(path.join(ROOT, 'images', 'logos', `opencode-${theme}.svg`), 'utf8');
    const inside = file.slice(file.indexOf('>') + 1, file.lastIndexOf('</svg>')).replace(/>\s+</g, '><').trim();
    assert.ok(oc.includes(`<svg class="mark-${theme}" width="24" height="24" viewBox="0 0 240 300" fill="none">${inside}</svg>`), `${theme}: ${oc}`);
  }
  assert.match(CSS, /body\.vscode-dark \.mark-light, body\.vscode-high-contrast:not\(\.vscode-high-contrast-light\) \.mark-light,\nbody:not\(\.vscode-dark\):not\(\.vscode-high-contrast\) \.mark-dark, body\.vscode-high-contrast-light \.mark-dark \{\n\s*display: none;/);
  assert.equal(mark(page('nobody')), mark(page('opencode')), 'an unknown agent gets OpenCode\'s, as its name');
});

test('a history button by the info button runs the host\'s /history, shown while the host offers it; a SendMessage sender without a name still reads well', () => {
  assert.match(PAGE, /historyBtn\.addEventListener\('click', \(\) => api\.postMessage\(\{ type: 'pageCommand', name: 'history' \}\)\);/);
  assert.match(PAGE, /historyBtn\.hidden = !hostCommands\.some\(\(c\) => c\.name === 'history'\);/);
  assert.match(PAGE, /\|\| \(s && !s\.sessionId \? 'another Claude Code session' : ''\);/);
  assert.equal(P.senderWords('en', 'another Claude Code session', false).full, 'Message from another Claude Code session');
});

test('every agent\'s empty page has its wordmark, its words and the latest conversations, a Codex page too', () => {
  const PANEL = fs.readFileSync(path.join(__dirname, '..', '..', 'src', 'ui', 'chat-panel.js'), 'utf8');
  assert.match(PANEL, /\n<div id="welcome"\$\{heldWelcome \? ' hidden data-held=""' : ''\}><div class="welcome-words"><div class="wordmark">\$\{wordmarkOf\(engine, agent\)\}<\/div><p>\$\{welcomeWords\(engine, agent\)\}<\/p><div id="recent" hidden><\/div><\/div><div id="learn" hidden><\/div><template id="agentMarks">\$\{engine === 'codex' \? AGENT_MARK_SET : ROW_MARK_SET\}<\/template><\/div>\n/);
  assert.match(PANEL, /postRecent\(changed = false\) \{\n\s*if \(!this\.recent\) return;/);
  assert.doesNotMatch(PANEL, /codexWelcome/);
});

test('on Codex\'s and Claude Code\'s pages a reply\'s Copy says Copy response, as in the Claude Code panel, and keeps its label while it shows a check for two seconds; on every page its row shows when idle only under the last reply', () => {
  const CSS = chatText.style();
  assert.match(PAGE, /if \(AGENT === 'OpenCode'\) \{ act\.title = 'Copied'; act\.setAttribute\('aria-label', 'Copied'\); \}\n\s+\/\*[^\n]*\n[^\n]*\*\/\n\s+if \(AGENT !== 'OpenCode'\) sayToReader\('Copied to clipboard'\);\n\s+setTimeout\(\(\) => \{[^}]*act\.title = act\.dataset\.words \|\| REPLY_COPY; act\.setAttribute\('aria-label', act\.dataset\.name \|\| REPLY_COPY_NAME\); \}, AGENT === 'OpenCode' \? 1500 : 2000\);/);
  assert.ok(CSS.includes('\nbody[data-look="codex"] .msg.reply.last-reply > .reply-acts > .reply-act,\nbody[data-agent][data-look="panel"] .msg.reply.last-reply.turn-tail > .reply-acts > .reply-act,\n'),
    'shown under the last reply when idle: on a Codex page under any last reply, on the other pages only under one that ends its turn');
  assert.match(CSS, /\.reply-acts \{\n\s+display: flex;\n\s+gap: 4px;\n\s+margin-top: 8px;\n\}/);
});
