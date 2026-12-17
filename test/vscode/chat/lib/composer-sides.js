// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The message box's sides, its placeholder's ink and its row of buttons at the widths of a side bar and of a tab, for
 * test/vscode/chat/run.js on the stand-ins (a Claude Code conversation on helper/claude-stand-in.js, a Codex one on
 * test/fake-codex-app-server.js, an OpenCode one on the fake backend). Each new conversation's page beside an editor
 * with three lines selected in it, the editor in front, in Dark Modern, Light Modern and Default High Contrast; the
 * mode picker showing its longest mode for each reading, the widest the row gets:
 *
 *   the sides        on a Claude Code or OpenCode page, as the Claude Code panel's new look lays out its own box: the
 *                    words and the layer that marks the files picked with @ start 12px in from the box's outer edge
 *                    and end 12px from its right one, the words keeping the room of their 8px scroll bar whether or
 *                    not they scroll, and the placeholder the page draws over the empty box too; on a Codex page
 *                    the words start as far in from the box's left edge as they end from its right one, the @ marks
 *                    level with them, and the words keep the room of their scroll bar whether or not they scroll
 *   the placeholder  on a Claude Code or OpenCode page in the panel's quiet ink, as the panel's box draws its
 *                    placeholder, the keys that bring the editor's selection in after it, and a prompt suggestion:
 *                    worked out here from the theme's colours, the description colour in high contrast
 *   the widths       the chat 240, 289, 393, 463 and 800 pixels wide: the row of buttons ends inside the box with the
 *                    send button whole, and the page does not scroll sideways, on every agent's page
 *   the find bar     the Find in session bar's row starts where the log's column starts, on every agent's page at every
 *                    width, 16px in from the page's side on a Claude Code or OpenCode page (read with the bar shown for
 *                    the reading)
 *
 * Every length within half a pixel, every colour a channel off by one at most. The theme, the channel settings and the
 * layout are put back as they were.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { kit } = require('./t1-menu');
const { inks, EXPECT } = require('./claude-styleset');
const SP = require('./screen-px');
const { widthTo } = require('./editor-room');

const REPO = path.join(__dirname, '..', '..', '..', '..');
const CODEX_STAND_IN = path.join(REPO, 'test', 'fake-codex-app-server.js');
const VIEW = 'agentTower.chat.chat';
const THEMES = { dark: 'Default Dark Modern', light: 'Default Light Modern', hc: 'Default High Contrast' };
const WORKBENCH = { dark: 'vs-dark', light: 'vs', hc: 'hc-black' };
const BODY = { dark: 'vscode-dark', light: 'vscode-light', hc: 'vscode-high-contrast' };
const THEME_NAMES = { dark: 'Dark Modern', light: 'Light Modern', hc: 'Default High Contrast' };
const NAMES = { claude: 'Claude Code', codex: 'Codex', opencode: 'OpenCode' };
/* A side bar as wide as the Claude Code panel's in a window of common size and one narrower, a chat beside an editor,
   the one a little wider where the box first keeps its row on one line, and a wide one. */
const WIDTHS = [240, 289, 393, 463, 800];
/* The width the sides and the placeholder are read at, and the one the find bar is pictured at. */
const READ_AT = 393;
const FIND_AT = 289;
const SLACK = 3;
/* The panel's quiet ink, from the theme's colours (with lib/claude-styleset.js EXPECT). */
const QUIET = { dark: { P: EXPECT.dark.P, quiet: EXPECT.dark.quiet }, light: { P: EXPECT.light.P, quiet: EXPECT.light.quiet },
  hc: { P: 'var(--vscode-foreground)', quiet: 'var(--vscode-descriptionForeground)' } };

/* In the page: the mode picker showing its longest mode (`arg` true) or the one in use again (false), its style touched
   so that the row is fitted again (composer-fit.js watches it); the mode shown. */
