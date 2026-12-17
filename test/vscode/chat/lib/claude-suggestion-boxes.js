// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Where Claude Code's prompt suggestion shows, for test/vscode/chat/run.js, on the stand-in claude program
 * (lib/t3-replies-common.js, helper/stand-in-turns/claude-suggestion-boxes.js), as on the Claude Code panel: only in
 * the message box, and only while it is empty and the conversation idle. The program sends a suggestion after each turn,
 * and one again while a request waits, as one that comes late does:
 *   idle after a turn             the box's placeholder is the suggestion, drawn inside the box where its words start
 *   a Write's request card        the box for what to do instead is empty with its own placeholder, in the panel's
 *                                 quiet ink (Dark Modern and Light Modern), its row holding only its key; nothing on the
 *                                 card says the suggestion; the message box says Queue another message…
 *   a question card, Other picked the Other box is empty with its own placeholder; nothing on the card says the
 *                                 suggestion
 * The theme and the channel setting are put back as they were.
 */
const common = require('./t3-replies-common');
const { BOXES } = require('../helper/stand-in-turns/claude-suggestion-boxes');
const { pointerAway } = require('./pointer-away');

const DARK = 'Default Dark Modern';
const LIGHT = 'Default Light Modern';
const TAG = '[turn:claude-suggestion-boxes]';
const DENY = 'Tell Claude what to do instead';
const BUSY = 'Queue another message…';

/* The message box, the placeholder the page draws in it, and the open request or question card with its boxes. */
function readBoxes(words) {
  const r1 = (n) => Math.round(n * 10) / 10;
  const box = (e) => { if (!e) return null; const b = e.getBoundingClientRect(); return { left: r1(b.left), right: r1(b.right), top: r1(b.top), bottom: r1(b.bottom), width: r1(b.width), height: r1(b.height) }; };
  /* The colour `value` comes to on this page. */
  const colour = (value) => { const p = document.createElement('span'); p.style.color = value; document.body.append(p); const c = getComputedStyle(p).color; p.remove(); return c; };
  const input = document.getElementById('input');
  const hint = document.querySelector('#composer .input-hint');
  /* The layer's words, without the Tab key drawn after a suggestion. */
  const said = (h) => [...h.childNodes].filter((n) => !(n.classList && n.classList.contains('input-hint-tab'))).map((n) => n.textContent).join('');
  const card = document.querySelector('#log .permission:not(.settled)');
  const ask = document.querySelector('.question.cc-ask:not(.settled)');
  const deny = card && card.querySelector('.perm-deny');
  const row = card && card.querySelector('.perm-deny-row');
  const other = ask && ask.querySelector('.q-other');
  const has = (e) => !!e && (e.innerText.includes(words) || [...e.querySelectorAll('input, textarea, [contenteditable]')].some((x) => (x.value || x.textContent || '').includes(words) || (x.placeholder || '').includes(words)));
  return {
    status: document.body.dataset.status || '', theme: document.body.className.match(/vscode-(dark|light|high-contrast)/)?.[1] || '', quiet: colour('var(--cc-quiet)'),
    input: { placeholder: input.placeholder, value: input.value, box: box(input), padLeft: parseFloat(getComputedStyle(input).paddingLeft), padTop: parseFloat(getComputedStyle(input).paddingTop) },
    composer: box(document.getElementById('composer')),
    hint: hint ? { text: said(hint), shown: getComputedStyle(hint).display !== 'none', box: box(hint) } : null,
    card: card ? { box: box(card), says: has(card), deny: deny && { value: deny.value, placeholder: deny.placeholder, shown: !!deny.getClientRects().length, box: box(deny),
      hint: getComputedStyle(deny, '::placeholder').color }, row: row && { text: row.innerText.trim(), box: box(row) } } : null,
    ask: ask ? { box: box(ask), says: has(ask), other: other && { value: other.value, placeholder: other.placeholder, shown: !!other.getClientRects().length, box: box(other) } } : null,
  };
}

