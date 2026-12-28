// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The answers of Claude Code's card for a chain of commands, for test/vscode/chat/run.js on the stand-in claude program
 * (helper/stand-in-turns/claude-chain-answers.js), as the Claude Code panel's new look draws them. For a chain of 23
 * commands the program suggests nothing to keep, and the card has no answer that allows the call from now on: Yes 1
 * (lit) and No 2 with Esc at its right, then the box for other words 3, the rows of one height, Yes and No clear of
 * each other and the box clear under No, Yes in the main button's colours and No in the card's ink on no fill, in Dark Modern and Light
 * Modern; 3 puts the focus in the box, 4 answers nothing and 2 says No. For a chain of 5, for which the program
 * suggests a rule for each command, the card has its three answers again, the second "Yes, allow ..." and 2, No 3 and
 * the box 4. Read from getComputedStyle and the rows' boxes, each colour against the theme's variable as the page
 * resolves it and positions within half a pixel; each theme waited for until the page has its class. The theme,
 * the channel setting and the tab are put back as they were.
 */
const path = require('path');
const { kit, sentIn } = require('./t1-menu');
const { CHAIN } = require('../helper/stand-in-turns/claude-chain-answers');

const EDITOR = '#workbench\\.parts\\.editor';
const TAG = '[turn:claude-chain-answers]';
/* [name, theme, the class the page's body has in it]. */
const THEMES = Object.freeze([
  ['dark', 'Default Dark Modern', 'vscode-dark'],
  ['light', 'Default Light Modern', 'vscode-light'],
]);
const CARD = '#log .permission:not(.settled)';

/* In the page: the open request card's command, its answer list's rows shown (each answer's decision, words, number
   (its key, which the stylesheet writes before it), box and colours; the box for other words' number and placeholder),
   the list's gap, the colours the theme's
   variables resolve to on the card, where the focus is, and the body's classes. */
function readAnswers() {
  const vis = (e) => !!e && e.getClientRects().length > 0;
  const card = [...document.querySelectorAll('#log .permission:not(.settled)')].find(vis);
  if (!card) return null;
  const list = card.querySelector(':scope > .perm-actions');
  if (!vis(list)) return null;
  const what = card.querySelector('.perm-what');
  const probe = document.createElement('span');
  card.appendChild(probe);
  const resolve = (prop, v) => { probe.style[prop] = v; const out = getComputedStyle(probe)[prop]; probe.style[prop] = ''; return out; };
  const vars = { fill: resolve('backgroundColor', 'var(--at-main-button-fill)'), text: resolve('color', 'var(--at-main-button-text)'),
    ink: resolve('color', 'var(--at-ink-read)'), none: resolve('backgroundColor', 'transparent') };
  probe.remove();
  const at = document.activeElement;
  return {
    body: document.body.className, command: what ? what.textContent : '', gap: getComputedStyle(list).rowGap, listWidth: list.getBoundingClientRect().width,
    em: parseFloat(getComputedStyle(document.body).getPropertyValue('--vscode-chat-font-size')) || 13,
    text: card.innerText, vars, focus: at ? (at.classList.contains('perm-deny') ? 'box' : at === card ? 'card' : at.tagName.toLowerCase()) : '',
    rows: [...list.children].filter(vis).map((e) => {
      const b = e.getBoundingClientRect(), s = getComputedStyle(e);
      const box = e.querySelector('input.perm-deny');
      const key = e.querySelector('.perm-key');
      return { decision: e.dataset.decision || '', box: !!box, words: e.dataset.decision ? (e.querySelector('.perm-words') || e).textContent.trim() : '',
        number: e.dataset.decision ? e.dataset.key || '' : key ? key.textContent : '',
        key: e.dataset.key || '', esc: e.dataset.esc || '', placeholder: box ? box.placeholder : '',
        top: b.top, bottom: b.bottom, height: b.height, width: b.width, over: parseFloat(s.marginTop) || 0,
        background: s.backgroundColor, color: s.color };
    }),
  };
}

const SP = require('./screen-px');
let PX = 1;
/* A tolerance of `d` pixels, or one screen pixel where the window is zoomed out and that is more (screen-px.js). */
const tol = (d) => (PX > 1 ? Math.max(d, PX) : d);
const near = (a, b, d = 0.5) => SP.near(a, b, PX, d);
const r2 = (v) => Math.round(v * 100) / 100;
/* The space between each row and the one before it, less the row's own margin over it. */
const spaces = (x) => x.rows.slice(1).map((r, i) => r2(r.top - x.rows[i].bottom - r.over));
/* Whether the answers of `x` are rows of one height, a line and a half of the chat's words to three, the list's width,
   each answer clear of the one before it and as far from it as the others are, and the box for other words clear
   under the last answer and not far from it. */
