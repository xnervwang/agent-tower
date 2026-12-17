// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The characters that turn the direction of the text around them, in what the second answer of a Claude Code request
 * allows, for test/vscode/chat/run.js on the stand-in claude program (helper/stand-in-turns/claude-grant-hidden.js), its
 * page about 393 pixels wide, as the Claude Code panel's new look writes them there (media/claude-grant-shown.js):
 *   a command   the rule's name as the card's command box writes the command, «U+202E», and the folder's name and its
 *               tooltip with <U+2066>; none of them left as it is anywhere on the card, in its words or its tooltips
 *   a path      a Read's rule with <U+2066>, none left as it is in the second answer
 * No box drawn round what is written out,
 * as the command box draws one; the names in bold in the strong ink of Dark Modern, Light Modern and Default High
 * Contrast. The channel setting, the theme, the layout and the tab are put back as they were.
 */
const path = require('path');
const { kit, sentIn } = require('./t1-menu');
const { GRANT } = require('../helper/stand-in-turns/claude-grant-hidden');

const EDITOR = '#workbench\\.parts\\.editor';
const WIDTH = 393;
const THEMES = Object.freeze([['Light Modern', 'Default Light Modern', 'vscode-light'], ['Default High Contrast', 'Default High Contrast', 'vscode-high-contrast']]);
const COMMAND = Object.freeze({
  words: "Yes, allow echo 'ab«U+202E»cd' > bidi.txt for this project (just you), and lasting access to …/grant-check/x<U+2066>y/",
  names: [{ text: "echo 'ab«U+202E»cd' > bidi.txt", title: null }, { text: '…/grant-check/x<U+2066>y/', title: '/tmp/grant-check/x<U+2066>y' }],
});
const READ = Object.freeze({
  words: 'Yes, allow //tmp/grant-check/x<U+2066>y/** for this session',
  names: [{ text: '//tmp/grant-check/x<U+2066>y/**', title: null }],
});
/* Where the page keeps the place last chosen for a grant (media/chat.js keptPlace). */
const PLACE_KEY = 'agent-tower-claude-permission-destination';

/* In the page: the open card's second answer, what it allows and where each of those characters is left. */
function readGrant() {
  const card = document.querySelector('.permission:not(.settled)');
  const b = card && card.querySelector('.perm-actions > button[data-decision="allowSession"]');
  const words = b && b.querySelector('.perm-words');
  if (!words || !b.getClientRects().length) return null;
  const cv = document.createElement('canvas');
  cv.width = cv.height = 1;
  const cx = cv.getContext('2d', { willReadFrequently: true });
  const paint = (c) => { cx.clearRect(0, 0, 1, 1); cx.fillStyle = '#000'; cx.fillStyle = c; cx.fillRect(0, 0, 1, 1); return [...cx.getImageData(0, 0, 1, 1).data]; };
  const resolve = (v) => { const p = document.createElement('span'); p.style.color = `var(${v})`; card.append(p); const out = getComputedStyle(p).color; p.remove(); return paint(out); };
  const hidden = /[\u061C\u200E\u200F\u202A-\u202E\u2066-\u2069]/;
  /* Where in `root` such a character is left: its text, or an attribute a tooltip or a screen reader reads. */
  const leftIn = (root) => {
    const out = hidden.test(root.textContent) ? ['text'] : [];
    for (const e of [root, ...root.querySelectorAll('*')]) {
      for (const a of ['title', 'aria-label', 'aria-description']) if (hidden.test(e.getAttribute(a) || '')) out.push(`${e.className || e.tagName} ${a}`);
    }
    return out;
  };
  return {
    left: leftIn(b),
    cardLeft: leftIn(card),
    words: words.textContent,
    names: [...words.querySelectorAll('b')].map((n) => ({ text: n.textContent, title: n.getAttribute('title'), weight: getComputedStyle(n).fontWeight, colour: paint(getComputedStyle(n).color) })),
    boxed: b.querySelectorAll('.cmd-odd').length,
    lit: b.classList.contains('primary'),
    strong: resolve('--at-ink-strong'),
  };
}