/* t: { page, call, check, shot, until, sleep, folder, root } */
async function run(t) {
  const { page, call, check, shot, until, sleep } = t;
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (name) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', name);
  await theme(DARK);
  const c = await common.open(t, 'suggestion-boxes');
  if (!c) { await theme(themeWas === undefined ? null : themeWas).catch(() => {}); return; }
  const read = () => c.f.evaluate(readBoxes, BOXES.suggestion);
  const near = (a, b) => Math.abs(a - b) <= 0.5;
  /* Waits for the idle box to show the suggestion. */
  const idleWithSuggestion = () => until(async () => { const v = await read(); return v.status === 'idle' && v.input.placeholder === BOXES.suggestion && v.hint && v.hint.text === BOXES.suggestion ? v : null; }, 20000, 200);
  try {
    await c.send(`${TAG} reply`);
    const first = await c.ended(BOXES.reply);
    check(!!first, 'the first turn ends with its reply', first && first.log.slice(-300));
    const idle = await idleWithSuggestion() || await read();
    check(idle.input.placeholder === BOXES.suggestion && idle.input.value === '', 'after the turn the empty message box takes the suggestion as its placeholder', idle.input);
    const h = idle.hint && idle.hint.box, ib = idle.input.box;
    check(!!h && idle.hint.shown && idle.hint.text === BOXES.suggestion && near(h.left, ib.left + idle.input.padLeft) && near(h.top, ib.top + idle.input.padTop)
      && h.right <= idle.composer.right + 0.5 && h.bottom <= idle.composer.bottom + 0.5,
    'the page draws it inside the message box, where the box\'s words start', { hint: idle.hint, input: idle.input, composer: idle.composer });
    await pointerAway(page, c.f, until);
    await shot('suggestion-boxes-01-idle', { features: ['claude-suggestion-boxes'], part: common.EDITOR,
      expect: `A Claude Code conversation in a dark theme: the message "${TAG} reply" and the reply "${BOXES.reply}"; at the foot of the page the empty message box shows, in grey placeholder letters, "${BOXES.suggestion}". Nothing else on the page shows those words.` });

    await c.send(`${TAG} write`);
    const card = await until(async () => { const v = await read(); return v.card && v.card.deny && v.card.deny.shown ? v : null; }, 30000, 200);
    if (!check(!!card, "the Write's request card opens with its box for what to do instead", await read())) return;
    for (const which of [DARK, LIGHT]) {
      const tag = which === DARK ? 'dark' : 'light';
      if (which === LIGHT) { await theme(LIGHT); await until(async () => (await read()).theme === 'light' || null, 10000, 200); await sleep(400); }
      const v = await read();
      const d = v.card.deny;
      check(d.value === '' && d.placeholder === DENY && v.card.row.text === '4',
        `${tag}: the box for what to do instead is empty, with its own placeholder, and its row holds only its key`, v.card);
      check(d.hint === v.quiet, `${tag}: its placeholder is in the panel's quiet ink`, { hint: d.hint, quiet: v.quiet });
      check(d.box.left >= v.card.row.box.left - 0.5 && d.box.right <= v.card.row.box.right + 0.5 && d.box.top >= v.card.row.box.top - 0.5 && d.box.bottom <= v.card.row.box.bottom + 0.5,
        `${tag}: the box is inside its row`, { deny: d.box, row: v.card.row.box });
      check(!v.card.says, `${tag}: nothing on the request card says the suggestion, which came again while it waits`, v.card);
      check(v.input.placeholder === BUSY && v.hint && v.hint.text === BUSY, `${tag}: the message box says ${BUSY} while the turn runs`, { input: v.input, hint: v.hint });
      await pointerAway(page, c.f, until);
      const opts = { features: ['claude-suggestion-boxes'], part: common.EDITOR,
        expect: `A Write's request card in a ${tag} theme, "Allow write to drink.txt?", with the diff of drink.txt open beside the chat; its three numbered answers, and under them the box numbered 4 showing only its grey placeholder "${DENY}"; the message box under the card says "${BUSY}". The words "${BOXES.suggestion}" are nowhere on the card or in the box.` };
      if (which === DARK) await shot('suggestion-boxes-02-card-dark', opts);
      else await shot('suggestion-boxes-02-card-light', opts);
    }
    await theme(DARK);
    await c.f.locator('.permission:not(.settled) .perm-actions > button[data-decision]').first().click();
    const written = await c.ended(BOXES.written);
    check(!!written, 'with the Write allowed, the turn ends with its reply', written && written.log.slice(-300));
    const again = await idleWithSuggestion();
    check(!!again, 'the idle message box shows the suggestion again', again ? again.input : await read());

    await c.send(`${TAG} ask`);
    const asked = await until(async () => { const v = await read(); return v.ask && v.ask.other ? v : null; }, 30000, 200);
    if (!check(!!asked, 'the question card opens, with an Other row', await read())) return;
    await c.f.locator('.question.cc-ask:not(.settled) .q-other-row').first().click();
    const other = await until(async () => { const v = await read(); return v.ask && v.ask.other && v.ask.other.shown ? v : null; }, 10000, 200) || await read();
    const o = other.ask && other.ask.other;
    check(!!o && o.shown && o.value === '' && o.placeholder === 'Type your answer…', 'with Other picked, its box is empty with its own placeholder', other.ask);
    check(!!other.ask && !other.ask.says, 'nothing on the question card says the suggestion', other.ask);
    check(other.input.placeholder === BUSY, `the message box says ${BUSY} while the question waits`, other.input);
    await pointerAway(page, c.f, until);
    await shot('suggestion-boxes-03-other', { features: ['claude-suggestion-boxes'], part: common.EDITOR,
      expect: `A question card "Which drink?" in a dark theme with Tea, Coffee and Other, Other picked and under it an empty box showing only its grey placeholder "Type your answer…"; the message box under the card says "${BUSY}". The words "${BOXES.suggestion}" are nowhere on the card or in the box.` });
    await c.f.fill('.question.cc-ask:not(.settled) .q-other', 'Water');
    await c.f.locator('.question.cc-ask:not(.settled) .perm-actions button.q-submit').first().click().catch(() => {});
    const answered = await c.ended(BOXES.answered);
    check(!!answered, 'the question answered, the turn ends with its reply', answered && answered.log.slice(-300));
    common.drewCleanly(check, answered || await c.state(), 'the suggestion turns');
  } finally {
    await theme(themeWas === undefined ? null : themeWas).catch(() => {});
    await c.close();
  }
}

module.exports = { run, readBoxes };