const evenRows = (x, box) => {
  const gaps = spaces(x);
  const between = gaps.slice(0, -1), under = gaps[gaps.length - 1] + box.over;
  return x.rows.every((r) => near(r.height, x.rows[0].height, 1) && r.height >= 1.5 * x.em && r.height <= 3 * x.em && near(r.width, x.listWidth))
    && between.every((g) => g >= -tol(0.5) && near(g, between[0], 1)) && under >= -tol(0.5) && under <= 2 * x.em;
};
const brief = (x) => x && x.rows.map((r) => ({ decision: r.decision || (r.box ? 'box' : ''), words: r.words, number: r.number, top: r2(r.top), height: r2(r.height), background: r.background, color: r.color }));

/* t: { page, call, check, shot, until, folder, root } */
async function run(t) {
  PX = await SP.screenPx(t.page);
  const { page, call, check, shot, until, folder, root } = t;
  const k = kit(t);
  const was = await k.channels();
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (id) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', id);
  const log = path.join(root, 'claude-chain-answers.jsonl');
  let id = '', f = null;
  try {
    await k.standIn('Stand-in chain answers', '', log);
    const trust = await k.trust(folder);
    check(!!trust && trust.trusted, 'the workspace folder is trusted for Claude Code, as Claude Code records it', trust);
    const c = await k.open();
    id = c.id;
    f = c.f;
    if (!check(!!f && (await f.evaluate(() => document.body.dataset.agent)) === 'Claude Code', 'New Claude Code Conversation opens a Claude Code chat page in a tab of its own', c.id)) return;
    const inTheme = ([, idOf, kind]) => theme(idOf).then(() => until(() => f.evaluate((x) => document.body.classList.contains(x) || null, kind), 15000, 100));
    const idle = () => until(async () => (await f.evaluate(() => document.body.dataset.status || '')) === 'idle' || null, 30000, 200);
    /* The open card once its command is `command`'s: it ends with the chain's last file, and goes no further. */
    const last = (command) => command.split(' ').pop();
    const cardFor = (command) => until(async () => { const x = await f.evaluate(readAnswers); const c = x ? x.command.replace(/\s+/g, ' ').trim() : ''; return c.endsWith(last(command)) ? x : null; }, 30000, 200);

    /* ---------- a chain of 23: the program suggests nothing to keep ---------- */
    const went = await k.send(f, log, `${TAG} long`);
    check(went && !!(await k.readIn(log, (w) => w.startsWith(TAG))), 'the message goes to the stand-in program', sentIn(log));
    if (!check(!!(await cardFor(CHAIN.long)), 'the turn asks to run a chain of 23 commands', await f.evaluate(readAnswers))) return;
    for (const th of THEMES) {
      const [name] = th;
      const on = await inTheme(th);
      const x = on ? await f.evaluate(readAnswers) : null;
      if (!check(!!x && x.command.includes('notes/q/a22'), `${name}: the page follows the theme, the card for the chain still open`, x ? brief(x) : { theme: name })) continue;
      const answers = x.rows.filter((r) => r.decision);
      const box = x.rows.find((r) => r.box);
      check(answers.map((r) => [r.decision, r.words, r.key, r.number]).join('|') === 'allowOnce,Yes,1,1|deny,No,2,2' && answers[1].esc === 'Esc',
        `${name}: the card's answers are Yes 1 and No 2, with Esc at No's right, and no answer that allows the call from now on`, brief(x));
      check(!!box && box.number === '3' && box.placeholder === 'Tell Claude what to do instead' && x.rows.length === 3 && x.rows[2] === box,
        `${name}: the box for other words comes next, numbered 3`, brief(x));
      check(!/don['’]t ask again/.test(x.text), `${name}: nothing on the card reads "Yes, and don't ask again"`, x.text);
      check(!!box && evenRows(x, box),
        `${name}: the rows of one height and the list's width, Yes and No clear of each other, the box clear under No and close to it`, { gap: x.gap, spaces: spaces(x), over: box && box.over, rows: brief(x), width: r2(x.listWidth), em: x.em });
      check(answers[0].background === x.vars.fill && answers[0].color === x.vars.text && answers[1].background === x.vars.none && answers[1].color === x.vars.ink,
        `${name}: Yes in the main button's fill and words, No in the card's ink on no fill, as the theme's variables resolve`, { vars: x.vars, rows: brief(x) });
      if (name === 'dark') {
        await shot('claude-chain-answers-01-dark', { features: ['claude-chain-answers'], part: EDITOR,
          expect: 'A Claude Code chat tab in Dark Modern with the card "Allow this bash command?" over the message box, its box holding the chain "mkdir -p notes/q/a00 && touch notes/q/a01 && ..." up to "touch notes/q/a22" and under it "Make the notes folder and its files". Under that, three rows only: "1 Yes" filled in Claude\'s deeper orange with white words, a thin ring of the theme\'s blue focus colour at its edge, "2 No" with "Esc" at its right, then "3 Tell Claude what to do instead" in a box of its own. Not wanted: a row "Yes, and don\'t ask again", or the box numbered 4.' });
      } else {
        await shot('claude-chain-answers-02-light', { features: ['claude-chain-answers'], part: EDITOR,
          expect: 'The same card in Light Modern (white ground): "1 Yes" filled in Claude\'s deeper orange with white words, a thin ring of the theme\'s blue focus colour at its edge, "2 No" in dark words with "Esc" at its right, then "3 Tell Claude what to do instead". Not wanted: a row "Yes, and don\'t ask again", or the box numbered 4.' });
      }
    }
    await inTheme(THEMES[0]);
    /* The focus put on the card itself, as a keyboard user reaches it (chat.js, claude-card-states.js), with no pointer
       over its answers. */
    const toCard = () => f.evaluate((sel) => { const c = document.querySelector(sel); if (c) c.focus(); }, CARD);
    await toCard();
    await page.keyboard.press('3');
    const inBox = await until(async () => ((await f.evaluate(readAnswers)) || {}).focus === 'box' || null, 5000, 100);
    check(!!inBox, '3 puts the focus in the box for other words', await f.evaluate(readAnswers));
    await toCard();
    const onCard = await until(async () => ((await f.evaluate(readAnswers)) || {}).focus === 'card' || null, 5000, 100);
    await page.keyboard.press('4');
    const after4 = await f.evaluate(readAnswers);
    check(!!onCard && !!after4 && after4.focus === 'card' && after4.command.includes('notes/q/a22'), '4 answers nothing: the card stays open with the focus on it', after4 && { focus: after4.focus });
    await page.keyboard.press('2');
    const denied = await until(async () => (await f.evaluate(() => document.querySelectorAll('#log .permission.settled.decision-deny').length)) > 0 || null, 15000, 100);
    check(!!denied, '2 says No', await f.evaluate(() => document.body.innerText.slice(-300)));
    check(!!(await idle()), 'the turn ends once the chain is refused', await f.evaluate(() => document.body.innerText.slice(-300)));

    /* ---------- a chain of 5: the program suggests a rule for each command ---------- */
    const went2 = await k.send(f, log, `${TAG} short`);
    check(went2, 'the second message goes to the stand-in program', sentIn(log));
    const y = await cardFor(CHAIN.short);
    if (!check(!!y, 'the turn asks to run a chain of 5 commands', y ? brief(y) : await f.evaluate(readAnswers))) return;
    const answers = y.rows.filter((r) => r.decision);
    check(answers.map((r) => [r.decision, r.number].join(',')).join('|') === 'allowOnce,1|allowSession,2|deny,3' && answers[1].words.startsWith('Yes, allow ') && answers[1].words.includes('mkdir -p notes/q/a00'),
      'its card has its three answers: Yes 1, "Yes, allow mkdir -p notes/q/a00 ..." 2 and No 3', brief(y));
    const box = y.rows.find((r) => r.box);
    check(!!box && box.number === '4' && evenRows(y, box),
      'the box for other words is 4, the answers clear of each other and evenly apart, the box clear under No and close to it', { spaces: spaces(y), rows: brief(y), em: y.em });
    await shot('claude-chain-answers-03-five', { features: ['claude-chain-answers'], part: EDITOR,
      expect: 'A Claude Code chat tab in Dark Modern with the card "Allow this bash command?" for "mkdir -p notes/q/a00 && touch notes/q/a01 && ... && touch notes/q/a04". Under it four rows: "1 Yes" filled in Claude\'s deeper orange with white words, a thin ring of the theme\'s blue focus colour at its edge, "2 Yes, allow mkdir -p notes/q/a00 ..." with the rest of what it allows and "this project (just you)" underlined, and an arrow at its right, "3 No" with "Esc" at its right, then "4 Tell Claude what to do instead". Not wanted: the second row reading "Yes, and don\'t ask again".' });
    await f.locator(`${CARD} .perm-actions > button[data-decision]`).first().click();
    const done = await idle();
    const said = done ? await f.evaluate((w) => document.getElementById('log').innerText.includes(w), CHAIN.done) : false;
    check(!!done && said, `the turn ends once the chain is allowed, with "${CHAIN.done}"`, await f.evaluate(() => document.body.innerText.slice(-300)));
  } finally {
    await theme(themeWas || 'Default Dark Modern').catch(() => {});
    if (id) await k.close(id);
    await k.putBack(was).catch(() => {});
  }
}

module.exports = { run, readAnswers };
