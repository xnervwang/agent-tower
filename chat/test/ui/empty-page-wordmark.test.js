// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The empty page of a new conversation, drawn as the Claude Code panel's new look draws its empty page: a wordmark
 * over Recent sessions, each row showing its title and how long ago, with nothing else on its right; when another
 * agent's conversation is among them, every row starts with its agent's mark. On a Claude Code page the wordmark is the
 * official one, the panel's own drawing of its starburst and name; another agent's wordmark puts its mark and name in
 * the same places. While Learn Claude Code shows, it takes the place of the line and the list under the wordmark.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const chatText = require('./page-text');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = chatText.script();
const CSS = chatText.style();
const EMPTY_CSS = fs.readFileSync(path.join(ROOT, 'media', 'claude-empty-page.css'), 'utf8');

function pageHtml(engine) {
  const { ChatPanel } = require('../../src/ui/chat-panel');
  const uri = (p) => ({ fsPath: p });
  return ChatPanel.prototype.html.call({ vscode: { Uri: { joinPath: (b, ...q) => uri(path.join(b.fsPath, ...q)) } }, extensionUri: uri(ROOT),
    conversation: { engine, cwd: '' }, parentOf: () => null }, { asWebviewUri: (u) => `x://${u.fsPath}`, cspSource: 'x:' }, uri('/none'), uri('/none'), uri('/none'));
}
const welcomeOf = (html) => (/\n<div id="welcome">[^\n]*\n/.exec(html) || [''])[0].trim();

/* The official wordmark file Agent Tower packs, and the drawing inside it joined onto one line, as the page holds it. */
const WORDMARK = fs.readFileSync(path.join(ROOT, 'images', 'claude-code-wordmark.svg'), 'utf8');
const WORDMARK_DRAWING = WORDMARK.slice(WORDMARK.indexOf('>') + 1, WORDMARK.lastIndexOf('</svg>')).replace(/\s*\n\s*/g, '').trim();
const WORDMARK_PATHS = [...WORDMARK.matchAll(/<path( fill-rule="evenodd" clip-rule="evenodd")? d="([^"]+)" fill="([^"]+)"\/>/g)].map((m) => ({ d: m[2], fill: m[3] }));

test("every agent's empty page has its wordmark (the official one on Claude Code's) and holds every agent's mark for the rows", () => {
  for (const [engine, name, piece] of [['claude', 'Claude Code', null],
    ['codex', 'Codex', 'd="M13.795 23.856'], ['opencode', 'OpenCode', 'M180 60H60V240H180V60ZM240 300H0V0H240V300Z'],
    ['antigravity', 'Antigravity', 'd="M89.6992 93.695C']]) {
    const w = welcomeOf(pageHtml(engine));
    const head = /^<div id="welcome"><div class="welcome-words"><div class="wordmark">([\s\S]*?)<\/div><p>/.exec(w);
    assert.ok(head, `${engine}: the wordmark first, then the line: ${w.slice(0, 200)}`);
    if (engine === 'claude') {
      assert.equal(head[1], `<svg class="wordmark-graphic" role="img" aria-label="Claude Code" width="172" height="24" viewBox="0 0 172 24" fill="none">${WORDMARK_DRAWING}</svg>`,
        'the official wordmark, named Claude Code for a screen reader as in the panel');
    } else {
      const mark = /^<svg class="wordmark-mark" aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none">([\s\S]*?)<\/svg><span class="wordmark-name">([^<]*)<\/span>$/.exec(head[1]);
      assert.ok(mark, `${engine}: its mark and its name: ${head[1].slice(0, 200)}`);
      assert.ok(mark[1].includes(piece), `${engine}: its own mark`);
      assert.equal(mark[2], name, `${engine}: its own name`);
    }
    const marks = /<template id="agentMarks">([\s\S]*?)<\/template>/.exec(w);
    assert.ok(marks, `${engine}: the marks for the rows`);
    assert.deepEqual([...marks[1].matchAll(/<svg data-agent="([^"]+)"/g)].map((m) => m[1]).sort(), ['Antigravity', 'Claude Code', 'Codex', 'OpenCode']);
  }
});

/* The bounding box of an SVG path made of absolute moves, lines and curves, counting its control points. */
function pathBox(d) {
  const t = d.match(/[A-Za-z]|-?(?:\d+\.?\d*|\.\d+)/g);
  const xs = [], ys = [];
  for (let i = 0, cmd = ''; i < t.length;) {
    if (/[A-Za-z]/.test(t[i])) { cmd = t[i++]; assert.match(cmd, /^[MLHVCZ]$/, 'absolute commands only'); if (cmd === 'Z') continue; }
    if (cmd === 'H') xs.push(+t[i++]);
    else if (cmd === 'V') ys.push(+t[i++]);
    else { xs.push(+t[i++]); ys.push(+t[i++]); }
  }
  return { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) };
}

