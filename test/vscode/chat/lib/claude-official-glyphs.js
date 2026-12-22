// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The Claude Code panel's own icons on a Claude Code page, on the stand-in claude program (lib/t3-replies-common.js),
 * in Dark 2026 and Light 2026: the commands button's SlashShortcutCommand and the send button's ArrowUp under the
 * message box, each drawn at the icon size (--cc-icon); Manual's Hand on the mode pill and in the mode menu, and Accept
 * edits' Code there, each 16px square in its own box and lines of 1.25px; the @ list's File and Folder in the middle of
 * a 20px column; Open in editor's ArrowOutSquare on a write's row; the turn error's Copy, 16px; the arrow of a held
 * message's Send now and of the side question's send button, the thin ArrowUp at a mark's size (on buttons made for the
 * check, the page's own rules drawing them); and the tab: its icon with no dot while the conversation is
 * stopped, read or not, and once it is marked unread the same icon with the bell on its bottom right corner
 * (chat/src/host/logo.js) and nothing after its title, with none of the panel's badges on the icon. Sizes within half a pixel; the drawings are compared with the panel's
 * icon table word for word. In Dark 2026, a file written outside VS Code after the @ list has been read comes into
 * the list, and leaves it once deleted, each within 10 seconds, well before the 30 seconds the extension keeps a list
 * it read (chat/src/host/file-search.js).
 * A new conversation starts in the mode used last in this window (chat/src/host/claude-settings.js), which an earlier
 * step may leave at Auto; with none used last it starts in Auto once its channel's program has listed a model that runs
 * auto mode (src/engines/claude/index.js autoByDefault), which an earlier step's program on the same channel name may
 * have done. So the step has Manual as the mode used last while it opens its conversation, and puts the one before
 * back afterwards, through the window tests' handle api.test.claudeLastMode.
 */
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const common = require('./t3-replies-common');
const { CHAT } = require('./window');
const { readFocused } = require('./window-front');
const { GLYPHS } = require('../helper/stand-in-turns/claude-official-glyphs');

const ROOT = path.join(__dirname, '..', '..', '..', '..');
const { tabDrawings } = require(path.join(ROOT, 'chat', 'src', 'host', 'logo.js'));
const { COLOUR, TEXT } = require(path.join(ROOT, 'src', 'envelope.js'));
const THEMES = [['Dark 2026', 'dark'], ['Light 2026', 'light']];
const NEAR = 0.5;
const TAB_ROW = '#workbench\\.parts\\.editor .tabs-and-actions-container';
const FOLDER = 'glyph-folder';
const FILE = 'glyph-file.txt';
const LATER = 'glyph-later.txt';
/* The panel's icon table (webview/index.js of Claude Code 2.1.347), the parts each drawing must hold. */
const OFFICIAL = Object.freeze({
  slash: ["M10.675 2.125L5.325 2.125C4.205 2.125 3.645 2.125 3.217 2.343", "x1='9.875' y1='5.375' x2='6.125' y2='10.625'"],
  send: ["d='M8 13.375L8 3M4 7L8 3L12 7'", "stroke-width='1.56'"],
  thin: ["d='M8 13.375L8 3M4 7L8 3L12 7'", "stroke-width='1.25'"],
  file: ["d='M8.631 2.62L6.025 2.62C5.185 2.62", "d='M9 3L9 3.6C9 4.44", "stroke-width='1.25'"],
  folder: ["d='M6.391 3.625L3.625 3.625C2.924 3.625", "stroke-width='1.25'"],
  copy: ["d='M8.775 2.625L4.225 2.625C3.665 2.625", "d='M10.375 5.625L11.775 5.625", "stroke-width='1.25'"],
  hand: 'M16.375 10.35L16.375 7.406C16.375 6.75 15.843 6.218 15.188 6.218C14.532 6.218 14 6.75 14 7.406L14 10.5L14 5.677C14 5.021 13.468 4.489 12.813 4.489C12.157 4.489 11.625 5.021 11.625 5.677L11.625 9.75L11.625 4.813C11.625 4.157 11.093 3.625 10.438 3.625C9.782 3.625 9.25 4.157 9.25 4.813L9.25 9.75L9.25 5.677C9.25 5.021 8.718 4.489 8.063 4.489C7.407 4.489 6.875 5.021 6.875 5.677L6.875 10.7C5.65 8.8 3.29 8.98 3.66 10.28C4.8 14.6 7.3 17.375 10.625 17.375C13.9 17.375 16.375 14.6 16.375 11.2L16.375 8.33',
  code: 'M6.5 6.5L3 10L6.5 13.5M13.5 6.5L17 10L13.5 13.5M9 16.375L11 3.625',
  open: ['M11.375 10L11.375 10.175C11.375 11.295 11.375 11.855 11.157 12.283C10.965 12.659 10.659 12.965 10.283 13.157C9.855 13.375 9.295 13.375 8.175 13.375L5.825 13.375C4.705 13.375 4.145 13.375 3.717 13.157C3.341 12.965 3.035 12.659 2.843 12.283C2.625 11.855 2.625 11.295 2.625 10.175L2.625 7.825C2.625 6.705 2.625 6.145 2.843 5.717C3.035 5.341 3.341 5.035 3.717 4.843C4.145 4.625 4.705 4.625 5.825 4.625L6 4.625',
    'M7 9L13.375 2.625M13.375 6.625L13.375 2.625L9.375 2.625'],
});

