// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Claude Code page's call rows as the Claude Code panel's new look draws them, for test/vscode/chat/run.js, on the
 * stand-in claude program (helper/stand-in-turns/claude-call-rows.js), the page about 393px wide:
 *   a Monitor        named by its description; its box open while its request waits, "$ " and its command, "timeout 5m"
 *                    under it; once started, "Started in the background · 5m timeout · <task>" in place of what it said
 *   commands         the programs of one of two parts at a weight of 600 in the strong ink, none in one of one part; a
 *                    character that turns the direction of the text written as its escape in a box
 *   paths            a path that is not tidy written whole; a folder with U+2066 written with its escape boxed
 *   hovers           no head has a title; a Grep's and a NotebookEdit's file has none
 *   Open diff        shown with the pointer anywhere on an Edit's row, and on a declined Edit's row
 *   edges            every call's box edged with the page's well edge, the text colour at 11% in a light theme
 * in Dark 2026, Light 2026, Light Modern and High Contrast. The channel setting and the theme are put back.
 */
const path = require('path');
const { kit, sentIn } = require('./t1-menu');
const { pointerAway } = require('./pointer-away');
const { programFolder } = require('./windows-text');
const { ROWS } = require('../helper/stand-in-turns/claude-call-rows');
const SP = require('./screen-px');

const EDITOR = '#workbench\\.parts\\.editor';
const WIDTH = 393;
/* One screen pixel in the page's pixels, more than one where the window is zoomed out, where a 1px edge is a whole
   number of screen pixels (screen-px.js). */
let PX = 1;
const hairline = (w) => SP.isEdge(w, 1, PX);

/* In the page: each call row, what it shows and how. */
function readRows() {
  const probe = (prop, value) => { const d = document.createElement('div'); d.style.setProperty(prop, value); document.body.append(d); const v = getComputedStyle(d).getPropertyValue(prop); d.remove(); return v; };
  const rows = [...document.querySelectorAll('#log .tool[data-tool]')].map((r) => {
    const head = r.querySelector(':scope > .tool-head');
    const body = r.querySelector(':scope > .tool-body');
    const dir = head.querySelector('.tool-dir');
    const act = head.querySelector('.tool-open-diff');
    const sum = head.querySelector('.tool-summary');
    const s = (e) => getComputedStyle(e);
    const box = (e) => { const b = e.getBoundingClientRect(); return { x: b.left, y: b.top, w: b.width, h: b.height }; };
    return {
      tool: r.dataset.tool, failed: r.classList.contains('state-error'), words: sum ? sum.textContent : '', name: head.querySelector('.tool-name') ? head.querySelector('.tool-name').textContent : '',
      headTitle: head.hasAttribute('title'), sumTitle: sum ? sum.getAttribute('title') : null, linked: !!sum && sum.classList.contains('file-link'),
      open: r.classList.contains('open'), shut: body ? s(body).display === 'none' : true,
      folder: dir && !dir.hidden ? { words: dir.textContent, title: dir.getAttribute('title'), whole: dir.hasAttribute('data-whole'),
        odd: [...dir.querySelectorAll('[data-odd]')].map((o) => ({ text: o.textContent, outline: s(o).outlineColor, width: s(o).outlineWidth })) } : null,
      input: [...r.querySelectorAll('.tool-in pre')].map((p) => p.textContent).join('\n'),
      programs: [...r.querySelectorAll('.tool-in pre [data-part="program"]')].map((p) => ({ text: p.textContent, weight: s(p).fontWeight, color: s(p).color })),
      odd: [...r.querySelectorAll('.tool-in pre [data-odd]')].map((o) => ({ text: o.textContent, outline: s(o).outlineColor, width: s(o).outlineWidth })),
      fields: [...r.querySelectorAll('.tool-fields pre > span')].map((p) => ({ text: p.textContent, x: p.getBoundingClientRect().left })),
      output: [...r.querySelectorAll('.tool-out pre')].filter((p) => !p.closest('[hidden]')).map((p) => p.textContent).join('\n'),
      edge: body && s(body).display !== 'none' ? { color: s(body).borderTopColor, width: s(body).borderTopWidth } : null,
      diff: act ? { hidden: act.hidden, opacity: s(act).opacity, display: s(act).display, ...box(act) } : null,
      raw: /[\u061C\u200E\u200F\u202A-\u202E\u2066-\u2069]/.test(head.textContent + (sum ? sum.getAttribute('title') || '' : '') + (dir ? dir.getAttribute('title') || '' : '') + [...r.querySelectorAll('.tool-in pre')].map((p) => p.textContent).join('')),
    };
  });
  return { rows, theme: document.body.className, status: document.body.dataset.status || '', width: innerWidth,
    well: probe('border-top-color', 'var(--cc-well-border)'), strong: probe('color', 'var(--at-ink-strong)'), oddEdge: probe('color', 'var(--cc-odd-character-border)') };
}
const alphaOf = (c) => { const m = /\/\s*([\d.]+)\)\s*$/.exec(String(c)); return m ? Number(m[1]) : 1; };

