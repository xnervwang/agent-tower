// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The well of a control on a Claude Code page by where the page is, as the Claude Code panel's new look lays its well on
 * the page's body, measured in the window for test/vscode/chat/run.js on the stand-in claude program with the profile
 * whose model has Ultracode off (helper/stand-in-profiles/claude-look-sizes.js). The page's well (--cc-well) and the
 * model menu's Ultracode switch while off, which is drawn on it, are compared with the theme's colours as the page
 * resolves them, a channel off by one at most:
 *
 *   light, side bar      the editor's background, not the side bar's
 *   dark, side bar       black at 66/255
 *   high contrast light  nothing, the switch not filled
 *   light, tab           black at 8/255
 *
 * The colours of code are weighed against the same well (--cc-code-well) in each. Then a turn
 * (helper/stand-in-turns/claude-side-box-well.js) runs a Bash command, asks to Write a file and replies with a code
 * block, in the side bar's page and in a tab's, and the fills of the command's box and the code block are read as the
 * page paints them over its background: in Dark 2026's side bar the page's well, black at 66/255 over the side bar's
 * background; in Light 2026's the text colour at 5% and the editor's background as before; in a tab the faint fill of
 * a box there, white at .043 or black at .031. The Write card and the change's rows are not in either.
 *
 * Last, the side bar's page with that turn in Light 2026 with both its backgrounds dark and in Dark 2026 with both
 * light (workbench.colorCustomizations), where the page is drawn by the other kind's rules (body[data-ground="both"],
 * as the panel's new look draws it): the box of the Write call's lines, the command's box and the code block on the
 * page's well, black at 66/255 over the side bar's background on the page drawn dark and at 8/255 on the one drawn
 * light; the text of the Write call's lines, of the command's output and of the code block in the page's ink, not the
 * strong ink of its other text; and the rail's buttons at the right edge on the page's raised surface, their marks in
 * its accent, not the theme's white widget with a blue mark. The engine for new conversations, the theme, the colours
 * set on it and the channel setting are put back as they were.
 */
const path = require('path');
const { kit } = require('./t1-menu');

const SIDE = '#workbench\\.parts\\.auxiliarybar';
const EDITOR = '#workbench\\.parts\\.editor';
const VIEW = 'agentTower.chat.sidebarSecondary';
const LIGHT = 'Default Light Modern';

/* In the page: where it is, its theme, its well and the colours it is compared with, as [r, g, b, a]; and the model
   menu's switch that is off, while the menu is open. */
function readWell() {
  const probe = document.createElement('i');
  probe.style.display = 'none';
  document.body.append(probe);
  const rgba = (text) => {
    probe.style.backgroundColor = '';
    probe.style.backgroundColor = String(text || '').trim();
    if (!probe.style.backgroundColor) return null;
    const v = getComputedStyle(probe).backgroundColor;
    const m = /^rgba?\(([^)]+)\)$/.exec(v);
    if (m) { const p = m[1].split(',').map(Number); return [p[0], p[1], p[2], p.length > 3 ? p[3] : 1]; }
    const c = /^color\(srgb ([\d.]+) ([\d.]+) ([\d.]+)(?: \/ ([\d.]+))?\)$/.exec(v);
    return c ? [Number(c[1]) * 255, Number(c[2]) * 255, Number(c[3]) * 255, c[4] === undefined ? 1 : Number(c[4])] : null;
  };
  const s = getComputedStyle(document.body);
  const menu = document.getElementById('modelMenu');
  const open = !!menu && !menu.hidden && menu.getClientRects().length > 0;
  const track = open ? [...menu.querySelectorAll('.model-switch .switch-track:not(.on)')].find((e) => e.getClientRects().length) : null;
  const ts = track && getComputedStyle(track);
  const out = { place: document.documentElement.dataset.place || '', agent: document.body.dataset.agent || '', theme: document.body.dataset.vscodeThemeId || '',
    classes: document.body.className, wellText: s.getPropertyValue('--cc-well').trim(), well: rgba(s.getPropertyValue('--cc-well')),
    codeWell: rgba(s.getPropertyValue('--cc-code-well')), editor: rgba(s.getPropertyValue('--vscode-editor-background')),
    side: rgba(s.getPropertyValue('--vscode-sideBar-background')), open,
    track: ts ? { bg: rgba(ts.backgroundColor), ring: ts.boxShadow, row: (track.closest('.model-switch') || track).textContent.trim() } : null };
  probe.remove();
  return out;
}

