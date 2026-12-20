// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for the plan's tab of Claude Code and OpenCode pages and a few rows of their log, as the Claude Code panel's
 * new look draws them:
 * - the tab, in the new look with VS Code's chat fonts, showing the whole plan on every page
 *   (src/host/plan-preview.js, media/plan-preview.css);
 * - a retry's working line, padded like a wrapped spinner row (retry-note.css);
 * - a hook's warning sign, 15px across on the title's line (chat.css);
 * - a compaction's line, which the keyboard can reach and open, with the focus ring round it (chat.js, chat.css);
 * - Interrupted at 12/13 of the chat's size, on an OpenCode page too (claude-interrupted.css).
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { PlanPreview } = require('../../src/host/plan-preview');
const { ChatPanel } = require('../../src/ui/chat-panel');
const { createFakeVscode, createFakePanel, Uri } = require('./fake-vscode');
const { rulesOf, of, specificity, compare } = require('./css-rules');

const ROOT = path.join(__dirname, '..', '..');
const read = (name) => fs.readFileSync(path.join(ROOT, 'media', name), 'utf8');
const settle = (ms = 20) => new Promise((r) => setTimeout(r, ms));
const PLAN = '# Add a version flag\n\nThe `expenses` tool reads `pyproject.toml`.\n\n## Steps\n\n1. One.\n2. Two.\n';
const CHOICES = [{ id: 'acceptEdits', label: 'Yes, and auto-accept edits' }, { id: 'deny', label: 'No, keep planning' }];
const asked = (requestId) => ({ type: 'permission', requestId, request: { kind: 'other', tool: 'ExitPlanMode', summary: 'Accept this plan?', plan: PLAN, choices: CHOICES } });

/* A fake VS Code that keeps its webview panels in `tabs`, with a chat panel open on an `engine` conversation. */
function setup(engine) {
  const vscode = createFakeVscode();
  const tabs = [];
  vscode.ViewColumn = { Beside: -2 };
  vscode.window.createWebviewPanel = (viewType, title, show, options) => {
    const p = createFakePanel();
    Object.assign(p, { viewType, title, show, options });
    p.reveal = () => {};
    tabs.push(p);
    return p;
  };
  const panel = createFakePanel();
  const conversation = { engine, on() { return () => {}; }, send() {}, abort() {}, dispose() {}, respond: async () => {} };
  const chat = new ChatPanel({ vscode, panel, extensionUri: Uri.file(ROOT), conversation });
  panel.fromPage({ type: 'ready' });
  return { vscode, tabs, chat };
}

test("a Claude Code or OpenCode page's plan tab is in the new look, in VS Code's chat fonts, while a Codex page's plan tab keeps its own look", async () => {
  for (const engine of ['claude', 'opencode']) {
    const { tabs, chat } = setup(engine);
    await settle();
    chat.dispatch({ type: 'turnStart', turnId: 't1', at: 1000 });
    chat.dispatch(asked('r1'));
    await settle();
    assert.equal(tabs.length, 1, `${engine}: the plan request opens its tab`);
    const html = tabs[0].webview.html;
    assert.match(html, /<body class="plan-preview" data-look="panel" data-plan-look="new">/, `${engine}: the tab's body is marked for the new look`);
    assert.match(html, /<style id="at-font-configuration"[^>]*>[\s\S]*--vscode-chat-font-size: 13px;/, `${engine}: with the chat's fonts`);
    const nonce = /'nonce-([^']+)'/.exec(html)[1];
    assert.ok(html.includes(`<script nonce="${nonce}">(function fontUpdates`), `${engine}: and the script that keeps them up to date, with the page's nonce`);
    assert.ok(html.indexOf('plan-preview.css') < html.indexOf('at-font-configuration'), `${engine}: after the tab's sheet`);
    chat.dispose();
  }
  const codex = setup('codex');
  const tab = codex.chat.planTab();
  assert.equal(tab.look, '', "a Codex page's plan tab is not marked");
  tab.view(PLAN);
  const html = codex.tabs[0].webview.html;
  assert.match(html, /<body class="plan-preview" data-look="panel">/);
  assert.doesNotMatch(html, /at-font-configuration|data-plan-look/, "nor is it marked for the new look, nor does it take the chat's fonts");
  codex.chat.dispose();
});

