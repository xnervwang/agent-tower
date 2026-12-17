// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* Where a name on Claude Code's request card may wrap, as the Claude Code panel's new look breaks it
   (media/claude-name-breaks.js): the pieces of a name, the question of a request for an MCP tool with its tool and its
   server each in a block of its own, and the words of what the second answer allows; the page's rules for them
   (media/claude-look.css) and where the page puts them (media/chat.js). */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const NB = require('../../media/claude-name-breaks.js');
const pageFiles = require('../../src/ui/page-files');

const ROOT = path.join(__dirname, '..', '..');
const CSS = fs.readFileSync(path.join(ROOT, 'media', 'claude-look.css'), 'utf8');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');
const P = 'body:not([data-agent="Codex"])';
const CARD = `${P} .permission:not(.settled)`;
const RULE = 'mcp__claude-vscode__getDiagnostics';

/* A document of plain objects, enough for the file: elements with a class, attributes and children, text nodes. */
function fakeDoc() {
  const text = (t) => ({ nodeType: 3, data: String(t), get textContent() { return this.data; } });
  return {
    createTextNode: text,
    createElement(tag) {
      const attrs = {};
      return {
        nodeType: 1, tagName: tag.toUpperCase(), className: '', children: [],
        setAttribute(k, v) { attrs[k] = String(v); },
        getAttribute(k) { return Object.prototype.hasOwnProperty.call(attrs, k) ? attrs[k] : null; },
        get attrs() { return attrs; },
        append(...kids) { for (const k of kids) this.children.push(typeof k === 'string' ? text(k) : k); },
        get textContent() { return this.children.map((c) => c.textContent).join(''); },
      };
    },
  };
}
/* Nodes `list` written out as markup, an element's class and attributes in it, for the comparisons below. */
function markup(list) {
  return list.map((n) => {
    if (n.nodeType === 3) return n.data;
    const attrs = [...(n.className ? [`class="${n.className}"`] : []), ...Object.entries(n.attrs).map(([k, v]) => (v ? `${k}="${v}"` : k))];
    const head = `<${n.tagName.toLowerCase()}${attrs.length ? ` ${attrs.join(' ')}` : ''}>`;
    return n.tagName === 'WBR' ? head : `${head}${markup(n.children)}</${n.tagName.toLowerCase()}>`;
  }).join('');
}
/* Pieces or parts written with "|" where a line may start, [..] for a last name kept whole and {..} a whole word. */
const marked = (list) => list.map((p) => (p.row ? `[${marked(p.row)}]` : p.whole ? `{${p.t}}` : `${p.wbr ? '|' : ''}${p.t}`)).join('');

test('a name may wrap after each run of _ / ? & or :, and before each dot, as the panel breaks one', () => {
  assert.equal(marked(NB.pieces(RULE)), 'mcp__|claude-vscode__|getDiagnostics|', 'an MCP tool\'s rule after each "__", and at its end; not at its hyphen');
  assert.equal(marked(NB.pieces('getDiagnostics')), 'getDiagnostics|', 'one piece, a place to wrap at its end');
  assert.equal(marked(NB.pieces('https://example.com/a?b=c&d=e')), 'https://|example|.com/|a?|b=c&|d=e|', 'before a dot and after ?, &, : and /');
  assert.equal(marked(NB.pieces('/usr/local/bin/')), '/usr/|local/|bin/|', 'a leading slash keeps its first folder with it');
  assert.equal(marked(NB.pieces('src/**/')), 'src/**/|', 'no place to wrap before a run of asterisks');
  assert.equal(marked(NB.pieces('ab.cd')), 'ab|.cd|');
  assert.deepEqual(NB.pieces(''), []);
  assert.deepEqual(NB.pieces(undefined), []);
});

test('what the second answer allows keeps short words whole and breaks a long one where a name breaks', () => {
  assert.equal(marked(NB.ruleParts(RULE)), 'mcp__|claude-vscode__|getDiagnostics|', 'an MCP tool\'s rule, 34 characters, wraps after each "__"');
  assert.equal(marked(NB.ruleParts('npm test *')), '{npm} {test *}', 'words of up to 14 characters whole, " *" with the word before it');
  assert.equal(marked(NB.ruleParts('mcp__github__list_pull_requests')), 'mcp__|github__|list_|pull_|requests|');
  assert.equal(marked(NB.ruleParts('…/src/components/')), '…/|src/|[components/|]', 'a folder of 15 to 20 characters keeps its last name whole');
  assert.equal(marked(NB.ruleParts('a_very_long_name_x *')), '[a_|very_|long_|name_|x\u00a0*|]', 'its space before the final * kept: no place to wrap there');
  assert.equal(marked(NB.ruleParts('abc-defgh-ijklmno')), '[abc-defgh-ijklmno|]', 'a word of 15 to 20 characters with no slash is its last name');
  assert.equal(marked(NB.ruleParts('some-word-of-twenty-one')), 'some-word-of-twenty-one|', 'a longer one only where a name breaks');
  assert.equal(marked(NB.ruleParts('caf\u00e9/cr\u00e8me_br\u00fbl\u00e9e')), 'caf\u00e9/|cr\u00e8me_|br\u00fbl\u00e9e|', 'not all plain ASCII: no last name kept whole');
  const long = `${'x'.repeat(150)}/${'y'.repeat(60)}`;
  assert.deepEqual(NB.ruleParts(long), [{ t: long }], 'over 200 characters, left as it is');
  assert.deepEqual(NB.ruleParts(''), []);
});

