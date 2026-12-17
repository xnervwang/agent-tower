// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The ground of a page whose theme has its editor or side bar background on the other side of the theme's kind, as
 * the Claude Code panel's new look draws its page then (chat/media/page-ground.js, chat.css, claude-look.css,
 * claude-card-diff.css), for test/vscode/chat/run.js on the stand-ins: a Claude Code conversation on
 * helper/claude-stand-in.js, an OpenCode one on the fake backend and a Codex one on test/fake-codex-app-server.js, each
 * in a tab in turn, with an OpenCode conversation's page in the side bar beside it. In Dark 2026, Light 2026 and the two high contrast
 * themes as they are, and with backgrounds set on them in workbench.colorCustomizations:
 *
 *   a dark theme with a light side bar, a light one with a dark side bar   'editor': the page on the editor's background
 *                  wherever it is, a change's green and red the panel's success and error marks
 *   a dark theme with a light editor                                          'side-bar': the page on the side bar's
 *                  background, which stands in for the editor's, its text and the text of code in the page's ink
 *   a dark theme with both light, a light one with both dark                  'both': the page keeps its background and
 *                  is drawn by the other kind's rules, its text in the strong ink, the success and error marks
 *   a high contrast theme with a light side bar                               none
 *
 * The page's ink is the theme's text colour at a lightness of at least .79 in a dark theme and at most .5 in a light
 * one, and on a light page the well is the faint one, as the panel's are there. Every colour is read as the 8-bit sRGB
 * a canvas paints it in and compared with the one the panel's own formulas give from the theme's colours, worked out in
 * the page (readGround's `want`), a channel off by two at most. With no ground every value the page sets on its body is
 * the theme's own and the page is on the background of where it is; a Codex page has no ground in any of them.
 * The secondary side bar is left shown or closed as the step found it (lib/editor-room.js).
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { kit } = require('./t1-menu');
const { sideLeftAsFound } = require('./editor-room');

const REPO = path.join(__dirname, '..', '..', '..', '..');
const CODEX_STAND_IN = path.join(REPO, 'test', 'fake-codex-app-server.js');
const VIEW = 'agentTower.chat.chat';
const SIDE_PART = '#workbench\\.parts\\.auxiliarybar';
const NAMES = { claude: 'Claude Code', opencode: 'OpenCode', codex: 'Codex' };
/* Each theme as [what, the theme, the colours set on it, the ground the panel gives its page]. */
const THEMES = [
  ['Dark 2026', 'Dark 2026', null, null],
  ['Light 2026', 'Light 2026', null, null],
  ['Dark High Contrast', 'Default High Contrast', null, null],
  ['Light High Contrast', 'Default High Contrast Light', null, null],
  ['Dark 2026 with a light side bar', 'Dark 2026', { 'sideBar.background': '#f3f3f3' }, 'editor'],
  ['Light 2026 with a dark side bar', 'Light 2026', { 'sideBar.background': '#252526' }, 'editor'],
  ['Dark 2026 with a light editor', 'Dark 2026', { 'editor.background': '#ffffff' }, 'side-bar'],
  ['Dark 2026 with both light', 'Dark 2026', { 'editor.background': '#f5f5f5', 'sideBar.background': '#ffffff' }, 'both'],
  ['Light 2026 with both dark', 'Light 2026', { 'editor.background': '#1e1e1e', 'sideBar.background': '#252526' }, 'both'],
  ['Dark High Contrast with a light side bar', 'Default High Contrast', { 'sideBar.background': '#ffffff' }, null],
];
const KIND_CLASSES = ['vscode-dark', 'vscode-light', 'vscode-high-contrast', 'vscode-high-contrast-light'];

/* What the page shows of its ground: its theme, the root's colours, the body's background and text, the values the
   page sets on its body, and in `want` the colours the panel's formulas give from the theme's colours by the body's
   class: its ink, its strong ink, its success mark and its error mark. */
function readGround() {
  const cv = document.createElement('canvas'); cv.width = cv.height = 1;
  const x = cv.getContext('2d', { willReadFrequently: true });
  const paint = (c) => { x.clearRect(0, 0, 1, 1); x.fillStyle = '#000'; x.fillStyle = c; x.fillRect(0, 0, 1, 1); return [...x.getImageData(0, 0, 1, 1).data]; };
  const b = document.body, root = document.documentElement;
  const lit = (n) => root.style.getPropertyValue(n).trim();
  const span = document.createElement('span');
  b.append(span);
  const color = (expr) => { span.style.color = ''; span.style.color = expr; return paint(getComputedStyle(span).color); };
  const fill = (expr) => { span.style.backgroundColor = ''; span.style.backgroundColor = expr; return paint(getComputedStyle(span).backgroundColor); };
  const dark = b.classList.contains('vscode-dark'), light = b.classList.contains('vscode-light');
  const fg = lit('--vscode-foreground');
  const primary = dark ? `oklab(from ${fg} max(l, .79) a b)` : light ? `oklab(from ${fg} min(l, .5) a b)` : fg;
  const strong = dark ? `oklab(from ${primary} max(l, min(l + .13, .95)) a b)` : light ? `oklab(from ${primary} min(l, max(l - .08, .17)) a b)` : primary;
  const err = lit('--vscode-errorForeground');
  const errFg = dark ? `oklch(from ${err} l max(c, .17) max(h - max(0, h - 20) * clamp(round(up, .07 - c, 1), 61 - h, 1), 17 * round(up, .07 - c, 1)) / 1)`
    : `oklch(from ${err} max(l, .5 * round(up, .07 - c, 1)) max(c, .17 * round(up, .07 - c, 1)) calc(h + (25 - h) * round(up, .07 - c, 1)))`;
  const errMark = dark ? `oklch(from ${errFg} clamp(.65, l, .68) max(c, .19) h / 1)` : light ? `oklab(from ${errFg} min(l, .55) a b / 1)` : `oklch(from ${errFg} clamp(.7, l, .78) max(c, .14) h / 1)`;
  const icon = lit('--vscode-icon-foreground') || fg;
  const out = {
    agent: b.dataset.agent || '', place: root.dataset.place || '', theme: b.dataset.vscodeThemeId || '', kind: b.dataset.vscodeThemeKind || '',
    ground: b.dataset.ground || null, classes: [...b.classList].filter((c) => /^vscode-(dark|light|high-contrast|high-contrast-light)$/.test(c)).sort(),
    root: { editor: paint(lit('--vscode-editor-background')), side: paint(lit('--vscode-sideBar-background')), fg: paint(fg), editorFg: paint(lit('--vscode-editor-foreground')), icon: paint(icon) },
    page: paint(getComputedStyle(b).backgroundColor), text: paint(getComputedStyle(b).color),
    body: { fg: color('var(--vscode-foreground)'), editorBg: fill('var(--vscode-editor-background)'), editorFg: color('var(--vscode-editor-foreground)'),
      icon: color('var(--vscode-icon-foreground, var(--vscode-foreground))'), atFg: color('var(--at-fg)'), atBg: fill('var(--at-bg)'), atWell: fill('var(--at-well)'),
      codeWell: fill('var(--cc-code-well, transparent)'), diffAdd: color('var(--cc-diff-add, transparent)'), diffDel: color('var(--cc-diff-del, transparent)'),
      primary: color('var(--cc-primary, transparent)') },
    want: { primary: color(primary), strong: color(strong), success: color(dark ? '#5fb983' : '#2b9459'), error: color(errMark) },
  };
  span.remove();
  return out;
}

const near = (a, b) => !!a && !!b && a.length === b.length && a.every((c, i) => Math.abs(c - b[i]) <= 2);
const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));