test("a change of the chat's fonts reaches the new look's plan tab and does not reach a Codex page's", async () => {
  const { vscode, tabs, chat } = setup('claude');
  await settle();
  chat.dispatch({ type: 'turnStart', turnId: 't1', at: 1000 });
  chat.dispatch(asked('r1'));
  await settle();
  tabs[0].fromPage({ type: 'ready' });
  await settle();
  tabs[0].posted.length = 0;
  chat.postFonts();
  const fonts = tabs[0].posted.find((m) => m.type === 'fonts');
  assert.ok(fonts && /--vscode-chat-font-size: 13px;/.test(fonts.css), 'the tab is sent the fonts as the chat page is');
  chat.dispose();
  const plain = new PlanPreview({ vscode, extensionUri: Uri.file(ROOT), look: '' });
  plain.view(PLAN);
  const t = tabs[tabs.length - 1];
  t.fromPage({ type: 'ready' });
  t.posted.length = 0;
  plain.fonts();
  assert.deepEqual(t.posted, [], "a Codex page's tab is sent none");
  plain.dispose();
});

test("the new look's plan tab: the column, the banner a strip with a hairline, headings at 600, inline code on the fill", () => {
  const css = read('plan-preview.css');
  const mine = css.slice(css.indexOf('/* ---------- the tab of a Claude Code or OpenCode page'));
  const rules = rulesOf(mine);
  assert.ok(rules.length > 10 && rules.every((r) => r.selector.startsWith('body.plan-preview[data-plan-look]') || r.selector === ':root:has(> body.plan-preview[data-plan-look])'), 'every rule only on a marked tab');
  const { '--at-page-font': font, '--cc-well': well, ...column } = of(rules, 'body.plan-preview[data-plan-look]');
  assert.ok(font && well, 'the font and the well are checked on their own (below)');
  assert.deepEqual(column, { 'box-sizing': 'border-box', 'max-width': '54em', 'margin-inline': 'auto',
    padding: '0 clamp(16px, 4%, 28px) 72px', color: 'var(--at-ink-read)', 'font-size': 'calc(var(--vscode-chat-font-size, 13px) + 1px)',
    'line-height': '1.6', 'overflow-wrap': 'anywhere' });
  const banner = of(rules, 'body.plan-preview[data-plan-look] #banner');
  assert.deepEqual([banner.margin, banner.padding, banner.border, banner['border-bottom-width'], banner['border-radius'], banner.background,
    banner['font-size'], banner['line-height']], ['0', '8px 0', '0 solid var(--at-hairline)', '1px', '0', 'none', 'var(--vscode-chat-font-size, 13px)', '1.5']);
  assert.deepEqual(of(rules, 'body.plan-preview[data-plan-look] #banner[hidden]'), { display: 'block !important', visibility: 'hidden' }, 'its room kept while comments are off');
  assert.deepEqual(of(rules, 'body.plan-preview[data-plan-look] #banner .banner-hint'), { display: 'inline-block', 'margin-top': '0', color: 'var(--at-ink-quiet)',
    'font-size': 'calc(var(--vscode-chat-font-size, 13px) * 12 / 13)', opacity: '1' });
  assert.equal(of(rules, 'body.plan-preview[data-plan-look] #content').padding, '22px 0 0');
  const heads = of(rules, 'body.plan-preview[data-plan-look] #content :is(h1, h2, h3, h4, h5, h6)');
  assert.deepEqual([heads['font-weight'], heads['line-height'], heads.color, heads['margin-block']], ['600', '1.35', 'var(--at-ink-strong)', '1.5em 0']);
  assert.equal(of(rules, 'body.plan-preview[data-plan-look] #content h1')['font-size'], '1.6em', '22.4px at the chat\'s 13px');
  assert.equal(of(rules, 'body.plan-preview[data-plan-look] #content h2')['font-size'], '1.3em', '18.2px');
  const code = of(rules, 'body.plan-preview[data-plan-look] #content :not(pre) > code');
  assert.deepEqual([code.padding, code['border-radius'], code['font-size']], ['1px 4px', '4px', '0.9em']);
  assert.equal(of(rules, 'body.plan-preview[data-plan-look]:not(.vscode-high-contrast) #content :not(pre) > code').background, 'var(--at-fill)');
  assert.deepEqual(of(rules, 'body.plan-preview[data-plan-look].vscode-high-contrast #content :not(pre) > code'), {
    color: 'var(--vscode-textPreformat-foreground, var(--vscode-editor-foreground))', background: 'var(--vscode-textPreformat-background, rgba(127, 127, 127, 0.15))' });
  /* These win over chat.css's rules for a reply's markdown, which the tab loads first. */
  assert.ok(compare(specificity('body.plan-preview[data-plan-look] #content h1'), specificity('.md h1')) > 0);
  assert.ok(compare(specificity('body.plan-preview[data-plan-look] #content :not(pre) > code'), specificity('.md code')) > 0);
});

