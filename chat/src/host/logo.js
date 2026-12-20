// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The logo Agent Tower draws beside each agent's conversations (logoFiles): the agent's official logo, packed with
 * Agent Tower (images/), a file for each theme, whether or not Claude Code's and Codex's official extensions are
 * installed.
 *
 * A chat tab's icon (tabIcons) is the figure of Agent Tower's own icon (images/icon.svg at the package's root): its
 * three blocks, read from that file, all three filled in the colour the file gives the agent's own block (TAB_BLOCKS):
 * the top block's orange for Claude Code, the bottom left one's green for Codex, the bottom right one's blue for
 * OpenCode. Each block is edged in a thin line of the theme's grey (TAB_LINE), so that its colour holds on a light tab
 * bar and on a dark one. A dot at the top right shows the conversation's state, the same dots for every agent (DOTS):
 * green while a turn runs, a green ring while only its background work runs, red while it waits for the user, none
 * once it has stopped. The blocks are cut away round the dot so the dot reads at tab size. A reply nobody has read is
 * not marked on the icon: the window puts an envelope after the tab's title (src/shared/title-marks.js). File names
 * carry a hash of the drawing: VS Code keeps an image it has loaded for as long as its URL stays the same, so a new
 * drawing, such as one from a changed icon.svg, is a new file.
 */
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const THEMES = Object.freeze(['light', 'dark']);
/* A string is a filled dot; { ring } a ring of that colour, for the background state. */
const DOTS = { working: '#22c55e', waiting: '#ef4444', background: { ring: '#22c55e' } };
const TAB_STATES = ['stopped', 'working', 'waiting', 'background'];
/* The files beside an agent's conversations, by theme, under images/: its official logo; Codex's in a dark theme is its
   logo in white, as Codex's own dark logo is. */
const LOGO_FILES = Object.freeze({
  claude: Object.freeze({ light: 'logos/claude.svg', dark: 'logos/claude.svg' }),
  codex: Object.freeze({ light: 'logos/codex.svg', dark: 'logos/codex-dark.svg' }),
  opencode: Object.freeze({ light: 'logos/opencode-light.svg', dark: 'logos/opencode-dark.svg' }),
});
const BOX = 24;
/* The block of Agent Tower's icon whose colour fills an agent's tab icon, and the width of the ring its background work
   draws, in the 24-unit box. */
const TAB_BLOCKS = Object.freeze({
  claude: Object.freeze({ block: 'top', ring: 2.2 }),
  codex: Object.freeze({ block: 'left', ring: 2 }),
  opencode: Object.freeze({ block: 'right', ring: 2 }),
});
/* The edge of each block on a tab icon: its colour by theme, and its width in the 24-unit box, 0.75px at 16px. */
const TAB_LINE = Object.freeze({ light: '#3C424B', dark: '#C5C9CF', width: 1.125 });
/* The dot in the icon's top right corner: its centre, its radius and the gap cut round it, in the 24-unit box. */
const TAB_DOT = Object.freeze({ cx: 20.5, cy: 3.5, r: 3.5, gap: 1 });

/* Agent Tower's icon, for the chat pages' folder `extensionPath`, which is chat/ in the package. */
const towerIconFile = (extensionPath) => path.join(extensionPath, '..', 'images', 'icon.svg');

function keep(file, body) {
  let old = null;
  try { old = fs.readFileSync(file, 'utf8'); } catch (_) { /* not written yet */ }
  if (old === body) return;
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, body);
  fs.renameSync(tmp, file);
}

/* The box { x0, y0, x1, y1 } round path data `d` that is one closed figure of straight lines in absolute coordinates
   (M, then L, H and V, ending in Z); null for any other path. */
function boundsOf(d) {
  const tokens = String(d).trim().split(/[\s,]+|(?=[A-Za-z])|(?<=[A-Za-z])/).filter(Boolean);
  if (tokens[0] !== 'M' || tokens[tokens.length - 1] !== 'Z' || tokens.indexOf('Z') !== tokens.length - 1) return null;
  const xs = [], ys = [];
  let i = 0;
  const num = () => { const n = Number(tokens[i++]); if (!Number.isFinite(n)) throw new Error('not a number'); return n; };
  try {
    while (i < tokens.length - 1) {
      const c = tokens[i++];
      if ((c === 'M' && xs.length === 0) || c === 'L') { xs.push(num()); ys.push(num()); }
      else if (c === 'H' && xs.length) { xs.push(num()); ys.push(ys[ys.length - 1]); }
      else if (c === 'V' && xs.length) { ys.push(num()); xs.push(xs[xs.length - 1]); }
      else return null;
    }
  } catch (_) { return null; }
  if (xs.length < 3) return null;
  return { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) };
}

/* The three blocks of Agent Tower's icon in `svg`, the text of images/icon.svg, by place: { top, left, right }, each
   { d, fill }, its path in the icon's 24-unit figure and its colour. They are the paths each of one closed figure filled
   with a colour, one of them above the other two; null unless there are exactly three such paths so placed. */