/* t: { page, call, check, shot, until, sleep, folder, root } */
async function run(t) {
  const { page, call, check, shot, until, sleep, folder, root } = t;
  PX = await SP.screenPx(page);
  const k = kit(t);
  const was = await k.channels();
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (id) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', id);
  const layout = (left) => call('await vscode.commands.executeCommand("vscode.setEditorLayout", { orientation: 0, groups: [{ size: arg }, { size: 1 - arg }] }); return true;', left);
  const log = path.join(root, 'claude-call-rows.jsonl');
  /* A path the program writes, in the folder it works in (windows-text.js programFolder). */
  const at = (rel) => `${programFolder(folder)}/${rel}`;
  let id = '';
  try {
    await k.standIn('Stand-in call rows', '', log);
    const trust = await k.trust(folder);
    check(!!trust && trust.trusted, 'the workspace folder is trusted for Claude Code, as Claude Code records it', trust);
    const c = await k.open();
    id = c.id;
    const f = c.f;
    if (!check(!!f && (await f.evaluate(() => document.body.dataset.agent)) === 'Claude Code', 'New Claude Code Conversation opens a Claude Code chat page in a tab of its own', c.id)) return;
    const area = await page.evaluate((s) => { const e = document.querySelector(s); return e ? e.getBoundingClientRect().width : 0; }, EDITOR);
    let share = area > 0 ? Math.min(0.8, Math.max(0.15, WIDTH / area)) : 0.3;
    for (let i = 0; i < 3; i++) {
      await layout(share);
      const w = await until(async () => { const x = await f.evaluate(() => innerWidth); return Math.abs(x - share * area) < share * area * 0.2 ? x : null; }, 5000, 200) || await f.evaluate(() => innerWidth);
      if (Math.abs(w - WIDTH) <= 1) break;
      share = Math.min(0.8, Math.max(0.15, share * WIDTH / w));
    }
    await theme('Dark 2026');
    await until(async () => (await f.evaluate(() => document.body.classList.contains('vscode-dark'))) || null, 15000, 200);
    const waitCard = () => until(async () => (await f.evaluate(() => !!document.querySelector('.permission:not(.settled) .perm-actions > button[data-decision]'))) || null, 30000, 200);
    const answer = async (decision) => {
      await f.locator(`.permission:not(.settled) .perm-actions > button[data-decision="${decision}"]`).first().click();
      await until(async () => (await f.evaluate(() => !document.querySelector('.permission:not(.settled) .perm-actions > button[data-decision]'))) || null, 15000, 200);
    };
    const row = (x, tool, test) => x.rows.find((r) => r.tool === tool && (!test || test(r)));

    const went = await k.send(f, log, '[turn:claude-call-rows] Draw the rows.');
    check(went && !!(await k.readIn(log, (w) => w.startsWith('[turn:claude-call-rows]'))), 'the message goes to the stand-in program', sentIn(log));
    // CR1. The Monitor waits on its request: its row named by its description, its box open on "$ " and its command, its timeout under it.
    if (check(!!(await waitCard()), 'the Monitor asks with its card', await f.evaluate(() => document.body.innerText.slice(-400)))) {
      const x = await until(async () => { const y = await f.evaluate(readRows); const m = row(y, 'Monitor'); return m && m.fields.length === 2 ? y : null; }, 10000, 200) || await f.evaluate(readRows);
      const m = row(x, 'Monitor');
      check(!!m && m.name === 'Monitor' && m.words === ROWS.monitor.description && !m.shut && m.input === ROWS.monitor.command,
        'while its request waits the Monitor\'s row is named "Ping localhost twice" and its box shows its command', m);
      check(!!m && m.fields.map((p) => p.text).join(' ') === 'timeout 5m' && m.fields[1].x > m.fields[0].x, 'and "timeout 5m" under it, the value after the name', m && m.fields);
      await shot('claude-call-rows-01-monitor-waits-dark', { features: ['claude-call-rows'], part: EDITOR,
        expect: 'A Claude Code chat tab about 393 pixels wide in Dark 2026: the row "Monitor  Ping localhost twice" with a box under it holding "$ ping -c 2 127.0.0.1" and, below, "timeout" in grey then "5m"; the card "Run and monitor this command?" at the foot. Not: the command on the row itself, nor the row closed.' });
      await answer('allowOnce');
    }
    // CR2. The command with U+202E asks: refused.
    if (check(!!(await waitCard()), 'the command with a direction character asks with its card', await f.evaluate(() => document.body.innerText.slice(-300)))) await answer('deny');
    const all = await until(async () => { const y = await f.evaluate(readRows); return y.status === 'idle' && y.rows.filter((r) => r.tool === 'Bash').length >= 3 ? y : null; }, 30000, 200);
    if (!check(!!all, 'the turn draws its rows and ends', all || await f.evaluate(() => document.body.innerText.slice(-400)))) return;
    const x = all;
    const m = row(x, 'Monitor');
    check(!!m && m.output === `Started in the background · 5m timeout · ${ROWS.task}` && m.fields.length === 0 && m.input === ROWS.monitor.command,
      'once started the Monitor\'s box shows its command and "Started in the background · 5m timeout · <task>", no fields', m);
    const two = row(x, 'Bash', (r) => r.input === ROWS.two.command);
    check(!!two && two.programs.map((p) => p.text).join(' ') === 'printf cat' && two.programs.every((p) => p.weight === '600' && p.color === x.strong),
      'a command of two parts has "printf" and "cat" at a weight of 600 in the strong ink', two && { programs: two.programs, strong: x.strong });
    const one = row(x, 'Bash', (r) => r.input === ROWS.one.command);
    check(!!one && one.programs.length === 0, 'a command of one part has none', one);
    const bidi = row(x, 'Bash', (r) => r.odd.length > 0);
    check(!!bidi && bidi.input === "echo 'ab\\u202Ecd' > bidi.txt" && bidi.odd.length === 1 && bidi.odd[0].text === '\\u202E' && hairline(bidi.odd[0].width) && bidi.odd[0].outline === x.oddEdge && !bidi.raw,
      'the refused command writes U+202E as \\u202E in a 1px box of the odd characters\' colour, with no such character left as it is', bidi && { input: bidi.input, odd: bidi.odd, edge: x.oddEdge, raw: bidi.raw });
    for (const rel of ROWS.untidy) {
      const want = at(rel).slice(0, at(rel).lastIndexOf('/'));
      const got = x.rows.find((y) => y.tool === 'Read' && y.folder && y.folder.words === want);
      check(!!got && got.folder.whole && got.folder.title === want && got.words === 'notes.txt', `a Read of ${rel}: its folder written whole, "${want}"`, got || x.rows.filter((y) => y.tool === 'Read').map((y) => y.folder));
    }
    const bf = row(x, 'Read', (r) => !!r.folder && r.folder.odd.length > 0);
    check(!!bf && bf.folder.words === 'rows/x\\u2066y' && bf.folder.title === 'rows/x\\u2066y' && bf.folder.odd[0].text === '\\u2066' && bf.folder.odd[0].outline === x.oddEdge && !bf.raw,
      'a folder with U+2066 is "rows/x\\u2066y", the escape boxed, its hover the same', bf && bf.folder);
    check(x.rows.every((r) => !r.headTitle), 'no row\'s head has a title', x.rows.filter((r) => r.headTitle).map((r) => r.tool));
    const grep = await until(async () => { const y = row(await f.evaluate(readRows), 'Grep'); return y && y.linked ? y : null; }, 10000, 200) || row(x, 'Grep');
    check(!!grep && grep.linked && grep.sumTitle === '', 'a Grep\'s file, once linked, has no hover', grep);
    for (const tool of ['NotebookEdit', 'Monitor']) {
      const r = row(x, tool);
      check(!!r && r.sumTitle === '', `a ${tool}'s words have no hover`, r);
    }
    // CR3. Open diff on an Edit's row while the pointer is anywhere on it.
    const diffOf = async () => row(await f.evaluate(readRows), 'Edit', (r) => !!r.diff && !r.diff.hidden);
    await pointerAway(page, f, until);
    const rest = await diffOf();
    check(!!rest && rest.diff.opacity === '0', 'the Edit\'s Open diff is not shown at rest', rest && rest.diff);
    await f.locator('#log .tool[data-tool="Edit"] .tool-diff').first().hover();
    const onBox = await until(async () => { const r = await diffOf(); return r && r.diff.opacity === '1' ? r : null; }, 3000, 100);
    check(!!onBox && Math.abs(onBox.diff.w - 24) <= 0.5 && Math.abs(onBox.diff.h - 24) <= 0.5, 'with the pointer on its change\'s box the row shows Open diff, 24 by 24', onBox && onBox.diff);
    await shot('claude-call-rows-02-rows-dark', { features: ['claude-call-rows'], part: EDITOR,
      expect: 'The same tab in Dark 2026, the pointer on the Edit\'s change: Open diff (a square with a plus over a minus) shown at the right of "Edit rates.py"; above, "Bash  Write and show beta" with "printf" and "cat" in bold; the Read rows with their folders written whole after "notes.txt" and "rows/x\\u2066y" with \\u2066 boxed; the refused Bash with "\\u202E" boxed in its command. Not: letters read backwards, nor a hover tooltip.' });
    // CR4. A declined Edit's row has Open diff, shown with the pointer on the row.
    await pointerAway(page, f, until);
    const went2 = await k.send(f, log, '[turn:claude-call-rows] edit');
    check(went2, 'the second message goes to the stand-in program', sentIn(log));
    if (check(!!(await waitCard()), 'the Edit of other.py asks with its card')) await answer('deny');
    const declined = await until(async () => { const y = await f.evaluate(readRows); const r = y.status === 'idle' && y.rows.filter((z) => z.tool === 'Edit').pop(); return r && r.diff && !r.diff.hidden ? r : null; }, 30000, 200);
    check(!!declined, 'the declined Edit\'s row has Open diff', declined || (await f.evaluate(readRows)).rows.filter((z) => z.tool === 'Edit'));
    if (declined) {
      await f.locator('#log .tool[data-tool="Edit"] > .tool-head').last().hover({ position: { x: 40, y: 8 } });
      const shown = await until(async () => { const r = (await f.evaluate(readRows)).rows.filter((z) => z.tool === 'Edit').pop(); return r && r.diff.opacity === '1' ? r : null; }, 3000, 100);
      check(!!shown && Math.abs(shown.diff.w - 24) <= 0.5, 'with the pointer on its row it shows, 24 wide', shown && shown.diff);
      await shot('claude-call-rows-03-declined-edit-dark', { features: ['claude-call-rows'], part: EDITOR,
        expect: 'The declined "Edit other.py" row in Dark 2026 with the pointer on it: Open diff shown left of the "Declined" pill, its change under the row. Not: the row without that button.' });
    }
    await pointerAway(page, f, until);
    // CR5. Each call's box has the page's well edge: the text colour at 11% in a light theme.
    for (const [idOf, kind, light] of [['Light 2026', 'vscode-light', true], ['Light Modern', 'vscode-light', true], ['Default High Contrast', 'vscode-high-contrast', false], ['Dark 2026', 'vscode-dark', false]]) {
      await theme(idOf);
      const y = await until(async () => { const z = await f.evaluate(readRows); return z.theme.split(/\s+/).includes(kind) && (kind !== 'vscode-dark' || !z.theme.includes('high-contrast')) ? z : null; }, 15000, 200);
      if (!check(!!y, `the page takes ${idOf}`, idOf)) continue;
      /* A call that failed or was refused keeps its own edge in a high contrast theme (claude-call-marks.css). */
      const boxes = y.rows.filter((r) => r.edge && !r.failed && ['Monitor', 'Bash', 'Edit', 'NotebookEdit'].includes(r.tool));
      check(boxes.length >= 4 && boxes.every((r) => r.edge.color === y.well && (!['Bash', 'Monitor'].includes(r.tool) || hairline(r.edge.width))),
        `(${idOf}) every call's box has the well's edge, a shell call's and a Monitor's 1px`, { well: y.well, boxes: boxes.map((r) => [r.tool, r.edge]) });
      if (light) check(Math.abs(alphaOf(y.well) - 0.11) < 0.005, `(${idOf}) which is the text colour at 11%`, y.well);
      const p = row(y, 'Bash', (r) => r.input === ROWS.two.command);
      check(!!p && p.programs.every((q) => q.weight === '600' && q.color === y.strong), `(${idOf}) the programs in the strong ink`, p && { programs: p.programs, strong: y.strong });
      if (idOf === 'Light 2026') await shot('claude-call-rows-04-rows-light', { features: ['claude-call-rows'], part: EDITOR,
        expect: 'The same rows in Light 2026: each call\'s box edged with a faint grey line, "printf" and "cat" in bold near-black, \\u2066 and \\u202E boxed in amber. Not: a darker or missing edge round any box.' });
      if (idOf === 'Default High Contrast') await shot('claude-call-rows-05-rows-hc', { features: ['claude-call-rows'], part: EDITOR,
        expect: 'The same rows in High Contrast: each box edged in the contrast border, the programs in bold white. Not: letters read backwards.' });
    }
  } finally {
    await theme(themeWas || 'Default Dark Modern').catch(() => {});
    await call('await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return true;').catch(() => {});
    if (id) await k.close(id);
    await k.putBack(was).catch(() => {});
  }
}

module.exports = { run, readRows };
