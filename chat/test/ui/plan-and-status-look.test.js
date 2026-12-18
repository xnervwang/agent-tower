// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* Plan mode and the status lines of a Claude Code or OpenCode page as the Claude Code panel's new look draws them:
   going into plan mode is one line, a comment on a plan is numbered where it is in the plan's text, a compaction's line
   opens its summary, and a turn that only compacted or whose message a hook blocked has no figures line. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');
const CSS = fs.readFileSync(path.join(ROOT, 'media', 'chat.css'), 'utf8');

test('going into plan mode is "Plan mode" and then "Entered", with nothing to open', () => {
  assert.match(PAGE, /if \(item\.name === 'EnterPlanMode'\) return \{ name: 'Plan mode', summary: '', entered: true \};/);
  assert.match(PAGE, /else if \(own && own\.entered && item\.state === 'done'\) entry\.state\.textContent = 'Entered';/);
  assert.match(PAGE, /\|\| \(!!own && !!own\.entered && item\.state === 'done'\) \|\| \(reviewed && !review\.view\.output\);\n\s*entry\.el\.classList\.toggle\('bare-row', !!own && !!own\.entered && item\.state === 'done'\);/, 'no output box');
  assert.match(CSS, /\.tool\.bare-row > \.tool-head \.chev \{\n\s*display: none;/, 'and no arrow');
});

test("a comment on a plan keeps where it is, and is numbered there and in the card's list", () => {
  const PN = require('../../media/plan-notes.js');
  const NOTES = fs.readFileSync(path.join(ROOT, 'media', 'plan-notes.js'), 'utf8');
  assert.deepEqual([0, 1, 19, 20].map(PN.noteNumber), ['①', '②', '⑳', '(21)'], '① and on');
  assert.equal(PN.quoteOf('a'.repeat(90)), `"${'a'.repeat(80)}…"`);
  assert.match(NOTES, /const ADDED = 'button, \.code-lang, \.plan-note-mark, \.image-link, \.image-off';/, "a place counts the plan's text, not what the page adds to it");
  assert.match(NOTES, /o\.onAdd\(\{ selectedText: picked\.text, comment, start: picked\.start, end: picked\.end \}\);/, 'a comment carries where its words are');
  assert.match(NOTES, /at\.collapse\(false\);[\s\S]*at\.insertNode\(mark\);/, 'the number goes after the words');
  assert.match(NOTES, /win\.CSS\.highlights\.set\(HIGHLIGHT, new win\.Highlight\(\.\.\.ranges\)\)/, 'the words are lit without changing the text');
  assert.match(PAGE, /entry\.notes = PN\.attach\(entry\.body, holder, \{/, 'the plan card takes comments through the module the plan\'s tab uses');
  assert.match(PAGE, /api\.postMessage\(\{ type: 'planNote', requestId: ask\.item\.requestId, \.\.\.n \}\)/, 'and gives them to the host');
  assert.match(PAGE, /\} else if \(m\.type === 'planNotes'\) \{\n\s*notesFromHost\(String\(m\.requestId \|\| ''\), m\.notes\);/, "the host's list is the card's");
  assert.match(PAGE, /const ranges = PN\.paintMarks\(planBodies\(requestId\), notes\);/, 'marked in each copy of the plan on the page');
  assert.match(PAGE, /if \(entry\.noteMarks !== marked\) \{ entry\.noteMarks = marked; paintNoteMarks\(entry\.item\.requestId, notes\); \}/, 'drawn again when the comments change, and taken away with the request');
  assert.match(PAGE, /if \(e\.plan\) repaintPlanMarks\(e\);/, 'and when the plan is drawn again');
  assert.match(PAGE, /row\.append\(el\('span', 'plan-note-n', noteNumber\(i\)\)\);/, "the card's list says the same numbers");
  assert.match(CSS, /::highlight\(plan-notes\) \{/);
});

test("a compaction's line opens its summary in the new look, and says so with an arrow", () => {
  assert.match(PAGE, /line\.addEventListener\('click', \(\) => \{ if \(NEW_LOOK && !entry\.details\.hidden\) entry\.details\.open = !entry\.details\.open; \}\);/);
  assert.match(PAGE, /entry\.el\.className = `compaction status-\$\{item\.status\}\$\{item\.summary \? ' has-summary' : ''\}\$\{entry\.details\.open \? ' open' : ''\}`;/);
  assert.match(CSS, /\nbody \.compaction-summary > summary \{\n\s*display: none;/, 'in place of the Summary under it');
  assert.match(CSS, /\.compaction\.has-summary \.compaction-label::after \{\n\s*content: '\\eab6';/);
});

test('while it compacts the line says "Compacting conversation", the working line "Compacting…" and how long the turn has worked', () => {
  assert.match(PAGE, /item\.status === 'running' \? \(NEW_LOOK \? 'Compacting conversation' : 'Compacting the conversation…'\)/);
  assert.ok(PAGE.includes("const lead = compacting ? 'Compacting…' : AGENT === 'Claude Code' ? ccLead() : `${word}…`;\n      /* While Claude Code thinks without showing it, the panel adds \"thinking · N tokens\" after the time. */\n      const thinking = AGENT === 'Claude Code' && Number.isInteger(head.thinkingTokens) ? P.thinkingWords(head.thinkingTokens) : '';\n      paintWorking(lead, [P.workedWords(worked.ms), thinking].filter(Boolean).join(' · '), tail);"));
});

test("a call's row counts no lines, the date goes only where the day changes, and a selection says how many lines", () => {
  assert.match(PAGE, /\(result && !todos \? label : ''\)/, 'no "30 lines" at the end of a row');
  assert.ok(!PAGE.includes("`${lines} line${lines === 1 ? '' : 's'}`"), 'on any page');
  assert.match(PAGE, /if \(day !== last && last\) \{/, "not over the conversation's first message, on every agent's page");
  assert.match(CSS, /\nbody \.day-wave \{\n\s*height: 1px;\n\s*mask: none;/, 'between straight lines');
  assert.match(PAGE, /if \(NEW_LOOK && lineCount\) selBtn\.replaceChildren\(`\$\{lineCount\} line\$\{lineCount === 1 \? '' : 's'\}`, el\('span', 'sel-word', ' selected'\)\);\n[\s\S]{0,600}?\} else selBtn\.textContent = item\.label;/, '"3 lines selected"');
  const PANEL = fs.readFileSync(path.join(ROOT, 'src', 'ui', 'chat-panel.js'), 'utf8');
  assert.match(PANEL, /\.\.\.\(Number\(x\.startLine\) > 0 \? \{ startLine: Number\(x\.startLine\), endLine: Math\.max\(Number\(x\.startLine\), Number\(x\.endLine\) \|\| 0\) \} : \{\}\)/,
    'the host passes the lines on');
});

test('a turn that only compacted, whose message a hook blocked, or that holds nothing but your message, has no figures line, on every agent\'s page', () => {
  const only = /function notesOnly\(turn\) \{([\s\S]*?)\n  \}\n/.exec(PAGE)[1];
  assert.match(only, /if \(turn == null\) return false;/, 'a Codex page\'s too');
  assert.match(only, /if \(it\.kind !== 'compaction' && !\(it\.kind === 'other' && \(it\.otherKind === 'promptBlocked' \|\| \(it\.otherKind === 'localCommand' && \(!!it\.noteForm \|\| it\.commandAnswer === true \|\| it\.commandResult === true\)\)\)\)\) return false;/,
    'or one that holds only what a command you typed printed');
  assert.match(PAGE, /entry\.row\.classList\.toggle\('quiet', item\.quiet === true \|\| notesOnly\(item\.turn\)\);/);
  assert.match(only, /\n    \}\n    return true;$/, 'or one that holds nothing but your message, as a /compact reopened from its record does, its compaction coming after the turn');
  assert.doesNotMatch(only, /said/, 'no line of what happened needed for that');
});