/* In the page: the marks of the row under the message box, the mode pill's icon, Open in editor's and the turn error's
   Copy's, and the arrows of a Send now and a side question's send button made for the check and taken away again. */
function readGlyphs() {
  const decode = (m) => { try { return decodeURIComponent(String(m || '')); } catch (_) { return String(m || ''); } };
  const mark = (e, pseudo) => {
    if (!e) return null;
    const s = getComputedStyle(e, pseudo || null);
    const b = e.getBoundingClientRect();
    return { w: pseudo ? parseFloat(s.width) : b.width, h: pseudo ? parseFloat(s.height) : b.height, mask: decode(s.maskImage || s.webkitMaskImage),
      maskSize: s.maskSize || s.webkitMaskSize || '', glyph: getComputedStyle(e, '::before').content, shown: !!e.getClientRects().length };
  };
  const svgOf = (svg) => {
    if (!svg) return null;
    const b = svg.getBoundingClientRect();
    return { view: svg.getAttribute('viewBox'), line: svg.getAttribute('stroke-width'), d: [...svg.querySelectorAll('path')].map((p) => p.getAttribute('d')), w: b.width, h: b.height };
  };
  const probe = document.createElement('div');
  probe.style.cssText = 'position:fixed;left:0;top:0;display:flex;gap:4px;';
  probe.innerHTML = '<button class="queued-act" data-action="send" type="button"><i class="codicon codicon-arrow-up"></i></button>'
    + '<button class="side-q-send icon-btn" type="button"><i class="codicon codicon-arrow-up"></i></button>';
  document.body.append(probe);
  const queued = mark(probe.querySelector('.queued-act > .codicon'));
  const side = mark(probe.querySelector('.side-q-send > .codicon'));
  probe.remove();
  const cls = document.body.classList;
  const pill = document.querySelector('.send-group .mode-pick');
  return { theme: cls.contains('vscode-light') ? 'light' : cls.contains('vscode-dark') ? 'dark' : '',
    icon: parseFloat(getComputedStyle(document.body).getPropertyValue('--cc-icon')) || 16, status: document.body.dataset.status || '',
    slash: mark(document.querySelector('#slashBtn > span')), send: mark(document.querySelector('#send > .codicon')),
    mode: document.getElementById('mode') ? document.getElementById('mode').value : '', pill: svgOf(pill && pill.querySelector(':scope > svg.mode-icon')),
    open: svgOf(document.querySelector('button.opens-text > svg.open-text-icon')),
    copy: mark(document.querySelector('.turn-error .error-copy > .codicon-copy'), '::before'), queued, side };
}

/* In the page: the mode menu's rows, each with its mode and its icon. */
function readModeMenu() {
  const menu = document.querySelector('.mode-menu');
  if (!menu || menu.hidden) return null;
  return [...menu.querySelectorAll('.mode-row')].map((r) => {
    const svg = r.querySelector(':scope > svg.mode-icon');
    const b = svg ? svg.getBoundingClientRect() : null;
    return { mode: r.dataset.mode, view: svg && svg.getAttribute('viewBox'), line: svg && svg.getAttribute('stroke-width'),
      d: svg ? [...svg.querySelectorAll('path')].map((p) => p.getAttribute('d')) : [], w: b ? b.width : 0, h: b ? b.height : 0 };
  });
}