function blocksOf(svg) {
  const found = [];
  for (const m of String(svg || '').matchAll(/<path\b([^>]*)>/g)) {
    const d = (/\sd="([^"]+)"/.exec(m[1]) || [])[1];
    const fill = (/\sfill="(#[0-9A-Fa-f]{6})"/.exec(m[1]) || [])[1];
    const box = d && fill ? boundsOf(d) : null;
    if (box) found.push({ d, fill, box });
  }
  if (found.length !== 3) return null;
  const mid = (b) => ({ x: (b.box.x0 + b.box.x1) / 2, y: (b.box.y0 + b.box.y1) / 2 });
  const [top, ...low] = [...found].sort((a, b) => mid(a).y - mid(b).y);
  if (low.some((b) => b.box.y0 < top.box.y1)) return null;
  const [left, right] = low.sort((a, b) => mid(a).x - mid(b).x);
  if (left.box.x1 > right.box.x0) return null;
  const pick = (b) => Object.freeze({ d: b.d, fill: b.fill });
  return Object.freeze({ top: pick(top), left: pick(left), right: pick(right) });
}

/* The blocks of Agent Tower's icon packed beside the chat pages' folder (blocksOf), or null when it cannot be read. */
function towerBlocks(extensionPath) {
  try { return blocksOf(fs.readFileSync(towerIconFile(extensionPath), 'utf8')); } catch (_) { return null; }
}

/* A tab icon: the three `blocks`, all filled with `fill`, edged in `line`; with `dot` (DOTS) at the top right and the
   blocks cut away round it, a ring's line `ring` wide; no dot for none. */
function tabDrawing(blocks, fill, line, dot, ring) {
  const figure = ['top', 'left', 'right'].map((k) => `<path d="${blocks[k].d}" fill="${fill}" stroke="${line}" stroke-width="${TAB_LINE.width}" stroke-linejoin="miter"/>`).join('');
  const open = `<svg xmlns="http://www.w3.org/2000/svg" width="${BOX}" height="${BOX}" viewBox="0 0 ${BOX} ${BOX}">`;
  if (!dot) return `${open}${figure}</svg>`;
  const { cx, cy, r, gap } = TAB_DOT;
  const mark = typeof dot === 'string' ? `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${dot}"/>`
    : `<circle cx="${cx}" cy="${cy}" r="${r - ring / 2}" fill="none" stroke="${dot.ring}" stroke-width="${ring}"/>`;
  return `${open}<defs><mask id="cut" maskUnits="userSpaceOnUse" x="0" y="0" width="${BOX}" height="${BOX}">`
    + `<rect width="${BOX}" height="${BOX}" fill="white"/><circle cx="${cx}" cy="${cy}" r="${r + gap}" fill="black"/></mask></defs>`
    + `<g mask="url(#cut)">${figure}</g>${mark}</svg>`;
}

const prefixOf = (engine) => (!engine || engine === 'opencode' ? '' : `${engine}-`);

/* { light, dark } paths of the packed files of `engine`'s logo (LOGO_FILES), or null for an engine with none or a file
   that is not there. */
function logoFiles(extensionPath, engine = 'opencode') {
  const names = LOGO_FILES[engine || 'opencode'];
  if (!names) return null;
  const files = Object.fromEntries(THEMES.map((theme) => [theme, path.join(extensionPath, 'images', ...names[theme].split('/'))]));
  return Object.values(files).every((f) => { try { return fs.statSync(f).isFile(); } catch (_) { return false; } }) ? files : null;
}

/* What the tab icons of `engine`'s conversations draw: { [state]: { light, dark } } of SVG text, or null for an engine
   with no block or when Agent Tower's icon cannot be read: the three blocks in the agent's colour, with no dot once
   stopped and with the state's dot otherwise. */
function tabDrawings(extensionPath, engine = 'opencode') {
  const kind = TAB_BLOCKS[engine];
  if (!kind) return null;
  const blocks = towerBlocks(extensionPath);
  if (!blocks) return null;
  const fill = blocks[kind.block].fill;
  const out = {};
  for (const state of TAB_STATES) {
    out[state] = {};
    for (const theme of THEMES) out[state][theme] = tabDrawing(blocks, fill, TAB_LINE[theme], DOTS[state], kind.ring);
  }
  return out;
}

/* The tab icons' { light, dark } file paths for stopped, working, waiting and background; null when Agent Tower's icon
   cannot be read or the icons cannot be written. */
function tabIcons(extensionPath, storageDir, engine = 'opencode') {
  const drawn = tabDrawings(extensionPath, engine);
  if (!drawn) return null;
  const out = {};
  try {
    fs.mkdirSync(storageDir, { recursive: true });
    for (const state of Object.keys(drawn)) {
      out[state] = {};
      for (const theme of THEMES) {
        const body = drawn[state][theme];
        const hash = crypto.createHash('sha256').update(body).digest('hex').slice(0, 10);
        const file = path.join(storageDir, `${prefixOf(engine)}tab-${state}-${theme}-${hash}.svg`);
        keep(file, body);
        out[state][theme] = file;
      }
    }
  } catch (_) { return null; }
  return out;
}

/*
 * The tab icons by agent, as { [state]: { light, dark } } of uri(file), or null. An agent's set is made the first time it
 * is asked for and the same objects come back after that, so a tab that is given the icon it has does not draw it again.
 */
function tabIconSets({ extensionPath, storageDir, uri }) {
  const kept = new Map();
  return (engine = 'opencode') => {
    if (!kept.has(engine)) {
      const files = tabIcons(extensionPath, storageDir, engine);
      kept.set(engine, files ? Object.fromEntries(Object.entries(files).map(([s, v]) => [s, { light: uri(v.light), dark: uri(v.dark) }])) : null);
    }
    return kept.get(engine);
  };
}

module.exports = { logoFiles, tabIcons, tabDrawings, tabIconSets, towerBlocks, blocksOf, THEMES, DOTS, TAB_STATES, TAB_BLOCKS, TAB_LINE, TAB_DOT };
