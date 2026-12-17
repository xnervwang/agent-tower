// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The room between a call's name and the file's name on a Read's, an Edit's, a Write's or a NotebookEdit's row that
 * draws no folder (a file at the top of the conversation's folder), on a Claude Code or OpenCode page
 * (media/tool-file-row.css): such a row's head is the run of text any row has there, as the Claude Code panel's new
 * look writes a row's head, the tool's name and the file's name in it, the file's name whole and wrapping between its
 * words; between the two, as on a row that shows its folder and as the panel leaves it after "Read " and its 3px
 * margin, a space in the name's own font and then 3px, with no other gap. The row is known by its tool, which chat.js
 * sets with the row's class, and not by the file's link, which comes later. A Codex page keeps its own rows.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { ORDER, at } = require('./page-order');

const MEDIA = path.join(__dirname, '..', '..', 'media');
const read = (f) => fs.readFileSync(path.join(MEDIA, f), 'utf8');
const SHEET = read('tool-file-row.css');
const PAGE = read('chat.js');

/* Each rule of a sheet: its selectors, split at top-level commas, and its declarations. */
function rules(css) {
  const flat = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const out = [];
  for (const m of flat.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const sel = m[1].trim().replace(/^@[^{]*$/, '');
    if (!sel) continue;
    out.push({ selectors: sel.split(/,(?![^(]*\))/).map((s) => s.trim()), body: m[2] });
  }
  return out;
}
const declared = (body, prop) => {
  const m = body.match(new RegExp(`(?:^|;)\\s*${prop}\\s*:\\s*([^;]+)`));
  return m ? m[1].trim() : null;
};

const PAGE_BODY = 'body:not([data-agent="Codex"])';
const TOOLS = ['Read', 'Edit', 'Write', 'NotebookEdit'];
/* The rows whose run other sheets lay out (claude-call-heads.css, claude-call-marks.css, claude-running-rows.css,
   claude-plan-states.css), and a call asking a question, which shows its name alone. */
const OWN = '.mcp-row, .mcp-call, .diag-row, .cc-shell, .agent-row, .bg-runs, .asking, [data-tool="ExitPlanMode"]';
const ROW = `${PAGE_BODY} .tool:not(${OWN}) > .tool-head:not(:has(> .tool-dir:not([hidden])))`;
const LEAD = `${ROW} > .tool-lead`;
const NAME = `${ROW}:has(> .tool-lead > .tool-summary:not(:empty)) > .tool-lead > .tool-name`;
const FOLDER_NAME = `${PAGE_BODY} .tool-head:has(> .tool-dir:not([hidden])) > .tool-lead > .tool-name`;
const ruleFor = (selector) => {
  const found = rules(SHEET).filter((r) => r.selectors.includes(selector));
  assert.equal(found.length, 1, `one rule for ${selector}`);
  return found[0];
};

test('on such a row the name and the file\'s name are one run of text, the file\'s name whole', () => {
  const r = ruleFor(LEAD);
  assert.equal(declared(r.body, 'display'), 'flow-root', 'a box of inline text, so that the row\'s own 6px gap is not between the two names');
  assert.equal(declared(r.body, 'flex'), '0 1 auto', 'as wide as its words, narrower where the row leaves less');
  assert.equal(declared(r.body, 'min-width'), '0');
  const parts = ruleFor(`${LEAD} > :is(.tool-name, .tool-summary):not([hidden])`);
  assert.equal(declared(parts.body, 'display'), 'inline');
  assert.equal(declared(parts.body, 'white-space'), 'normal', 'wrapping between its words');
  assert.equal(declared(parts.body, 'overflow'), 'visible', 'not cut');
  assert.equal(declared(parts.body, 'text-overflow'), 'clip');
});

test('the name has the 3px of a row that shows its folder, and before them a space in the name\'s own font', () => {
  assert.equal(declared(ruleFor(NAME).body, 'margin-right'), '3px');
  assert.equal(declared(ruleFor(FOLDER_NAME).body, 'margin-right'), '3px', 'the same as a row that shows its folder');
  const after = ruleFor(`${NAME}::after`);
  assert.equal(declared(after.body, 'content'), '" "', 'a plain space, the same character as the panel\'s "Read "');
  for (const p of ['font', 'font-family', 'font-size', 'font-weight', 'letter-spacing', 'word-spacing', 'width', 'margin', 'padding', 'display', 'position']) {
    assert.equal(declared(after.body, p), null, `the space keeps the name's ${p}`);
  }
});

test('the space is one the run may wrap at, as between any two words of it', () => {
  assert.equal(declared(ruleFor(`${NAME}::after`).body, 'white-space'), null);
});

test('the four tools\' rows are among them, by no name of their own, and only while no folder is drawn', () => {
  for (const sel of [LEAD, NAME, `${NAME}::after`]) {
    for (const t of TOOLS) assert.ok(!sel.includes(`[data-tool="${t}" i]`), `${t} is not left out of ${sel}`);
    assert.ok(sel.includes('.tool-head:not(:has(> .tool-dir:not([hidden])))'), 'only a row that draws no folder');
    assert.ok(sel.startsWith(PAGE_BODY), 'not on a Codex page');
  }
});

test('no rule of these waits for the file\'s link, which comes once the file is found to exist', () => {
  const ours = rules(SHEET).filter((r) => r.selectors.some((s) => s.startsWith(ROW)));
  assert.equal(ours.length, 5);
  for (const r of ours) for (const s of r.selectors) assert.ok(!/file-link/.test(s), s);
});

test('chat.js gives a row its tool on every Claude Code or OpenCode page, with the row\'s class, before it names the row', () => {
  assert.match(PAGE, /\n {2}const SR = AGENT !== 'Codex' && window\.ClaudeSearchRow \? window\.ClaudeSearchRow : null;\n/);
  assert.ok(at('claude-search-row.js') >= 0 && at('claude-search-row.js') < at('chat.js'), 'window.ClaudeSearchRow is there when chat.js starts');
  const start = PAGE.indexOf('entry.el.className = `tool tl state-');
  const mark = PAGE.indexOf("if (SR) entry.el.dataset.tool = String(item.name || '');", start);
  const named = PAGE.indexOf('entry.name.textContent = asking ? ', start);
  assert.ok(start > 0 && mark > start && named > mark, 'set in the same pass as the class, before the name');
  assert.ok(!/\b(?:await|then\(|setTimeout|requestAnimationFrame)\b/.test(PAGE.slice(start, mark)), 'nothing between them waits');
});

test('no sheet the page loads after tool-file-row.css lays out the lead again or gives the name another margin', () => {
  const later = ORDER.slice(ORDER.indexOf('tool-file-row.css') + 1).filter((f) => f.endsWith('.css'));
  assert.ok(later.includes('claude-row-look.css'), 'the sheets after it are known');
  const found = [];
  for (const f of later) {
    for (const r of rules(read(f))) {
      for (const s of r.selectors) {
        /* These rows are not a file's row, so the check skips them: an MCP call's row and a shell call's row
           (claude-call-heads.css, claude-call-marks.css), whose words are one run of text wrapping from the row's
           left, and a subagent's call row and a running background command's row (claude-running-rows.css), whose
           lead wraps the title under its name as the Claude Code panel's does. */
        if (/\.(?:mcp-row|mcp-call|cc-shell|agent-row|bg-runs)\b/.test(s)) continue;
        if (/\.tool-lead$/.test(s) && ['display', 'gap', 'column-gap', 'flex'].some((p) => declared(r.body, p) !== null)) found.push(`${f}: ${s}`);
        if (/\.tool-head[^,]*\.tool-name/.test(s) && (/::after\b/.test(s) || declared(r.body, 'margin-right') !== null || declared(r.body, 'margin') !== null)) found.push(`${f}: ${s}`);
      }
    }
  }
  assert.deepEqual(found, []);
});
