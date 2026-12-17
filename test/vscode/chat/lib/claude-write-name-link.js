// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The file a Write's or an Edit's row names on a Claude Code page, for test/vscode/chat/run.js, on the stand-in claude
 * program (helper/stand-in-turns/claude-write-name-link.js), as the Claude Code panel's new look draws it
 * (chat/media/claude-file-name-link.js, chat.js paintToolFile, chat/src/host/claude-missing-file.js):
 *   a Write that waits   of a file the folder does not hold: its name a link from the start, in the colour of links
 *                        (--vscode-textLink-foreground as it resolves in the page, a channel off by one at most), in
 *                        Dark 2026, Light 2026 and Default High Contrast, underlined at rest only in the last; pointed
 *                        at, underlined in that same colour; clicked, VS Code warns "Couldn’t find waiting.txt. It may
 *                        have been moved or deleted.", no editor opens and the request stays open
 *   allowed              the file written, its name still a link, which opens the file in an editor
 *   an Edit that waits   of that file: its name a link in the same colour
 *   a Write declined     of another file not there: its name a link while it waits and once declined
 * The channel setting, the theme and the tab are put back as they were.
 */
const fs = require('fs');
const path = require('path');
const { kit, sentIn } = require('./t1-menu');
const { NAMED } = require('../helper/stand-in-turns/claude-write-name-link');

const EDITOR = '#workbench\\.parts\\.editor';
const MESSAGE = '[turn:claude-write-name-link] Write the notes file, then change it.';
const THEMES = Object.freeze([['dark', 'Dark 2026', 'vscode-dark'], ['light', 'Light 2026', 'vscode-light'], ['high contrast', 'Default High Contrast', 'vscode-high-contrast']]);
const CARD = '#log .permission:not(.settled)';
const NOT_FOUND = (name) => `Couldn’t find ${name}. It may have been moved or deleted.`;

/* In the page: the last row of call `tool` whose words are file name `name`: whether it waits, its words' classes,
   path, ink, weight and underline, and the ink the colour of links resolves to beside them; null while there is none. */
function readName([tool, name]) {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 1;
  const cx = cv.getContext('2d', { willReadFrequently: true });
  const rgba = (c) => { cx.clearRect(0, 0, 1, 1); cx.fillStyle = '#000'; cx.fillStyle = c; cx.fillRect(0, 0, 1, 1); const d = cx.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], Math.round(d[3] / 255 * 1000) / 1000]; };
  const rows = [...document.querySelectorAll(`#log .tool[data-tool="${tool}"]`)].filter((r) => { const s = r.querySelector('.tool-head .tool-summary'); return s && s.textContent === name; });
  const row = rows[rows.length - 1];
  const s = row && row.querySelector('.tool-head .tool-summary');
  if (!s) return null;
  const probe = document.createElement('span');
  probe.style.color = 'var(--vscode-textLink-foreground)';
  s.parentElement.append(probe);
  const link = rgba(getComputedStyle(probe).color);
  probe.remove();
  const c = getComputedStyle(s);
  return { waiting: row.classList.contains('waiting'), state: [...row.classList].filter((x) => x.startsWith('state-')).join(' '), linked: s.classList.contains('file-link'),
    path: s.dataset.path || '', ink: rgba(c.color), link, weight: c.fontWeight, underline: c.textDecorationLine, cursor: c.cursor, theme: document.body.className };
}

/* Whether paths `a` and `b` name the same file: the program names it from the folder it runs in, whose drive letter
   VS Code writes in lower case on Windows, where a file's path is not case-sensitive. */
const samePath = (a, b) => (process.platform === 'win32' ? path.normalize(a).toLowerCase() === path.normalize(b).toLowerCase() : a === b);

/* Whether colours `a` and `b` ([r, g, b, a]) are the same, a channel off by one at most. */
const same = (a, b) => !!a && !!b && a.slice(0, 3).every((v, i) => Math.abs(v - b[i]) <= 1) && Math.abs(a[3] - b[3]) <= 0.01;