/* How page `r` differs from what the panel draws with ground `ground` (null for none), as lines; none when it does not. */
function groundOff(r, ground) {
  if (!r) return ['not read'];
  const off = [];
  const is = (what, got, want) => { if (!near(got, want)) off.push(`${what} rgba(${got}), the panel's rgba(${want})`); };
  const codex = r.agent === 'Codex';
  const mine = codex ? null : ground;
  if (r.ground !== mine) off.push(`the ground ${r.ground}, the panel's ${mine}`);
  const own = r.kind === 'vscode-high-contrast-light' ? ['vscode-high-contrast', 'vscode-high-contrast-light'] : [r.kind];
  const classes = mine === 'both' ? [r.kind === 'vscode-dark' ? 'vscode-light' : 'vscode-dark'] : own;
  if (JSON.stringify(r.classes) !== JSON.stringify(classes.sort())) off.push(`the classes ${r.classes.join(' ')}, the panel's ${classes.join(' ')}`);
  if (codex) {
    is("the body's text colour", r.body.fg, r.root.fg);
    is("the body's editor background", r.body.editorBg, r.root.editor);
    return off;
  }
  const where = r.place === 'tab' ? r.root.editor : r.root.side;
  is('the page', r.page, mine === 'editor' ? r.root.editor : mine === 'side-bar' ? r.root.side : where);
  is('its text', r.text, !mine ? r.root.fg : mine === 'both' ? r.want.strong : r.want.primary);
  is("the body's text colour", r.body.fg, mine ? r.want.primary : r.root.fg);
  is("the body's editor background", r.body.editorBg, mine === 'side-bar' ? r.root.side : r.root.editor);
  is("the body's text of code", r.body.editorFg, mine === 'side-bar' ? r.want.primary : mine === 'both' ? r.want.strong : r.root.editorFg);
  is("the body's icons", r.body.icon, mine ? r.want.primary : r.root.icon);
  if (mine === 'editor' || mine === 'both') {
    is("a change's green", r.body.diffAdd, r.want.success);
    is("a change's red", r.body.diffDel, r.want.error);
  }
  const lightNow = r.classes.includes('vscode-light');
  if (mine && lightNow) {
    is("the page's well", r.body.atWell, [0, 0, 0, 8]);
    if (r.place !== 'tab') is('the well code is weighed against', r.body.codeWell, [0, 0, 0, 8]);
  }
  return off;
}