/* In the page: the @ list's rows, each with its name and its mark. */
function readFiles() {
  const menu = document.getElementById('menu');
  if (!menu || menu.hidden || menu.dataset.kind !== 'at') return { open: false, rows: [] };
  const decode = (m) => { try { return decodeURIComponent(String(m || '')); } catch (_) { return String(m || ''); } };
  return { open: true, rows: [...menu.querySelectorAll('.menu-item')].map((r) => {
    const e = r.querySelector(':scope > .codicon');
    const s = e ? getComputedStyle(e) : null;
    const b = e ? e.getBoundingClientRect() : null;
    return { name: (r.querySelector('.menu-name') || {}).textContent || '', folder: !!e && e.classList.contains('codicon-folder'),
      mask: s ? decode(s.maskImage || s.webkitMaskImage) : '', maskSize: s ? s.maskSize || s.webkitMaskSize : '', glyph: e ? getComputedStyle(e, '::before').content : '',
      w: b ? b.width : 0, h: b ? b.height : 0 };
  }) };
}

const has = (text, parts) => !!text && parts.every((p) => text.includes(p));
const near = (a, b) => Math.abs(a - b) <= NEAR;
/* The name of the file in which Agent Tower draws a Claude Code tab's icon for `state` and `theme`; with `unread`, the
   icon with the bell. */
const iconName = (state, theme, unread = false) => `claude-tab-${state}-${unread ? 'unread-' : ''}${theme}-${crypto.createHash('sha256')
  .update(tabDrawings(path.join(ROOT, 'chat'), 'claude', { unread })[state][theme]).digest('hex').slice(0, 10)}.svg`;
