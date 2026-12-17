// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The colours of a request card's command lines and boxes, as the Claude Code panel's new look draws them, for
 * test/vscode/chat/run.js on the stand-in claude program (lib/t2-cards.js, helper/stand-in-turns/claude-card-fill.js;
 * chat/media/claude-card-fill.css). Each piece of text is drawn from its own colour:
 *
 *   dark theme       each line of a Bash command and the text in a WebFetch's address box and a WebSearch's query box
 *                    at a lightness of at least .76 and a chroma of at most .15; the box's "$", the command's
 *                    description and the sites a search is limited to stay as they are; no name drawn over a box, which
 *                    is a group read out by its name
 *   light theme      as it is
 *   high contrast    as it is
 *
 * Each piece's drawn colour is compared with what the formula gives for the piece's own colour, worked out in the page
 * apart from the page's CSS (want): a channel off by two at most, an alpha by .01. Dark Modern's own text is in that
 * range already, so the lift is read with the dark theme's text colour set to RED, a colour outside that range (a
 * lightness under .76 and a chroma over .15), and at least one piece must be one the formula changes, so that the
 * checks cannot pass on
 * colours that were already in range. Read in Dark Modern with and without RED, and in Light Modern and High Contrast;
 * the theme, the colour customizations and the tabs are put back.
 */
const C = require('./t2-cards');
const { pointerAway } = require('./pointer-away');

const MESSAGE = '[turn:claude-card-fill] Run the command, fetch the guide and search for the formula.';
/* The dark theme's text colour while the lift is read: a red at a lightness of about .56 and a chroma of about .18. */
const RED = '#c83c3c';

/* In the page: the pieces of text of the open request card's command box (`what` 'command': its lines, its "$" and the
   description under it) or of its boxes (`what` 'boxes': each box's text, the name over it, the sites a search keeps
   to), { part, t, color, fill, want } with each colour [r, g, b, a] (0..255, a 0..1) and `want` the colour the panel's
   formula gives from the piece's own colour where the page is drawn, null for a piece it leaves as it is; and the
   page's theme kind and text colour. Null when the card shows no such part. */
function readFill(what) {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 1;
  const cx = cv.getContext('2d', { willReadFrequently: true });
  const rgba = (c) => { cx.clearRect(0, 0, 1, 1); cx.fillStyle = '#000'; cx.fillStyle = c; cx.fillRect(0, 0, 1, 1); const d = cx.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], Math.round(d[3] / 255 * 1000) / 1000]; };
  const probe = document.createElement('span');
  document.body.append(probe);
  const resolve = (f) => { probe.style.color = ''; probe.style.color = f; return probe.style.color ? rgba(getComputedStyle(probe).color) : null; };
  const shown = (n) => !!n && !n.hidden && n.getClientRects().length > 0;
  const card = [...document.querySelectorAll('#log .permission:not(.settled)')].find(shown);
  const box = card && card.querySelector(what === 'command' ? '.perm-what.mono' : '.perm-boxes');
  if (!shown(box)) { probe.remove(); return null; }
  const body = document.body.classList;
  const kind = body.contains('vscode-high-contrast') ? 'hc' : body.contains('vscode-light') ? 'light' : 'dark';
  const lift = (own) => `oklab(from ${own} max(l, .76) calc(a * min(1, .15 / hypot(a, b))) calc(b * min(1, .15 / hypot(a, b))) / alpha)`;
  const pieces = [];
  const add = (part, t, s, lifted) => pieces.push({ part, t: t.trim().slice(0, 40), color: rgba(s.color), fill: rgba(s.webkitTextFillColor), want: lifted && kind === 'dark' ? resolve(lift(s.color)) : null });
  const texts = (root, partOf) => {
    const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let n = walk.nextNode(); n; n = walk.nextNode()) {
      if (!n.textContent.trim()) continue;
      const e = n.parentElement;
      const s = getComputedStyle(e);
      if (s.visibility === 'hidden' || !e.getClientRects().length) continue;
      const [part, lifted] = partOf(e);
      add(part, n.textContent, s, lifted);
    }
  };
  if (what === 'command') {
    texts(box, (e) => (e.closest('.cmd-line') ? ['line', true] : ['box', false]));
    const sign = getComputedStyle(box, '::before');
    if (sign.content && sign.content !== 'none') add('sign', sign.content.replace(/^"|"$/g, ''), sign, false);
    const desc = card.querySelector('.perm-desc');
    if (shown(desc)) texts(desc, () => ['description', false]);
  } else {
    texts(box, (e) => (e.closest('.perm-box-text') ? ['text', true] : e.closest('.perm-box-label') ? ['label', false] : e.closest('.perm-limits') ? ['limits', false] : ['other', false]));
  }
  const fg = rgba(getComputedStyle(document.body).getPropertyValue('--vscode-foreground').trim() || 'transparent');
  probe.remove();
  const text = what === 'command' ? null : box.querySelector('.perm-box-text');
  const named = text ? `${text.getAttribute('role')} ${text.getAttribute('aria-label')}` : null;
  return { kind, fg, theme: document.body.dataset.vscodeThemeId || '', lines: box.querySelectorAll(':scope > .cmd-line').length, pieces, named };
}

