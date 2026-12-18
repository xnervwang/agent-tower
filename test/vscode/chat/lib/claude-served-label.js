// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The name the model button under a Claude Code page's message box gives once a reply came from another model than
 * the one picked, for test/vscode/chat/run.js, on the stand-in claude program (lib/t3-replies-common.js) with the
 * profile stand-in-profiles/claude-served-label.js, which lists models as Claude Code lists them on Bedrock, its Default
 * resolving to Opus 5.5's inference profile, and the turn stand-in-turns/claude-served-label.js, whose answer names the
 * model it came from. As the Claude Code panel's button names it (chat/media/claude-model-name.js):
 *   Default picked                         "Opus 5.5 Medium"
 *   a reply from claude-opus-4-8           "Opus 4.8 Medium": another Opus than the one the Default resolves to
 *   a reply from claude-opus-5-5           "Opus 5.5 Medium" again: the model the Default resolves to, by another id
 *   a reply from claude-sonnet-5-5         "Sonnet 5.5 Medium": a model of another family
 *   Sonnet picked                          "Sonnet 5.5 Medium" at once: a reply from before the pick no longer counts
 *   a reply from claude-sonnet-4-6         "Sonnet 4.6 Medium": another Sonnet than the one Sonnet resolves to
 *   Sonnet picked again                    "Sonnet 5.5 Medium" at once: a pick of the same row leaves the reply out too
 * with the name in the theme's text colour and the effort in its quiet one, as before any reply, in a dark theme and
 * then a light one. Then in a second conversation whose program reads nothing for SLOW_MS after it starts, holds its
 * answer to set_model until the step lets it go (claude-stand-in.js CLAUDE_STAND_IN_START_MS, CLAUDE_STAND_IN_HOLD) and
 * lists one more model than the first one's, so that the pages list the models again as it starts, Sonnet is picked
 * before the program has said which model it runs and is let go once it has: the list then checks Sonnet and no other
 * row, and Default picked from it is sent to the program and named "Opus 5.5 Medium", as a pick of a row not in use. The
 * channel setting, the theme and the tabs are put back as they were.
 */
const fs = require('fs');
const path = require('path');
const common = require('./t3-replies-common');
const { replyOf } = require('../helper/stand-in-turns/claude-served-label');
const { pointerAway } = require('./pointer-away');

const PROFILE = 'claude-served-label';
const DARK = 'Default Dark Modern';
const LIGHT = 'Default Light Modern';
const DEFAULT = 'claude/default';
const SONNET = 'claude/us.anthropic.claude-sonnet-5-5';
/* How long the second conversation's program reads nothing after it starts. */
const SLOW_MS = 5000;

/* In the page: the model button's words, the model it is on, the theme, its two parts' looks with the colours the
   theme's tokens resolve to, and the model list's rows while it is open. */
function readModel() {
  const b = document.getElementById('model');
  const part = (sel) => b && b.querySelector(sel);
  const text = (sel) => { const n = part(sel); return n ? n.textContent : ''; };
  const look = (sel) => {
    const n = part(sel);
    if (!n) return null;
    const cs = getComputedStyle(n);
    return { color: cs.color, size: cs.fontSize, weight: cs.fontWeight, width: n.getBoundingClientRect().width };
  };
  const ink = (token) => {
    const probe = document.createElement('span');
    probe.style.color = `var(${token})`;
    document.body.appendChild(probe);
    const c = getComputedStyle(probe).color;
    probe.remove();
    return c;
  };
  const menu = document.getElementById('modelMenu');
  const open = !!menu && !menu.hidden;
  return {
    agent: document.body.dataset.agent || '', theme: (document.body.className.match(/vscode-(dark|light|high-contrast)/) || [])[1] || '',
    name: text('.model-name'), effort: text('.model-effort'), words: b ? b.textContent : '', current: b ? b.dataset.current || '' : '', open,
    nameLook: look('.model-name'), effortLook: look('.model-effort'), primary: ink('--cc-primary'), quiet: ink('--cc-quiet'),
    focus: document.activeElement ? document.activeElement.id || document.activeElement.tagName : '',
    hovered: !!(b && b.matches(':hover')),
    rows: open ? [...menu.querySelectorAll('.model-row')].filter((r) => r.getClientRects().length).map((r) => {
      const n = r.querySelector('.menu-name');
      return { id: r.dataset.modelId || '', name: n ? n.textContent.trim() : '', current: r.classList.contains('current') };
    }) : [],
  };
}