/* In the page: the fills of its last command's box, code block, pending Write card and change's rows as it paints them,
   each with what is under it, over the page's background, as [r, g, b]; and the colours they are compared with, worked
   out the same way from the page's own colours. */
function readBoxes() {
  const cv = document.createElement('canvas'); cv.width = cv.height = 1;
  const x = cv.getContext('2d', { willReadFrequently: true });
  const body = getComputedStyle(document.body);
  const over = (fills) => {
    x.clearRect(0, 0, 1, 1);
    x.fillStyle = '#000'; x.fillStyle = body.backgroundColor; x.fillRect(0, 0, 1, 1);
    for (const f of fills) { x.fillStyle = 'rgb(0 0 0 / 0)'; x.fillStyle = f; x.fillRect(0, 0, 1, 1); }
    return [...x.getImageData(0, 0, 1, 1).data].slice(0, 3);
  };
  const painted = (el) => {
    if (!el) return null;
    const fills = [];
    for (let e = el; e && e !== document.body; e = e.parentElement) fills.unshift(getComputedStyle(e).backgroundColor);
    return over(fills);
  };
  const last = (sel) => [...document.querySelectorAll(sel)].filter((e) => e.getClientRects().length).pop() || null;
  const bash = last('#log .tool.cc-shell.open > .tool-body');
  const code = last('#log .md pre');
  const card = last('#log .permission:not(.settled) .perm-diff');
  const rows = last('#log .tool .tool-diff .diff-row');
  const probe = document.createElement('i');
  document.body.append(probe);
  const fill = (expr) => { probe.style.backgroundColor = ''; probe.style.backgroundColor = expr; return getComputedStyle(probe).backgroundColor; };
  const want = { dark: over(['rgb(0 0 0 / 0.2588)']), lightBash: over([fill('color-mix(in srgb, var(--at-fg) 5%, transparent)')]),
    editor: over([fill('var(--vscode-editor-background)')]), tabDark: over(['rgb(255 255 255 / 0.043)']), tabLight: over(['rgb(0 0 0 / 0.031)']) };
  probe.remove();
  const inBox = (el) => !!el && !!el.closest('.tool.cc-shell > .tool-body, .md pre');
  return { place: document.documentElement.dataset.place || '', theme: document.body.dataset.vscodeThemeId || '', ground: document.body.dataset.ground || null,
    page: over([]), bash: painted(bash), code: painted(code), card: painted(card), rows: painted(rows),
    cardInBox: inBox(card), rowsInBox: inBox(rows), want };
}

/* In the page with both backgrounds on the other side: the fills of the box of the last Write call's lines, the last
   command's box and the last code block, each with what is under it, over the page's background, as [r, g, b]; the
   colours of their text; the rail's first button; and the colours they are compared with, worked out from the page's
   own colours. */
