// BSD 3-Clause License
// Copyright (c) 2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Each agent's marks on a chat page, and the words its message box asks in, for a conversation's page
 * (./chat-panel.js) and the chat sidebar's home page (../host/chat-sidebar.js), which must not load the chat page's code
 * to draw them. Each set is made the first time it is asked for and kept:
 *
 *   agentMarks()     each agent's official logo packed with Agent Tower (../host/logo.js logoFiles), by engine id
 *   rowMarks()       the letter icon in the agent's colour the session list draws beside a conversation with no tab
 *                    (../host/logo.js tabDrawings, its closed state), or the packed logo where there is none
 *   agentMarkSet(), rowMarkSet()   those marks as the <svg> elements, one per agent by its name (data-agent), that the
 *                    rows of an empty page's latest conversations start with once another agent's conversation is
 *                    among them (media/chat.js paintRecent): the letter icons, and on a Codex page, which marks its
 *                    rows with the agents' official logos as Codex's own page does, the packed logos
 *   askWords()       the message box's placeholder while it is empty and idle, Codex's aside (media/codex-chrome.js
 *                    placeholderOf)
 *
 * A logo or an icon with a drawing for each theme holds both, each shown in its own theme (chat.css .mark-light,
 * .mark-dark).
 */
const fs = require('fs');
const path = require('path');
const engineRegistry = require('../../../src/engines/registry');
const { logoFiles, tabDrawings } = require('../host/logo');

const ROOT = path.join(__dirname, '..', '..');

/* Agent `engine`'s official logo in the 24-unit box of the marks, on one line and without its title, which would show
   on hover; '' where Agent Tower packs none. */
function packedMark(engine) {
  const files = logoFiles(ROOT, engine);
  if (!files) return '';
  const one = (file, cls) => {
    let svg = '';
    try { svg = fs.readFileSync(file, 'utf8'); } catch (_) { return ''; }
    const open = /<svg\b[^>]*>/.exec(svg), vb = open && /viewBox="([^"]+)"/.exec(open[0]);
    const drawing = vb ? svg.slice(open.index + open[0].length, svg.lastIndexOf('</svg>')).replace(/<title\b[\s\S]*?<\/title>/g, '').replace(/\s*\n\s*/g, ' ').replace(/>\s+</g, '><').trim() : '';
    return drawing ? `<svg${cls ? ` class="${cls}"` : ''} width="24" height="24" viewBox="${vb[1]}" fill="none">${drawing}</svg>` : '';
  };
  return files.light === files.dark ? one(files.light, '') : one(files.light, 'mark-light') + one(files.dark, 'mark-dark');
}

let agents = null;
const agentMarks = () => agents || (agents = Object.freeze(Object.fromEntries(engineRegistry.PAGE_ENGINES.map((id) => [id, packedMark(id)]))));

/* Agent `engine`'s mark at the start of a row: its letter icon not started, or its packed logo where it has none. */
function rowMark(engine) {
  const drawn = tabDrawings(ROOT, engine);
  const closed = drawn && drawn.closed;
  if (!closed) return agentMarks()[engine];
  const one = (svg, cls) => String(svg).replace(/^<svg\b[^>]*>/, `<svg${cls ? ` class="${cls}"` : ''} width="24" height="24" viewBox="0 0 24 24" fill="none">`);
  return closed.light === closed.dark ? one(closed.light, '') : one(closed.light, 'mark-light') + one(closed.dark, 'mark-dark');
}

let rows = null;
const rowMarks = () => rows || (rows = Object.freeze(Object.fromEntries(engineRegistry.PAGE_ENGINES.map((id) => [id, rowMark(id)]))));

const markSet = (marks) => Object.keys(marks).map((id) => `<svg data-agent="${engineRegistry.labelOf(id)}" class="recent-mark" aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none">${marks[id]}</svg>`).join('');
let agentSet = null, rowSet = null;
const agentMarkSet = () => (agentSet === null ? (agentSet = markSet(agentMarks())) : agentSet);
const rowMarkSet = () => (rowSet === null ? (rowSet = markSet(rowMarks())) : rowSet);

/* Ask Claude on a Claude Code page, else Ask and the agent's name `agent`. */
const askWords = (engine, agent) => (engine === 'claude' ? 'Ask Claude' : `Ask ${agent}`);

module.exports = { agentMarks, rowMarks, agentMarkSet, rowMarkSet, askWords };
