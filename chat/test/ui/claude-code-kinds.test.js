// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The kinds of the names and marks of code that highlight.js leaves without one, as the Claude Code panel's new look
 * tells them (media/claude-code-kinds.js, used by media/claude-card-diff.js linesOf and loaded by the page before it):
 * a name by where it stands, a run of marks by what it is, Python's minus before a number, its decorators and its
 * expressions in strings, and the built-in names of JavaScript, TypeScript and Python, on a change's lines and in a
 * reply's code blocks; other languages as they were.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const CK = require('../../media/claude-code-kinds.js');
const CD = require('../../media/claude-card-diff.js');
const { fakeEl } = require('./codex-fake-page');
const { at } = require('./page-order');

const ROOT = path.join(__dirname, '..', '..');
const SRC = fs.readFileSync(path.join(ROOT, 'media', 'claude-code-kinds.js'), 'utf8');
const CARD_DIFF = fs.readFileSync(path.join(ROOT, 'media', 'claude-card-diff.js'), 'utf8');
/* highlight.js's browser build, as the page loads it from Agent Tower's node_modules. */
const HLJS = path.join(ROOT, '..', 'node_modules', '@highlightjs', 'cdn-assets', 'highlight.min.js');
const hl = fs.existsSync(HLJS) ? require(HLJS) : null;
const NO_HL = !hl && 'no highlight.js here';

/* The pieces of each line of code block `code` in language `lang`, as blockHtml colours them: [text, kind] for each
   piece but spaces, '' for no kind. */
function kindsOf(code, lang) {
  const html = CD.blockHtml(hl, code, lang);
  const un = (s) => s.replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
  return html.split('\n').map((line) => {
    const out = [];
    const re = /<span class="cc-code-([^"]+)">([^<]*)<\/span>|([^<]+)/g;
    let m;
    while ((m = re.exec(line))) {
      const text = un(m[2] !== undefined ? m[2] : m[3]);
      for (const w of text.split(/(\s+)/)) if (w.trim()) out.push([w, m[1] || '']);
    }
    return out;
  });
}
/* The kind of `word` on line `n` of `kinds` (kindsOf's), the first piece that is that word. */
const kindIn = (kinds, n, word) => { const p = kinds[n].find(([t]) => t === word); return p ? p[1] : undefined; };

/* The two files the Claude Code panel 2.1.347 was seen to colour, line by line, in its new look. */
const PY = ['RATE = 1', 'LIMIT = 2.5', 'def total(items, scale=3):', '    """Sum the items."""', '    count = len(items) + 10',
  '    value = sum(x * RATE for x in items) / scale', '    obj.prop = Thing(count)', '    self.size = None', '    print(f"{value} done", value >= 0x1F)',
  '    return value if count else -1'].join('\n');
const JS = ['const LIMIT = 10;', 'let page = items.map((x) => x * 2);', 'module.exports = { total, LIMIT };', 'function render(items, n = 3) {',
  '  const out = Math.max(n, items.length) + 0.5;', '  console.log(`count ${n}`, this.size, document.title);', '  if (out >= LIMIT && !done) return new Thing(out);',
  '  return items.filter(x => x > 1).length;', '}'].join('\n');

test('a Python file is coloured in the kinds the panel gives its names and marks', { skip: NO_HL }, () => {
  const k = kindsOf(PY, 'python');
  assert.deepEqual(k[0], [['RATE', 'variable'], ['=', 'operator'], ['1', 'number']]);
  assert.deepEqual(k[1], [['LIMIT', 'variable'], ['=', 'operator'], ['2.5', 'number']]);
  assert.deepEqual(k[2], [['def', 'declaration'], ['total', 'function'], ['(', ''], ['items', 'variable'], [',', ''], ['scale', 'variable'], ['=', 'operator'], ['3', 'number'], ['):', '']]);
  assert.deepEqual(k[4], [['count', 'variable'], ['=', 'operator'], ['len', 'function'], ['(', ''], ['items', 'variable'], [')', ''], ['+', 'operator'], ['10', 'number']]);
  assert.deepEqual(k[5].filter(([, x]) => x), [['value', 'variable'], ['=', 'operator'], ['sum', 'function'], ['x', 'variable'], ['*', 'operator'], ['RATE', 'variable'],
    ['for', 'control'], ['x', 'variable'], ['in', 'wordOperator'], ['items', 'variable'], ['/', 'operator'], ['scale', 'variable']]);
  assert.deepEqual(k[6].filter(([, x]) => x), [['obj', 'variable'], ['prop', 'property'], ['=', 'operator'], ['Thing', 'function'], ['count', 'variable']],
    'a name after a dot is a property, one a bracket follows a function');
  assert.deepEqual(k[7].filter(([, x]) => x), [['self', 'self'], ['size', 'property'], ['=', 'operator'], ['None', 'constant']]);
  assert.equal(kindIn(k, 8, '{value}'), 'variable', 'an expression in a string that is a name, braces and all, is a variable');
  assert.equal(kindIn(k, 8, '>='), 'operator');
  assert.equal(kindIn(k, 8, '0x1F'), 'number');
  assert.equal(kindIn(k, 8, 'print'), 'function');
  assert.deepEqual(k[9].slice(-2), [['else', 'control'], ['-1', 'number']], 'a minus right before a number is part of it');
});