function readBoth() {
  const cv = document.createElement('canvas'); cv.width = cv.height = 1;
  const x = cv.getContext('2d', { willReadFrequently: true });
  const body = getComputedStyle(document.body);
  const over = (fills) => {
    x.clearRect(0, 0, 1, 1);
    x.fillStyle = '#000'; x.fillStyle = body.backgroundColor; x.fillRect(0, 0, 1, 1);
    for (const f of fills) { x.fillStyle = 'rgb(0 0 0 / 0)'; x.fillStyle = f; x.fillRect(0, 0, 1, 1); }
    return [...x.getImageData(0, 0, 1, 1).data].slice(0, 3);
  };
  const painted = (el) => {
    if (!el) return null;
    const fills = [];
    for (let e = el; e && e !== document.body; e = e.parentElement) fills.unshift(getComputedStyle(e).backgroundColor);
    return over(fills);
  };
  const last = (sel) => [...document.querySelectorAll(sel)].filter((e) => e.getClientRects().length).pop() || null;
  const probe = document.createElement('i');
  document.body.append(probe);
  const ink = (v) => { probe.style.color = ''; probe.style.color = v; return getComputedStyle(probe).color; };
  const fill = (v) => { probe.style.backgroundColor = ''; probe.style.backgroundColor = v; return getComputedStyle(probe).backgroundColor; };
  const text = (el) => (el ? getComputedStyle(el).color : null);
  const lines = last('#log .tool .tool-diff .diff-row.d-add .diff-text');
  const write = lines ? lines.closest('.tool-body') : null;
  const bash = last('#log .tool.cc-shell.open > .tool-body');
  const out = bash ? bash.querySelector('.tool-out pre') || bash : null;
  const code = last('#log .md pre');
  const btn = document.getElementById('railTop');
  const b = btn ? getComputedStyle(btn) : null;
  const dark = document.body.classList.contains('vscode-dark');
  const res = { place: document.documentElement.dataset.place || '', theme: document.body.dataset.vscodeThemeId || '', ground: document.body.dataset.ground || null,
    dark, page: over([]), write: painted(write), bash: painted(bash), code: painted(code),
    ink: { lines: text(lines), out: text(out), code: text(code && code.querySelector('code')), page: getComputedStyle(document.body).color },
    rail: b ? { fill: b.backgroundColor, mark: b.color, edge: b.borderTopColor, shown: !!btn.getClientRects().length } : null,
    want: { well: over([dark ? 'rgb(0 0 0 / 0.2588)' : 'rgb(0 0 0 / 0.0314)']), ink: ink('var(--at-fg)'), strong: ink('var(--at-ink-strong)'),
      raised: fill('var(--at-raised)'), accent: ink('var(--at-accent)'), widget: fill('var(--vscode-editorWidget-background)') } };
  probe.remove();
  return res;
}

/* Whether colours `a` and `b` ([r, g, b, a]) are the same, a channel off by one at most; any two with nothing showing. */
const same = (a, b) => !!a && !!b && ((a[3] === 0 && b[3] === 0) || (a.slice(0, 3).every((v, i) => Math.abs(v - b[i]) <= 1) && Math.abs(a[3] - b[3]) <= 0.01));
const CLEAR = [0, 0, 0, 0];

