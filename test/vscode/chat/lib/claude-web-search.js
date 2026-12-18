// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Claude Code WebSearch call's row as the Claude Code panel's new look draws it (chat/media/claude-web-search.js,
 * claude-search-count.js), for test/vscode/chat/run.js on the stand-in claude program
 * (helper/stand-in-turns/claude-web-search.js):
 *   folded      a search whose account lists six pages ends in "6 results", a button named by its words, not expanded,
 *               its caret after it; under the head, the first three sites the pages are on, in the quiet ink at 12/13
 *               of the chat's size, and "Not on spam.example", the site it kept off
 *   text        a search whose account lists no page shows from the start what it gave the model, without its first
 *               line or its reminder, in a box with no OUT and no input box; a click on the box opens the whole text
 *   failed      a failed search shows its error with no input box
 *   open        a click on "6 results" opens the row on four pages, each title a link in the link colour and its site
 *               after it in the quiet ink, the sites' line gone; "2 more results" shows the rest and turns into Show less
 *   themes      Dark 2026, Default High Contrast (no OUT there either) and Light 2026
 * Sizes may be NEAR apart. The channel setting and the theme are put back.
 */
const fs = require('fs');
const path = require('path');
const { kit, sentIn, STAND_IN } = require('./t1-menu');
const { pointerAway } = require('./pointer-away');
const { LIST, textOf } = require('../helper/stand-in-turns/claude-web-search');

const EDITOR = '#workbench\\.parts\\.editor';
const TURN = '[turn:claude-web-search] Search for the rounding rule, the tide tables and the crane schedule.';
const NEAR = 0.5;

/* In the page: the WebSearch rows, with the page's variables as the log resolves them. */
function readSearches() {
  const log = document.getElementById('log');
  const probe = (prop, value) => { const d = document.createElement('span'); d.style.setProperty(prop, value); log.append(d); const v = getComputedStyle(d).getPropertyValue(prop); d.remove(); return v; };
  const s = (e) => getComputedStyle(e);
  const vis = (e) => !!e && e.offsetHeight > 0 && !e.closest('[hidden]');
  const dark = document.body.classList.contains('vscode-dark');
  const rows = [...log.querySelectorAll('.tool[data-tool="WebSearch"]')].map((r) => {
    const head = r.querySelector(':scope > .tool-head');
    const st = head.querySelector(':scope > .tool-state');
    const caret = st.querySelector('svg');
    const body = r.querySelector(':scope > .tool-body');
    const inBox = body.querySelector(':scope > .tool-in');
    const out = body.querySelector(':scope > .tool-out');
    const label = out.querySelector(':scope > .tool-row-label');
    const sites = r.querySelector(':scope > .search-sites');
    const limits = r.querySelector(':scope > .search-limits');
    const open = r.classList.contains('open') && body.offsetHeight > 0;
    const hits = open ? [...out.querySelectorAll('.search-hit')].filter(vis).map((h) => {
      const t = h.querySelector('.search-title');
      const host = h.querySelector('.search-host');
      return { title: t.textContent, link: t.tagName === 'A', href: t.getAttribute('href') || '', color: s(t).color, size: parseFloat(s(t).fontSize),
        host: host.textContent, hostColor: s(host).color, hostRight: host.getBoundingClientRect().right, right: h.getBoundingClientRect().right };
    }) : [];
    const more = out.querySelector('.search-more');
    return { words: st.textContent, role: st.getAttribute('role'), label: st.getAttribute('aria-label'), expanded: st.getAttribute('aria-expanded'),
      caret: caret ? caret.getBoundingClientRect().width > 0 : false, failed: r.className.includes('state-error'), open,
      inShown: open && vis(inBox), outShown: open && vis(out), outText: open && vis(out) ? out.querySelector('pre').textContent : '',
      textFill: open && vis(out) ? s(out.querySelector('pre')).backgroundColor : '',
      labelShown: !!label && label.getBoundingClientRect().width > 1 && s(label).clipPath === 'none',
      sites: vis(sites) ? { text: sites.textContent, color: s(sites).color, size: parseFloat(s(sites).fontSize) } : null,
      limits: vis(limits) ? { text: limits.textContent, color: s(limits).color } : null,
      hits, more: open && vis(more) ? { text: more.textContent, less: more.classList.contains('less') } : null };
  });
  return { rows, theme: document.body.className, status: document.body.dataset.status || '', quiet: probe('color', 'var(--cc-quiet)'),
    link: probe('color', dark ? 'rgb(from color-mix(in srgb, var(--vscode-textLink-foreground), var(--cc-lift)) r g b / calc(alpha * 2))' : 'var(--vscode-textLink-foreground)'),
    size: parseFloat(probe('font-size', 'calc(var(--vscode-chat-font-size, 13px) * 12 / 13)')) };
}