test('a JavaScript file is coloured in the kinds the panel gives its names and marks', { skip: NO_HL }, () => {
  const k = kindsOf(JS, 'js');
  assert.deepEqual(k[0], [['const', 'declaration'], ['LIMIT', 'variable'], ['=', 'operator'], ['10', 'number'], [';', '']]);
  assert.deepEqual(k[1].filter(([, x]) => x), [['let', 'declaration'], ['page', 'variable'], ['=', 'operator'], ['items', 'variable'], ['map', 'function'], ['x', 'variable'],
    ['=>', 'declaration'], ['x', 'variable'], ['*', 'operator'], ['2', 'number']], "a script's arrow is a declaration, a function's parameter a variable");
  assert.deepEqual(k[2].filter(([, x]) => x), [['module', 'variable'], ['exports', 'property'], ['=', 'operator'], ['total', 'variable'], ['LIMIT', 'variable']],
    'module is a variable, not a word of the language');
  assert.deepEqual(k[3].filter(([, x]) => x), [['function', 'declaration'], ['render', 'function'], ['items', 'variable'], ['n', 'variable'], ['=', 'operator'], ['3', 'number']]);
  assert.deepEqual(k[4].filter(([, x]) => x), [['const', 'declaration'], ['out', 'variable'], ['=', 'operator'], ['Math', 'type'], ['max', 'function'], ['n', 'variable'],
    ['items', 'variable'], ['length', 'property'], ['+', 'operator'], ['0.5', 'number']]);
  const log = k[5].filter(([, x]) => x);
  assert.deepEqual(log.filter(([t]) => /^(?:console|log|this|size|document|title|n)$/.test(t)), [['console', 'variable'], ['log', 'function'], ['n', 'variable'], ['this', 'self'],
    ['size', 'property'], ['document', 'variable'], ['title', 'property']], "console and document are variables, this is the language's own, the name in the template a variable");
  assert.equal(kindIn(k, 5, '${'), 'foreground', "the template's ${ stays in the colour of the text");
  assert.deepEqual(k[6].filter(([, x]) => x), [['if', 'control'], ['out', 'variable'], ['>=', 'operator'], ['LIMIT', 'variable'], ['&&', 'operator'], ['!', 'operator'],
    ['done', 'variable'], ['return', 'control'], ['new', 'wordOperator'], ['Thing', 'type'], ['out', 'variable']]);
  assert.deepEqual(k[7].filter(([, x]) => x), [['return', 'control'], ['items', 'variable'], ['filter', 'function'], ['x', 'variable'], ['=>', 'declaration'], ['x', 'variable'],
    ['>', 'operator'], ['1', 'number'], ['length', 'property']]);
});