/* t: { page, call, ext, check, shot, until, sleep, folder, root } */
async function run(t) {
  const { page, call, ext, check, shot, until, sleep, folder, root } = t;
  const k = kit(t);
  const claudeWas = await k.channels();
  const codexWas = await call('return vscode.workspace.getConfiguration().inspect("agentTower.chat.codex.channels").globalValue;');
  const engineWas = await call('return vscode.workspace.getConfiguration().inspect("agentTower.chat.engine").globalValue;');
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const customWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorCustomizations").globalValue;');
  const set = (key, value) => call('const [k, v] = arg; const i = k.lastIndexOf("."); await vscode.workspace.getConfiguration(k.slice(0, i)).update(k.slice(i + 1), v === null ? undefined : v, vscode.ConfigurationTarget.Global); return true;', [key, value === undefined ? null : value]);
  const tabs = () => call(`return vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom && x.input.viewType === "${VIEW}")
    .map((x) => ({ id: x.input.uri.path.split("/")[1], active: x.isActive }));`);
  const closeTab = (id) => call('await vscode.window.tabGroups.close(vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom && x.input.uri.path.split("/")[1] === arg)); return true;', id).catch(() => false);
  const clear = () => call('await vscode.commands.executeCommand("notifications.clearAll"); return true;').catch(() => {});
  const openNew = {
    claude: () => call('return vscode.commands.executeCommand("agentTower.chat.newClaudeConversation");'),
    opencode: () => call('return vscode.commands.executeCommand("agentTower.chat.newOpenCodeConversation");'),
    codex: () => call('return vscode.commands.executeCommand("agentTower.chat.newCodexConversation");'),
  };
  /* The side bar's page: the frame with a message box whose webview lies over the secondary side bar. */
  const sidePage = () => until(async () => {
    const area = await page.locator(SIDE_PART).first().boundingBox().catch(() => null);
    if (!area) return null;
    for (const fr of page.frames()) {
      try {
        if (!(await fr.$('#input'))) continue;
        let top = fr;
        while (top.parentFrame() && top.parentFrame().parentFrame()) top = top.parentFrame();
        const el = top.parentFrame() ? await top.frameElement() : null;
        const b = el && (await el.isVisible()) ? await el.boundingBox() : null;
        if (b && b.x + b.width / 2 >= area.x && b.x + b.width / 2 <= area.x + area.width
          && b.y + b.height / 2 >= area.y && b.y + b.height / 2 <= area.y + area.height) return fr;
      } catch (_) { /* detached */ }
    }
    return null;
  }, 30000);
  /* Page `f` once it is in theme `theme` with the colours `custom` set on it, read twice alike. */
  const settled = async (f, theme, custom) => {
    let last = null;
    const got = await until(async () => {
      const r = await f.evaluate(readGround).catch(() => null);
      const ok = r && r.theme === theme && (!custom || ((!custom['editor.background'] || near(r.root.editor, [...hex(custom['editor.background']), 255]))
        && (!custom['sideBar.background'] || near(r.root.side, [...hex(custom['sideBar.background']), 255]))));
      const same = ok && last && JSON.stringify(last) === JSON.stringify(r);
      last = ok ? r : null;
      return same ? r : null;
    }, 15000, 400);
    return got || last || await f.evaluate(readGround).catch(() => null);
  };
  /* The pictures, in the Claude Code page's round. */
  const SHOTS = {
    'Dark 2026': (o) => shot('page-ground-01-dark', o),
    'Dark 2026 with a light side bar': (o) => shot('page-ground-02-dark-light-side', o),
    'Dark 2026 with a light editor': (o) => shot('page-ground-03-dark-light-editor', o),
    'Dark 2026 with both light': (o) => shot('page-ground-04-dark-both-light', o),
    'Light 2026 with both dark': (o) => shot('page-ground-05-light-both-dark', o),
  };
  const EXPECT = {
    'Dark 2026': 'The window in Dark 2026: a Claude Code chat tab in the editor, dark, and the OpenCode page in the secondary side bar at the right, a slightly lighter dark grey; the text on both a light grey. The reference for the pictures after it.',
    'Dark 2026 with a light side bar': 'Dark 2026 with a light grey side bar: the Explorer at the left is light grey, but the OpenCode page in the secondary side bar at the right is dark, the same dark as the Claude Code tab in the editor, its text a light grey that is easy to read. Not: a light grey page at the right with pale grey text on it.',
    'Dark 2026 with a light editor': 'Dark 2026 with a white editor background: the Claude Code chat tab in the editor is dark, the dark grey of the side bars, not white, its text a light grey that is easy to read; the OpenCode page at the right is the same dark grey. Not: a white chat tab with pale grey text on it.',
    'Dark 2026 with both light': 'Dark 2026 with a very light grey editor and a white side bar: the Claude Code chat tab is very light grey and the OpenCode page at the right white, both drawn as a light theme draws them, their text a dark grey that is easy to read, the message box a light raised box. Not: pale grey text on a white page, or a dark message box on a light page.',
    'Light 2026 with both dark': 'Light 2026 with a dark editor and a dark side bar: the Claude Code chat tab and the OpenCode page at the right are dark, drawn as a dark theme draws them, their text a light grey that is easy to read. Not: dark text on a dark page.',
  };
  const standDir = fs.mkdtempSync(path.join(os.tmpdir(), 'page-ground-'));
  const codexHome = path.join(standDir, 'codex-home');
  fs.mkdirSync(codexHome);
  const made = [];
  const readings = [];
  try {
    await k.standIn('Stand-in ground', '', path.join(root, 'page-ground-claude.jsonl'));
    await k.setting('agentTower.chat.codex.channels',
      [{ name: 'Stand-in', program: process.execPath, args: [CODEX_STAND_IN], env: { FAKE_CODEX_LOG: path.join(standDir, 'codex.jsonl'), CODEX_HOME: codexHome } }]);
    const trust = await k.trust(folder);
    check(!!trust && trust.trusted, 'page ground: the workspace folder is trusted for Claude Code, as Claude Code records it', trust);
    await set('agentTower.chat.engine', 'opencode');
    const where = await ext('return api.test.sidebar();');
    if (!check(!!where && !!where.viewId, 'page ground: the chat view is in a side bar', where)) return;
    /* An OpenCode conversation in the side bar, once Agent Tower is done with the chat tabs it opens again at the start. */
    await ext('return api.test.startTabs ? api.test.startTabs() : true;', undefined, 60000).catch(() => null);
    await call('await vscode.commands.executeCommand("workbench.action.closeAllEditors"); await vscode.commands.executeCommand("notifications.clearAll"); return vscode.commands.executeCommand("agentTower.chat.newConversationInSidebar");').catch(() => {});
    const current = await until(async () => ((await ext('return api.test.sidebar();')) || {}).current || null, 20000);
    const side = current ? await sidePage() : null;
    if (!check(!!side, "page ground: the side bar shows the chat page of a conversation started there", await ext('return api.test.sidebar();'))) return;
    const sideAgent = await side.evaluate(() => document.body.dataset.agent || '').catch(() => '');
    check(sideAgent === 'OpenCode', "page ground: the side bar's page is an OpenCode conversation's", sideAgent);
    await clear();

    for (const agent of ['claude', 'opencode', 'codex']) {
      const known = ((await tabs()) || []).map((x) => x.id);
      await openNew[agent]();
      const id = await until(async () => { const x = ((await tabs()) || []).find((y) => y.active && !known.includes(y.id)); return x ? x.id : null; }, 30000);
      if (!check(!!id, `page ground: New ${NAMES[agent]} Conversation opens a tab`, await tabs())) continue;
      made.push(id);
      const f = await until(() => k.pageOf(id), 30000);
      if (!check(!!f, `page ground: the new ${NAMES[agent]} conversation's page`, id)) { await closeTab(id); continue; }
      for (const [what, theme, custom, ground] of THEMES) {
        await set('workbench.colorCustomizations', custom);
        await set('workbench.colorTheme', theme);
        const tab = await settled(f, theme, custom);
        const inSide = agent === 'claude' ? await settled(side, theme, custom) : null;
        for (const r of [tab, inSide].filter(Boolean)) {
          const off = groundOff(r, ground);
          const at = r.place === 'tab' ? `a ${NAMES[agent]} tab` : "the side bar's OpenCode page";
          check(!off.length, `page ground, ${what}, ${at}: ${r.agent === 'Codex' ? 'no ground, its classes and colours the theme\'s' : ground ? `the ground '${ground}', drawn as the panel draws its page then` : 'no ground, every colour the theme\'s and the page on the background of where it is'}`,
            { off, read: r });
          readings.push({ what, at, ground: r.ground, classes: r.classes, page: r.page, text: r.text, body: r.body, want: r.want, root: r.root });
        }
        if (agent === 'claude' && SHOTS[what]) {
          await page.mouse.move(5, 5);
          await clear();
          await SHOTS[what]({ features: ['page-ground'], expect: EXPECT[what] });
        }
      }
      await closeTab(id);
    }
    console.log(`  note  page ground readings: ${JSON.stringify(readings)}`);
  } finally {
    for (const id of made) await closeTab(id);
    await call('return vscode.commands.executeCommand("agentTower.chat.closeSidebarConversation");').catch(() => {});
    await set('workbench.colorCustomizations', customWas).catch(() => {});
    await set('workbench.colorTheme', themeWas).catch(() => {});
    await set('agentTower.chat.engine', engineWas).catch(() => {});
    await k.putBack(claudeWas).catch(() => {});
    await k.setting('agentTower.chat.codex.channels', codexWas).catch(() => {});
  }
}

module.exports = { run: sideLeftAsFound(run), readGround, groundOff, THEMES };