/* t: { page, call, check, shot, until, sleep, folder, root } */
async function run(t) {
  const { page, call, check, shot, until } = t;
  const log = path.join(t.root, 'claude-served-label-control.jsonl');
  const moved = () => { try { return fs.readFileSync(log, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l).model); } catch (_) { return []; } };
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (name) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', name);
  await theme(DARK);
  let c = await common.open(t, 'served-label', { CLAUDE_STAND_IN_PROFILE: PROFILE, CLAUDE_SERVED_LABEL_LOG: log });
  if (!c) { await theme(themeWas === undefined ? null : themeWas).catch(() => {}); return; }
  const read = () => c.f.evaluate(readModel);
  /* The page's model state once `ok` holds for it, or null after 20 s. */
  const when = (ok, ms = 20000) => until(async () => { const r = await read().catch(() => null); return r && ok(r) ? r : null; }, ms, 200);
  /* The button at rest saying `name` and Medium on model `id`. */
  const says = (name, id) => (r) => !r.open && r.current === id && r.name === name && r.effort === ' Medium';
  /* Opens the model list from the button and waits for its rows. */
  const openMenu = async () => {
    await pointerAway(page, c.f, until);
    await c.f.click('#model');
    return when((r) => r.open && r.rows.some((x) => x.id === DEFAULT) && r.rows.some((x) => x.id === SONNET));
  };
  /* Picks model `id` from the open list and waits for the program to have moved to it and the button to say `name`. */
  const pick = async (id, name) => {
    const before = moved().length;
    await c.f.click(`#modelMenu .model-row[data-model-id="${id}"]`);
    const value = id.replace(/^claude\//, '');
    await until(() => (moved().slice(before).includes(value) ? true : null), 15000, 200);
    return when(says(name, id));
  };
  /* Sends a message whose reply comes from model `served` and waits for the turn's end, then for the button to say
     `name` on model `id`. */
  const reply = async (served, name, id) => {
    await c.send(`[turn:claude-served-label] ${served}`);
    const ended = await c.ended(replyOf(served));
    return ended ? when(says(name, id)) : null;
  };
  /* The name in the text colour and the effort in the quiet one, at the size and weight of `before`. */
  const inked = (r, before) => !!r && !!r.nameLook && !!r.effortLook && r.nameLook.color === r.primary && r.effortLook.color === r.quiet
    && (!before || (r.nameLook.size === before.nameLook.size && r.nameLook.weight === before.nameLook.weight && r.effortLook.size === before.effortLook.size));
  try {
    await when((r) => r.agent === 'Claude Code' && !!r.name && r.name !== 'Loading models…');
    // SL1. Default picked: the button names the model the Default resolves to. Sonnet goes first, as the list checks
    // Default while no model was picked and a pick of the row in use sends nothing.
    await openMenu();
    await pick(SONNET, 'Sonnet 5.5');
    await openMenu();
    const onDefault = await pick(DEFAULT, 'Opus 5.5');
    check(!!onDefault && moved().slice(-1)[0] === 'default' && inked(onDefault),
      'Default picked from the list: the model button reads "Opus 5.5 Medium", the name in the text colour and Medium in the quiet one', { model: onDefault || await read(), moved: moved() });

    // SL2. A reply from another Opus: the button names that model.
    const other = await reply('claude-opus-4-8', 'Opus 4.8', DEFAULT);
    check(!!other && other.words.trim() === 'Opus 4.8 Medium' && inked(other, onDefault),
      'after a reply from claude-opus-4-8, another Opus than the one the Default resolves to, the button reads "Opus 4.8 Medium" in the same colours and size',
      other || await read());
    /* The box has the keyboard and the pointer is away from the button, so that the pictures show it at rest. */
    await c.f.focus('#input');
    await c.f.hover('#input');
    for (const which of [DARK, LIGHT]) {
      const tag = which === DARK ? 'dark' : 'light';
      if (which !== DARK) await theme(which);
      const got = await when((r) => r.theme === tag && says('Opus 4.8', DEFAULT)(r) && r.focus === 'input' && !r.hovered && inked(r));
      check(!!got && got.words.trim() === 'Opus 4.8 Medium',
        `${tag}: after the reply from claude-opus-4-8 the button reads "Opus 4.8 Medium", the name in the theme's text colour and Medium in its quiet one`,
        got || await read());
      const opts = { features: ['claude-served-label'], part: common.EDITOR,
        expect: `A Claude Code chat tab in a ${tag} theme, its message box empty and with the keyboard (its orange edge), the reply "Answered by claude-opus-4-8." in the conversation above. In the row under the box, after the attach button, the slash button and the context ring, the model button reads "Opus 4.8" followed by "Medium" in quieter words. It does not read "Opus 5.5", "Default Medium" or "claude-opus-4-8", and no model list is open.` };
      if (which === DARK) await shot('claude-served-label-01-dark', opts);
      else await shot('claude-served-label-02-light', opts);
    }
    await theme(DARK);

    // SL3. A reply from the model the Default resolves to, by the provider's id for it: the button names it again.
    const same = await reply('claude-opus-5-5', 'Opus 5.5', DEFAULT);
    check(!!same && same.words.trim() === 'Opus 5.5 Medium',
      'after a reply from claude-opus-5-5, the model the Default resolves to under the provider\'s id, the button reads "Opus 5.5 Medium" again', same || await read());

    // SL4. A reply from a model of another family: the button names that model.
    const family = await reply('claude-sonnet-5-5', 'Sonnet 5.5', DEFAULT);
    check(!!family && family.words.trim() === 'Sonnet 5.5 Medium',
      'after a reply from claude-sonnet-5-5, a model of another family, the button reads "Sonnet 5.5 Medium"', family || await read());

    // SL5. Sonnet picked: a reply from before the pick no longer counts; the next one from another Sonnet names it.
    await openMenu();
    const onSonnet = await pick(SONNET, 'Sonnet 5.5');
    check(!!onSonnet && moved().slice(-1)[0] === SONNET.replace(/^claude\//, ''),
      'Sonnet picked from the list: the button reads "Sonnet 5.5 Medium" at once, before any reply on it', { model: onSonnet || await read(), moved: moved() });
    const older = await reply('claude-sonnet-4-6', 'Sonnet 4.6', SONNET);
    check(!!older && older.words.trim() === 'Sonnet 4.6 Medium' && inked(older, onDefault),
      'after a reply from claude-sonnet-4-6, another Sonnet than the one Sonnet resolves to, the button reads "Sonnet 4.6 Medium" in the same colours and size',
      older || await read());
    const listed = await openMenu();
    const sonnetRow = listed && listed.rows.find((r) => r.id === SONNET);
    check(!!sonnetRow && sonnetRow.current && listed.rows.filter((r) => r.current).length === 1,
      'the model list still checks the row picked, Sonnet, and no other', listed || await read());

    // SL6. Sonnet picked again: a pick of the row in use leaves the reply before it out too.
    await c.f.click(`#modelMenu .model-row[data-model-id="${SONNET}"]`);
    const again = await when(says('Sonnet 5.5', SONNET));
    check(!!again && again.words.trim() === 'Sonnet 5.5 Medium',
      'Sonnet picked again from the list: the button reads "Sonnet 5.5 Medium" at once, the reply from claude-sonnet-4-6 left out', again || await read());

    // SL7. A pick made before a program slow to start has said which model it runs, and set only once it has: the list
    // then checks the row picked, not Default, and Default picked from it is sent.
    await c.close();
    const letGo = path.join(t.root, 'claude-served-label-set-model');
    c = await common.open(t, 'served-label-slow', { CLAUDE_STAND_IN_PROFILE: PROFILE, CLAUDE_SERVED_LABEL_LOG: log,
      CLAUDE_STAND_IN_START_MS: String(SLOW_MS), CLAUDE_STAND_IN_HOLD: `set_model=${letGo}`, CLAUDE_SERVED_LABEL_HAIKU: '1' });
    if (!c) return;
    const early = await openMenu();
    const before = moved().length;
    await c.f.click(`#modelMenu .model-row[data-model-id="${SONNET}"]`);
    /* The program has started, listed its models and said the model and effort it applies; the pick waits for its answer. */
    const said = await when((r) => r.effort === ' Medium' && !r.open);
    const waited = moved().length === before;
    fs.writeFileSync(letGo, '');
    await until(() => (moved().slice(before).includes(SONNET.replace(/^claude\//, '')) ? true : null), 15000, 200);
    const slowSonnet = await when(says('Sonnet 5.5', SONNET));
    check(!!early && !early.current && !!said && waited && !!slowSonnet,
      'with the program not yet saying which model it runs, Sonnet picked from the list is set once it has started and said it, the button reading "Sonnet 5.5 Medium"',
      { before: early, said, waited, model: slowSonnet || await read(), moved: moved() });
    const slowList = await openMenu();
    const slowRow = slowList && slowList.rows.find((r) => r.id === SONNET);
    check(!!slowRow && slowRow.current && slowList.rows.filter((r) => r.current).length === 1,
      'its list then checks Sonnet and no other row, not Default', slowList || await read());
    const slowDefault = await pick(DEFAULT, 'Opus 5.5');
    check(!!slowDefault && moved().slice(-1)[0] === 'default',
      'and Default picked from it is sent to the program, the button reading "Opus 5.5 Medium"', { model: slowDefault || await read(), moved: moved() });
  } finally {
    await theme(themeWas === undefined ? null : themeWas).catch(() => {});
    if (c) await c.close();
  }
}

module.exports = { run, readModel };