test("the plan's tab shows the whole plan on every page, not cut to the plan card's height", () => {
  const all = rulesOf(read('plan-preview.css'));
  /* The tab's one rule for it lifts its height limit (plan-preview-whole.test.js checks that rule), and the content is
     not clipped. */
  assert.deepEqual([of(all, 'body.plan-preview .plan-md')['max-height'], of(all, '#content').overflow], ['none', 'visible']);
  const card = of(rulesOf(read('chat.css')), '.plan-md');
  assert.deepEqual([card['max-height'], card.overflow], ['360px', 'hidden'], 'the plan card\'s own rule, which the tab\'s content also matches');
  assert.ok(compare(specificity('#content'), specificity('.plan-md')) > 0 && compare(specificity('body.plan-preview .plan-md'), specificity('.plan-md')) > 0,
    'and the tab\'s rules win over it');
  assert.match(fs.readFileSync(path.join(ROOT, 'src', 'host', 'plan-preview.js'), 'utf8'), /<div id="content" class="md plan-md">/);
});

test("a retry's working line keeps a one-line row's space above and below its two lines, as a wrapped spinner row does", () => {
  const sel = 'body:not([data-agent="Codex"]) #log > #status[data-retry-note]';
  assert.deepEqual(of(rulesOf(read('retry-note.css')), sel), { 'box-sizing': 'border-box', 'min-height': '1.85em', 'padding-block': '0.175em', 'align-content': 'start' });
  assert.ok(compare(specificity(sel), specificity('body #log > #status')) > 0, "over chat.css's 24px row");
  /* At the chat's 13px size, 2.275px above and below the 19.5px and 18px lines make 42.05px in all, against the
     panel's 42.03px. */
  assert.equal(Math.round((13 * 0.175 * 2 + 19.5 + 18) * 100) / 100, 42.05);
  assert.ok(Math.abs(13 * 1.85 - 24.05) < 1e-9);
});

test("a hook's warning sign is 15px across on the title's line, its words and the hook's line 20px in", () => {
  const rules = rulesOf(read('chat.css'));
  const sign = of(rules, 'body:not([data-agent="Codex"]) .notice.level-warning .blocked-head .codicon');
  assert.deepEqual([sign['align-self'], sign.width, sign.height, sign['margin-left'], sign['font-size']],
    ['flex-start', '15px', 'calc(var(--vscode-chat-font-size, 13px) * 1.5)', '-1px', '15px']);
  const gap = parseFloat(of(rules, '.notice.level-warning .blocked-head').gap);
  assert.equal(of(rules, 'body:not([data-agent="Codex"]) .notice.level-warning .blocked-source')['margin-left'], `${15 - 1 + gap}px`, 'the hook\'s line at the words\' left');
  assert.equal(15 + gap, 21, '21px from the sign\'s left edge to the words, as in the panel');
  assert.ok(compare(specificity('body:not([data-agent="Codex"]) .notice.level-warning .blocked-head .codicon'), specificity(".codicon[class*='codicon-']")) > 0, "over the icon font's 16px");
});

