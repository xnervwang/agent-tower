// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The empty page of a new conversation, as the Claude Code panel's new look draws its own: a wordmark (the agent's mark
 * and its name) over Recent sessions, each row its title and how long ago and nothing else at its right; with another
 * agent's conversation among them, every row starts with its agent's mark. Learn Claude Code, while it shows, takes the
 * place of the line and the list under the wordmark.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');
const CSS = fs.readFileSync(path.join(ROOT, 'media', 'chat.css'), 'utf8');

function pageHtml(engine) {
  const { ChatPanel } = require('../../src/ui/chat-panel');
  const uri = (p) => ({ fsPath: p });
  return ChatPanel.prototype.html.call({ vscode: { Uri: { joinPath: (b, ...q) => uri(path.join(b.fsPath, ...q)) } }, extensionUri: uri(ROOT),
    conversation: { engine, cwd: '' } }, { asWebviewUri: (u) => `x://${u.fsPath}`, cspSource: 'x:' }, uri('/none'), uri('/none'), uri('/none'));
}
const welcomeOf = (html) => (/\n<div id="welcome">[^\n]*\n/.exec(html) || [''])[0].trim();

test("every agent's empty page has a wordmark of its own mark and its name, and holds every agent's mark for the rows", () => {
  const claude = welcomeOf(pageHtml('claude'));
  assert.match(claude, /^<div id="welcome"><div class="welcome-words"><div class="wordmark"><svg class="wordmark-graphic" role="img" aria-label="Claude Code" width="172" height="24" viewBox="0 0 172 24" fill="none"><path d="M4\.65938 16\.2682[^"]*" fill="#D97757"\/>[\s\S]*?<\/svg><\/div><p>/, 'claude: the drawn wordmark, its star in Claude orange, then the line');
  assert.ok(!/wordmark-name/.test(claude), 'claude: no written name beside it');
  for (const [engine, name, piece] of [
    ['codex', 'Codex', 'd="M13.795 23.856'], ['opencode', 'OpenCode', 'M180 60H60V240H180V60ZM240 300H0V0H240V300Z']]) {
    const w = welcomeOf(pageHtml(engine));
    const mark = /^<div id="welcome"><div class="welcome-words"><div class="wordmark"><svg class="wordmark-mark" aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none">([\s\S]*?)<\/svg><span class="wordmark-name">([^<]*)<\/span><\/div><p>/.exec(w);
    assert.ok(mark, `${engine}: the wordmark first, then the line: ${w.slice(0, 200)}`);
    assert.ok(mark[1].includes(piece), `${engine}: its own mark`);
    assert.equal(mark[2], name, `${engine}: its own name`);
    const marks = /<template id="agentMarks">([\s\S]*?)<\/template>/.exec(w);
    assert.ok(marks, `${engine}: the marks for the rows`);
    assert.deepEqual([...marks[1].matchAll(/<svg data-agent="([^"]+)"/g)].map((m) => m[1]).sort(), ['Claude Code', 'Codex', 'OpenCode']);
  }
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

test('a click on a row opens that conversation', () => {
  const { paint, recent, posted, now } = paintRecentIn('OpenCode');
  paint([{ id: 'x1', title: 'One', agent: 'OpenCode', at: now - 60e3 }]);
  for (const fn of rowsOf(recent)[0].listeners.click) fn({});
  assert.deepEqual(JSON.parse(JSON.stringify(posted)), [{ type: 'openRecent', id: 'x1' }], 'the message, made in the page\'s own realm');
});

test("Learn Claude Code, while it shows, takes the place of the line and the list under a smaller wordmark, as on the Claude Code panel", () => {
  assert.match(CSS, /\n#welcome:has\(> #learn:not\(\[hidden\]\)\) \.welcome-words > :is\(p, #recent\) \{\n\s*display: none;\n\}/);
  assert.match(CSS, /\n#welcome:has\(> #learn:not\(\[hidden\]\)\) \.wordmark \{\n\s*--wordmark: 17px;\n\}/);
});

/* The declarations of the rules of chat.css whose selector is `sel` exactly, a later rule's over an earlier one's, each
   value with its runs of white space made one space. */
function declsOf(sel) {
  const out = {};
  const open = `\n${sel} {\n`;
  for (let i = CSS.indexOf(open); i >= 0; i = CSS.indexOf(open, i + 1)) {
    const body = CSS.slice(i + open.length, CSS.indexOf('\n}', i)).replace(/\/\*[\s\S]*?\*\//g, '');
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
  assert.equal(codexDeclsOf('body[data-agent="Codex"]').background, 'transparent', 'a Codex page shows what is under it');
  assert.equal(codexDeclsOf('body[data-agent="Codex"][data-cx-place="tab"]')['--page-bg'], 'var(--vscode-editor-background, var(--vscode-sideBar-background))',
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