/* Whether colours `a` and `b` are the same within two of a channel and .01 of alpha. */
function same(a, b) {
  if (!a || !b) return false;
  return a.slice(0, 3).every((x, i) => Math.abs(x - b[i]) <= 2) && Math.abs(a[3] - b[3]) <= 0.01;
}
/* A colour written as #rrggbb, as [r, g, b, 1]. */
const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)).concat(1);

/* t: { page, call, check, shot, until, folder, root } */
async function run(t) {
  const { page, call, check, shot, until } = t;
  const { FILL } = C.turnOf('claude-card-fill');
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const customWas = await call('return vscode.workspace.getConfiguration("workbench").inspect("colorCustomizations").globalValue;');
  const theme = (name) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', name);
  const custom = (value) => call('await vscode.workspace.getConfiguration("workbench").update("colorCustomizations", arg === null ? undefined : arg, vscode.ConfigurationTarget.Global); return true;', value);
  /* The id of the theme of kind `ui` from the file `file` names, which a customization of that theme alone is keyed by. */
  const themeOf = (ui, file) => call(`const x = vscode.extensions.all.flatMap((e) => (e.packageJSON.contributes && e.packageJSON.contributes.themes) || [])
    .find((e) => e.uiTheme === arg[0] && new RegExp(arg[1]).test(e.path || ""));
    return x ? (x.id || x.label) : null;`, [ui, file]);
  const DARK = await themeOf('vs-dark', 'dark_modern');
  const LIGHT = await themeOf('vs', 'light_modern');
  const HC = await themeOf('hc-black', 'hc_black');
  if (!check(!!DARK && !!LIGHT && !!HC, 'VS Code has Dark Modern, Light Modern and its high contrast theme to pick', { DARK, LIGHT, HC })) return;
  const kindOf = { [DARK]: 'dark', [LIGHT]: 'light', [HC]: 'hc' };
  let red = false;
  /* The dark theme's text colour RED, or the theme's own. */
  const tint = async (on) => {
    const was = customWas && typeof customWas === 'object' ? customWas : {};
    await custom(on ? { ...was, [`[${DARK}]`]: { ...(was[`[${DARK}]`] || {}), foreground: RED } } : customWas === undefined ? null : customWas);
    red = on;
  };
  await tint(false);
  await theme(DARK);
  const conv = await C.open(t, { channel: 'Stand-in card fill' });
  if (!conv) { await theme(themeWas === undefined ? null : themeWas).catch(() => {}); return; }
  const { f } = conv;
  /* Reads `what` once the page is drawn in theme `name`, with RED as its text colour where the dark theme has it, and
     the card shows it. */
  const readIn = async (name, what) => {
    await theme(name);
    const wantRed = red && name === DARK;
    const read = () => f.evaluate(readFill, what);
    return (await until(async () => {
      const v = await read();
      return v && v.kind === kindOf[name] && v.pieces.length > 0 && same(v.fg, hex(RED)) === wantRed ? v : null;
    }, 20000, 300)) || read();
  };
  /* The pieces of `v`: each drawn as its formula gives it, or as its own colour where none applies; when `moved`, some
     of them changed by it. */
  const judge = (tag, v, says, moved = true) => {
    const pieces = v ? v.pieces : [];
    const off = pieces.filter((p) => !same(p.fill, p.want || p.color));
    const changed = pieces.filter((p) => p.want && !same(p.want, p.color));
    check(!!v && pieces.length > 0 && off.length === 0 && (!moved || changed.length > 0), `${tag}: ${says}`,
      { kind: v && v.kind, fg: v && v.fg, off: off.slice(0, 6), changed: changed.slice(0, 4).map((p) => [p.part, p.t, p.color, p.fill]) });
    return v;
  };
  /* That the pieces of `v` `which` picks are lifted (`lifted`) or keep their own colours. */
  const parts = (tag, v, which, lifted, says) => {
    const pieces = v ? v.pieces.filter(which) : [];
    check(pieces.length > 0 && pieces.every((p) => (lifted ? !!p.want : !p.want) && same(p.fill, p.want || p.color)), `${tag}: ${says}`, pieces.slice(0, 6));
  };
  /* That every piece of `v` keeps its own colour. */
  const keeps = (tag, v) => {
    check(!!v && v.pieces.length > 0 && v.pieces.every((p) => !p.want && same(p.fill, p.color)), `${tag}: every piece drawn in its own colour`,
      v && v.pieces.filter((p) => !same(p.fill, p.color)).slice(0, 6));
  };
  const cardOf = (label) => until(async () => { const r = await f.evaluate(C.readCards); return r.cards.find((c) => c.label === label) || null; }, 30000, 300);
  try {
    await C.send(f, MESSAGE);
    const b = await cardOf('Allow this bash command?');
    if (!check(!!b, 'the Bash command asks with its card', await f.evaluate(C.readCards))) return;

    // FL1. The Bash card's command: its lines, not its "$" or its description.
    const d0 = judge('the command in Dark Modern', await readIn(DARK, 'command'), "each of its lines drawn as the formula gives it from its own colour, which Dark Modern's text already is", false);
    check(!!d0 && d0.lines === 2 && d0.pieces.some((p) => p.part === 'line') && d0.pieces.some((p) => p.part === 'sign'), 'the command box holds its two lines after its "$"', d0);
    await tint(true);
    const d1 = judge(`the command in Dark Modern with the text colour ${RED}`, await readIn(DARK, 'command'),
      'each of its lines drawn at a lightness of .76 or more and a chroma of .15 or less, from its own colour');
    parts('the command with the text colour lifted', d1, (p) => p.part === 'line', true, 'every piece of its lines is lifted');
    parts('the command with the text colour lifted', d1, (p) => p.part === 'sign' || p.part === 'description', false, 'its "$" and its description keep their own colours');
    await pointerAway(page, f, until);
    await shot('card-fill-01-command-dark', { features: ['claude-card-fill'], part: C.EDITOR,
      expect: `The card "Allow this bash command?" in Dark Modern with the text in red (${RED}): in the command's dark box a red "$" and after it the two lines "cd notes && grep --line-number alpha-beta notes-1.txt | sort" and "echo done > fill-out.txt" in a lighter, softer salmon pink than the "$"; under the box the description "${FILL.description}" in red. Not: the command's lines the same red as the "$".` });
    keeps('the command in Light Modern', await readIn(LIGHT, 'command'));
    keeps('the command in High Contrast', await readIn(HC, 'command'));
    await theme(DARK);
    await C.tap(f, `#log .permission:not(.settled) button[data-decision="allowOnce"][data-request="${b.request}"]`);

    // FL2. The WebFetch card's address, not the name over it.
    const w = await cardOf('Allow fetching this URL?');
    if (!check(!!w, 'the WebFetch asks with its card', await f.evaluate(C.readCards))) return;
    const a1 = judge(`the address in Dark Modern with the text colour ${RED}`, await readIn(DARK, 'boxes'), 'its text drawn at a lightness of .76 or more and a chroma of .15 or less');
    parts('the address box', a1, (p) => p.part === 'text', true, `its text, ${FILL.url}, is lifted`);
    check(!!a1 && !a1.pieces.some((p) => p.part === 'label') && a1.named === 'group Address', 'the address box: no name is drawn over it, the box is a group read out as Address',
      a1 && { named: a1.named, parts: a1.pieces.map((p) => p.part) });
    await pointerAway(page, f, until);
    await shot('card-fill-02-address-dark', { features: ['claude-card-fill'], part: C.EDITOR,
      expect: `The card "Allow fetching this URL?" in Dark Modern with the text in red: right under the question a dark box whose text "${FILL.url}" is a lighter, softer salmon pink than the red question above it. Not: the address the same red as the question; not: a small grey "Address" over the box.` });
    keeps('the address in Light Modern', await readIn(LIGHT, 'boxes'));
    await tint(false);
    judge('the address in Dark Modern', await readIn(DARK, 'boxes'), "its text drawn as the formula gives it from its own colour, which Dark Modern's text already is", false);
    await tint(true);
    await theme(DARK);
    await C.tap(f, `#log .permission:not(.settled) button[data-decision="allowOnce"][data-request="${w.request}"]`);

    // FL3. The WebSearch card's query, not the sites under it.
    const s = await cardOf('Allow this web search?');
    if (!check(!!s, 'the WebSearch asks with its card', await f.evaluate(C.readCards))) return;
    const q1 = judge(`the query in Dark Modern with the text colour ${RED}`, await readIn(DARK, 'boxes'), 'its text drawn at a lightness of .76 or more and a chroma of .15 or less');
    parts('the query box', q1, (p) => p.part === 'text', true, `its text, ${FILL.query}, is lifted`);
    parts('the query box', q1, (p) => p.part === 'limits', false, `the sites under it, "Only on ${FILL.site}", keep their own colour`);
    keeps('the query in High Contrast', await readIn(HC, 'boxes'));
    await theme(DARK);
    await C.tap(f, `#log .permission:not(.settled) button[data-decision="allowOnce"][data-request="${s.request}"]`);
    const ended = await until(async () => { const r = await f.evaluate(C.readCards); return r.status === 'idle' && r.log.includes(FILL.done) ? r : null; }, 30000, 300);
    check(!!ended && !ended.errors.length, 'the turn ends, and the page logs no error', ended && { errors: ended.errors });
  } finally {
    await page.mouse.move(5, 5).catch(() => {});
    if (red) await tint(false).catch(() => {});
    await theme(themeWas === undefined ? null : themeWas).catch(() => {});
    await conv.close();
  }
}

module.exports = { run, readFill, same };