/* t: { page, call, check, shot, until, sleep, folder, root } */
async function run(t) {
  const { page, call, check, shot, until, folder, root } = t;
  const k = kit(t);
  const was = await k.channels();
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (idOf) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', idOf);
  const work = path.join(root, 'claude-web-search');
  fs.mkdirSync(work, { recursive: true });
  const log = path.join(work, 'stand-in.jsonl');
  const tabs = () => call('return vscode.window.tabGroups.all.flatMap((g) => g.tabs).map((x) => x.label);');
  const editorText = () => call('return vscode.window.visibleTextEditors.map((e) => e.document.getText());');
  const closeTabs = (re) => call(`const t = vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => new RegExp(arg).test(x.label)); await vscode.window.tabGroups.close(t); return t.length;`, re).catch(() => 0);
  const near = (a, b) => typeof a === 'number' && typeof b === 'number' && Math.abs(a - b) <= NEAR;
  const textShown = `Links: ${JSON.stringify(LIST.text.links)}\n${LIST.text.said}`;
  let id = '';
  try {
    await k.setting('agentTower.chat.claude.channels', [{ name: 'Stand-in searches', program: process.execPath, args: [STAND_IN], env: { CLAUDE_STAND_IN_LOG: log, CLAUDE_STAND_IN_PROFILE: '' } }]);
    const trust = await k.trust(folder);
    check(!!trust && trust.trusted, 'the workspace folder is trusted for Claude Code, as Claude Code records it', trust);
    const c = await k.open();
    id = c.id;
    const f = c.f;
    if (!check(!!f && (await f.evaluate(() => document.body.dataset.agent)) === 'Claude Code', 'New Claude Code Conversation opens a Claude Code chat page in a tab of its own', c.id)) return;
    await theme('Dark 2026');
    await until(async () => (await f.evaluate(() => document.body.classList.contains('vscode-dark'))) || null, 15000, 200);
    const went = await k.send(f, log, TURN);
    check(went && !!(await k.readIn(log, (w) => w.startsWith('[turn:claude-web-search]'))), 'the message goes to the stand-in program', sentIn(log));
    const read = () => f.evaluate(readSearches);
    const drawn = (kind, test = () => true) => until(async () => { const x = await read(); return x.theme.split(/\s+/).includes(kind) && x.status === 'idle' && x.rows.length === 3 && test(x) ? x : null; }, 30000, 200);

    // WS1. A search that lists its pages ends in its count, with the sites and the site it kept off under the head;
    // one that lists none shows what it gave the model; a failed one its error; none an input box or an OUT.
    await pointerAway(page, f, until);
    const dark = await drawn('vscode-dark', (x) => x.rows[1].open && x.rows[2].open);
    if (!check(!!dark, 'the turn ends with its three searches drawn, the second and the third open', dark || await read())) return;
    const [pages, text, failed] = dark.rows;
    check(pages.words === '6 results' && pages.role === 'button' && pages.label === '6 results' && pages.expanded === 'false' && pages.caret && !pages.open,
      'the first search ends in "6 results", a button named by its words with its caret, not expanded, the row folded', pages);
    check(!!pages.sites && pages.sites.text === 'ledger.example \u00b7 docs.example.org \u00b7 notes.example.net' && pages.sites.color === dark.quiet && near(pages.sites.size, dark.size),
      'under its head the first three sites its pages are on, each once, without www., in the quiet ink at 12/13 of the chat\'s size', { sites: pages.sites, quiet: dark.quiet, size: dark.size });
    check(!!pages.limits && pages.limits.text === `Not on ${LIST.pages.blocked}` && pages.limits.color === dark.quiet, 'and the site it kept off, in the quiet ink', pages.limits);
    check(text.words === '' && text.outShown && !text.inShown && !text.labelShown && text.outText === textShown && !text.sites && !text.limits,
      'the second shows what it gave the model from the start, without its first line or its reminder, with no input box and no OUT', text);
    check(text.textFill === 'rgba(0, 0, 0, 0)', 'its text on the box\'s own fill, with no code block fill of its own', text.textFill);
    check(failed.failed && failed.outShown && !failed.inShown && !failed.labelShown && failed.outText.includes(LIST.failed.error),
      'the failed one shows its error with no input box and no OUT', failed);
    await shot('claude-web-search-01-dark', { features: ['claude-web-search'], part: EDITOR,
      expect: 'A Claude Code chat tab in Dark 2026 with three rows: "Web search tidewater ledger rounding" ending in "6 results" with a caret at the right, and under it in small grey type "ledger.example · docs.example.org · notes.example.net", then "Not on spam.example"; "Web search harbour tide table format" with a box under it reading the Links line and "Tables list the high and low waters." on two lines; "Web search quay crane schedule" with a red dot and its error in a box. Not: an IN box with the query, an OUT label, a line starting "Web search results for query", nor the REMINDER line.' });

    // WS2. A click on "6 results" opens the row on four pages over "2 more results", the sites' line gone.
    await f.locator('#log .tool[data-tool="WebSearch"] > .tool-head > .tool-state').first().click();
    const opened = await drawn('vscode-dark', (x) => x.rows[0].open && x.rows[0].hits.length === 4);
    if (!check(!!opened, 'a click on "6 results" opens the row on four pages', opened || await read())) return;
    const o = opened.rows[0];
    check(o.expanded === 'true' && !o.inShown && !o.sites && !!o.limits, 'the count is expanded, no input box, the sites\' line gone and the limits kept', o);
    check(JSON.stringify(o.hits.map((h) => [h.title, h.host])) === JSON.stringify([['Rounding in the tidewater ledger', 'ledger.example'], ['Half-even rounding explained', 'docs.example.org'],
      ['notes.example.net', 'notes.example.net'], ['Ledger rounding, again', 'ledger.example']]), 'each page\'s title, its site\'s name where it has none, then its site', o.hits);
    check(o.hits.every((h, i) => h.link && h.href === LIST.PAGES[i].url && h.color === opened.link && near(h.size, opened.size) && h.hostColor === opened.quiet),
      'each title a link to its page in the link colour at 12/13 of the chat\'s size, each site in the quiet ink', { hits: o.hits, link: opened.link, quiet: opened.quiet });
    check(o.hits.every((h) => near(h.hostRight, h.right)), 'each site at its row\'s right', o.hits);
    check(!!o.more && o.more.text === '2 more results' && !o.more.less, '"2 more results" under them', o.more);
    await pointerAway(page, f, until);
    await shot('claude-web-search-02-open', { features: ['claude-web-search'], part: EDITOR,
      expect: 'The first search open: "6 results" with its caret pointing down, "Not on spam.example" under the head, then a box listing four pages, each title in the link colour at the left and its site in grey at the right ("ledger.example", "docs.example.org", "notes.example.net", "ledger.example"), "2 more results" under them and "Open in editor" at the right. Not: the sites\' line over the box, nor all six pages.' });
    await f.locator('#log .tool[data-tool="WebSearch"] .search-more:not([hidden])').first().click();
    const all = await drawn('vscode-dark', (x) => x.rows[0].hits.length === 6);
    check(!!all && all.rows[0].more.text === 'Show less' && all.rows[0].more.less, '"2 more results" shows all six and turns into Show less', all ? all.rows[0] : (await read()).rows[0]);
    await f.locator('#log .tool[data-tool="WebSearch"] .search-more:not([hidden])').first().click();
    const back = await drawn('vscode-dark', (x) => x.rows[0].hits.length === 4);
    check(!!back && back.rows[0].more.text === '2 more results', 'Show less folds the rest again', back ? back.rows[0] : (await read()).rows[0]);

    // WS3. A click on the second search's box opens what it gave the model, whole, in an editor.
    await f.locator('#log .tool[data-tool="WebSearch"] > .tool-body > .tool-out pre').nth(1).click();
    const whole = textOf(LIST.text.query, LIST.text.links, LIST.text.said);
    const opensText = await until(async () => ((await tabs()) || []).some((l) => l.trim().startsWith('WebSearch output')) && ((await editorText()) || []).includes(whole) || null, 15000, 200);
    check(!!opensText, 'a click on the box opens a tab labelled "WebSearch output" holding the search\'s whole text', { tabs: await tabs(), texts: await editorText() });
    await closeTabs('^WebSearch output');
    await call('return vscode.commands.executeCommand("workbench.action.focusFirstEditorGroup");');

    // WS4. No OUT in a high contrast theme either.
    await pointerAway(page, f, until);
    await theme('Default High Contrast');
    const hc = await drawn('vscode-high-contrast', (x) => x.rows[1].open);
    if (check(!!hc, '(Default High Contrast) the rows are drawn again', hc || await read())) {
      check(!hc.rows[1].labelShown && !hc.rows[2].labelShown && !hc.rows[1].inShown && !hc.rows[2].inShown, '(Default High Contrast) no OUT and no input box over either box', hc.rows);
      await shot('claude-web-search-03-hc', { features: ['claude-web-search'], part: EDITOR,
        expect: 'The same rows in Default High Contrast, the first open on four pages, the titles underlined. Not: an OUT or IN label at the left of any box.' });
    }

    // WS5. The same colours in Light 2026.
    await theme('Light 2026');
    const light = await drawn('vscode-light', (x) => x.rows[0].open);
    if (check(!!light, '(Light 2026) the rows are drawn again, the first open', light || await read())) {
      const l = light.rows[0];
      check(l.hits.every((h) => h.color === light.link && h.hostColor === light.quiet) && l.limits.color === light.quiet, '(Light 2026) titles in the link colour, sites and limits in the quiet ink', { l, link: light.link, quiet: light.quiet });
      await shot('claude-web-search-04-light', { features: ['claude-web-search'], part: EDITOR,
        expect: 'The same rows in Light 2026: four pages listed under "6 results", titles in the link colour, their sites grey at the right; the second search\'s box with the Links line and its sentence. Not: titles in black, nor an OUT label.' });
    }
  } finally {
    await closeTabs('^WebSearch output');
    await theme(themeWas || 'Default Dark Modern').catch(() => {});
    if (id) await k.close(id);
    await k.putBack(was).catch(() => {});
  }
}

module.exports = { run, readSearches };