test('a name: a function before a bracket, a property after one dot, a type with a capital and a small letter, a variable otherwise', () => {
  const kind = (line, word, id = 'javascript') => { const s = line.indexOf(word); return CK.nameKind(word, line, s, s + word.length, id); };
  assert.equal(kind('run(x)', 'run'), 'function');
  assert.equal(kind('new Thing(x)', 'Thing'), 'type', 'not after new');
  assert.equal(kind('class Thing(Base):', 'Thing', 'python'), 'type', 'not after class');
  assert.equal(kind('a.b = 1', 'b'), 'property');
  assert.equal(kind('a.b(1)', 'b'), 'function', 'a bracket after it first');
  assert.equal(kind('[...rest]', 'rest'), 'variable', 'three dots are not a member');
  assert.equal(kind('fn main', 'main', 'rust'), 'function', 'after a word that declares a function');
  assert.equal(kind('func main', 'main', 'go'), 'function');
  assert.equal(kind('const Thing = 1', 'Thing'), 'type');
  assert.equal(kind('const LIMIT = 1', 'LIMIT'), 'variable', 'capitals only are not a type');
  assert.equal(kind('const x = String', 'String'), 'primitive', "a script's own type of value");
  assert.equal(kind('a.String', 'String'), 'property', 'but not as a member');
  assert.equal(kind('x = String', 'String', 'python'), 'type', "Python's are not");
  assert.equal(kind('let v = Some', 'Some', 'rust'), 'primitive');
  assert.equal(kind('return <div className="a">', 'div'), 'tag', 'a tag in markup');
  assert.equal(kind('return <div className="a">', 'className'), 'attribute', 'an attribute in markup');
});

test('a run of marks: an operator, a script\'s arrow a declaration, an angle bracket or a script\'s colon only between spaces', () => {
  const kind = (line, run, id = 'javascript', from = 0) => { const s = line.indexOf(run, from); return CK.marksKind(run, line, s, s + run.length, id); };
  assert.equal(kind('a = b', '='), 'operator');
  assert.equal(kind('a >= b', '>='), 'operator');
  assert.equal(kind('x => x', '=>'), 'declaration');
  assert.equal(kind('x => x', '=>', 'java'), 'operator', 'only in a script');
  assert.equal(kind('a < b', '<', 'typescript'), 'operator');
  assert.equal(kind('Array<string>', '<', 'typescript'), '', 'an angle bracket without spaces');
  assert.equal(kind('a<b', '<', 'python'), 'operator', "Python's is always one");
  assert.equal(kind('a ? b : c', ':'), 'operator');
  assert.equal(kind('{ a: 1 }', ':'), '', "a script's colon without a space before it");
  assert.equal(kind('a ? b : c', ':', 'java'), '', 'not in other languages');
  assert.equal(kind('x := 1', ':=', 'go'), 'operator');
  assert.equal(kind('std::vector', '::', 'cpp'), '');
  assert.equal(kind('<a />', '/>'), '', "the end of a script's markup tag");
});

test('Python: a minus right before a number is part of it, one before a space or a name an operator; a decorator is a function', { skip: NO_HL }, () => {
  assert.deepEqual(kindsOf('x = -1', 'python')[0], [['x', 'variable'], ['=', 'operator'], ['-1', 'number']]);
  assert.deepEqual(kindsOf('y = x-1', 'python')[0], [['y', 'variable'], ['=', 'operator'], ['x', 'variable'], ['-1', 'number']]);
  assert.deepEqual(kindsOf('y = x - 1', 'python')[0], [['y', 'variable'], ['=', 'operator'], ['x', 'variable'], ['-', 'operator'], ['1', 'number']]);
  assert.deepEqual(kindsOf('y = -x', 'python')[0], [['y', 'variable'], ['=', 'operator'], ['-', 'operator'], ['x', 'variable']]);
  assert.equal(kindsOf('@property\ndef size(self):\n    pass', 'python')[0][0][1], 'function');
  assert.deepEqual(kindsOf('s = f"{a!r}"', 'python')[0].slice(2), [['f"', 'string'], ['{a', 'variable'], ['!r', 'string'], ['}', 'variable'], ['"', 'string']],
    "an expression's conversion is a string, the rest of it a variable");
  assert.equal(kindIn(kindsOf('s = f"{x + 1}"', 'python'), 0, '{x'), 'variable', 'an expression with marks in it is a variable from brace to brace');
  assert.equal(kindIn(kindsOf('n = str(x)', 'python'), 0, 'str'), 'primitive', "a type of the language's own stays one");
  assert.equal(kindIn(kindsOf('m = map(len, xs)', 'python'), 0, 'len'), 'variable', 'a built-in name no bracket follows is a variable');
});

