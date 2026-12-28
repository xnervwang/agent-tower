// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * An MCP server's form on a Claude Code page, as in the Claude Code panel's new look, for test/vscode/chat/run.js on
 * the stand-in claude program (lib/t2-cards.js, helper/stand-in-turns/claude-mcp-form-card.js).
 *
 * The turn calls an MCP tool whose server asks for the statement's currency. In Dark 2026, Light 2026 and the dark high
 * contrast theme the card says "MCP server "ledger" asks for your input", the server's words under it in the card's
 * read ink rather than a request note's grey, and Send and Decline side by side on one line at the card's left, 8px
 * apart, each at least 91px wide and 28px high with its words in the middle at the regular weight; Send in the main
 * button's colours (chat.css --at-main-button-fill and --at-main-button-text: the page's deeper orange with white words
 * outside a high contrast theme, the theme's button colours in one), Decline in the quiet button's words on a control's fill inside the quiet button's 1px edge; the
 * field's name in the primary ink at a weight of 500, a pixel under the chat's text. Once a currency is picked and Send
 * is pressed, the card goes away and the turn ends with the currency the server was given. Colours are compared with
 * what the page's own names for them resolve to on the card, lengths within half a pixel. The theme is put back as it
 * was.
 */
const C = require('./t2-cards');

const MESSAGE = '[turn:claude-mcp-form-card] Import the statement.';
const THEMES = [['Dark 2026', 'dark'], ['Light 2026', 'light'], ['Default High Contrast', 'high-contrast']];
const NEAR = 0.5;
const near = (a, b) => typeof a === 'number' && typeof b === 'number' && Math.abs(a - b) <= NEAR;
const CARD = '#log > .permission.cl-mcp-form-card:not(.settled)';

/* The page's theme and its open form card: its title, its words with their colour and what the read ink and a note's
   grey resolve to on the card, and its two buttons with their boxes, weights and colours beside what the button names
   resolve to there; null for the card when none is open. */
function readForm(sel) {
  const r2 = (n) => Math.round(n * 100) / 100;
  const b = document.body.classList;
  const out = { theme: b.contains('vscode-high-contrast-light') ? 'high-contrast-light' : b.contains('vscode-high-contrast') ? 'high-contrast' : b.contains('vscode-light') ? 'light' : 'dark', card: null };
  const card = [...document.querySelectorAll(sel)].find((c) => c.getClientRects().length);
  if (!card) return out;
  const probe = (prop, value) => { const p = document.createElement('div'); p.style.setProperty(prop, value); card.append(p); const v = getComputedStyle(p).getPropertyValue(prop); p.remove(); return v; };
  const box = (n) => { const r = n.getBoundingClientRect(); return { left: r2(r.left), right: r2(r.right), top: r2(r.top), bottom: r2(r.bottom), width: r2(r.width), height: r2(r.height) }; };
  const words = card.querySelector('.cl-mcp-message');
  const buttons = [...card.querySelectorAll(':scope > .perm-actions > button')].filter((x) => !x.hidden && x.getClientRects().length).map((x) => {
    const s = getComputedStyle(x);
    const t = x.firstChild && x.firstChild.nodeType === 3 ? (() => { const g = document.createRange(); g.selectNodeContents(x); const r = g.getBoundingClientRect(); return { left: r2(r.left), right: r2(r.right) }; })() : null;
    return { text: x.textContent.trim(), primary: x.classList.contains('primary'), ...box(x), words: t, weight: Number(s.fontWeight), color: s.color, bg: s.backgroundColor, border: s.borderTopColor };
  });
  out.card = {
    title: (card.querySelector('.perm-title') || {}).textContent || '',
    words: words ? { text: words.textContent, color: getComputedStyle(words).color, ...box(words) } : null,
    read: probe('color', 'var(--cc-ink-read)'), quiet: probe('color', 'var(--cc-quiet)'),
    main: { color: probe('color', 'var(--at-main-button-text)'), bg: probe('background-color', 'var(--at-main-button-fill)') },
    second: { color: probe('color', 'var(--at-quiet-button-text)'), bg: probe('background-color', 'var(--at-fill-control)'), edge: probe('color', 'var(--at-quiet-button-border)'),
      raised: probe('background-color', 'var(--at-raised)') },
    buttons,
    name: (() => { const n = card.querySelector('.cl-mcp-label'); if (!n) return null; const s = getComputedStyle(n); return { text: n.textContent, size: s.fontSize, weight: Number(s.fontWeight), color: s.color }; })(),
    primary: probe('color', 'var(--cc-primary)'), nameSize: probe('font-size', 'calc(var(--vscode-chat-font-size, 13px) - 1px)'),
  };
  return out;
}