/* t: { page, call, check, shot, until, folder, root } */
async function run(t) {
  const { page, call, check, shot, until, folder, root } = t;
  const k = kit(t);
  const was = await k.channels();
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (id) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', id);
  const log = path.join(root, 'claude-write-name-link.jsonl');
  const made = path.join(folder, NAMED.made);
  const declined = path.join(folder, NAMED.declined);
  const madeName = path.basename(NAMED.made);
  const declinedName = path.basename(NAMED.declined);
  const toasts = () => page.evaluate(() => [...document.querySelectorAll('.notifications-toasts .notification-toast')].map((e) => e.textContent));
  const tabLabels = () => call('return vscode.window.tabGroups.all.flatMap((g) => g.tabs).map((x) => x.label);');
  let id = '';
  try {
    for (const p of [made, declined]) if (fs.existsSync(p)) fs.unlinkSync(p);
    await k.standIn('Stand-in names files', '', log);
    const trust = await k.trust(folder);
    check(!!trust && trust.trusted, 'the workspace folder is trusted for Claude Code, as Claude Code records it', trust);
    const c = await k.open();
    id = c.id;
    const f = c.f;
    if (!check(!!f && (await f.evaluate(() => document.body.dataset.agent)) === 'Claude Code', 'New Claude Code Conversation opens a Claude Code chat page in a tab of its own', c.id)) return;

    const nameOf = (tool, name, ok) => until(async () => { const x = await f.evaluate(readName, [tool, name]); return x && (!ok || ok(x)) ? x : null; }, 30000, 200);
    /* The theme `idOf` applied: the page's body has class `kind` and the colour of links resolves to another value
       than it did. */
    const inTheme = async (idOf, kind, before) => {
      await theme(idOf);
      return until(async () => { const x = await f.evaluate(readName, ['Write', madeName]); return x && x.theme.split(/\s+/).includes(kind) && !same(x.link, before) ? x : null; }, 15000, 200);
    };
    /* Answers the open request with `decision` and waits until that request's card is settled; the next request may
       open its own card at once. */
    const answer = async (decision) => {
      const button = f.locator(`${CARD} .perm-actions > button[data-decision="${decision}"]`).first();
      const request = await button.getAttribute('data-request');
      await button.click();
      return until(async () => (await f.evaluate(([s, r]) => ![...document.querySelectorAll(`${s} button[data-request]`)].some((b) => b.dataset.request === r), [CARD, request])) || null, 15000, 200);
    };

    const went = await k.send(f, log, MESSAGE);
    check(went && !!(await k.readIn(log, (w) => w.startsWith('[turn:claude-write-name-link]'))), 'the message goes to the stand-in program', sentIn(log));

    // WN1. A Write of a file not there, while it waits: its name a link in the colour of links, in each theme.
    const w = await nameOf('Write', madeName, (x) => x.waiting);
    if (!check(!!w, `the turn asks to write ${NAMED.made}, and its row waits for the answer`, w || await f.evaluate(() => document.body.innerText.slice(-400)))) return;
    check(!fs.existsSync(made), `${NAMED.made} is not in the folder while the Write waits`, made);
    let before = null;
    for (const [name, idOf, kind] of THEMES) {
      const x = await inTheme(idOf, kind, before);
      if (!check(!!x, `the page takes ${idOf}`, idOf)) continue;
      before = x.link;
      check(x.waiting && x.linked && samePath(x.path, made) && same(x.ink, x.link) && x.weight === '500' && x.cursor === 'pointer',
        `a Write that waits (${name}): ${madeName} is a link to the file, in weight 500 and the colour the theme's links resolve to, before the file is there`, x);
      check(x.underline === (kind === 'vscode-high-contrast' ? 'underline' : 'none'), `(${name}) ${kind === 'vscode-high-contrast' ? 'underlined at rest, as the panel draws a link in a high contrast theme' : 'not underlined at rest'}`, x.underline);
      if (name === 'dark') {
        await shot('claude-write-name-link-01-waiting-dark', { features: ['claude-write-name-link'], part: EDITOR,
          expect: 'A Claude Code chat tab in Dark 2026. The row "Write waiting.txt" with "waiting.txt" in the blue of links, the word "Write" grey before it, and under it the card "Allow write to waiting.txt?" with "Creates the file." and its answers. Not: "waiting.txt" in the white text colour of the words around it.' });
      } else if (name === 'light') {
        await shot('claude-write-name-link-02-waiting-light', { features: ['claude-write-name-link'], part: EDITOR,
          expect: 'The same chat tab in Light 2026: "waiting.txt" on the row "Write waiting.txt" in the dark blue of links, over the card "Allow write to waiting.txt?". Not: "waiting.txt" in the black text colour.' });
      }
    }
    await inTheme('Dark 2026', 'vscode-dark', before);
    const nameAt = f.locator('#log .tool[data-tool="Write"] .tool-head .tool-summary', { hasText: madeName }).last();
    await nameAt.hover();
    const pointed = await nameOf('Write', madeName, (x) => x.underline === 'underline');
    check(!!pointed && same(pointed.ink, pointed.link), `pointed at, ${madeName} is underlined and keeps the colour of links`, pointed);

    // WN2. Clicked while the file is not there: the warning in the panel's words, no editor, the request still open.
    await call('await vscode.commands.executeCommand("notifications.clearAll"); return true;');
    const tabsBefore = await tabLabels();
    await f.locator('#log .tool[data-tool="Write"] .tool-head .tool-summary', { hasText: madeName }).last().click();
    const said = await until(async () => (await toasts()).find((x) => x.includes(NOT_FOUND(madeName))) || null, 10000, 200);
    check(!!said, `a click on ${madeName} while the Write waits warns "${NOT_FOUND(madeName)}"`, await toasts());
    const tabsAfter = await tabLabels();
    check(!tabsAfter.includes(madeName) && tabsAfter.length === tabsBefore.length, 'and opens no editor', { tabsBefore, tabsAfter });
    const still = await f.evaluate(readName, ['Write', madeName]);
    check(!!still && still.waiting && (await f.evaluate((s) => !!document.querySelector(s), CARD)), 'the request stays open, its row still waiting', still);
    await shot('claude-write-name-link-03-click-missing-dark', { features: ['claude-write-name-link'],
      expect: 'The window in Dark 2026: the Claude Code chat tab with the row "Write waiting.txt", "waiting.txt" in the blue of links and underlined under the pointer, and the card "Allow write to waiting.txt?" still open under it; at the bottom right a warning notification "Couldn’t find waiting.txt. It may have been moved or deleted.". Not: an editor tab named waiting.txt, an error notification, or the card gone.' });
    await call('await vscode.commands.executeCommand("notifications.clearAll"); return true;');

    // WN3. Allowed: the file written, its name still a link, which opens it.
    check(!!await answer('allowOnce'), 'Yes answers the Write');
    check(!!await until(() => fs.existsSync(made) || null, 15000, 200), `${NAMED.made} is written once the Write is allowed`, made);
    const done = await nameOf('Write', madeName, (x) => !x.waiting && x.state === 'state-done');
    check(!!done && done.linked && samePath(done.path, made) && same(done.ink, done.link), `the Write done: ${madeName} still a link in the colour of links`, done);
    await f.locator('#log .tool[data-tool="Write"] .tool-head .tool-summary', { hasText: madeName }).last().click();
    const opened = await until(async () => (await tabLabels()).includes(madeName) || null, 10000, 200);
    check(!!opened, `a click on ${madeName} now opens the file in an editor`, await tabLabels());
    await f.locator('#input').click();

    // WN4. An Edit of that file, while it waits: its name a link in the same colour.
    const e = await nameOf('Edit', madeName, (x) => x.waiting);
    check(!!e && e.linked && samePath(e.path, made) && same(e.ink, e.link), `an Edit that waits: ${madeName} a link in the colour of links`, e);
    check(!!await answer('allowOnce'), 'Yes answers the Edit');

    // WN5. A Write declined: its name a link while it waits, and once declined.
    const d = await nameOf('Write', declinedName, (x) => x.waiting);
    check(!!d && d.linked && samePath(d.path, declined) && same(d.ink, d.link), `a second Write that waits: ${declinedName} a link before the file is there`, d);
    check(!!await answer('deny'), 'No answers it');
    const gone = await nameOf('Write', declinedName, (x) => !x.waiting && x.state !== 'state-running');
    check(!!gone && gone.linked && same(gone.ink, gone.link) && !fs.existsSync(declined), `declined: ${declinedName} stays a link, and the file is not written`, gone);
    const idle = await until(async () => (await f.evaluate(() => document.body.dataset.status || '')) === 'idle' || null, 30000, 300);
    check(!!idle, 'the turn ends once the three calls are answered', await f.evaluate(() => document.body.innerText.slice(-300)));
  } finally {
    await theme(themeWas || 'Default Dark Modern').catch(() => {});
    /* The editor WN3's click opened: left open, its file would go with the next step's messages. */
    await call(`const tabs = vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputText && arg.some((p) => x.input.uri.fsPath === vscode.Uri.file(p).fsPath));
      await vscode.window.tabGroups.close(tabs); return true;`, [made, declined]).catch(() => {});
    await call('await vscode.commands.executeCommand("notifications.clearAll"); await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return true;').catch(() => {});
    if (id) await k.close(id);
    await k.putBack(was).catch(() => {});
  }
}

module.exports = { run, readName };