test("a compaction's line with a summary takes the focus, opens with Enter or Space, and shows the focus ring", () => {
  const CHAT = read('chat.js');
  const fill = CHAT.slice(CHAT.indexOf("      case 'compaction': {\n        entry.el.className"));
  assert.match(fill, /if \(NEW_LOOK && item\.summary\) \{\n\s*entry\.compactLine\.tabIndex = 0;\n\s*entry\.compactLine\.setAttribute\('role', 'button'\);\n\s*entry\.compactLine\.setAttribute\('aria-expanded', String\(entry\.details\.open\)\);\n\s*\} else for \(const a of \['tabindex', 'role', 'aria-expanded'\]\) entry\.compactLine\.removeAttribute\(a\);/,
    'only while there is a summary, and only in the new look');
  assert.match(CHAT, /if \(line\.hasAttribute\('aria-expanded'\)\) line\.setAttribute\('aria-expanded', String\(entry\.details\.open\)\);/, 'aria-expanded follows it as it opens and closes');
  assert.match(CHAT, /e\.target\.matches\('\.compaction > \.compaction-line\[role="button"\]'\) && \(e\.key === 'Enter' \|\| e\.key === ' '\)\) \{ e\.preventDefault\(\); e\.target\.click\(\); return; \}/, 'Enter and Space press it');
  assert.deepEqual(of(rulesOf(read('chat.css')), 'body .compaction.has-summary > .compaction-line[role="button"]:focus-visible'),
    { outline: 'var(--at-focus-outline, 1px solid var(--vscode-focusBorder))', 'outline-offset': '1px', 'border-radius': '4px' });
});

test('Interrupted is at 12/13 of the chat\'s size on an OpenCode page too, as on a Claude Code page', () => {
  const sheet = read('claude-interrupted.css');
  const sels = rulesOf(sheet).map((r) => r.selector);
  assert.deepEqual(sels.slice(0, 3), ['body:not([data-agent="Codex"]) .interrupted-row', 'body:not([data-agent="Codex"]) .interrupted-row::before',
    'body:not([data-agent="Codex"]) .interrupted-row[data-steps="last"]::after']);
  assert.ok(sels.every((s) => s.startsWith('body:not([data-agent="Codex"]) ')), 'every rule, the spacing around the row included, on every page but a Codex one', sels);
  assert.doesNotMatch(sheet, /data-agent="Claude Code"/, 'no rule for a Claude Code page alone');
});

test("the new look's plan tab is in VS Code's markdown font, not the chat's", () => {
  const rules = rulesOf(read('plan-preview.css'));
  const font = rules.find((r) => r.selector === 'body.plan-preview[data-plan-look]' && r.decl['--at-page-font']);
  assert.equal(font && font.decl['--at-page-font'], 'var(--vscode-markdown-font-family, var(--vscode-font-family))');
  assert.equal(of(rulesOf(read('chat.css')), 'body')['font-family'], 'var(--at-page-font)', 'the body takes its font from that variable');
  assert.ok(compare(specificity('body.plan-preview[data-plan-look]'), specificity('body:not([data-agent="Codex"])')) > 0, "this wins over the chat font that a page other than Codex's takes");
});