test('JavaScript\'s built-in names are told as any other name, its own types of value primitives, this its own', { skip: NO_HL }, () => {
  const k = kindsOf('const a = JSON.parse(s);\nconst b = String(a) + Number(1);\nsetTimeout(run, 10);\nwindow.x = arguments;\nclass A extends Base { m() { return Promise.all(Math.max(1, 2)); } }', 'js');
  assert.equal(kindIn(k, 4, 'A'), 'type', 'a class it declares is a type');
  assert.equal(kindIn(k, 4, 'Base'), 'type');
  assert.equal(kindIn(k, 4, 'Promise'), 'type');
  assert.equal(kindIn(k, 4, 'Math'), 'type');
  assert.equal(kindIn(k, 0, 'JSON'), 'variable');
  assert.equal(kindIn(k, 0, 'parse'), 'function');
  assert.equal(kindIn(k, 1, 'String'), 'primitive');
  assert.equal(kindIn(k, 1, 'Number'), 'primitive');
  assert.equal(kindIn(k, 2, 'setTimeout'), 'function');
  assert.equal(kindIn(k, 2, 'run'), 'variable');
  assert.equal(kindIn(k, 3, 'window'), 'variable');
  assert.equal(kindIn(k, 3, 'arguments'), 'variable');
  assert.equal(kindIn(kindsOf('this.a = super.b;', 'ts'), 0, 'this'), 'self');
});

test("Rust's own types of value are primitives whatever highlight.js takes them for, and a C number's minus an operator", { skip: NO_HL }, () => {
  const rs = kindsOf('fn f(v: i32) -> Option<i32> {\n    if v > 0 { Some(v) } else { None }\n}', 'rust');
  assert.equal(kindIn(rs, 1, 'Some'), 'primitive', 'Some, which highlight.js calls a function');
  assert.equal(kindIn(rs, 1, 'None'), 'primitive', 'None, which highlight.js calls a literal');
  assert.equal(kindIn(rs, 0, 'i32'), 'primitive', 'i32, which highlight.js calls a type');
  assert.equal(kindIn(rs, 0, 'Option'), 'type');
  const cpp = kindsOf('int f(int a) { return a ? -1 : a - 2; }', 'cpp');
  assert.ok(cpp[0].some(([t, k]) => t === '?' && k === 'operator'));
  const minus = CK.refine([{ text: 'return ', kind: 'control', scope: 'keyword' }, { text: '-1', kind: 'number', scope: 'number' }, { text: ';', kind: '', scope: '' }], 'C++');
  assert.deepEqual(minus, [{ text: 'return ', kind: 'control' }, { text: '-', kind: 'operator' }, { text: '1', kind: 'number' }, { text: ';', kind: '' }]);
  const py = CK.refine([{ text: 'x = ', kind: '', scope: '' }, { text: '-1', kind: 'number', scope: 'number' }], 'Python');
  assert.equal(py[py.length - 1].text, '-1', "Python's number keeps its minus");
});

test('other languages keep the pieces highlight.js gives them', { skip: NO_HL }, () => {
  for (const [code, lang] of [['{"a": 1, "b": [true]}', 'json'], ['x=1\necho "$x" | wc -l', 'bash'], ['a = 1\n[b]\nc = "d"', 'toml'], ['a { color: red; }', 'css'],
    ['SELECT a FROM t WHERE b = 1', 'sql'], ['key: value\nlist:\n  - one', 'yaml']]) {
    const tree = CD.treeOf(hl.highlight(code, { language: lang, ignoreIllegals: true }).value);
    const name = hl.getLanguage(lang).name;
    const kept = CD.linesOf(tree, name);
    const own = [[]];
    const walk = (n, kind) => {
      for (const c of n.children) {
        if (typeof c !== 'string') { walk(c, CD.kindOf(c.scope, (function w(x) { return typeof x === 'string' ? x : x.children.map(w).join(''); }(c)), name) || kind); continue; }
        c.split('\n').forEach((t, i) => { if (i) own.push([]); if (t) own[own.length - 1].push({ text: t, kind }); });
      }
    };
    walk(tree, '');
    assert.deepEqual(kept, own, `${lang} as highlight.js gives it`);
  }
});