test("Claude Code's wordmark is the Claude Code panel's own drawing, with the starburst in Claude's orange and the name in the page's ink", () => {
  assert.match(WORDMARK, /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" width="172" height="24" viewBox="0 0 172 24" fill="none">\n(<path [^\n]*\/>\n)+<\/svg>\n$/, 'one 172 by 24 drawing, a path a line');
  assert.equal(WORDMARK_PATHS.length, 11, 'the starburst and the ten shapes of the name');
  assert.deepEqual(WORDMARK_PATHS.map((x) => x.fill), ['#D97757', ...Array(10).fill('currentColor')], "the starburst filled with Claude's orange, the name with the current colour");
  assert.equal(require('crypto').createHash('sha256').update(WORDMARK_PATHS.map((x) => x.d).join('\n')).digest('hex'),
    '14d54489c16f213473596e377521488a841461b6c1ff3d54fe692a9bb3f2bd3b', 'the shapes as the official extension draws them');
  assert.doesNotMatch(WORDMARK, /<title|<text|font/, 'drawn letters, with no title to show on hover');
});

test("the wordmark is as high as --wordmark; Claude Code's is as wide as its drawing at that height, and another agent's mark and name sit where the official starburst and name do", () => {
  assert.deepEqual([declsOf('#welcome .wordmark').display, declsOf('#welcome .wordmark')['align-items'], declsOf('#welcome .wordmark').height],
    ['flex', 'flex-start', 'var(--wordmark)'], 'a row as high as the wordmark, its parts from its top');
  assert.deepEqual(declsOf('body[data-look="panel"] #welcome .wordmark-graphic', EMPTY_CSS), { display: 'block', flex: 'none', width: 'auto', height: 'var(--wordmark)' },
    'the official one at its height, as the panel sizes its own');
  /* Where the official drawing, 24 units high, places its starburst and name: the starburst's box; the name's left
     edge; the line the "l" of Claude stands on and the top of its capitals; and the "C"'s overshoot, the same above the
     capitals' top as below that line. */
  const star = pathBox(WORDMARK_PATHS[0].d);
  const name = WORDMARK_PATHS.slice(1).map((x) => pathBox(x.d));
  const line = name[0].y1;
  const capTop = name[1].y0 + (name[1].y1 - line);
  const near = (got, want, what) => assert.ok(Math.abs(got - want) < 0.01, `${what}: ${got} for ${want}`);
  const unit = (v) => +/^calc\(var\(--wordmark\) \* ([\d.]+) \/ 24\)$/.exec(v)[1];
  /* A margin's four values, each calc() counted as one value. */
  const sides = (v) => v.match(/calc\((?:[^()]|\([^()]*\))*\)|\S+/g);
  const mark = declsOf('#welcome .wordmark-mark');
  near(unit(mark.width), star.x1 - star.x0, 'the mark as wide as the starburst');
  near(unit(mark.height), star.y1 - star.y0, 'and as high');
  const [mTop, , , mLeft] = sides(mark.margin);
  near(unit(mTop), star.y0, 'as far down');
  near(unit(mLeft), star.x0, 'and as far in');
  const words = declsOf('#welcome .wordmark-name');
  const [nTop, , , nLeft] = sides(words.margin);
  near(unit(nLeft), Math.min(...name.map((b) => b.x0)) - star.x1, 'the gap between the mark and the name the same as between the official starburst and name');
  near(unit(nTop), capTop, 'its capitals\' top as far down');
  assert.equal(words['text-box'], 'trim-both cap alphabetic', 'the name\'s box from the top of its capitals to its baseline');
  assert.equal(words['font-size'], 'var(--wordmark)');
  near(+/^cap-height ([\d.]+)$/.exec(words['font-size-adjust'])[1] * 24, line - capTop, 'its capitals as high, in any serif face');
  assert.equal(words['line-height'], '1');
});

/* An element with what paintRecent uses of one. */
class Box {
  constructor(tag) { this.tagName = String(tag).toUpperCase(); this.children = []; this.attrs = {}; this.className = ''; this.text = ''; this.hidden = false; this.listeners = {}; this.parentElement = null; }
  get textContent() { return this.text + this.children.map((c) => (typeof c === 'string' ? c : c.textContent)).join(''); }
  set textContent(v) { this.children = []; this.text = String(v); }
  get classList() {
    const self = this;
    return { toggle(c, on) { const s = new Set(self.className.split(' ').filter(Boolean)); if (on) s.add(c); else s.delete(c); self.className = [...s].join(' '); },
      contains: (c) => self.className.split(' ').includes(c) };
  }
  append(...n) { for (const c of n) { if (c && typeof c === 'object') c.parentElement = this; this.children.push(c); } }
  replaceChildren(...n) { this.children = []; this.text = ''; this.append(...n); }
  setAttribute(k, v) { this.attrs[k] = String(v); }
  getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; }
  addEventListener(t, fn) { (this.listeners[t] = this.listeners[t] || []).push(fn); }
  cloneNode() { const c = new Box(this.tagName); c.attrs = { ...this.attrs }; c.className = this.className; return c; }
}

