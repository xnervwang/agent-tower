// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What Claude Code's request card says, as the Claude Code panel's new look says it, for test/vscode/chat/run.js on the
 * stand-in claude program (helper/stand-in-turns/claude-card-asks.js), each request answered No before the next:
 *   five, three   the second answer names the rules one by one, "a, b, c, and d", bold, while that takes five of its
 *                 lines at most: five on a page about 600 pixels wide, three on one about 392; five on a page about 392
 *                 or 300 wide name the first and "and 4 more"; a screen reader hears the keys and then each rule in full
 *                 ("Rules and folders, 5 in all: (1) ...")
 *   folder        a rule and a folder: the folder is read out in full
 *   mode          a switch to plan mode alone: "Yes, and don't ask again", no arrow
 *   long          a write of quarterly-summary-for-the-north-east-region.txt on a page about 353 pixels wide: the title
 *                 is two lines, the file's name starting on the first, right after "Allow write to"; no View diff line
 *   backslash     on Linux and macOS a write of we\ird.txt is titled "Allow write to we\ird.txt?"
 *   outside, inside   a Read: "Allow reading from note.txt?", the folder in full under it, no input box and no JSON;
 *                 a mark that turns the direction of text in its folder written <U+2066>, boxed; the second answer
 *                 allows reading from the folder, named as the panel names it (its first 28 and last 22 characters
 *                 round " … " once it is longer than 64, as a macOS runner's folder for temporary files makes it)
 *   monitor, ws, mcp  a Monitor of a command and of a WebSocket, and an MCP tool's call: the box of the input's fields
 *                 in its well inside the card, the names in the quiet ink and the chat's font, the values whole in the
 *                 editor's font no larger than the chat's, one even line each, the rows evenly apart and as much room
 *                 over them as under them
 * Read from getComputedStyle and the boxes of the parts; each colour against the variable the page resolves it from,
 * every length within half a pixel, or a screen pixel in a zoomed-out window, where an edge is whole screen pixels
 * (lib/screen-px.js); in Dark Modern, Light Modern and, for the box, Default High Contrast. The theme,
 * the layout and the tab are put back.
 */
const path = require('path');
const fs = require('fs');
const common = require('./t3-replies-common');
const SP = require('./screen-px');
const { STEPS3, STEPS5, LONG_NAME, OUTSIDE, DONE } = require('../helper/stand-in-turns/claude-card-asks');
const room = require('./editor-room');

const TAG = '[turn:claude-card-asks]';
const THEMES = Object.freeze({ dark: ['Default Dark Modern', 'vscode-dark'], light: ['Default Light Modern', 'vscode-light'], hc: ['Default High Contrast', 'vscode-high-contrast'] });
const KEYS = 'Left or Right arrow changes where this is saved';
/* The window's record of the place a grant was last kept in (media/chat.js keptPlace), as the panel keeps its own. */
const PLACE_KEY = 'agent-tower-claude-permission-destination';
/* Words without their spaces: the space after a title's question is drawn by the style sheet, not in its text. */
const squash = (s) => String(s || '').replace(/\s+/g, '');
/* Whether paths `a` and `b` are the same, a Windows drive's letter in either case. */
const samePath = (a, b) => typeof a === 'string' && typeof b === 'string' && (process.platform === 'win32' ? a.toLowerCase() === b.toLowerCase() : a === b);
let PX = 1;
/* A tolerance of `d` pixels, or one screen pixel where the window is zoomed out and that is more (screen-px.js). */
const tol = (d) => (PX > 1 ? Math.max(d, PX) : d);
const near = (a, b, d = 0.5) => SP.near(a, b, PX, d);
/* A folder rule's name as the second answer shows it after "reading from ": whole up to 64 characters, else its first
   28 and last 22 round " … ". */
const folderShown = (name) => (name.length <= 64 ? name : `${name.slice(0, 28)} \u2026 ${name.slice(-22)}`);

/* In the page: the open request card, its title's lines as drawn, its folder line, its input box and the second answer;
   the colours the page's variables resolve to on it; null while no card is open. */
function readAsk() {
  const vis = (e) => !!e && e.getClientRects().length > 0;
  const card = [...document.querySelectorAll('#log .permission:not(.settled)')].find(vis);
  if (!card) return null;
  const probe = document.createElement('span');
  card.appendChild(probe);
  const resolve = (prop, v) => { probe.style[prop] = v; const out = getComputedStyle(probe)[prop]; probe.style[prop] = ''; return out; };
  const vars = { well: resolve('backgroundColor', 'var(--cc-card-well)'), quiet: resolve('color', 'var(--cc-quiet)'), read: resolve('color', 'var(--cc-ink-read)'),
    mono: resolve('fontFamily', 'var(--mono)'), chat: resolve('fontFamily', 'var(--at-page-font)'),
    border: resolve('borderTopColor', 'var(--at-box-border)'), size: parseFloat(getComputedStyle(document.body).getPropertyValue('--vscode-chat-font-size')) || 13,
    cardW: card.getBoundingClientRect().width };
  probe.remove();
  const cr = card.getBoundingClientRect();
  const rel = (r) => ({ x: r.left - cr.left, y: r.top - cr.top, w: r.width, h: r.height });
  const title = card.querySelector('.perm-title');
  /* The title's lines: each character's box, those of one top together. */
  const lines = [];
  if (title) {
    const walk = document.createTreeWalker(title, NodeFilter.SHOW_TEXT);
    const range = document.createRange();
    for (let n = walk.nextNode(); n; n = walk.nextNode()) {
      if (n.parentElement.closest('.perm-fold, .from-sub') || !vis(n.parentElement)) continue;
      for (let i = 0; i < n.data.length; i++) {
        range.setStart(n, i); range.setEnd(n, i + 1);
        const r = [...range.getClientRects()].find((x) => x.width > 0);
        if (!r) continue;
        let line = lines.find((l) => Math.abs(l.top - r.top) < 4);
        if (!line) { line = { top: r.top, text: '' }; lines.push(line); }
        line.text += n.data[i];
      }
    }
    lines.sort((a, b) => a.top - b.top);
  }
  const dir = card.querySelector('.cc-file-dir');
  const box = card.querySelector('.perm-detail');
  const second = card.querySelector('.perm-actions > button[data-decision="allowSession"]');
  const words = second && second.querySelector('.perm-words');
  const s2 = second && getComputedStyle(second);
  /* How high the answer is with the rules one by one, whichever way it shows them now. */
  const namesHeight = (() => {
    if (!second || !second.querySelector('[data-grants="names"]')) return null;
    const had = second.hasAttribute('data-names-rules');
    second.setAttribute('data-names-rules', '');
    const h = second.clientHeight;
    if (!had) second.removeAttribute('data-names-rules');
    return h;
  })();
  return {
    body: document.body.className, width: innerWidth, card: rel(cr),
    title: title ? title.innerText.replace(/\s+/g, ' ').trim() : '',
    titleRect: title ? rel(title.getBoundingClientRect()) : null, titleLines: lines.map((l) => l.text.trim()),
    folder: vis(dir) ? dir.textContent : null, folderRect: vis(dir) ? rel(dir.getBoundingClientRect()) : null, folderTitle: dir ? dir.title : '',
    odd: dir ? [...dir.querySelectorAll('.cc-file-odd')].map((o) => o.textContent) : [],
    what: vis(card.querySelector('.perm-what')), json: vis(box) && !box.classList.contains('cc-inputs') ? box.textContent : '',
    box: vis(box) && box.classList.contains('cc-inputs') ? (() => {
      const s = getComputedStyle(box);
      return { rect: rel(box.getBoundingClientRect()), bg: s.backgroundColor, radius: s.borderTopLeftRadius, padding: [s.paddingTop, s.paddingRight, s.paddingBottom, s.paddingLeft].join(' '),
        border: s.borderTopColor, borderWidth: s.borderTopWidth, role: box.getAttribute('role'), label: box.getAttribute('aria-label'), font: s.fontFamily, size: parseFloat(s.fontSize),
        gap: getComputedStyle(box.querySelector('.cc-inputs-list')).rowGap,
        rows: [...box.querySelectorAll('.cc-input-row, .cc-input-rows')].map((r) => {
          const dt = r.querySelector('dt'), dd = r.querySelector('dd');
          const a = getComputedStyle(dt), b = getComputedStyle(dd);
          return { name: dt.textContent, value: dd.textContent, one: r.classList.contains('cc-input-row'), height: r.getBoundingClientRect().height, top: r.getBoundingClientRect().top, at: rel(r.getBoundingClientRect()),
            cut: dd.scrollWidth > dd.clientWidth + 1,
            nameColor: a.color, nameFont: a.fontFamily, valueColor: b.color, valueFont: b.fontFamily, valueSize: parseFloat(b.fontSize), lineHeight: parseFloat(b.lineHeight) };
        }) };
    })() : null,
    viewDiff: [...card.querySelectorAll('button.diff')].some(vis),
    answersTop: (() => { const a = card.querySelector('.perm-actions > button[data-decision]'); return vis(a) ? a.getBoundingClientRect().top - cr.top : null; })(),
    second: vis(second) ? { text: words ? words.innerText.replace(/\s+/g, ' ').trim() : second.innerText.trim(), names: second.hasAttribute('data-names-rules'),
      desc: second.getAttribute('aria-description'), height: second.clientHeight, namesHeight, line: parseFloat(s2.lineHeight), arrow: !!second.querySelector('.perm-more'),
      bold: words ? [...words.querySelectorAll('b')].filter(vis).map((b) => [b.textContent, getComputedStyle(b).fontWeight]) : [] } : null,
    vars,
  };
}

/* t: { page, call, check, shot, until, folder, root } */
async function run(t) {
  const { page, call, check, shot, until, folder } = t;
  PX = await SP.screenPx(page);
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (name) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', name);
  const outside = path.join(path.dirname(folder), OUTSIDE);
  fs.mkdirSync(outside, { recursive: true });
  fs.writeFileSync(path.join(outside, 'note.txt'), 'outside\n');
  await theme(THEMES.dark[0]);
  const c = await common.open(t, 'card-asks');
  if (!c) { await theme(themeWas === undefined ? null : themeWas).catch(() => {}); return; }
  let placeWas;
  try {
    /* No place chosen yet, whatever a step before chose: each grant is kept where its request suggests, the commands'
       in this project, the read's outside the folder for this session. */
    placeWas = await c.f.evaluate((key) => { const v = localStorage.getItem(key); localStorage.removeItem(key); return v; }, PLACE_KEY);
    /* The chat's group the share of the editor area that leaves its page about `width` pixels wide, an empty group
       beside it; the page's width once the layout under it is done (lib/editor-room.js). */
    const widthTo = async (width) => (await room.widthTo(t, c.f, width, { most: 0.85, least: 0.12 })).width;
    const inTheme = (key) => theme(THEMES[key][0]).then(() => until(() => c.f.evaluate((x) => document.body.classList.contains(x) || null, THEMES[key][1]), 15000, 100));
    /* The open card once `ok(x)` holds of it (readAsk). */
    const cardWhen = async (ok) => (await until(async () => { const x = await c.f.evaluate(readAsk).catch(() => null); return x && ok(x) ? x : null; }, 20000, 200)) || c.f.evaluate(readAsk).catch(() => null);
    const no = async () => {
      await c.f.locator('#log .permission:not(.settled) .perm-actions > button[data-decision="deny"]').first().click();
      return c.ended(DONE, 20000);
    };
    /* Asks case `name` and gives its open card once `ok` holds of it. */
    const ask = async (name, ok) => { await c.send(`${TAG} ${name}`); return cardWhen(ok); };

    /* ---------- the second answer ---------- */
    const w600 = await widthTo(600);
    let x = await ask('five', (y) => !!y.second && y.second.text.includes('notes/q/a04'));
    const fiveWords = `Yes, allow ${STEPS5.slice(0, -1).join(', ')}, and ${STEPS5[4]} for this project (just you)`;
    check(!!x && x.second.names && x.second.text === fiveWords, `five rules at ${w600} pixels: the second answer names them one by one`, x && x.second);
    check(!!x && x.second.bold.map((b) => b[0]).join('|') === STEPS5.join('|') && x.second.bold.every((b) => b[1] === '700'), 'each rule in bold, none twice', x && x.second.bold);
    check(!!x && x.second.height <= 5 * x.second.line + 0.5, 'the names take five lines of the answer at most', x && { height: x.second.height, line: x.second.line });
    check(!!x && x.second.desc === `${KEYS}. Rules and folders, 5 in all: ${STEPS5.map((s, i) => `(${i + 1}) "${s}"`).join(' ')}`, 'a screen reader hears the keys and each rule in full', x && x.second.desc);
    await shot('claude-card-asks-01-five-dark', { features: ['claude-card-asks'], part: common.EDITOR,
      expect: `A Claude Code chat tab about 600 pixels wide in Dark Modern with the card "Allow this bash command?" for the chain "mkdir -p notes/q/a00 && touch notes/q/a01 && ...". Its second answer reads "2 Yes, allow ${STEPS5.slice(0, -1).join(', ')}, and ${STEPS5[4]} for this project (just you)", each command in bold, "this project (just you)" underlined, an arrow at its right. Not wanted: "and 4 more".` });
    /* At 392 pixels the names show while they take five lines at most, as the page's fonts lay them out; at 300 they
       would take more, and the answer names the first rule and "4 more". */
    const w392 = await widthTo(392);
    x = await cardWhen((y) => !!y.second && y.width === w392);
    const fits = !!x && x.second.namesHeight <= 5 * x.second.line + 0.5;
    check(!!x && x.second.names === fits && (fits ? x.second.text === fiveWords : x.second.text === 'Yes, allow mkdir -p notes/q/a00 and 4 more for this project (just you)'),
      `at ${w392} pixels the answer names the rules one by one exactly when that takes five of its lines at most`, x && x.second);
    const narrow = await widthTo(300);
    x = await cardWhen((y) => !!y.second && !y.second.names);
    check(!!x && x.second.text === 'Yes, allow mkdir -p notes/q/a00 and 4 more for this project (just you)' && x.second.bold.length === 1 && x.second.namesHeight > 5 * x.second.line,
      `at ${narrow} pixels the names would take more than five lines, and the answer names the first rule and "4 more"`, x && x.second);
    check(!!(await no()), 'No ends the turn');

    await widthTo(392);
    await inTheme('light');
    x = await ask('three', (y) => !!y.second && y.second.text.includes('notes/r/two'));
    check(!!x && x.second.names && x.second.text === `Yes, allow ${STEPS3[0]}, ${STEPS3[1]}, and ${STEPS3[2]} for this project (just you)`, 'light: three rules named one by one, "a, b, and c"', x && x.second);
    check(!!x && x.second.desc === `${KEYS}. Rules and folders, 3 in all: ${STEPS3.map((s, i) => `(${i + 1}) "${s}"`).join(' ')}`, 'light: and read out in full', x && x.second.desc);
    check(!!(await no()), 'No ends the turn');
    await inTheme('dark');

    x = await ask('folder', (y) => !!y.second && y.second.text.includes('made/here'));
    check(!!x && samePath(x.second.desc, `${KEYS}. Rules and folders, 2 in all: (1) "mkdir -p made/here" (2) "${JSON.stringify(path.join(folder, 'made')).slice(1, -1)}"`), 'a rule and a folder: the folder is read out in full', x && x.second.desc);
    check(!!(await no()), 'No ends the turn');

    x = await ask('mode', (y) => !!y.second && y.second.text === "Yes, and don't ask again");
    check(!!x && x.second.text === "Yes, and don't ask again" && !x.second.arrow && !x.second.desc, "a switch to plan mode alone: \"Yes, and don't ask again\", no arrow and nothing more read out", x && x.second);
    check(!!(await no()), 'No ends the turn');

    /* ---------- the title's file and what is under the answers ---------- */
    const w353 = await widthTo(353);
    x = await ask('long', (y) => y.title.includes(LONG_NAME));
    check(!!x && x.titleLines.length === 2 && squash(x.titleLines[0]).startsWith('Allowwritetoquarterly-') && squash(x.titleLines.join('')) === squash(`Allow write to ${LONG_NAME}?`),
      `at ${w353} pixels the title is two lines, the file's name starting on the first right after "Allow write to"`, x && x.titleLines);
    /* Two lines of the title, neither crowded nor far apart, whatever height the system's fonts give them. */
    check(!!x && x.titleRect.h >= 2 * 1.2 * x.vars.size && x.titleRect.h <= 2 * 2.2 * x.vars.size && !!x.folderRect && x.folderRect.y > x.titleRect.y + x.titleRect.h - tol(0.5),
      'the title two lines high, the folder line under it', x && { title: x.titleRect, folder: x.folderRect, size: x.vars.size });
    check(!!x && !x.viewDiff, 'no View diff line under the answers', x && x.viewDiff);
    await shot('claude-card-asks-02-long-name-dark', { features: ['claude-card-asks'], part: common.EDITOR,
      expect: `A Claude Code chat tab about 353 pixels wide in Dark Modern with the card "Allow write to ${LONG_NAME}?" in bold over two lines: "Allow write to quarterly-…" with the name going on at the end of the first line and the rest of it on the second. Under it the grey folder "created" and "Creates the file.", the new file's one line, then the answers. Not wanted: "Allow write to" alone on the first line, or a small grey "View diff" under the answers.` });
    check(!!(await no()), 'No ends the turn');
    if (process.platform !== 'win32') {
      x = await ask('backslash', (y) => y.title.includes('ird.txt'));
      check(!!x && squash(x.title).startsWith('Allowwritetowe\\ird.txt?'), 'a backslash in the name of a file on Linux or macOS is part of the name in the title', x && x.title);
      check(!!(await no()), 'No ends the turn');
    }

    /* ---------- a Read ---------- */
    await widthTo(392);
    for (const key of ['dark', 'light']) {
      await inTheme(key);
      x = await ask('outside', (y) => y.title.includes('note.txt'));
      check(!!x && squash(x.title).startsWith('Allowreadingfromnote.txt?') && samePath(x.folder, outside) && !x.box && !x.json && !x.what,
        `${key}: a Read outside the folder: "Allow reading from note.txt?", the folder in full under it, and no box of its input`, x && { title: x.title, folder: x.folder, box: !!x.box, json: x.json });
      const under = x && x.folderRect ? x.answersTop - (x.folderRect.y + x.folderRect.h) : null;
      check(!!x && !!x.folderRect && x.folderRect.y >= x.titleRect.y + x.titleRect.h - tol(0.5) && under >= -tol(0.5) && under <= 2 * x.vars.size,
        `${key}: the folder line under the title, the answers clear under it and not far from it`, x && { title: x.titleRect, folder: x.folderRect, answers: x.answersTop, under });
      /* The program's rule is //<folder>/** on Linux and macOS; the stand-in writes no Windows form of it. */
      if (process.platform !== 'win32') {
        check(!!x && !!x.second && x.second.text === `Yes, allow reading from ${folderShown(`${outside}/**`)} for this session` && x.second.desc === `${KEYS}. Rules and folders, 1 in all: (1) "/${outside}/**"`,
          `${key}: its second answer allows reading from the folder, the rule read out in full`, x && x.second);
      }
      if (key === 'dark') {
        await shot('claude-card-asks-03-read-outside-dark', { features: ['claude-card-asks'], part: common.EDITOR,
          expect: `A Claude Code chat tab in Dark Modern with the card "Allow reading from note.txt?", the file name in the editor's font, and under it the grey folder "${outside}". Then the answers. Not wanted: "Allow Read?", a line "Read", or a box with {"file_path": …}.` });
      }
      check(!!(await no()), 'No ends the turn');
    }
    await inTheme('dark');
    x = await ask('odd', (y) => y.title.includes('note.txt') && !!y.folder);
    check(!!x && samePath(x.folder, `${outside}-x<U+2066>y`) && x.odd.join('|') === '<U+2066>', 'a mark that turns the direction of text in the folder is written by its code, boxed', x && { folder: x.folder, odd: x.odd });
    check(!!(await no()), 'No ends the turn');
    x = await ask('inside', (y) => y.title.includes('README.md'));
    check(!!x && squash(x.title).startsWith('AllowreadingfromREADME.md?') && samePath(x.folder, folder) && !x.box && !x.json, 'a Read inside the folder: its title and the folder in full', x && { title: x.title, folder: x.folder });
    check(!!(await no()), 'No ends the turn');

    /* ---------- the box of the input's fields ---------- */
    const boxOk = (b, v, theme, rows) => {
      check(!!b && b.role === 'group' && b.label === 'Details', `${theme}: the box is a group named Details`, b && { role: b.role, label: b.label });
      const first = b && b.rows[0], last = b && b.rows[b.rows.length - 1];
      const inside = !!b && b.rect.x >= -tol(0.5) && b.rect.x + b.rect.w <= v.cardW + tol(0.5) && b.rows.every((r) => r.at.x >= b.rect.x - tol(0.5) && r.at.x + r.at.w <= b.rect.x + b.rect.w + tol(0.5));
      check(!!b && b.bg === v.well && inside && !!first && near(first.at.y - b.rect.y, b.rect.y + b.rect.h - (last.at.y + last.at.h), 1) && first.at.y > b.rect.y
        && (theme === 'hc' ? b.border === v.border && parseFloat(b.borderWidth) > 0 : true),
        `${theme}: in the card's well, inside the card, its rows inside it with as much room over them as under them`, b && { bg: b.bg, well: v.well, box: b.rect, rows: b.rows.map((r) => r.at), border: b.border });
      check(!!b && b.rows.map((r) => `${r.name}=${r.value}`).join('|') === rows.join('|'), `${theme}: its fields in the panel's order`, b && b.rows.map((r) => [r.name, r.value]));
      check(!!b && b.rows.every((r) => r.one && r.nameColor === v.quiet && r.nameFont === v.chat && r.valueFont === v.mono && r.valueSize >= v.size * 0.75 && r.valueSize <= v.size + 0.05 && r.valueColor === v.read && !r.cut),
        `${theme}: the names in the quiet ink and the chat's font, the values whole in the read ink and the editor's font, no larger than the chat's`, b && { rows: b.rows, vars: v });
      /* A row is its name and value set on one baseline, a line neither crowded nor loose; the rows clear of each other
         and evenly apart. */
      const gaps = b ? b.rows.slice(1).map((r, i) => r.at.y - (b.rows[i].at.y + b.rows[i].at.h)) : [];
      check(!!b && b.rows.every((r) => r.lineHeight >= r.valueSize * 1.15 && r.lineHeight <= r.valueSize * 2 && r.height >= r.lineHeight - tol(0.5) && r.height <= r.lineHeight * 1.5)
        && gaps.every((g) => g >= -tol(0.5) && near(g, gaps[0], 1)),
        `${theme}: each row one even line, the rows clear of each other and as far apart as each other`, b && { gaps, rows: b.rows.map((r) => [r.height, r.lineHeight]), box: b.rect });
    };
    for (const key of ['dark', 'light', 'hc']) {
      await inTheme(key);
      x = await ask('monitor', (y) => !!y.box);
      check(!!x && x.title.startsWith('Run and monitor this command?') && !x.what && !x.json, `${key}: a Monitor's card asks "Run and monitor this command?" with no summary line and no JSON`, x && { title: x.title, what: x.what, json: x.json });
      boxOk(x && x.box, x && x.vars, key, ['command=ping -c 2 127.0.0.1', 'description=Ping localhost twice', 'timeout_ms=300000']);
      if (key === 'dark') {
        check(!!x && x.second && x.second.desc === KEYS, 'a short rule alone: a screen reader hears only the keys', x && x.second);
        await shot('claude-card-asks-04-monitor-dark', { features: ['claude-card-asks'], part: common.EDITOR,
          expect: 'A Claude Code chat tab in Dark Modern with the card "Run and monitor this command?" and under it a dark box of three rows: grey "command" and "ping -c 2 127.0.0.1", grey "description" and "Ping localhost twice", grey "timeout_ms" and "300000", the values in the editor\'s font. Not wanted: a line "Ping localhost twice" over the box, or {"description": …} JSON.' });
      }
      if (key === 'light') await shot('claude-card-asks-05-monitor-light', { features: ['claude-card-asks'], part: common.EDITOR, expect: 'The same Monitor card in Light Modern: the box a faint grey well with the three rows, names in mid grey, values in dark grey.' });
      if (key === 'hc') await shot('claude-card-asks-06-monitor-hc', { features: ['claude-card-asks'], part: common.EDITOR, expect: 'The same Monitor card in Default High Contrast: the box has a thin contrast border, the names in the quiet ink, the values white.' });
      check(!!(await no()), 'No ends the turn');
    }
    await inTheme('dark');
    x = await ask('ws', (y) => !!y.box);
    check(!!x && x.title.startsWith('Monitor this WebSocket?'), 'a WebSocket Monitor asks "Monitor this WebSocket?"', x && x.title);
    boxOk(x && x.box, x && x.vars, 'ws', ['description=Watch the build feed', 'ws=wss://builds.example.test/feed', 'timeout_ms=600000']);
    check(!!(await no()), 'No ends the turn');
    x = await ask('mcp', (y) => !!y.box);
    check(!!x && x.title.startsWith('Allow MCP tool add_item from notes?') && !x.what, "an MCP tool's call: its question and no line under it", x && x.title);
    boxOk(x && x.box, x && x.vars, 'mcp', ['title=Buy milk', 'count=2', 'tags=["home", "today"]']);
    await shot('claude-card-asks-07-mcp-dark', { features: ['claude-card-asks'], part: common.EDITOR,
      expect: 'A Claude Code chat tab in Dark Modern with the card "Allow MCP tool add_item from notes?" and a dark box of rows "title  Buy milk", "count  2", "tags  [\"home\", \"today\"]" with the names grey. Not wanted: JSON of the whole input.' });
    check(!!(await no()), 'No ends the turn');
  } finally {
    if (c.f && placeWas !== undefined) await c.f.evaluate(([key, v]) => { if (v === null) localStorage.removeItem(key); else localStorage.setItem(key, v); }, [PLACE_KEY, placeWas]).catch(() => {});
    await theme(themeWas === undefined ? null : themeWas).catch(() => {});
    await call('await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return true;').catch(() => {});
    await c.close();
  }
}

module.exports = { run, readAsk };