function showMode(arg) {
  const select = document.querySelector('#tools .send-group .mode-pick select');
  if (!select || select.hidden || !select.options.length) return '';
  if (arg) {
    if (select.dataset.testWas === undefined) select.dataset.testWas = select.value;
    select.value = [...select.options].sort((x, y) => y.text.length - x.text.length)[0].value;
  } else if (select.dataset.testWas !== undefined) {
    select.value = select.dataset.testWas;
    delete select.dataset.testWas;
  }
  select.style.setProperty('--test-mode', arg ? '1' : '0');
  return select.selectedIndex >= 0 ? select.options[select.selectedIndex].text : '';
}

/* In the page: where the Find in session bar's row starts and where the log's column starts, from the page's left
   edge, the bar shown for the reading and hidden again as it was. */
function readFindEdge() {
  const bar = document.getElementById('claudeFind'), log = document.getElementById('log');
  if (!bar || !log) return null;
  const was = bar.hidden;
  bar.hidden = false;
  const start = bar.getBoundingClientRect().left + parseFloat(getComputedStyle(bar).paddingLeft);
  bar.hidden = was;
  return { bar: start, log: log.getBoundingClientRect().left + parseFloat(getComputedStyle(log).paddingLeft), vw: document.documentElement.clientWidth };
}

/* In the page: the message box's sides, its placeholder and its row. */
function readSides() {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 1;
  const cx = cv.getContext('2d', { willReadFrequently: true });
  const rgba = (c) => { cx.clearRect(0, 0, 1, 1); cx.fillStyle = '#000'; cx.fillStyle = c; cx.fillRect(0, 0, 1, 1); const d = cx.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], Math.round(d[3] / 255 * 1000) / 1000]; };
  const rect = (e) => { if (!e || !e.getClientRects().length) return null; const b = e.getBoundingClientRect(); return { left: b.left, right: b.right, top: b.top, bottom: b.bottom, w: b.width }; };
  const box = document.getElementById('composer'), input = document.getElementById('input');
  if (!box || !input) return null;
  const hint = box.querySelector('.input-hint'), marks = box.querySelector('.input-marks'), wrap = box.querySelector('.input-wrap');
  const tools = document.getElementById('tools'), group = tools && tools.querySelector('.send-group'), send = document.getElementById('send');
  const b = rect(box), i = rect(input), w = rect(wrap);
  const cs = getComputedStyle(input);
  const gutter = input.offsetWidth - input.clientWidth;
  let marksPad = null;
  if (marks) {
    const had = marks.style.getPropertyValue('--bar');
    marks.style.setProperty('--bar', `${gutter}px`);
    const m = getComputedStyle(marks);
    marksPad = { left: parseFloat(m.paddingLeft), right: parseFloat(m.paddingRight) };
    if (had) marks.style.setProperty('--bar', had); else marks.style.removeProperty('--bar');
  }
  const shownHint = hint && getComputedStyle(hint).display !== 'none' ? hint : null;
  const h = rect(shownHint);
  const select = tools && tools.querySelector('.send-group .mode-pick select');
  const g = rect(group), s = rect(send), t = rect(tools);
  return {
    agent: document.body.dataset.agent || '', body: document.body.className, vw: document.documentElement.clientWidth, sw: document.documentElement.scrollWidth,
    dot: 1 / window.devicePixelRatio, box: b && { left: b.left, right: b.right, w: b.w }, inputLeft: i && i.left - b.left,
    textStart: i && i.left - b.left + parseFloat(cs.paddingLeft),
    textEnd: i && b.right - (i.left + input.clientLeft + input.clientWidth - parseFloat(cs.paddingRight)),
    pad: [parseFloat(cs.paddingLeft), parseFloat(cs.paddingRight)], gutter, gutterRule: cs.scrollbarGutter,
    marks: marksPad && w && { start: w.left - b.left + marksPad.left, end: b.right - (w.right - marksPad.right), ...marksPad },
    hint: h && { start: h.left - b.left, end: b.right - h.right, color: rgba(getComputedStyle(shownHint).color), text: shownHint.textContent, keys: shownHint.classList.contains('has-keys') },
    mode: select && select.selectedIndex >= 0 && !select.hidden ? select.options[select.selectedIndex].text : '',
    row: { tools: t && { left: t.left - b.left, right: b.right - t.right }, scroll: tools ? tools.scrollWidth - tools.clientWidth : 0, lowered: tools ? tools.dataset.lowered || '' : '',
      group: g && { right: b.right - g.right }, send: s && { right: b.right - s.right, w: s.w }, sw: document.documentElement.scrollWidth },
  };
}