/* t: { page, call, check, shot, until, frameWith, folder, root } */
async function run(t) {
  const { call, check, shot, until } = t;
  const { FORM } = C.turnOf('claude-mcp-form-card');
  const themeWas = await call('return vscode.workspace.getConfiguration("workbench").inspect("colorTheme").globalValue;');
  const setTheme = (id) => call('await vscode.workspace.getConfiguration("workbench").update("colorTheme", arg === null ? undefined : arg, vscode.ConfigurationTarget.Global); return true;',
    id === undefined ? null : id);
  const conv = await C.open(t, { channel: 'Stand-in MCP form card' });
  if (!conv) return;
  const { f } = conv;
  const read = () => f.evaluate(readForm, CARD);
  /* Send then Decline, side by side on one line at the words' left, 8px apart, each at least 91px wide and 28px high,
     its words in the middle at the regular weight, in the colours the button names resolve to. */
  const laidOut = (x) => {
    const c = x.card;
    if (!c || !c.words || c.buttons.length !== 2) return false;
    const [send, no] = c.buttons;
    const middle = (b) => !!b.words && near(b.words.left - b.left, b.right - b.words.right);
    return send.text === 'Send' && send.primary && no.text === 'Decline' && near(send.top, no.top) && near(send.left, c.words.left) && near(no.left - send.right, 8)
      && c.buttons.every((b) => b.width >= 91 - NEAR && near(b.height, 28) && b.weight === 400 && middle(b))
      /* In a light theme Decline is on the card's raised surface, where every MCP card's other answers are. */
      && send.color === c.main.color && send.bg === c.main.bg && no.color === c.second.color && no.bg === (x.theme === 'light' ? c.second.raised : c.second.bg) && no.border === c.second.edge;
  };
  const readInk = (x) => !!x.card && !!x.card.words && x.card.words.color === x.card.read && (x.theme.startsWith('high-contrast') || x.card.read !== x.card.quiet);
  let changedTheme = false;
  try {
    await C.send(f, MESSAGE);

    // MF1. The form's card, in each theme.
    const first = await until(async () => { const x = await read(); return x.card ? x : null; }, 30000, 200) || await read();
    if (!check(!!first.card && first.card.title.includes(`MCP server “${FORM.server}” asks for your input`) && !!first.card.words && first.card.words.text === FORM.message,
      'the MCP tool\'s server asks with its form card, whose title names the server, with its message under it', first.card && { title: first.card.title, words: first.card.words })) return;
    for (const [themeName, tag] of THEMES) {
      changedTheme = true;
      await setTheme(themeName);
      const x = await until(async () => { const v = await read(); return v.theme === tag && laidOut(v) && readInk(v) ? v : null; }, 20000, 200) || await read();
      console.log(`  info  claude-mcp-form-card ${themeName}: ${JSON.stringify(x.card && { words: x.card.words && x.card.words.color, read: x.card.read, quiet: x.card.quiet, buttons: x.card.buttons.map((b) => ({ text: b.text, left: b.left, top: b.top, width: b.width, height: b.height, weight: b.weight, color: b.color, bg: b.bg, border: b.border })) })}`);
      check(readInk(x), `${themeName}: the server's words are in the card's read ink, not a request note's grey`,
        x.card && { words: x.card.words && x.card.words.color, read: x.card.read, quiet: x.card.quiet });
      check(laidOut(x), `${themeName}: Send and Decline side by side at the card's left, 8px apart, each at least 91px wide and 28px high, its words in the middle at the regular weight, Send in the main button's colours, Decline in the quiet button's words on a control's fill inside the quiet button's edge`,
        x.card && { words: x.card.words, buttons: x.card.buttons, main: x.card.main, second: x.card.second });
      const nm = x.card && x.card.name;
      check(!!nm && nm.weight === 500 && nm.size === x.card.nameSize && nm.color === x.card.primary,
        `${themeName}: the field's name is in the primary ink at a weight of 500, a pixel under the chat's text`, x.card && { name: nm, primary: x.card.primary, size: x.card.nameSize });
      if (tag === 'dark') {
        await shot('claude-mcp-form-card-01-dark', { features: ['claude-mcp-form-card'], part: C.EDITOR,
          expect: 'A Claude Code chat tab in Dark 2026 with a card over the message box: the bold title "MCP server “ledger” asks for your input", under it "Which currency is the statement in?" in light text as bright as the reply\'s words, a "Currency" list showing "Choose…", and under it two small buttons side by side at the left: a "Send" filled in Claude\'s deeper orange and a dark grey "Decline" a little lighter than the card, with a thin grey edge. Not: a blue edge round Decline, Send and Decline as two bars across the whole card one above the other, the question in dim grey.' });
      } else if (tag === 'light') {
        await shot('claude-mcp-form-card-02-light', { features: ['claude-mcp-form-card'], part: C.EDITOR,
          expect: 'The same card in Light 2026: the question in dark text, the "Send" in Claude\'s deeper orange with white words and a light grey "Decline" side by side at the card\'s left under the "Currency" list. Not: two full-width bars, the question in light grey.' });
      }
    }
    await setTheme('Dark 2026');
    await until(async () => { const v = await read(); return v.theme === 'dark' && laidOut(v) ? v : null; }, 20000, 200);

    // MF2. A currency picked and sent: the card goes away and the server gets the currency.
    await f.selectOption(`${CARD} select`, FORM.choices[0]).catch(() => {});
    await C.tap(f, `${CARD} > .perm-actions > button.primary`);
    const ended = await until(async () => { const r = await f.evaluate(C.readCards); return r.status === 'idle' && r.log.includes(`${FORM.done} ${FORM.choices[0]}.`) ? r : null; }, 30000, 300);
    const after = await read();
    check(!after.card, 'once sent, the form\'s card goes away', after.card);
    check(!!ended && !ended.broken.length && !C.BROKEN.test(ended.log) && !ended.errors.length, `the turn ends with the currency the server was given, ${FORM.choices[0]}, the page logging no error`,
      ended ? { broken: ended.broken, errors: ended.errors } : null);
  } finally {
    if (changedTheme) await setTheme(themeWas).catch(() => {});
    await t.page.mouse.move(5, 5).catch(() => {});
    await conv.close();
  }
}

module.exports = { run, readForm };