const fileOf = (image) => ((/\/([^/"')]+\.svg)/.exec(String(image || '')) || [])[1] || '');

/* t: { page, call, check, shot, until, folder, root, proc }, `proc` the window's VS Code process */
async function run(t) {
  const { call } = t;
  const ext = (body, arg) => call(`${CHAT} ${body}`, arg);
  const lastWas = await ext('return typeof api.test.claudeLastMode === "function" ? api.test.claudeLastMode() : null;').catch(() => null);
  const pinned = lastWas !== null && await ext('return api.test.claudeLastMode(arg);', 'default').catch(() => false);
  try {
    await look(t);
  } finally {
    if (pinned) await ext('return api.test.claudeLastMode(arg);', lastWas).catch(() => {});
  }
}

async function look(t) {
  const { page, call, check, shot, until, folder, proc } = t;
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (name) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', name);
  fs.mkdirSync(path.join(folder, FOLDER), { recursive: true });
  fs.writeFileSync(path.join(folder, FOLDER, FILE), 'A file for the @ list.\n');
  const c = await common.open(t, 'official-glyphs');
  if (!c) return;
  const tabLabel = () => call(`const x = vscode.window.tabGroups.all.flatMap((g) => g.tabs).find((y) => y.input instanceof vscode.TabInputCustom && y.input.uri.path.split("/")[1] === arg);
      return x ? x.label : "";`, c.id);
  /* The image the tab row draws for the conversation's tab. */
  const tabIcon = async () => {
    const tab = await tabLabel();
    if (!tab) return 'no such tab';
    return page.evaluate((label) => {
      for (const el of document.querySelectorAll('.tabs-container .tab')) {
        const n = el.querySelector('.label-name');
        if (!n || !n.textContent.startsWith(label)) continue;
        const icon = el.querySelector('.monaco-icon-label-iconpath');
        return icon ? icon.style.backgroundImage : 'no icon element';
      }
      return `no tab labelled ${label}`;
    }, tab);
  };
  try {
    await c.send(`[turn:claude-official-glyphs] Write the notes.`);
    const ended = await until(async () => { const v = await c.f.evaluate(readGlyphs).catch(() => null); return v && v.status === 'idle' && v.copy && v.open ? v : null; }, 60000, 300);
    if (!check(!!ended, 'the stand-in writes the notes and the turn ends in an error with Copy under it', await c.f.evaluate(readGlyphs).catch((e) => String(e)))) return;

    for (const [name, tag] of THEMES) {
      await theme(name);
      const got = await until(async () => { const v = await c.f.evaluate(readGlyphs).catch(() => null); return v && v.theme === tag ? v : null; }, 20000, 200);
      if (!check(!!got, `${name}: the page is in the theme`, await c.f.evaluate(readGlyphs).catch((e) => String(e)))) continue;
      const sized = (m) => !!m && near(m.w, got.icon) && near(m.h, got.icon) && m.glyph === 'none';
      check(!!got.slash && has(got.slash.mask, OFFICIAL.slash) && (!got.slash.shown || sized(got.slash)),
        `${name}: the commands button's slash is the panel's SlashShortcutCommand, a box with corners of three curves and a slash, ${got.icon}px square`, got.slash);
      check(sized(got.send) && has(got.send.mask, OFFICIAL.send), `${name}: the send button's arrow is the panel's ArrowUp in lines of 1.56, ${got.icon}px square`, got.send);
      check(sized(got.queued) && has(got.queued.mask, OFFICIAL.thin), `${name}: a held message's Send now has the panel's ArrowUp in lines of 1.25, ${got.icon}px square`, got.queued);
      check(sized(got.side) && has(got.side.mask, OFFICIAL.thin), `${name}: the side question's send button has the panel's ArrowUp in lines of 1.25, ${got.icon}px square`, got.side);
      check(!!got.copy && near(got.copy.w, 16) && near(got.copy.h, 16) && has(got.copy.mask, OFFICIAL.copy), `${name}: the turn error's Copy is the panel's Copy in lines of 1.25, 16px square`, got.copy);
      check(!!got.open && got.open.view === '0 0 16 16' && got.open.line === '1.25' && JSON.stringify(got.open.d) === JSON.stringify(OFFICIAL.open) && near(got.open.w, 16) && near(got.open.h, 16),
        `${name}: Open in editor on the write's row is the panel's ArrowOutSquare, 16px square in lines of 1.25`, got.open);
      check(got.mode === 'default' && !!got.pill && got.pill.view === '2 2 16 16' && got.pill.line === '1.25' && got.pill.d.length === 1 && got.pill.d[0] === OFFICIAL.hand && near(got.pill.w, 16) && near(got.pill.h, 16),
        `${name}: the mode pill shows Manual's raised hand, the panel's Hand, 16px square in lines of 1.25`, { mode: got.mode, pill: got.pill });

      /* The mode menu: Manual's hand and Accept edits' </>. */
      await c.f.locator('.send-group .mode-pick').first().click({ timeout: 5000 });
      const rows = await until(async () => { const v = await c.f.evaluate(readModeMenu); return v && v.some((r) => r.mode === 'acceptEdits') ? v : null; }, 5000, 200);
      const row = (mode) => (rows || []).find((r) => r.mode === mode);
      const accept = row('acceptEdits');
      const manual = row('default');
      check(!!accept && accept.view === '1 1 18 18' && accept.line === String(1.25 * 18 / 16) && accept.d.length === 1 && accept.d[0] === OFFICIAL.code && near(accept.w, 16) && near(accept.h, 16),
        `${name}: the mode menu's Accept edits has the panel's Code, a </> 16px square in its 18-unit box, lines of 1.25px`, accept || rows);
      check(!!manual && manual.view === '2 2 16 16' && manual.d[0] === OFFICIAL.hand, `${name}: the mode menu's Manual has the panel's Hand`, manual || rows);
      if (tag === 'dark') {
        await shot('claude-official-glyphs-01-dark-modes', { features: ['claude-official-glyphs'], part: common.EDITOR,
          expect: `${name}. A Claude Code conversation whose turn wrote notes.txt and ended in a red API Error line with a Copy icon of two overlapping rounded squares under it. The mode menu is open over the message box: Manual with a raised open hand drawn in thin lines, the fingers as rounded strokes and the thumb bent in at the lower left; Accept edits with a </> of two angle brackets and a slanted stroke between them; the other modes with their own icons. Under the box, the commands button's slash in a rounded square whose corners curve smoothly, and the send button's straight up arrow. No red error card.` });
      }
      await page.keyboard.press('Escape');
      await until(async () => ((await c.f.evaluate(readModeMenu)) === null) || null, 5000, 100);

      /* The @ list: a folder's row and a file's row. Until VS Code's file watcher reports the folder this step wrote, a
         moment after the write, the @ list may still show what an earlier step read, so retyped() types "@glyph" again
         until the rows show. */
      const retyped = (fn, ms) => until(async () => {
        const x = await c.f.evaluate(readFiles);
        if (x.open && fn(x)) return x;
        await c.f.fill('#input', '');
        await c.f.fill('#input', '@glyph');
        return null;
      }, ms, 500);
      await c.f.fill('#input', '');
      await c.f.fill('#input', '@glyph');
      const list = await retyped((x) => x.rows.some((r) => r.folder) && x.rows.some((r) => !r.folder), 40000);
      if (check(!!list, `${name}: the @ list for "@glyph" lists ${FOLDER}/ and ${FILE}`, await c.f.evaluate(readFiles))) {
        const folderRow = list.rows.find((r) => r.folder);
        const fileRow = list.rows.find((r) => !r.folder);
        const column = (r) => near(r.w, 20) && near(r.h, got.icon) && r.glyph === 'none' && r.maskSize === `${got.icon}px ${got.icon}px`;
        check(column(fileRow) && has(fileRow.mask, OFFICIAL.file), `${name}: a file's row has the panel's File, ${got.icon}px in the middle of a 20px column`, fileRow);
        check(column(folderRow) && has(folderRow.mask, OFFICIAL.folder), `${name}: a folder's row has the panel's Folder, ${got.icon}px in the middle of a 20px column`, folderRow);
        if (tag === 'light') {
          await shot('claude-official-glyphs-03-light-files', { features: ['claude-official-glyphs', 'at-list-outside-changes'], part: common.EDITOR,
            expect: `${name}. The list of files open over the message box for "@glyph": a row "${FOLDER}/" whose mark is a folder drawn in thin lines with a tab at its top left that slopes down to the body, and a row "${FILE}" with "${FOLDER}/" after it, whose mark is a page with its top right corner folded, both marks grey and the same size, in a column a little wider than the mark. No red error card.` });
        }
      }
      if (list && tag === 'dark') {
        const later = path.join(folder, FOLDER, LATER);
        const names = (x) => x.rows.map((r) => r.name);
        await c.f.fill('#input', '');
        fs.writeFileSync(later, 'Written once the @ list was read.\n');
        const made = await retyped((x) => names(x).includes(LATER), 10000);
        check(!!made, `${name}: ${LATER}, written outside VS Code after the @ list was read, is in the list for "@glyph" within 10 seconds`, await c.f.evaluate(readFiles));
        fs.unlinkSync(later);
        await c.f.fill('#input', '');
        const gone = await retyped((x) => names(x).includes(FILE) && !names(x).includes(LATER), 10000);
        check(!!gone, `${name}: deleted outside VS Code, ${LATER} is gone from the list within 10 seconds, ${FILE} still in it`, await c.f.evaluate(readFiles));
      }
      await c.f.fill('#input', '');
      await page.keyboard.press('Escape').catch(() => {});

      /* The tab: its icon with no dot while the conversation is stopped and read, and once it is marked unread the
         same icon with the bell on it, nothing after its title. */
      if (tag === 'dark') {
        /* A reply counts as read only while the window has the system's focus (src/session-list.js markSeen). An
           earlier step, or the desktop the run is on, may have moved the focus elsewhere, and on Windows another
           program's window can take it back after the window was put in front. So the tab is read while the window
           has the focus, and whenever the window has lost it, the window is put in front of the system's windows
           again (lib/window-front.js readFocused, which on Windows takes the focus back from another program's
           window). */
        const isFocused = () => call('return vscode.window.state.focused;');
        const plain = iconName('stopped', tag);
        const read = await readFocused(page, proc, isFocused, async () => { const v = await tabIcon(); return fileOf(v) === plain ? v : null; }, 25000);
        const before = read.value;
        check(!!before, `${name}: after it is read, the stopped conversation's tab shows its plain icon with no dot (${plain})`,
          { icon: await tabIcon(), focused: (await isFocused().catch(() => null)) === true, fronted: read.fronted.length > 12 ? [...read.fronted.slice(0, 6), `… ${read.fronted.length - 12} more …`, ...read.fronted.slice(-6)] : read.fronted });
        await call('return vscode.commands.executeCommand("agentTower.chat.markUnread", arg);', c.id);
      }
      const marked = iconName('stopped', tag, true);
      const after = await until(async () => { const v = await tabIcon(); const l = await tabLabel(); return fileOf(v) === marked && !l.includes(COLOUR) && !l.includes(TEXT) ? { icon: v, label: l } : null; }, 15000, 200);
      check(!!after, `${name}: marked unread, the tab's icon is its stopped one, no dot, with the bell (${marked}), and nothing follows its title`,
        { icon: await tabIcon(), label: await tabLabel() });
      if (tag === 'dark') {
        await shot('claude-official-glyphs-02-dark-tab-unread', { features: ['claude-official-glyphs'], part: TAB_ROW,
          expect: `${name}. The tab row with the Claude Code conversation's tab: its icon is three orange blocks with a thin light grey edge, a wide one on top whose lower corners are cut off and two side by side under it, with no dot of any colour and no ring, and a small white bell edged in black sits on the icon's bottom right corner, and nothing follows its title.` });
      }
    }
  } finally {
    await theme(themeWas).catch(() => {});
    await c.close();
  }
}

module.exports = { run, OFFICIAL, readGlyphs, readModeMenu, readFiles };