function paintRecentIn(agent) {
  const start = PAGE.indexOf('\n  const RECENT_SHOWN = ');
  const end = PAGE.indexOf('\n  }\n', PAGE.indexOf('function paintRecent(items) {', start)) + 4;
  assert.ok(start > 0 && end > start, 'paintRecent in chat.js');
  const welcome = new Box('div');
  const recent = new Box('div');
  welcome.append(recent);
  const marks = new Box('template');
  marks.content = new Box('fragment');
  for (const a of ['Claude Code', 'Codex', 'OpenCode']) { const s = new Box('svg'); s.setAttribute('data-agent', a); marks.content.append(s); }
  const posted = [];
  const now = 10 * 3600e3;
  const sandbox = {
    AGENT: agent, KIT: { age: (at, n) => `${Math.round((n - at) / 60e3)}m` }, hostNow: () => now, stamp: (ms) => `stamp ${ms}`,
    $: (id) => ({ recent, agentMarks: marks, welcome }[id] || null), el: (tag, cls, text) => { const e = new Box(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; },
    api: { postMessage: (m) => posted.push(m) },
    /* The day's tip, drawn again once the list has rows (tower-tips.test.js). */
    recentListed: false, towerTip: null, paintTip() {},
  };
  vm.runInNewContext(`${PAGE.slice(start, end)}\nthis.paintRecent = paintRecent;`, sandbox);
  return { paint: sandbox.paintRecent, recent, welcome, posted, now };
}

const rowsOf = (recent) => recent.children.filter((c) => c.className === 'recent-row');
const partOf = (row, cls) => row.children.find((c) => c.className === cls);

test('the latest conversations come under Recent sessions, each row with how long ago and nothing else at its right', () => {
  const { paint, recent, welcome, now } = paintRecentIn('Claude Code');
  paint([{ id: 'a', title: 'Fix the parser', agent: 'Claude Code', at: now - 2 * 60e3 }, { id: 'b', title: 'Old one', agent: 'Claude Code', at: now - 7 * 60e3 }]);
  assert.equal(recent.children[0].className, 'recent-head');
  assert.equal(recent.children[0].textContent, 'Recent sessions');
  const rows = rowsOf(recent);
  assert.deepEqual(rows.map((r) => [partOf(r, 'recent-title').textContent, partOf(r, 'recent-meta').textContent]), [['Fix the parser', '2m'], ['Old one', '7m']]);
  assert.deepEqual(rows.map((r) => r.children.length), [2, 2], 'no mark while every row is the page\'s own agent\'s');
  assert.equal(rows[0].getAttribute('aria-label'), 'Fix the parser, 2m');
  assert.ok(welcome.classList.contains('has-recent'));
});

test("another agent's conversation says only how long ago too, and then every row starts with its agent's mark", () => {
  const { paint, recent, now } = paintRecentIn('Claude Code');
  paint([{ id: 'a', title: 'Mine', agent: 'Claude Code', at: now - 2 * 60e3 }, { id: 'b', title: 'Theirs', agent: 'OpenCode', at: now - 19 * 60e3 },
    { id: 'c', title: 'Waits', agent: 'Codex', at: now - 60e3, waiting: true }, { id: 'd', title: 'Fourth', agent: 'Codex', at: now - 99 * 60e3 }]);
  const rows = rowsOf(recent);
  assert.equal(rows.length, 3, 'three of them');
  assert.deepEqual(rows.map((r) => partOf(r, 'recent-meta').textContent), ['2m', '19m', 'Needs input'], 'no agent name, and Needs input in place of the time');
  assert.deepEqual(rows.map((r) => r.children[0].getAttribute('data-agent')), ['Claude Code', 'OpenCode', 'Codex'], 'each row its agent\'s mark first');
  assert.deepEqual(rows.map((r) => r.getAttribute('aria-label')), ['Mine, 2m', 'Theirs, OpenCode, 19m', 'Waits, Codex, needs input'], 'the agent said to a screen reader');
});

test("with the system's colours forced, the letter icon a row starts with is stroked in the text colour, and a packed logo keeps its fills", () => {
  const forced = fs.readFileSync(path.join(ROOT, 'media', 'forced-marks.css'), 'utf8');
  const at = forced.indexOf('@media (forced-colors: active) {\n');
  const block = forced.slice(at, forced.indexOf('\n}\n', at));
  const sel = '#recent .recent-mark [stroke]:not([stroke="none"])';
  const open = block.indexOf(`\n  ${sel} {\n`);
  assert.ok(at >= 0 && open > 0, 'forced-marks.css has a rule for the stroked parts of a row\'s mark under the forced colours');
  const body = block.slice(open, block.indexOf('\n  }', open));
  assert.match(body, /\n {4}stroke: CanvasText !important;/, 'in the text colour, as the model menu\'s check and a row\'s caret are');
  const marksOf = (engine) => [...(/<template id="agentMarks">([\s\S]*?)<\/template>/.exec(welcomeOf(pageHtml(engine))) || ['', ''])[1]
    .matchAll(/<svg data-agent="([^"]+)" class="recent-mark"[^>]*>([\s\S]*?)<\/svg>(?=<svg data-agent=|$)/g)].map((m) => ({ agent: m[1], drawing: m[2] }));
  for (const engine of ['claude', 'opencode', 'antigravity']) {
    const marks = marksOf(engine);
    assert.equal(marks.length, 4, `${engine}: a mark for each agent`);
    for (const { agent, drawing } of marks) {
      const stroked = [...drawing.matchAll(/<(?:rect|path)\b[^>]*\bstroke="(#[0-9a-f]{6})"/gi)];
      assert.ok(stroked.length >= 2, `${engine}, ${agent}: the letter icon's frame and letter are stroked in the agent's colour by their stroke attribute, which the rule names`);
      assert.doesNotMatch(drawing, /style="[^"]*stroke/, `${engine}, ${agent}: and by no style of their own`);
    }
  }
  for (const { agent, drawing } of marksOf('codex')) {
    assert.doesNotMatch(drawing, /\bstroke="(?!none")/, `codex, ${agent}: a packed logo has no stroke the rule would draw`);
  }
});