const sameColour = (a, b) => Array.isArray(a) && Array.isArray(b) && a.length === 4 && a.every((v, i) => Math.abs(v - b[i]) <= 1);
const named = (got, want) => !!got && got.names.length === want.names.length && want.names.every((n, i) => got.names[i].text === n.text && got.names[i].title === n.title);
const inked = (got) => !!got && got.names.every((n) => n.weight === '700' && sameColour(n.colour, got.strong));

/* t: { page, call, check, shot, until, sleep, folder, root } */
async function run(t) {
  const { page, call, check, shot, until, sleep, folder, root } = t;
  const k = kit(t);
  const was = await k.channels();
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (id) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', id);
  const themed = async (f, kind) => !!await until(async () => (await f.evaluate((x) => document.body.classList.contains(x), kind)) || null, 15000, 200);
  const layout = (left) => call('await vscode.commands.executeCommand("vscode.setEditorLayout", { orientation: 0, groups: [{ size: arg }, { size: 1 - arg }] }); return true;', left);
  const log = path.join(root, 'claude-grant-hidden.jsonl');
  let id = '';
  let f = null;
  let placeWas;
  try {
    await k.standIn('Stand-in grant hidden', '', log);
    const trust = await k.trust(folder);
    check(!!trust && trust.trusted, 'the workspace folder is trusted for Claude Code, as Claude Code records it', trust);
    const c = await k.open();
    id = c.id;
    f = c.f;
    if (!check(!!f && (await f.evaluate(() => document.body.dataset.agent)) === 'Claude Code', 'New Claude Code Conversation opens a Claude Code chat page in a tab of its own', c.id)) return;
    /* No place chosen yet, whatever an earlier step chose: each grant is kept where its request suggests, the
       command's in this project, the read's for this session. */
    placeWas = await f.evaluate((key) => { const v = localStorage.getItem(key); localStorage.removeItem(key); return v; }, PLACE_KEY);
    const area = await page.evaluate((s) => { const e = document.querySelector(s); return e ? e.getBoundingClientRect().width : 0; }, EDITOR);
    let share = area > 0 ? Math.min(0.8, Math.max(0.15, WIDTH / area)) : 0.3;
    for (let i = 0; i < 3; i++) {
      await layout(share);
      const w = await until(async () => { const x = await f.evaluate(() => innerWidth); return Math.abs(x - share * area) < share * area * 0.2 ? x : null; }, 5000, 200) || await f.evaluate(() => innerWidth);
      if (Math.abs(w - WIDTH) <= 1) break;
      share = Math.min(0.8, Math.max(0.15, share * WIDTH / w));
    }
    await theme('Default Dark Modern');
    await themed(f, 'vscode-dark');
    const ask = async (words, what) => {
      const went = await k.send(f, log, `[turn:claude-grant-hidden] ${words}`);
      check(went && !!(await k.readIn(log, (w) => w.startsWith(`[turn:claude-grant-hidden] ${words}`))), `the message for ${what} goes to the stand-in program`, sentIn(log));
      return until(() => f.evaluate(readGrant), 30000, 300);
    };
    const idle = () => until(async () => (await f.evaluate(() => document.body.dataset.status || '')) === 'idle' || null, 30000, 300);
    const decline = async () => {
      await f.locator('.permission:not(.settled) .perm-actions > button[data-decision="deny"]').click();
      await idle();
    };

    /* ---------- a command, and a folder ---------- */
    const first = await ask('bash', 'a command with a hidden character');
    if (check(!!first, 'the turn asks to run a command, and its card offers to allow it from now on', first || await f.evaluate(() => document.body.innerText.slice(-400)))) {
      check(first.words === COMMAND.words, `the second answer reads "${COMMAND.words}"`, first.words);
      check(named(first, COMMAND), 'in bold, the command as the command box writes it, «U+202E», and the folder\'s last two names with <U+2066>, its tooltip the folder in full the same way', first.names);
      check(first.left.length === 0 && first.cardLeft.length === 0, 'none of those characters is left as it is on the card: in its words, its tooltips or what it says to a screen reader', { answer: first.left, card: first.cardLeft });
      check(first.boxed === 0, 'what is written out stands in the bold words as they are, with no box round it', first.boxed);
      check(inked(first), `the names are bold, 700, in the strong ink (${first.strong.join(',')})`, first.names);
      await shot('claude-grant-hidden-01-dark-command', { features: ['claude-grant-hidden'], part: EDITOR,
        expect: `A Claude Code chat tab about ${WIDTH} pixels wide in Dark Modern, with the card "Allow this bash command?". Its box holds "echo 'ab«U+202E»cd' > bidi.txt" with «U+202E» boxed, then "This command has hidden characters…". The second answer reads "2 Yes, allow echo 'ab«U+202E»cd' > bidi.txt for this project (just you), and lasting access to …/grant-check/x<U+2066>y/", the command and the folder in bold white, "this project (just you)" underlined, «U+202E» and <U+2066> written out in the bold words with no box round them. Nowhere on the card do letters read backwards: no "dc" before "ab", no "txt.idib".` });
      for (const [name, idOf, kind] of THEMES) {
        await theme(idOf);
        await themed(f, kind);
        const y = await until(async () => { const z = await f.evaluate(readGrant); return z && inked(z) ? z : null; }, 5000, 100) || await f.evaluate(readGrant);
        check(!!y && y.words === COMMAND.words && named(y, COMMAND) && y.left.length === 0 && inked(y),
          `${name}: the same words, the names bold in the theme's strong ink (${y ? y.strong.join(',') : ''})`, y);
        if (kind === 'vscode-light') await shot('claude-grant-hidden-02-light-command', { features: ['claude-grant-hidden'], part: EDITOR,
          expect: 'The same card in Light Modern: the second answer "2 Yes, allow echo \'ab«U+202E»cd\' > bidi.txt for this project (just you), and lasting access to …/grant-check/x<U+2066>y/", the command and the folder in bold near-black, «U+202E» and <U+2066> written out with no box round them; no letters reversed anywhere on the card.' });
      }
      await theme('Default Dark Modern');
      await themed(f, 'vscode-dark');
      await decline();
    }

    /* ---------- a path ---------- */
    const second = await ask('read', 'a read in a folder with a hidden character');
    if (check(!!second, 'the turn asks to read a file, and its card offers to allow reading the folder for this session', second || await f.evaluate(() => document.body.innerText.slice(-400)))) {
      check(second.words === READ.words && named(second, READ), `the second answer reads "${READ.words}", the rule in bold with <U+2066>`, second);
      check(second.left.length === 0, 'nothing in the second answer keeps the character as it is: its words, tooltips or what it says to a screen reader', second.left);
      check(second.boxed === 0 && inked(second), 'with no box round it, bold in the strong ink', second.names);
      await shot('claude-grant-hidden-03-dark-path', { features: ['claude-grant-hidden'], part: EDITOR,
        expect: 'A Claude Code card in Dark Modern asking to read note.txt. Its second answer reads "2 Yes, allow //tmp/grant-check/x<U+2066>y/** for this session", the rule in bold white with <U+2066> written out and no box round it, "this session" underlined.' });
      await decline();
    }
  } finally {
    if (f && placeWas !== undefined) await f.evaluate(([key, v]) => { if (v === null) localStorage.removeItem(key); else localStorage.setItem(key, v); }, [PLACE_KEY, placeWas]).catch(() => {});
    await theme(themeWas || 'Default Dark Modern').catch(() => {});
    await call('await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return true;').catch(() => {});
    if (id) await k.close(id);
    await k.putBack(was).catch(() => {});
    await sleep(500);
  }
}

module.exports = { run, readGrant, GRANT };