test("the new look's plan tab spaces its lists as the panel's preview does: 1.7em in, items 0.3em apart", () => {
  const rules = rulesOf(read('plan-preview.css'));
  const at = (sel) => of(rules, `body.plan-preview[data-plan-look] #content ${sel}`);
  assert.equal(at(':is(ul, ol)')['padding-left'], '1.7em', '23.8px at the plan\'s 14px');
  assert.equal(at('li').margin, '0');
  assert.equal(at(':is(li + li, li > ul, li > ol)')['margin-top'], '0.3em');
  assert.equal(at('li:has(> p) + li')['margin-top'], '0.7em');
  assert.equal(at('li li ul')['list-style-type'], '"\\2013\\2002"', 'a third level marked with a dash');
  /* These win over the 0.7em spacing the earlier rule gives the blocks, and over chat.css's list rules. */
  assert.ok(compare(specificity('body.plan-preview[data-plan-look] #content :is(li + li, li > ul, li > ol)'), specificity('body.plan-preview[data-plan-look] #content :is(p, ul, ol, blockquote)')) > 0);
  assert.ok(compare(specificity('body.plan-preview[data-plan-look] #content :is(ul, ol)'), specificity('.md ul')) > 0);
});

test("the new look's plan tab draws a code block as the panel's preview does: on the well in the box edge, 8px corners", () => {
  const rules = rulesOf(read('plan-preview.css'));
  const well = (sel) => rules.filter((r) => r.selector === sel && r.decl['--cc-well']).map((r) => r.decl['--cc-well']).pop();
  assert.deepEqual([well('body.plan-preview[data-plan-look]'), well('body.plan-preview[data-plan-look].vscode-light'), well('body.plan-preview[data-plan-look].vscode-high-contrast')],
    ['#ffffff0b', '#00000008', 'transparent'], 'the well of the chat page in an editor tab');
  const look = read('claude-look.css');
  assert.match(look, /:root\[data-place="tab"\] body\.vscode-dark:not\(\[data-agent="Codex"\]\) \{\n {2}--cc-well: #ffffff0b;/, 'as claude-look.css has it');
  assert.match(look, /:root\[data-place="tab"\] body\.vscode-light:not\(\[data-agent="Codex"\]\) \{\n {2}--cc-well: #00000008;/);
  const pre = of(rules, 'body.plan-preview[data-plan-look] #content pre');
  assert.deepEqual([pre['margin-block'], pre.padding, pre.border, pre['border-radius'], pre.background, pre['line-height']],
    ['0.9em', '10px 12px', '1px solid var(--at-box-border)', '8px', 'var(--cc-well)', '1.5']);
  assert.equal(of(rules, 'body.plan-preview[data-plan-look] #content pre code')['font-size'], 'var(--vscode-editor-font-size, 13px)', "code takes the chat's code size, which the tab's fonts set");
  for (const over of ['.md pre', 'body.vscode-light .md pre', 'body.vscode-high-contrast .md pre']) assert.ok(compare(specificity('body.plan-preview[data-plan-look] #content pre'), specificity(over)) > 0, over);
  assert.ok(compare(specificity('body.plan-preview[data-plan-look] #content pre code'), specificity('.md code')) > 0);
});

test("the new look's plan tab boxes a table as the panel's preview does: the column's width, 8px corners, 6px by 7px cells", () => {
  const rules = rulesOf(read('plan-preview.css'));
  const table = of(rules, 'body.plan-preview[data-plan-look] #content table');
  assert.deepEqual([table.display, table.width, table['margin-block'], table.border, table['border-collapse'], table['border-spacing'], table['border-radius'], table.background, table['font-size']],
    ['table', '100%', '0.9em', '1px solid var(--at-box-border)', 'separate', '0', '8px', 'var(--cc-well)', 'var(--vscode-chat-font-size, 13px)'], 'separate, so that its corners round');
  assert.equal(of(rules, 'body.plan-preview[data-plan-look] #content :is(th, td)').padding, '6px 7px');
  assert.equal(of(rules, 'body.plan-preview[data-plan-look] #content :is(th, td):first-child')['padding-left'], '12px');
  assert.equal(of(rules, 'body.plan-preview[data-plan-look] #content :is(th, td):last-child')['padding-right'], '12px');
  for (const over of ['.md table', 'body .md table', 'body.vscode-light .md table', 'body.vscode-high-contrast .md table']) {
    assert.ok(compare(specificity('body.plan-preview[data-plan-look] #content table'), specificity(over)) > 0, over);
  }
  assert.ok(compare(specificity('body.plan-preview[data-plan-look] #content :is(th, td):first-child'), specificity('.md :is(th, td):first-child')) > 0);
  /* The lines and the head come from chat.css: the head is 12/13 of the table's size, which is the chat's size, at
     weight 600 in the strong ink (--at-ink-strong). */
  const chat = rulesOf(read('chat.css'));
  assert.deepEqual([of(chat, '.md th')['font-size'], of(chat, '.md th')['font-weight'], of(chat, '.md th').color], ['calc(12em / 13)', '600', 'var(--at-ink-strong)']);
  assert.equal(of(chat, '.md td')['border-top'], '1px solid var(--at-box-border)');
  assert.equal(of(chat, '.md tbody:not(:first-child) > tr:first-child > td')['border-top-color'], 'var(--at-hairline-strong)');
});

test("the new look's plan tab underlines a link with a 1px line 2px under its words, at three quarters of its colour when the pointer is elsewhere", () => {
  const rules = rulesOf(read('plan-preview.css'));
  assert.deepEqual(of(rules, 'body.plan-preview[data-plan-look] #content a[data-href]'), { 'text-decoration': 'underline 1px', 'text-underline-offset': '2px' });
  assert.equal(of(rules, 'body.plan-preview[data-plan-look] #content a[data-href]:not(:hover)')['text-decoration-color'], 'color-mix(in srgb, currentColor 75%, transparent)');
  /* draw() in media/plan-preview.js moves each link's address into data-href, so the arrow that chat.css draws after a
     web link (a[href^="https://"]) does not appear in the tab; the panel's preview draws none either. */
  assert.match(read('plan-preview.js'), /a\.dataset\.href = a\.getAttribute\('href'\) \|\| '';\n\s*a\.removeAttribute\('href'\);/);
});

test("the new look's plan tab draws a quote as the panel's preview: a 2px line in a control's edge colour, no fill", () => {
  const rules = rulesOf(read('plan-preview.css'));
  assert.deepEqual(of(rules, 'body.plan-preview[data-plan-look] #content blockquote'), { padding: '0 0 0 12px',
    'border-left': '2px solid color-mix(in srgb, var(--at-ink-quiet) 75%, transparent)', background: 'none', color: 'var(--at-fg)' });
  assert.equal(of(rules, 'body.plan-preview[data-plan-look].vscode-high-contrast #content blockquote')['border-left-color'], 'var(--vscode-contrastBorder)');
  assert.equal(of(rules, 'body.plan-preview[data-plan-look] #content blockquote > :first-child')['margin-top'], '0');
  assert.ok(compare(specificity('body.plan-preview[data-plan-look] #content blockquote'), specificity('.md blockquote')) > 0);
  assert.ok(compare(specificity('body.plan-preview[data-plan-look] #content blockquote > :first-child'), specificity('body.plan-preview[data-plan-look] #content :is(p, ul, ol, blockquote)')) > 0,
    "its first paragraph's 0.7em taken off");
});

test("the new look's plan tab is on the editor's background, set on the root as a chat page in a tab sets it", () => {
  const css = read('plan-preview.css');
  assert.match(css, /:root:has\(> body\.plan-preview\[data-plan-look\]\) \{\n {2}--page-bg: var\(--vscode-editor-background, var\(--vscode-sideBar-background\)\);\n\}/);
  const chat = read('chat.css');
  assert.match(chat, /:root\[data-place="tab"\]:has\(> body:not\(\[data-agent="Codex"\]\)\) \{\n {2}--page-bg: var\(--vscode-editor-background, var\(--vscode-sideBar-background\)\);/, "the chat page's own in a tab");
  assert.match(chat, /:root \{\n {2}--page-bg: var\(--vscode-sideBar-background, var\(--vscode-editor-background\)\);/, 'this wins over the side bar\'s background, which the root takes otherwise');
  assert.ok(compare(specificity(':root:has(> body.plan-preview[data-plan-look])'), specificity(':root')) > 0);
});