test('the question of a request for an MCP tool has the tool, and "from" with the server, each in a block of its own', () => {
  const doc = fakeDoc();
  const nodes = NB.mcpQuestion(doc, 'getDiagnostics', 'claude-vscode');
  assert.equal(nodes.map((n) => n.textContent).join(''), 'Allow MCP tool getDiagnostics from claude-vscode?', 'its text reads as it shows');
  assert.equal(markup(nodes), 'Allow MCP tool <span data-tool-name><span class="perm-mono">getDiagnostics<wbr aria-hidden="true"></span></span> '
    + '<span data-tool-name>from <span class="perm-mono">claude-vscode</span>?</span>', 'no place to wrap between the server and "?"');
  const two = markup(NB.mcpQuestion(doc, 'list_pull_requests', 'github_mirror'));
  assert.equal(two, 'Allow MCP tool <span data-tool-name><span class="perm-mono">list_<wbr aria-hidden="true">pull_<wbr aria-hidden="true">requests<wbr aria-hidden="true"></span></span> '
    + '<span data-tool-name>from <span class="perm-mono">github_<wbr aria-hidden="true">mirror</span>?</span>', 'a name with underscores may wrap after each');
});

test('the nodes of what the second answer allows read as its words, each place to wrap hidden from a screen reader', () => {
  const doc = fakeDoc();
  const nodes = NB.ruleNodes(doc, RULE);
  assert.equal(nodes.map((n) => n.textContent).join(''), RULE);
  assert.equal(markup(nodes), 'mcp__<wbr aria-hidden="true">claude-vscode__<wbr aria-hidden="true">getDiagnostics<wbr aria-hidden="true">');
  assert.equal(markup(NB.ruleNodes(doc, 'npm test *')), '<span class="cc-rule-word">npm</span> <span class="cc-rule-word">test *</span>');
  assert.equal(markup(NB.ruleNodes(doc, '…/src/components/')), '…/<wbr aria-hidden="true">src/<wbr aria-hidden="true"><span class="cc-rule-row">components/<wbr aria-hidden="true"></span>');
});

/* The declarations of claude-look.css for `selector`, the later over the earlier, outside any @media block. */
function declOf(selector) {
  const text = CSS.replace(/\/\*[\s\S]*?\*\//g, '');
  const out = {};
  for (const m of text.matchAll(/([^{}@]+)\{([^{}]*)\}/g)) {
    if (!m[1].split(',').map((s) => s.trim().replace(/\s+/g, ' ')).includes(selector)) continue;
    for (const part of m[2].split(';')) {
      const at = part.indexOf(':');
      if (at > 0) out[part.slice(0, at).trim()] = part.slice(at + 1).trim();
    }
  }
  return out;
}

test('the page\'s rules: the question\'s blocks move whole while the card is open, a short word and a last name stay whole', () => {
  assert.deepEqual(declOf(`body[data-agent] .permission:not(.settled):not(.folded) .perm-title [data-tool-name]`), { display: 'inline-block', 'text-wrap': 'balance' },
    'as the panel sets its data-tool-name blocks in an open card\'s title');
  assert.deepEqual(declOf(`${CARD} .perm-actions > button[data-decision] .perm-words b .cc-rule-word`), { display: 'inline-block', 'white-space': 'nowrap' });
  assert.deepEqual(declOf(`${CARD} .perm-actions > button[data-decision] .perm-words b .cc-rule-row`), { display: 'inline-block', 'text-indent': '0' });
  assert.deepEqual(declOf(`${CARD} .perm-actions > button[data-decision="allowSession"]`), { 'overflow-wrap': 'anywhere' },
    'the second answer breaks a word with no place to wrap rather than run it under its arrow');
  assert.equal(declOf(`body[data-agent] .permission:not(.settled) .perm-title`)['overflow-wrap'], 'anywhere', 'the title, and so its blocks, as the panel\'s');
});

test('the page loads the file before chat.js and uses it on a Claude Code page only', () => {
  const scripts = pageFiles.SCRIPTS.map((s) => s[1]);
  assert.ok(scripts.indexOf('claude-name-breaks.js') >= 0 && scripts.indexOf('claude-name-breaks.js') < scripts.indexOf('chat.js'));
  assert.match(PAGE, /const NB = AGENT === 'Claude Code' && window\.ClaudeNameBreaks \? window\.ClaudeNameBreaks : null;/);
  assert.match(PAGE, /if \(p\.k === 'b' && NB\) s\.replaceChildren\(\.\.\.NB\.ruleNodes\(document, p\.t\)\);/, 'the bold name of the second answer');
  assert.match(PAGE, /NB \? NB\.mcpQuestion\(document, mcpAsk\.tool, mcpAsk\.server\)/, 'the question of an MCP tool\'s request');
});