const same = (a, b) => !!a && !!b && a.slice(0, 3).every((v, i) => Math.abs(v - b[i]) <= 1);
const near = (a, b, d = 0.5) => typeof a === 'number' && typeof b === 'number' && Math.abs(a - b) <= d;
const round = (n) => (typeof n === 'number' ? Math.round(n * 10) / 10 : n);

/* t: { page, call, check, shot, until, sleep, folder, root } */
async function run(t) {
  const { page, call, check, shot, until, sleep, folder, root } = t;
  const k = kit(t);
  const claudeWas = await k.channels();
  const codexWas = await call('return vscode.workspace.getConfiguration().inspect("agentTower.chat.codex.channels").globalValue;');
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = async (which) => {
    await call('await vscode.workspace.getConfiguration("workbench").update("colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', THEMES[which]);
    await until(() => page.evaluate((c) => { const wb = document.querySelector('.monaco-workbench'); return !!wb && wb.classList.contains(c); }, WORKBENCH[which]), 10000);
    await sleep(600);
  };
  const tabs = () => call(`return vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom && x.input.viewType === "${VIEW}")
    .map((x) => ({ id: x.input.uri.path.split("/")[1], active: x.isActive }));`);
  const closeTab = (id) => call('await vscode.window.tabGroups.close(vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom && x.input.uri.path.split("/")[1] === arg)); return true;', id).catch(() => false);
  const clear = () => call('await vscode.commands.executeCommand("notifications.clearAll"); return true;').catch(() => {});
  const single = () => call('await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return true;').catch(() => {});
  const layout = (left) => call('await vscode.commands.executeCommand("vscode.setEditorLayout", { orientation: 0, groups: [{ size: arg }, { size: 1 - arg }] }); return true;', left);
  const share = (px) => page.evaluate((w) => { const e = document.querySelector('#workbench\\.parts\\.editor'); const all = e ? e.getBoundingClientRect().width : 0;
    return all > 0 ? Math.min(0.85, Math.max(0.08, w / all)) : 0.25; }, px);
  /* The leftmost editor group, the chat's, marked for its pictures. */
  const markGroup = () => page.evaluate(() => {
    const groups = [...document.querySelectorAll('#workbench\\.parts\\.editor .editor-group-container')];
    for (const g of groups) g.removeAttribute('data-test-look');
    const left = groups.sort((a, b) => a.getBoundingClientRect().x - b.getBoundingClientRect().x)[0];
    if (left) left.setAttribute('data-test-look', '');
    return !!left;
  });
  const standDir = fs.mkdtempSync(path.join(os.tmpdir(), 'composer-sides-'));
  const codexHome = path.join(standDir, 'codex-home');
  fs.mkdirSync(codexHome);
  const file = path.join(folder, 'composer-sides.txt');
  fs.writeFileSync(file, ['first rule', 'second rule', 'third rule', 'fourth rule', 'fifth rule', 'sixth rule'].join('\n') + '\n');
  const openNew = {
    claude: () => call('return vscode.commands.executeCommand("agentTower.chat.newClaudeConversation");'),
    codex: () => call('return vscode.commands.executeCommand("agentTower.chat.newCodexConversation");'),
    opencode: () => call('return vscode.commands.executeCommand("agentTower.chat.newOpenCodeConversation");'),
  };
  const SHOTS = {
    'claude dark': (o) => shot('composer-sides-01-claude-dark', o),
    'claude light': (o) => shot('composer-sides-02-claude-light', o),
    'claude hc': (o) => shot('composer-sides-03-claude-hc', o),
    'opencode dark': (o) => shot('composer-sides-04-opencode-dark', o),
    'opencode light': (o) => shot('composer-sides-05-opencode-light', o),
    'opencode hc': (o) => shot('composer-sides-06-opencode-hc', o),
    'codex dark': (o) => shot('composer-sides-07-codex-dark', o),
    'codex light': (o) => shot('composer-sides-08-codex-light', o),
    'codex hc': (o) => shot('composer-sides-09-codex-hc', o),
    'claude find': (o) => shot('composer-sides-10-find-claude', o),
    'opencode find': (o) => shot('composer-sides-11-find-opencode', o),
    'codex find': (o) => shot('composer-sides-12-find-codex', o),
  };
  /* The find bar shown (`arg` true) or hidden again as it was, for its picture. */
  const showFind = (f, on) => f.evaluate((v) => { const bar = document.getElementById('claudeFind'); if (!bar) return false;
    if (v) { bar.dataset.testWas = bar.hidden ? '1' : ''; bar.hidden = false; } else if (bar.dataset.testWas !== undefined) { bar.hidden = bar.dataset.testWas === '1'; delete bar.dataset.testWas; }
    return true; }, on).catch(() => false);
  const made = [];
  /* The side bars an earlier step left open closed, so that the editor area has room for the widest chat, and opened
     again at the end. */
  const bars = await page.evaluate(() => Object.fromEntries(['sidebar', 'auxiliarybar'].map((n) => {
    const e = document.getElementById(`workbench.parts.${n}`);
    return [n, !!e && e.getBoundingClientRect().width > 0];
  }))).catch(() => ({}));
  if (bars.sidebar) await call('await vscode.commands.executeCommand("workbench.action.closeSidebar"); return true;').catch(() => {});
  if (bars.auxiliarybar) await call('await vscode.commands.executeCommand("workbench.action.closeAuxiliaryBar"); return true;').catch(() => {});
  try {
    await k.standIn('Stand-in composer sides', '', path.join(root, 'composer-sides-claude.jsonl'));
    await k.setting('agentTower.chat.codex.channels',
      [{ name: 'Stand-in', program: process.execPath, args: [CODEX_STAND_IN], env: { FAKE_CODEX_LOG: path.join(standDir, 'codex.jsonl'), CODEX_HOME: codexHome } }]);
    const trust = await k.trust(folder);
    check(!!trust && trust.trusted, 'composer sides: the workspace folder is trusted for Claude Code, as Claude Code records it', trust);
    await clear();

    for (const agent of ['claude', 'opencode', 'codex']) {
      await single();
      const known = ((await tabs()) || []).map((x) => x.id);
      await openNew[agent]();
      const id = await until(async () => { const x = ((await tabs()) || []).find((y) => y.active && !known.includes(y.id)); return x ? x.id : null; }, 30000);
      if (!check(!!id, `composer sides: New ${NAMES[agent]} Conversation opens an empty page`, await tabs())) continue;
      made.push(id);
      /* Three lines selected in an editor beside the chat, the editor in front. */
      await call(`const doc = await vscode.workspace.openTextDocument(vscode.Uri.file(arg));
        const ed = await vscode.window.showTextDocument(doc, { viewColumn: vscode.ViewColumn.Beside, preserveFocus: false, preview: false });
        ed.selection = new vscode.Selection(2, 0, 4, 10); return true;`, file);
      let f = await until(() => k.pageOf(id), 30000);
      const said = f ? await f.evaluate(() => document.body.dataset.agent || '').catch(() => '') : '';
      if (!check(said === NAMES[agent], `composer sides: its page is a ${NAMES[agent]} conversation's`, said)) { await closeTab(id); continue; }
      /* The chat's group `px` wide: the share of the editor area for it, set again from the width it took. */
      const size = async (px) => {
        /* Read once the layout under the page is done (lib/editor-room.js), the page found again where VS Code built
           it again meanwhile. */
        const live = async () => (f && !f.isDetached() ? f : (f = (await until(() => k.pageOf(id), 30000)) || f));
        await widthTo(t, live, px, { most: 0.85, least: 0.08, start: await share(px), layout });
        await live();
        return f ? await until(() => f.evaluate(() => document.documentElement.clientWidth).catch(() => 0), 5000) || 0 : 0;
      };
      const ownSides = agent !== 'codex';
      for (const which of ['dark', 'light', 'hc']) {
        await theme(which);
        await until(() => f.evaluate((c) => document.body.classList.contains(c), BODY[which]).catch(() => false), 15000);
        const where = `${THEME_NAMES[which]}, a ${NAMES[agent]} page`;
        for (const px of WIDTHS) {
          const vw = await size(px);
          if (!check(Math.abs(vw - px) <= SLACK, `composer sides, ${where}: the chat's page is about ${px} pixels wide`, { vw })) continue;
          /* The row read until it settles, the longest mode shown: the parts that go up to the model's line move once
             the box has its width. */
          await f.evaluate(showMode, true).catch(() => '');
          let v = null;
          await until(async () => { v = await f.evaluate(readSides).catch(() => null); return v && v.row && v.row.sw <= v.vw && v.row.group && v.row.group.right >= 1 - 0.5 ? v : null; }, 4000, 250);
          v = v || await f.evaluate(readSides).catch(() => null);
          if (!check(!!v && !!v.row, `composer sides, ${where}, ${px}px: the message box and its row are read`, v)) continue;
          console.log(`  note  composer sides, ${agent} ${which}, ${v.vw}px (mode "${v.mode}"): page scroll width ${v.row.sw}, tools ${JSON.stringify(v.row.tools)} scroll ${v.row.scroll}, `
            + `send group ${round(v.row.group && v.row.group.right)}px from the box's right edge, send ${round(v.row.send && v.row.send.right)}px; words ${round(v.textStart)}px in, `
            + `${round(v.textEnd)}px from the right (padding ${v.pad}, scroll bar room ${v.gutter}, ${v.gutterRule}); placeholder ${v.hint ? `${round(v.hint.start)}/${round(v.hint.end)}px rgb(${v.hint.color.slice(0, 3)})` : 'not shown'}`);
          check(v.row.sw <= v.vw && !!v.row.group && v.row.group.right >= 1 - 0.5 && !!v.row.send && v.row.send.right >= 1 - 0.5,
            `composer sides, ${where}, ${v.vw}px, the mode "${v.mode}": the row of buttons ends inside the box with the send button whole, and the page does not scroll sideways`,
            { pageScrollWidth: v.row.sw, vw: v.vw, row: v.row, box: v.box });
          const fe = await f.evaluate(readFindEdge).catch(() => null);
          check(!!fe && (agent === 'codex' || near(fe.bar, 16)) && near(fe.bar, fe.log),
            `composer sides, ${where}, ${v.vw}px: the Find in session bar's row starts ${agent === 'codex' ? '' : '16px in, '}where the log's column starts`,
            fe && { bar: round(fe.bar), log: round(fe.log), vw: fe.vw });
          /* The bar's box is 320px at most and at the row's right: the row's start shows where the page is too narrow
             for that, as in a side bar. */
          if (px === FIND_AT && which === 'dark' && await showFind(f, true)) {
            await page.mouse.move(5, 5);
            await clear();
            await markGroup();
            await SHOTS[`${agent} find`]({ on: page, part: '[data-test-look]', features: ['composer sides'],
              expect: `A new ${NAMES[agent]} conversation's chat tab in Dark Modern, about 289 pixels wide, its Find in session bar shown at the top of the conversation: a rounded box with a search icon and the field "Find in session", its left edge 16 pixels in from the page's left edge, the same as where the message box starts at the bottom of the page.` });
            await showFind(f, false);
          }
          if (px !== READ_AT) continue;
          /* One screen pixel in the page's pixels: within it the sides are where they should be in a window zoomed out, as on
             a macOS runner (screen-px.js). */
          const dot = v.dot;
          if (ownSides) {
            check(SP.near(v.textStart, 12, dot) && SP.near(v.textEnd, 12, dot) && SP.near(v.gutter, 8, dot, 0) && v.gutterRule === 'stable' && !!v.marks && SP.near(v.marks.start, 12, dot) && SP.near(v.marks.end, 12, dot),
              `composer sides, ${where}: the words and the @ marks start 12px in from the box's outer edge and end 12px from its right one, the 8px of the words' scroll bar kept`,
              { textStart: round(v.textStart), textEnd: round(v.textEnd), padding: v.pad, gutter: v.gutter, rule: v.gutterRule, marks: v.marks });
            const want = await f.evaluate(inks, QUIET[which]);
            check(!!v.hint && SP.near(v.hint.start, 12, dot) && SP.near(v.hint.end, 12, dot) && same(v.hint.color, want.quiet),
              `composer sides, ${where}: the placeholder${v.hint && v.hint.keys ? ' and the keys for the selection' : ''} 12px in from each side, in the panel's quiet ink`,
              { hint: v.hint && { ...v.hint, start: round(v.hint.start), end: round(v.hint.end) }, want: want.quiet });
          } else {
            /* A Codex page's words and the @ marks over them: as far in from the box's left edge as they end from its
               right one, the marks where the words are, and the room of the words' scroll bar kept whether or not they
               scroll, so that the words do not move when it comes. */
            check(v.textStart > 0 && SP.near(v.textStart, v.textEnd, dot, 1) && v.gutter > 0 && v.gutterRule === 'stable' && !!v.marks
              && SP.near(v.marks.start, v.textStart, dot, 1) && SP.near(v.marks.end, v.textEnd, dot, 1),
              `composer sides, ${where}: the words and the @ marks start as far in from the box's left edge as they end from its right one, the marks level with the words, and the room of the words' scroll bar is kept`,
              { textStart: round(v.textStart), textEnd: round(v.textEnd), padding: v.pad, gutter: v.gutter, rule: v.gutterRule, marks: v.marks });
          }
        }
        /* The picture: the chat 463 pixels wide, the longest mode shown. */
        await size(463);
        await f.evaluate(showMode, true).catch(() => '');
        await sleep(300);
        await page.mouse.move(5, 5);
        await clear();
        await markGroup();
        await SHOTS[`${agent} ${which}`]({ on: page, part: '[data-test-look]', features: ['composer sides'],
          expect: `A new ${NAMES[agent]} conversation's chat tab in ${THEME_NAMES[which]}, about 463 pixels wide, beside composer-sides.txt with three lines selected. At the bottom the message box, empty, ${ownSides ? 'its grey placeholder starting a little in from the box\'s left edge, level with where typed words start, ' : ''}its row of buttons inside the box with the send button whole at the right end of its line; no horizontal scroll bar along the bottom of the page, and nothing of the row past the box's right edge.` });
        await f.evaluate(showMode, false).catch(() => '');
      }
      await closeTab(id);
      await call(`const tabs = vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputText && x.input.uri.toString() === vscode.Uri.file(arg).toString());
        await vscode.window.tabGroups.close(tabs); return true;`, file).catch(() => {});
    }
  } finally {
    for (const id of made) await closeTab(id);
    await single();
    await call('await vscode.workspace.getConfiguration("workbench").update("colorTheme", arg === null ? undefined : arg, vscode.ConfigurationTarget.Global); return true;', themeWas === undefined ? null : themeWas).catch(() => {});
    await k.putBack(claudeWas).catch(() => {});
    await k.setting('agentTower.chat.codex.channels', codexWas).catch(() => {});
    if (bars.sidebar) await call('await vscode.commands.executeCommand("workbench.action.toggleSidebarVisibility"); return true;').catch(() => {});
    if (bars.auxiliarybar) await call('await vscode.commands.executeCommand("workbench.action.toggleAuxiliaryBar"); return true;').catch(() => {});
  }
}

module.exports = { run, readSides, showMode, readFindEdge };