test('a click on a row opens that conversation', () => {
  const { paint, recent, posted, now } = paintRecentIn('OpenCode');
  paint([{ id: 'x1', title: 'One', agent: 'OpenCode', at: now - 60e3 }]);
  for (const fn of rowsOf(recent)[0].listeners.click) fn({});
  assert.deepEqual(JSON.parse(JSON.stringify(posted)), [{ type: 'openRecent', id: 'x1' }], 'the message, made in the page\'s own realm');
});

test("while Learn Claude Code shows, it takes the place of the line and the list under the wordmark, at the empty page's height, as on the Claude Code panel", () => {
  assert.match(CSS, /\n#welcome:has\(> #learn:not\(\[hidden\]\)\) \.welcome-words > :is\(p, #recent\) \{\n\s*display: none;\n\}/);
  assert.doesNotMatch(CSS, /#welcome:has\(> #learn:not\(\[hidden\]\)\)[^{]*\{[^}]*--wordmark\s*:/, 'no smaller wordmark over it');
});

/* The declarations of the rules of chat.css (or the sheet `css`) whose selector is exactly `sel`. Where two rules set a
   property the later one wins, and each value has its runs of white space collapsed to one space. */
function declsOf(sel, css = CSS) {
  const out = {};
  const open = `\n${sel} {\n`;
  for (let i = css.indexOf(open); i >= 0; i = css.indexOf(open, i + 1)) {
    const body = css.slice(i + open.length, css.indexOf('\n}', i)).replace(/\/\*[\s\S]*?\*\//g, '');
    for (const part of body.split(';')) {
      const m = /^\s*([-\w]+)\s*:\s*([\s\S]+?)\s*$/.exec(part);
      if (m) out[m[1]] = m[2].replace(/\s+/g, ' ');
    }
  }
  return out;
}
const HC_WELCOME = 'body.vscode-high-contrast #welcome, body.vscode-high-contrast-light #welcome';

test("the wordmark's name is in the strong ink of the Claude Code panel's wordmark, worked out from the theme's foreground as its new look works it out", () => {
  assert.equal(declsOf('#welcome .wordmark').color, 'var(--welcome-ink-strong)');
  const dark = declsOf('#welcome'), light = declsOf('body.vscode-light #welcome'), hc = declsOf(HC_WELCOME);
  assert.equal(dark['--welcome-ink'], 'oklab(from var(--vscode-foreground) max(l, clamp(0, (l - .45) * 1000, .79)) a b)',
    'the primary ink: the foreground at a lightness of at least .79 in a dark theme');
  assert.equal(dark['--welcome-ink-strong'], 'oklab(from var(--welcome-ink) max(l, min(l + .13, .95)) a b / 1)', 'and the strong ink .13 lighter, up to .95');
  assert.equal(light['--welcome-ink'], 'oklab(from var(--vscode-foreground) min(l, max(.5, (l - .73) * 1000)) a b)', 'at most .5 in a light theme');
  assert.equal(light['--welcome-ink-strong'], 'oklab(from var(--welcome-ink) min(l, max(l - .08, .17)) a b / 1)', 'and the strong ink .08 darker, down to .17');
  assert.deepEqual([hc['--welcome-ink'], hc['--welcome-ink-strong']], ['var(--vscode-foreground)', 'var(--welcome-ink)'], 'a high contrast theme keeps its foreground');
  for (const f of fs.readdirSync(path.join(ROOT, 'media')).filter((n) => n.endsWith('.css'))) {
    const css = fs.readFileSync(path.join(ROOT, 'media', f), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    const other = [...css.matchAll(/([^{}]*\.wordmark[^{}]*)\{([^}]*)\}/g)].filter((m) => /(^|[;\s])color\s*:/.test(m[2]) && m[1].trim() !== '#welcome .wordmark');
    assert.deepEqual(other.map((m) => `${f}: ${m[1].trim()}`), [], "the same ink on every agent's page");
  }
});

test("Recent sessions has the sizes, inks and box of the Claude Code panel's list of recent sessions", () => {
  const list = declsOf('#recent'), head = declsOf('#recent .recent-head'), row = declsOf('#recent .recent-row');
  const meta = declsOf('#recent .recent-meta'), mark = declsOf('#recent .recent-mark');
  const small = 'calc(var(--vscode-chat-font-size, 13px) * 12 / 13)';
  assert.deepEqual([list.width, list['line-height'], list.gap, list['margin-top']], ['min(26em, calc(100% - 32px))', '1.6', undefined, '6px'],
    'at most 26em wide, centred in the room the panel leaves at its sides, its rows one under another, 24px under the wordmark');
  assert.deepEqual([head['font-size'], head.color, head.padding, head.margin], [small, 'var(--welcome-quiet)', '0 8px 4px', undefined], 'the heading');
  assert.deepEqual([row.padding, row['border-radius'], row.gap, row.color], ['4px 8px', '6px', '12px', 'var(--welcome-ink-read)'], 'a row and its title');
  assert.deepEqual([meta['font-size'], meta.color], [small, 'var(--welcome-quiet)'], 'how long ago');
  assert.equal(mark['margin-right'], '-4px', "a row's mark stays 8px from its title");
  const dark = declsOf('#welcome'), light = declsOf('body.vscode-light #welcome'), hc = declsOf(HC_WELCOME);
  assert.equal(dark['--welcome-ink-read'], 'oklab(from var(--welcome-ink) max(l, min(l + .07, .9)) a b / 1)', 'the reading ink .07 lighter, up to .9');
  assert.equal(dark['--welcome-faded'], 'color-mix(in oklab, var(--welcome-ink) 80%, var(--page-bg))');
  assert.equal(dark['--welcome-lift'], 'oklch(from var(--page-bg) 1 0 0 / calc(clamp(0, (l - .245) * 8, .3) * clamp(0, (.6 - l) * 20, 1)))');
  assert.equal(dark['--welcome-quiet'], 'rgb(from color-mix(in srgb, oklab(from var(--welcome-faded) min(l, .72) a b / 1) 67%, var(--welcome-lift)) r g b / 1)',
    'the quiet ink: the primary ink a fifth of the way into the page, at most .72, a third of the way into the light over a middling dark page');
  assert.equal(light['--welcome-ink-read'], 'oklab(from var(--welcome-ink) min(l, max(l - .04, .24)) a b / 1)', '.04 darker in a light theme, down to .24');
  assert.equal(light['--welcome-quiet'], 'oklab(from var(--welcome-faded) clamp(.49, l, .51) a b / 1)', 'and the quiet ink near .5');
  assert.deepEqual([hc['--welcome-ink-read'], hc['--welcome-quiet']], ['var(--welcome-ink)', 'var(--vscode-descriptionForeground)'], 'a high contrast theme keeps its own colours');
});

/* The declarations of the rules of codex-chrome.css whose selector is `sel` exactly, a later rule's over an earlier
   one's. */
const CODEX_CSS = fs.readFileSync(path.join(ROOT, 'media', 'codex-chrome.css'), 'utf8');
function codexDeclsOf(sel) {
  const open = `\n${sel} {\n`;
  const out = {};
  for (let at = CODEX_CSS.indexOf(open); at >= 0; at = CODEX_CSS.indexOf(open, at + 1)) {
    for (const part of CODEX_CSS.slice(at + open.length, CODEX_CSS.indexOf('\n}', at)).replace(/\/\*[\s\S]*?\*\//g, '').split(';')) {
      const m = /^\s*([-\w]+)\s*:\s*([\s\S]+?)\s*$/.exec(part);
      if (m) out[m[1]] = m[2].replace(/\s+/g, ' ');
    }
  }
  return out;
}

test("the quiet ink of Recent sessions is worked out from the colour shown under the empty page, on a Codex page as on the others", () => {
  /* A Codex page in a tab shows the editor's background through its body and says so on its body; the root's --at-bg is
     the root's --page-bg, the side bar's there. */
  assert.equal(declsOf(':root')['--at-bg'], 'var(--page-bg)', 'the root works --at-bg out from its own --page-bg');
  assert.equal(codexDeclsOf('body[data-look="codex"]').background, 'transparent', 'a Codex page shows what is under it');
  assert.equal(codexDeclsOf('body[data-look="codex"][data-cx-place="tab"]')['--page-bg'], 'var(--vscode-editor-background, var(--vscode-sideBar-background))',
    'and says on its body that in a tab that is the editor\'s background');
  const inks = [declsOf('#welcome'), declsOf('body.vscode-light #welcome'), declsOf(HC_WELCOME)];
  for (const d of inks) for (const [k, v] of Object.entries(d)) assert.doesNotMatch(v, /var\(--at-bg\)/, `${k} reads the page as the empty page has it, not the root's`);
  assert.match(declsOf('#welcome')['--welcome-faded'], /, var\(--page-bg\)\)$/, 'the primary ink a fifth of the way into that page');
  assert.match(declsOf('#welcome')['--welcome-lift'], /^oklch\(from var\(--page-bg\) /, 'and the light over that page');
});

test("the empty page's words stay where the Claude Code panel's new look puts its own, whatever the message box's height", () => {
  const box = declsOf('#welcome');
  assert.deepEqual([box.position, box.inset, box['justify-content'], box.padding, box.gap],
    ['absolute', 'var(--box-h, calc(var(--float-h, var(--fade)) - var(--fade)))'.replace(/^/, '0 0 '), 'flex-start', '8px 0', '12px'],
    'from the top of the log over the box, 8px under it, as the panel\'s column with its padding');
  const room = declsOf('#welcome::before');
  const fs13 = 'var(--vscode-chat-font-size, 13px)';
  assert.deepEqual([room.content, room.flex, room['margin-bottom']], ['""',
    `0 1000000000000 max(calc(${fs13} * 1.5), calc(45vh - ${fs13} * 7.5 - var(--above-start, 0px) - var(--late-offer, 0px)))`, '-12px'],
    'room of 45% of the page\'s height less 7.5 times the chat\'s text size, at least 1.5 times it, the first to give way, the gap after it taken back');
  assert.equal(declsOf('#welcome:has(> #learn:not([hidden]))::before')['flex-basis'],
    `max(calc(${fs13} * 1.5), calc(45vh - ${fs13} * 18 - var(--above-start, 0px) - var(--late-offer, 0px)))`, 'Learn Claude Code 18 times the text size off, as the panel\'s checklist');
  assert.ok(PAGE.includes("const head = ['pageHead', 'cxHead'].reduce((n, id) => { const e = $(id); return n + (e ? e.offsetHeight : 0); }, 0);")
    && PAGE.includes("putVar(welcomeEl, '--above-start', `${Math.max(0, mid.offsetTop - head)}px`);"), 'what sits between the header and the log comes off the room');
  /* Where the wordmark's top is in a page `page` px high under a header of `head` and bars of `bars`: it does not take
     the message box's height. */
  const wordmarkTop = (page, head, bars = 0) => head + bars + 8 + Math.max(13 * 1.5, 0.45 * page - 13 * 7.5 - bars);
  assert.equal(Math.round(wordmarkTop(799, 35) * 10) / 10, 305.1, 'a page 799px high: 305.05, where the panel\'s is (305.0)');
  assert.equal(wordmarkTop(799, 35, 28), wordmarkTop(799, 35), 'a bar over the log moves it not');
});

test("a fork's row keeps its \"(fork)\" in sight when the title is cut short, so that a narrow list tells it from the conversation it came from", () => {
  const { paint, recent, now } = paintRecentIn('Claude Code');
  paint([{ id: 'f', title: 'Say one word (fork)', agent: 'Claude Code', at: now - 60e3 }, { id: 'o', title: 'Say one word', agent: 'Claude Code', at: now - 60e3 }]);
  const [fork, own] = rowsOf(recent);
  const forkTitle = fork.children.find((c) => c.className === 'recent-title forked');
  assert.ok(forkTitle, "the fork's title is drawn in two parts");
  assert.deepEqual(forkTitle.children.map((c) => [c.className, c.textContent]), [['recent-base', 'Say one word'], ['recent-fork', ' (fork)']]);
  assert.equal(forkTitle.title, 'Say one word (fork)', 'its hover has the whole title');
  assert.equal(partOf(own, 'recent-title').textContent, 'Say one word', 'any other title is one part, as before');
  /* The words before it are cut with an ellipsis; "(fork)" keeps its size. */
  const base = declsOf('#recent .recent-title.forked > .recent-base'), tail = declsOf('#recent .recent-title.forked > .recent-fork');
  assert.deepEqual([declsOf('#recent .recent-title.forked').display, base['min-width'], base.overflow, base['text-overflow'], base['white-space'], tail.flex, tail['white-space']],
    ['flex', '0', 'hidden', 'ellipsis', 'nowrap', 'none', 'pre']);
});