/* t: { page, call, ext, check, shot, until, folder, root } */
async function run(t) {
  const { page, call, ext, check, shot, until, folder, root } = t;
  const k = kit(t);
  const was = await k.channels();
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const engineWas = await call('return vscode.workspace.getConfiguration("agentTower.chat").inspect("engine").globalValue;');
  const theme = (id) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', id);
  const customWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorCustomizations").globalValue;');
  const custom = (v) => call('await vscode.workspace.getConfiguration().update("workbench.colorCustomizations", arg === null ? undefined : arg, vscode.ConfigurationTarget.Global); return true;', v);
  const engine = (v) => call('await vscode.workspace.getConfiguration("agentTower.chat").update("engine", arg, vscode.ConfigurationTarget.Global); return true;', v);
  const log = path.join(root, 'claude-side-well.jsonl');
  let tab = '';
  /* The frame of conversation `id`'s page with the message box whose webview lies over the side bar. */
  const inSide = (id, ms) => until(async () => {
    const area = await page.locator(SIDE).first().boundingBox().catch(() => null);
    if (!area) return null;
    for (const fr of page.frames()) {
      try {
        if (!(await fr.$('#input')) || (await fr.evaluate(() => document.body.dataset.conversation || '')) !== id) continue;
        let top = fr;
        while (top.parentFrame() && top.parentFrame().parentFrame()) top = top.parentFrame();
        const el = top.parentFrame() ? await top.frameElement() : null;
        const b = el && (await el.isVisible()) ? await el.boundingBox() : null;
        if (b && b.x + b.width / 2 >= area.x && b.x + b.width / 2 <= area.x + area.width) return fr;
      } catch (_) { /* detached */ }
    }
    return null;
  }, ms);
  /* Page `f` in theme `id`, its body's kind `kind`: waits for the page to take the theme, which it names with or without
     the word Default. */
  const inTheme = async (f, id, kind) => {
    await theme(id);
    return until(() => f.evaluate(([i, c]) => ([i, i.replace(/^Default /, '')].includes(document.body.dataset.vscodeThemeId) && document.body.classList.contains(c)) || null, [id, kind]), 15000, 200);
  };
  /* The model menu of page `f` open, read once its switch that is off is drawn. */
  const menuOf = async (f) => {
    const x = await f.evaluate(readWell);
    if (!x.open) { await page.mouse.move(5, 5); await f.click('#model'); }
    return until(async () => { const y = await f.evaluate(readWell); return y.open && y.track ? y : null; }, 15000, 300);
  };
  const shut = async (f) => {
    await page.keyboard.press('Escape');
    return until(async () => !(await f.evaluate(readWell)).open || null, 10000, 200);
  };
  try {
    await k.standIn('Stand-in well', 'claude-look-sizes', log);
    const trust = await k.trust(folder);
    check(!!trust && trust.trusted, 'the workspace folder is trusted for Claude Code, as Claude Code records it', trust);
    await call('await vscode.commands.executeCommand("workbench.action.closeAllEditors"); return vscode.commands.executeCommand("agentTower.chat.closeSidebarConversation");').catch(() => {});
    await engine('claude');
    await call(`await vscode.commands.executeCommand("${VIEW}.focus"); return true;`).catch(() => {});
    const before = ((await ext('return api.test.sidebar();')) || {}).current || '';
    await call('return vscode.commands.executeCommand("agentTower.chat.newConversationInSidebar");');
    const side = await until(async () => { const s = (await ext('return api.test.sidebar();')) || {}; return s.current && s.current !== before ? s.current : null; }, 30000);
    const f = side ? await inSide(side, 30000) : null;
    if (!check(!!f && (await f.evaluate(() => document.body.dataset.agent)) === 'Claude Code',
      'with Claude Code for new conversations, New Conversation in Side Bar shows a new Claude Code conversation in the secondary side bar', await ext('return api.test.sidebar();'))) return;
    const named = await until(async () => /Medium/.test(await f.evaluate(() => (document.querySelector('#model') || {}).textContent || '')) || null, 30000, 300);
    check(!!named, 'the stand-in program runs for it: the model button names the effort it applies, Medium', await f.evaluate(() => (document.querySelector('#model') || {}).textContent));

    // SW1. The side bar in a light, a dark and a high contrast light theme.
    const themes = [['light', LIGHT, 'vscode-light'], ['dark', 'Default Dark Modern', 'vscode-dark'], ['hc-light', 'Default High Contrast Light', 'vscode-high-contrast-light']];
    for (const [name, id, kind] of themes) {
      const took = await inTheme(f, id, kind);
      if (!check(!!took, `(${name}) the side bar's page takes ${id}`, await f.evaluate(readWell))) continue;
      const x = await menuOf(f);
      if (!check(!!x, `(${name}) the model button opens the menu with Ultracode's switch off`, await f.evaluate(readWell))) continue;
      check(x.place === 'sidebar', `(${name}) the page says it is in the side bar`, x.place);
      const want = name === 'light' ? x.editor : name === 'dark' ? [0, 0, 0, 66 / 255] : CLEAR;
      const says = name === 'light' ? "the editor's background, not the side bar's" : name === 'dark' ? 'black at 66/255' : 'nothing';
      check(same(x.well, want) && (name !== 'light' || (x.editor[3] === 1 && !same(x.editor, x.side))),
        `(${name}) the page's well is ${says}, as the panel's well on its body there`, { well: x.wellText, got: x.well, want, side: x.side });
      check(same(x.track.bg, want), `(${name}) the Ultracode switch, off, is drawn on that well`, { track: x.track, want });
      check(same(x.codeWell, x.well), `(${name}) and the colours of code are weighed against the same well`, { codeWell: x.codeWell, well: x.well });
      if (name === 'light') {
        await shot('claude-side-well-01-light', { features: ['claude-side-well'], part: SIDE,
          expect: 'The secondary side bar in Default Light Modern with a Claude Code page, its model menu open over the message box. At the foot of the menu "Ultracode" and at the right end of its row a switch that is off: a rounded track with its round knob at the left, the track pure white, the white of the editor, inside a thin grey ring. There is no grey tint inside the track, and it is lighter than the side bar\'s own light grey ground around the menu.' });
      } else if (name === 'dark') {
        await shot('claude-side-well-02-dark', { features: ['claude-side-well'], part: SIDE,
          expect: 'The same side bar and model menu in Default Dark Modern. Ultracode\'s switch is off: its rounded track a little darker than the menu behind it, inside a thin grey ring, its knob at the left. The track is not lighter than the menu and not white.' });
      }
      check(!!await shut(f), `(${name}) Esc closes the menu`, await f.evaluate(readWell));
    }

    // SW2. A tab in the light theme: the faint dark tint.
    await inTheme(f, LIGHT, 'vscode-light');
    const c = await k.open();
    tab = c.id;
    const g = c.f;
    if (!check(!!g && (await g.evaluate(() => document.body.dataset.agent)) === 'Claude Code', 'New Claude Code Conversation opens a Claude Code page in a tab', c.id)) return;
    await until(async () => /Medium/.test(await g.evaluate(() => (document.querySelector('#model') || {}).textContent || '')) || null, 30000, 300);
    const y = await menuOf(g);
    if (check(!!y, '(tab) the model button opens the menu with Ultracode\'s switch off', y || await g.evaluate(readWell))) {
      const want = [0, 0, 0, 8 / 255];
      check(y.place === 'tab' && same(y.well, want), "(tab) in a tab the page's well is black at 8/255 over the editor's background, as the panel's in an editor", { place: y.place, well: y.wellText, got: y.well });
      check(same(y.track.bg, want) && same(y.codeWell, y.well), '(tab) the Ultracode switch, off, is drawn on it, and the colours of code are weighed against it', { track: y.track, codeWell: y.codeWell });
      await shot('claude-side-well-03-light-tab', { features: ['claude-side-well'], part: EDITOR,
        expect: 'A Claude Code page in a tab in Default Light Modern, its model menu open. Ultracode\'s switch is off: its rounded track a very faint grey, just darker than the white menu, inside a thin grey ring, its knob at the left.' });
      await shut(g);
    }

    // SW3. A command's box and a code block in Dark 2026's side bar are the page's well; in Light 2026's and in a tab they
    // keep what they had, and the Write card and the change's rows are not in them.
    const near = (a, b) => !!a && !!b && a.every((v, i) => Math.abs(v - b[i]) <= 1);
    const turnIn = async (p, where) => {
      const went = await k.send(p, log, '[turn:claude-side-box-well] go');
      check(went, `(${where}) the message goes to the stand-in program`, went);
      const card = await until(async () => { const r = await p.evaluate(readBoxes); return r.card ? r : null; }, 30000, 300);
      if (check(!!card, `(${where}) the Write call asks first: its card shows the file's lines`, await p.evaluate(readBoxes))) {
        await p.click('#log .permission:not(.settled) button[data-decision="allowOnce"]').catch(() => {});
      }
      const done = await until(async () => { const r = await p.evaluate(readBoxes); return r.bash && r.code && r.rows ? r : null; }, 30000, 300);
      check(!!done, `(${where}) the turn ends with the command's box open, the change's rows and a code block in the reply`, await p.evaluate(readBoxes));
      return card;
    };
    const boxes = async (p, id, kind) => { await inTheme(p, id, kind); await page.mouse.move(5, 5); return until(async () => { const r = await p.evaluate(readBoxes); return r.bash && r.code ? r : null; }, 15000, 300); };
    await theme('Dark 2026');
    await inTheme(f, 'Dark 2026', 'vscode-dark');
    const pending = await turnIn(f, 'side bar');
    if (pending) {
      check(!pending.cardInBox, '(Dark 2026, side bar) the Write card is not a command\'s box or a code block', pending);
      console.log(`  note  claude side well: the Write card in Dark 2026's side bar ${JSON.stringify({ card: pending.card, page: pending.page })}`);
    }
    const d = await boxes(f, 'Dark 2026', 'vscode-dark');
    if (check(!!d && d.place === 'sidebar' && !d.ground, '(Dark 2026, side bar) the page is in the side bar with no ground', d)) {
      check(near(d.bash, d.want.dark), "(Dark 2026, side bar) the command's box is the page's well, black at 66/255 over the side bar's background", { got: d.bash, want: d.want.dark, page: d.page });
      check(near(d.code, d.want.dark), "(Dark 2026, side bar) the code block is the page's well too", { got: d.code, want: d.want.dark, page: d.page });
      check(!d.rowsInBox, "(Dark 2026, side bar) the change's rows are not in either", d);
      console.log(`  note  claude side well: Dark 2026's side bar ${JSON.stringify({ page: d.page, bash: d.bash, code: d.code, rows: d.rows })}`);
      await shot('claude-side-well-04-dark-boxes', { features: ['claude-side-well'], part: SIDE,
        expect: 'The secondary side bar in Dark 2026 with a Claude Code page after one turn: a Bash row open on "$ ls" and "README.md", a Write row for note.js with its added lines, and the reply "The note is written. It reads:" over a code block "const LIMIT = 10;". The Bash box and the code block are a little darker than the side bar\'s dark grey around them, not lighter.' });
    }
    const l = await boxes(f, 'Light 2026', 'vscode-light');
    if (check(!!l && l.place === 'sidebar' && !l.ground, '(Light 2026, side bar) the page is in the side bar with no ground', l)) {
      check(near(l.bash, l.want.lightBash), "(Light 2026, side bar) the command's box keeps the text colour at 5% over the side bar's background", { got: l.bash, want: l.want.lightBash });
      check(near(l.code, l.want.editor), "(Light 2026, side bar) the code block keeps the editor's background", { got: l.code, want: l.want.editor });
      console.log(`  note  claude side well: Light 2026's side bar ${JSON.stringify({ page: l.page, bash: l.bash, code: l.code, rows: l.rows })}`);
    }
    if (g) {
      await inTheme(g, 'Dark 2026', 'vscode-dark');
      await turnIn(g, 'tab');
      for (const [id, kind, key] of [['Dark 2026', 'vscode-dark', 'tabDark'], ['Light 2026', 'vscode-light', 'tabLight']]) {
        const r = await boxes(g, id, kind);
        if (!check(!!r && r.place === 'tab', `(${id}, tab) the page is in a tab`, r)) continue;
        check(near(r.bash, r.want[key]) && near(r.code, r.want[key]), `(${id}, tab) the command's box and the code block keep the faint fill of a box in a tab`, { bash: r.bash, code: r.code, want: r.want[key] });
        console.log(`  note  claude side well: ${id} in a tab ${JSON.stringify({ page: r.page, bash: r.bash, code: r.code, rows: r.rows })}`);
      }
    }

    // SW4. The side bar's page with both backgrounds on the other side of the theme's kind.
    const BOTH = [['Light 2026', { 'editor.background': '#1e1e1e', 'sideBar.background': '#252526' }, 'dark'],
      ['Dark 2026', { 'editor.background': '#f5f5f5', 'sideBar.background': '#ffffff' }, 'light']];
    for (const [id, colors, drawn] of BOTH) {
      await custom(colors);
      await theme(id);
      await page.mouse.move(5, 5);
      const r = await until(async () => { const y = await f.evaluate(readBoth); return y.ground === 'both' && y.dark === (drawn === 'dark') && y.write && y.bash && y.code ? y : null; }, 20000, 300);
      const at = `(${id} with both ${drawn === 'dark' ? 'dark' : 'light'}, side bar)`;
      if (!check(!!r && r.place === 'sidebar', `${at} the page is in the side bar with the ground 'both', drawn ${drawn}`, r || await f.evaluate(readBoth))) continue;
      const well = drawn === 'dark' ? 'black at 66/255' : 'black at 8/255';
      check(near(r.write, r.want.well), `${at} the box of the Write call's lines is the page's well, ${well} over the side bar's background`, { got: r.write, want: r.want.well, page: r.page });
      check(near(r.bash, r.want.well), `${at} the command's box is that well too`, { got: r.bash, want: r.want.well });
      check(near(r.code, r.want.well), `${at} and the code block`, { got: r.code, want: r.want.well });
      check(r.ink.lines === r.want.ink && r.ink.out === r.want.ink && r.ink.code === r.want.ink && r.want.ink !== r.want.strong && r.ink.page === r.want.strong,
        `${at} the text of the Write call's lines, the command's output and the code block is in the page's ink, not the strong ink of its other text`, { ink: r.ink, want: r.want });
      check(!!r.rail && r.rail.fill === r.want.raised && r.rail.mark === r.want.accent && r.rail.fill !== r.want.widget,
        `${at} the rail's buttons are on the page's raised surface, their marks in its accent, not on the theme's widget colour`, { rail: r.rail, want: r.want });
      console.log(`  note  claude side well: ${at} ${JSON.stringify({ page: r.page, write: r.write, bash: r.bash, code: r.code, ink: r.ink, rail: r.rail })}`);
      if (drawn === 'dark') {
        await shot('claude-side-well-05-light-both-dark', { features: ['claude-side-well'], part: SIDE,
          expect: 'The secondary side bar in Light 2026 with dark editor and side bar backgrounds: the Claude Code page is dark. The Write row\'s lines, the Bash box and the code block "const LIMIT = 10;" are each a little darker than the page, with light grey text that is easy to read. Not: a near white code block with pale text. Any buttons in a strip at the right edge are dark grey with light blue marks, not white with blue marks.' });
      } else {
        await shot('claude-side-well-06-dark-both-light', { features: ['claude-side-well'], part: SIDE,
          expect: 'The secondary side bar in Dark 2026 with light editor and side bar backgrounds: the Claude Code page is white. The Write row\'s lines, the Bash box and the code block are each a very faint grey, just darker than the page, with dark grey text. Any buttons in a strip at the right edge are white or a very light grey with blue marks, not dark.' });
      }
    }
  } finally {
    await page.keyboard.press('Escape').catch(() => {});
    if (tab) await k.close(tab);
    await call('return vscode.commands.executeCommand("agentTower.chat.closeSidebarConversation");').catch(() => {});
    await engine(engineWas).catch(() => {});
    await k.putBack(was).catch(() => {});
    await custom(customWas === undefined ? null : customWas).catch(() => {});
    await theme(themeWas || 'Default Dark Modern').catch(() => {});
  }
}

module.exports = { run, readWell, readBoth };