test('refine keeps every character in its order, and gives only kinds the page colours', { skip: NO_HL }, () => {
  const samples = [[PY, 'python'], [JS, 'js'], ['fn main() { let v: Vec<i32> = vec![1, -2]; println!("{}", v.len()); }', 'rust'],
    ['func f(a int) (int, error) { x := a << 2; return x, nil }', 'go'], ['public static <T> T f(List<T> xs) { return xs.get(0) != null ? xs.get(0) : null; }', 'java'],
    ['template<typename T> T max(T a, T b) { return a > b ? a : b; } // done', 'cpp'], ['val x = listOf(1, 2).map { it * 2 }', 'kotlin'], ['let s = "a\\(b)" + c', 'swift'],
    ['var x = new List<int> { 1, 2 }; x?.Add(3);', 'cs'], ['int *p = &a[0]; p->b = ~c ^ d;', 'c'], ['type A<T> = { [k: string]: T } & B;\nconst f = <T,>(x: T): T => x;', 'ts']];
  for (const [code, lang] of samples) {
    const html = CD.blockHtml(hl, code, lang);
    assert.ok(html, `${lang} is coloured`);
    const text = html.replace(/<[^>]*>/g, '').replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
    assert.equal(text, code, `${lang}: the block says what it said`);
    for (const m of html.matchAll(/class="cc-code-([^"]+)"/g)) assert.ok(CD.KINDS.includes(m[1]), `${lang}: ${m[1]} is a kind the page colours`);
  }
  assert.deepEqual(CK.refine([{ text: 'a = b', kind: '', scope: '' }], 'NoSuchLanguage'), [{ text: 'a = b', kind: '' }]);
  assert.deepEqual(CK.refine(null, 'JavaScript'), []);
});

test("a change's lines take the same kinds, on the card and on the call's row", { skip: NO_HL }, () => {
  const doc = { createElement: (tag) => fakeEl(tag), createTextNode: (t) => { const n = fakeEl('#text'); n._text = String(t); return n; } };
  const rows = [{ k: '-', t: 'const LIMIT = 10;', o: 1 }, { k: '+', t: 'const LIMIT = 12;', n: 1 }, { k: ' ', t: 'let page = items.map((x) => x * 2);', o: 2, n: 2 }];
  const classesOf = (paint, i, t) => {
    const s = fakeEl('span');
    s.append(doc.createTextNode(t));
    paint(i, s);
    const out = [];
    /* An element's own text (a mark's, set as its textContent) comes before its children's. */
    const walk = (e, kind) => {
      for (const c of e.children) {
        const k = /^cc-code-/.test(c.className) ? c.className.slice(8) : kind;
        if (c._text.trim()) out.push([c._text, k]);
        if (c.tagName !== '#TEXT') walk(c, k);
      }
    };
    walk(s, '');
    return out;
  };
  for (const paint of [CD.painter(hl, '/w/sample.js', doc)(rows), CD.changePainter(hl, { path: '/w/sample.js' }, doc)(rows)]) {
    const ctx = classesOf(paint, 2, rows[2].t).filter(([, k]) => k);
    assert.deepEqual(ctx, [['let', 'declaration'], ['page', 'variable'], ['=', 'operator'], ['items', 'variable'], ['map', 'function'], ['x', 'variable'], ['=>', 'declaration'],
      ['x', 'variable'], ['*', 'operator'], ['2', 'number']]);
    const added = classesOf(paint, 1, rows[1].t);
    assert.equal(added.find(([t]) => t === 'LIMIT')[1], 'variable');
    assert.equal(added.find(([t]) => t === '12')[1], 'number', 'the changed number is in a piece of the kind of numbers, its characters in the mark of a change');
  }
});

test('the page loads the kinds before the file that uses them, which reads them from the page or requires them', () => {
  assert.ok(at('claude-code-kinds.js') >= 0 && at('claude-code-kinds.js') < at('claude-card-diff.js'), 'claude-code-kinds.js comes before claude-card-diff.js');
  assert.match(SRC, /root\.ClaudeCodeKinds = api;/);
  assert.match(CARD_DIFF, /module\.exports = factory\(require\('\.\/claude-code-kinds\.js'\)\);/);
  assert.match(CARD_DIFF, /root\.ClaudeCardDiff = factory\(root\.ClaudeCodeKinds\);/);
  assert.match(CARD_DIFF, /return CK \? lines\.map\(\(l\) => CK\.refine\(l, language\)\)/, 'linesOf refines every line when the kinds are there');
});
