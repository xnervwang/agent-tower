// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The logo Agent Tower draws beside each agent's conversations (logoFiles): the agent's official logo, packed with
 * Agent Tower (images/), a file for each theme, whether or not Claude Code's and Codex's official extensions are
 * installed.
 *
 * A chat tab's icon (tabIcons), which the session list's rows and its New bar's agent button and menu draw too, is a
 * letter icon in the colour Agent Tower's own icon (images/icon.svg at the package's root) gives the agent's block,
 * read from that file (TAB_BLOCKS): the top block's orange for Claude Code, the bottom left one's green for Codex, the
 * bottom right one's blue for OpenCode; Antigravity, whose colour no block has, in the magenta TAB_BLOCKS gives it. The
 * agent's letter (LETTERS), C, X, O or A, is drawn as paths, not text, so that it looks the same whatever fonts a machine
 * has. How it is drawn (TAB_LOOK) says, the same for every agent, whether the
 * conversation is started, open in a tab or run in the background: the square filled with the agent's colour and the
 * letter white; or not: a rounded frame with the letter in that colour. A chat tab is open, so its icon is always the
 * filled one; the rows of conversations not started, the New bar and the icons of restored tabs not shown yet draw the
 * frame. The square fills the whole icon and the letter is drawn large on it (TAB_SQUARE, TAB_LETTER). A dot at the top
 * right says what it does, the same dots for every agent (DOTS): green while a turn or only its background work runs,
 * red while it waits for the user, none otherwise. The square and the letter are the same with a dot or without: the
 * dot is laid over them, nothing cut away round it, in the top right corner of the square, its ring reaching the icon's
 * top and right edges, whose edges go on past it on both sides, in a thin black ring of its own that parts it from the
 * square in either theme; it may cover the tip of the letter's top right. A reply nobody has read puts a bell on the
 * bottom right corner (TAB_UNREAD), over the square and the letter as the dot is, on a set of icons of its own
 * (tabIconSets with `unread`): the session list's bell (src/page/session-list-page.js ICONS.mail), filled white and
 * edged in black so that it parts from the square and the tab bar in either theme. It is on the icon and not after the
 * title because VS Code draws a tab's title as text alone, and no character draws a bell of one colour on every system:
 * the emoji bell is golden wherever a colour emoji font has it, and a server image of Linux has no font for any bell.
 * A tab that has no page yet, as one VS Code restored behind another or one opened under its title in the
 * background, has no icon of this extension's own until its page is made, and so no bell: its session list row has it.
 * A supervisor has an icon of its own for each state (STEWARD_STATES, TAB_STEWARD): the state's square or frame in the
 * agent's colour and its dot, with a crown filled in a bright gold in place of the letter, no other colour round it,
 * which its tab, its rows, the Conversations view's rows and the Supervisor panel draw.
 * An agent whose program this machine does not have has one more (MISSING, missingIconSets): the square filled with the
 * grey of the session list's letter for a source with no icon (src/page/session-row.js letterLogo) and the letter white,
 * the same for every agent, which the New bar's agent button and its menu draw for that agent while its program is not
 * found (chat/index.js). The grey is that state's alone: no agent's own colour is a grey. File names
 * carry a hash of the drawing: VS Code keeps an image it has loaded
 * for as long as its URL stays the same, so a new drawing, such as one from a changed icon.svg, is a new file.
 */
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const THEMES = Object.freeze(['light', 'dark']);
/* The colours of the conversations' states where a dot shows them, as the Supervisor panel's dots do: a string is a
   filled dot; { ring } a ring of that colour, for the background state. A letter icon draws the two filled ones. */
const DOTS = { working: '#22c55e', waiting: '#ef4444', background: { ring: '#22c55e' } };
/* A started conversation's states, a chat tab's (chat/src/host/plan-asks.js dotOf); those of one not started, which
   the session list's rows draw (closedWorking only should a row not started say a turn runs); and both. */
const TAB_STATES = ['stopped', 'working', 'waiting', 'background'];
const CLOSED_STATES = ['closed', 'closedWorking', 'closedWaiting'];
const ICON_STATES = [...TAB_STATES, ...CLOSED_STATES];
/* A supervisor's icon of a state is named after it: 'steward' and the state's name with a capital, stewardWorking for
   working. Each is drawn as its state's is, in the supervisor's colours (TAB_STEWARD). */
const stewardOf = (state) => `steward${String(state).charAt(0).toUpperCase()}${String(state).slice(1)}`;
const STEWARD_STATES = Object.freeze(ICON_STATES.map(stewardOf));
/* How each state is drawn: `solid`, the square filled and the letter white, or else a frame and the letter in the
   agent's colour; `dot`, the DOTS colour of its dot, or none. */
const TAB_LOOK = Object.freeze({
  stopped: Object.freeze({ solid: true, dot: '' }),
  working: Object.freeze({ solid: true, dot: 'working' }),
  background: Object.freeze({ solid: true, dot: 'working' }),
  waiting: Object.freeze({ solid: true, dot: 'waiting' }),
  closed: Object.freeze({ solid: false, dot: '' }),
  closedWorking: Object.freeze({ solid: false, dot: 'working' }),
  closedWaiting: Object.freeze({ solid: false, dot: 'waiting' }),
});
/* The files beside an agent's conversations, by theme, under images/: its official logo; Codex's in a dark theme is its
   logo in white, as Codex's own dark logo is; Antigravity's is its mark in its magenta in both (ThirdPartyNotices.txt). */
const LOGO_FILES = Object.freeze({
  claude: Object.freeze({ light: 'logos/claude.svg', dark: 'logos/claude.svg' }),
  codex: Object.freeze({ light: 'logos/codex.svg', dark: 'logos/codex-dark.svg' }),
  opencode: Object.freeze({ light: 'logos/opencode-light.svg', dark: 'logos/opencode-dark.svg' }),
  antigravity: Object.freeze({ light: 'logos/antigravity.svg', dark: 'logos/antigravity.svg' }),
});
const BOX = 24;
/* The block of Agent Tower's icon whose colour an agent's tab icon takes, or for an agent whose colour no block has the
   colour itself (`colour`), and the agent's letter (LETTERS). */
const TAB_BLOCKS = Object.freeze({
  claude: Object.freeze({ block: 'top', letter: 'C' }),
  codex: Object.freeze({ block: 'left', letter: 'X' }),
  opencode: Object.freeze({ block: 'right', letter: 'O' }),
  antigravity: Object.freeze({ colour: '#E25FCF', letter: 'A' }),
});
/* The letters, as path data in the 24-unit box, each about 12.5 units tall and 11 wide round (12, 12.5): an icon draws
   them TAB_LETTER.scale times that size round TAB_LETTER's centre (letterTransform), about 18 units tall, 12px at 16px,
   so that a letter added here is drawn as large as the others. A's legs stand wide and its bar low, so that the hole
   above the bar still shows once the strokes are drawn that wide; with C's, X's and O's width its three strokes would
   look heavier and close the hole, so it is drawn a little thinner (TAB_LETTER.widths). */
const LETTERS = Object.freeze({
  C: 'M14.8 9 A4 4.5 0 1 0 14.8 16',
  X: 'M8.3 8 L15.7 17 M15.7 8 L8.3 17',
  O: 'M12 8 A3.9 4.5 0 1 0 12 17 A3.9 4.5 0 1 0 12 8 Z',
  A: 'M7.2 17 L12 8 L16.8 17 M8.4 14.8 H15.6',
});
/* The rounded square of a tab icon, the whole 24-unit box with corners 4 round, and a filled square's letter: white,
   drawn `scale` times the size of its LETTERS path round (`cx`, `cy`), its stroke `width` wide as drawn, 2.8px at 16px,
   or the width `widths` gives that letter (the path's own stroke is that width / `scale`, letterTransform). A frame is drawn inside the same square, its line
   TAB_FRAME.width wide, 1.5px at 16px; Codex's green is pale on a light tab bar, so there its frame is
   TAB_FRAME.light.codex wide, 2px at 16px. */
const TAB_SQUARE = Object.freeze({ x: 0, y: 0, size: 24, r: 4 });
const TAB_LETTER = Object.freeze({ colour: '#FFFFFF', width: 4.2, widths: Object.freeze({ A: 3.8 }), scale: 1.45, cx: 12, cy: 12.5 });
const TAB_FRAME = Object.freeze({ width: 2.2, light: Object.freeze({ codex: 2.8 }), dark: Object.freeze({}) });
/* The dot on the square's top right corner: its centre and the middle of its black ring, `r` from the centre and `edge`
   wide, in the 24-unit box: its colour about 5.9px across at 16px in a ring 0.8px wide, reaching 5.6 from its centre, to
   the box's top and right edges and no further (its centre is 24 less r and half the ring's width from each). */
const TAB_DOT = Object.freeze({ cx: 18.4, cy: 5.6, r: 5, edge: 1.2, edgeColour: '#000000' });
/* A supervisor's crown, which takes the letter's place on the filled square and in the frame alike: `crown`, a band
   with three points in a 24-unit figure of its own, filled with `gold` and its corners rounded by a stroke of the same
   gold `join` wide, so that no other colour edges it; drawn `scale` times its size from (`x`, `y`) of the icon's box,
   centred across it a little below its middle, about 17 units wide and 12.5 tall with that stroke, 11.5px by 8px at
   16px, clear of a frame's line by 1.2 units, the dot covering only the tip of its right point. */
const TAB_STEWARD = Object.freeze({ gold: '#FFD84A', crown: 'M2 18 L2 7 L7 11.5 L12 4 L17 11.5 L22 7 L22 18 Z', join: 2, x: 2.64, y: 3.92, scale: 0.78 });
/* The icon of an agent whose program is not found, named `state` among the session list's row icons (src/sources.js
   rowIconsOf): the filled square in `fill`, the letter white, no dot, in both themes. */
const MISSING = Object.freeze({ state: 'missing', fill: '#808080' });
/* The bell on the bottom right corner of the icon of a tab whose reply nobody has read: the strokes of the session
   list's bell on its 16-unit grid (src/page/session-list-page.js ICONS.mail: `body`, the `clapper` under it and the
   `stem` on its top, `stemWidth` wide), drawn `scale` times that size and filled with `fill`, each figure drawn first in
   `edgeColour` `edge` wider all round, as the dot has its black ring. Its figures end at (`right`, `bottom`) of that
   grid, and that point is `edge` in from the icon's bottom right corner, so that with its edge the bell reaches the
   icon's bottom and right edges as the dot's ring reaches its top and right ones; it stays clear of the dot above it,
   about 6.5px tall at 16px. */
const TAB_UNREAD = Object.freeze({ body: 'M4 11.5V7a4 4 0 0 1 8 0v4.5l1.5 1h-11z', clapper: 'M6.5 12.5a1.5 1.5 0 0 0 3 0', stem: 'M8 1.5V3', stemWidth: 1.8,
  right: 13.5, bottom: 14, scale: 0.72, fill: '#FFFFFF', edge: 1.2, edgeColour: '#000000' });
/* TAB_UNREAD drawn on the icon's 24-unit box. */
function unreadMark() {
  const { body, clapper, stem, stemWidth, right, bottom, scale, fill, edge, edgeColour } = TAB_UNREAD;
  const n = (v) => Number(v.toFixed(3));
  const wider = n((2 * edge) / scale);
  const figures = (colour, more) => `<path d="${body}" fill="${colour}" stroke="${colour}" stroke-width="${more || 0}" stroke-linejoin="round"/>`
    + `<path d="${clapper}" fill="${colour}" stroke="${colour}" stroke-width="${more || 0}" stroke-linejoin="round"/>`
    + `<path d="${stem}" fill="none" stroke="${colour}" stroke-width="${n(stemWidth + (more || 0))}" stroke-linecap="round"/>`;
  return `<g transform="translate(${n(BOX - edge - right * scale)} ${n(BOX - edge - bottom * scale)}) scale(${scale})">${figures(edgeColour, wider)}${figures(fill, 0)}</g>`;
}

/* The transform that draws a LETTERS path TAB_LETTER.scale times its size round TAB_LETTER's centre, and the stroke
   width that a path drawn so must have to be `width` wide as drawn. */
const letterTransform = () => {
  const { scale, cx, cy } = TAB_LETTER;
  return `translate(${cx} ${cy}) scale(${scale}) translate(${-cx} ${-cy})`;
};
const letterStroke = (width) => Number((width / TAB_LETTER.scale).toFixed(3));
/* A letter's stroke width as drawn (TAB_LETTER.width, or the one TAB_LETTER.widths gives it). */
const letterWidth = (letter) => TAB_LETTER.widths[letter] || TAB_LETTER.width;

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

/* A letter icon in `fill`, a frame's line `frame` wide: with `solid`, the filled square with `letter` (LETTERS) on it in
   white, and otherwise a frame with the letter in `fill`, the letter drawn large (TAB_LETTER); with a `dot` colour, the
   dot in its black ring on the square's top right corner, over the square and the letter. A `steward`'s has the gold
   crown in place of the letter (TAB_STEWARD). With `unread`, the bell of TAB_UNREAD on the bottom right corner. */
function tabDrawing(fill, letter, solid, frame = TAB_FRAME.width, dot = '', steward = false, unread = false) {
  const { x, y, size, r: corner } = TAB_SQUARE;
  const square = solid ? `<rect x="${x}" y="${y}" width="${size}" height="${size}" rx="${corner}" fill="${fill}"/>`
    : `<rect x="${x + frame / 2}" y="${y + frame / 2}" width="${size - frame}" height="${size - frame}" rx="${corner - frame / 2}" fill="none" stroke="${fill}" stroke-width="${frame}"/>`;
  const stroke = (colour, width) => `<path d="${LETTERS[letter]}" fill="none" stroke="${colour}" stroke-width="${letterStroke(width)}" stroke-linecap="round" stroke-linejoin="round"/>`;
  const { gold, crown, join, x: cx0, y: cy0, scale } = TAB_STEWARD;
  const figure = !steward ? `${square}<g transform="${letterTransform()}">${stroke(solid ? TAB_LETTER.colour : fill, letterWidth(letter))}</g>`
    : `${square}<g transform="translate(${cx0} ${cy0}) scale(${scale})"><path d="${crown}" fill="${gold}" stroke="${gold}" stroke-width="${join}" stroke-linejoin="round"/></g>`;
  const open = `<svg xmlns="http://www.w3.org/2000/svg" width="${BOX}" height="${BOX}" viewBox="0 0 ${BOX} ${BOX}">`;
  const bell = unread ? unreadMark() : '';
  if (!dot) return `${open}${figure}${bell}</svg>`;
  const { cx, cy, r, edge, edgeColour } = TAB_DOT;
  return `${open}${figure}<circle cx="${cx}" cy="${cy}" r="${r}" fill="${dot}" stroke="${edgeColour}" stroke-width="${edge}"/>${bell}</svg>`;
}


const prefixOf = (engine) => (!engine || engine === 'opencode' ? '' : `${engine}-`);

/* { light, dark } paths of the packed files of `engine`'s logo (LOGO_FILES), or null for an engine with none, for '', or
   for a file that is not there; OpenCode's, the chat pages' own source's, when no engine is given. */
function logoFiles(extensionPath, engine = 'opencode') {
  const names = LOGO_FILES[engine];
  if (!names) return null;
  const files = Object.fromEntries(THEMES.map((theme) => [theme, path.join(extensionPath, 'images', ...names[theme].split('/'))]));
  return Object.values(files).every((f) => { try { return fs.statSync(f).isFile(); } catch (_) { return false; } }) ? files : null;
}

/* What the tab icons of `engine`'s conversations draw: { [state]: { light, dark } } of SVG text (ICON_STATES, then
   STEWARD_STATES), or null for an engine with no entry in TAB_BLOCKS, or with a block when Agent Tower's icon cannot be
   read: the agent's letter icon in its colour, drawn as the state's TAB_LOOK says, and a supervisor's of each state;
   with `unread`, each with the bell of a reply nobody has read (TAB_UNREAD). */
function tabDrawings(extensionPath, engine = 'opencode', { unread = false } = {}) {
  const kind = TAB_BLOCKS[engine];
  if (!kind) return null;
  const blocks = kind.colour ? null : towerBlocks(extensionPath);
  if (!kind.colour && !blocks) return null;
  const fill = kind.colour || blocks[kind.block].fill;
  const out = {};
  for (const steward of [false, true]) {
    for (const state of ICON_STATES) {
      const name = steward ? stewardOf(state) : state;
      out[name] = {};
      for (const theme of THEMES) {
        const look = TAB_LOOK[state];
        out[name][theme] = tabDrawing(fill, kind.letter, look.solid, TAB_FRAME[theme][engine] || TAB_FRAME.width, look.dot ? DOTS[look.dot] : '', steward, unread);
      }
    }
  }
  return out;
}

/* What `engine`'s icon draws while its program is not found (MISSING): { light, dark } of SVG text, or null for an engine
   with no entry in TAB_BLOCKS. It needs no block of Agent Tower's icon, only the agent's letter. */
function missingDrawing(engine = 'opencode') {
  const kind = TAB_BLOCKS[engine];
  if (!kind) return null;
  const body = tabDrawing(MISSING.fill, kind.letter, true);
  return Object.fromEntries(THEMES.map((theme) => [theme, body]));
}

/* Writes each of `drawn`'s { [state]: { light, dark } } of SVG text to a file of `engine`'s under storageDir, named
   after its state, `tag` ('unread' for the icons with the bell, or none), its theme and a hash of it:
   { [state]: { light, dark } } of the files, or null when they cannot be written. */
function written(drawn, storageDir, engine, tag = '') {
  const out = {};
  try {
    fs.mkdirSync(storageDir, { recursive: true });
    for (const state of Object.keys(drawn)) {
      out[state] = {};
      for (const theme of THEMES) {
        const body = drawn[state][theme];
        const hash = crypto.createHash('sha256').update(body).digest('hex').slice(0, 10);
        const file = path.join(storageDir, `${prefixOf(engine)}tab-${state}-${tag ? `${tag}-` : ''}${theme}-${hash}.svg`);
        keep(file, body);
        out[state][theme] = file;
      }
    }
  } catch (_) { return null; }
  return out;
}

/* The tab icons' { light, dark } file paths for each of ICON_STATES and STEWARD_STATES, with `unread` those with the
   bell; null when Agent Tower's icon cannot be read or the icons cannot be written. */
function tabIcons(extensionPath, storageDir, engine = 'opencode', { unread = false } = {}) {
  const drawn = tabDrawings(extensionPath, engine, { unread });
  return drawn ? written(drawn, storageDir, engine, unread ? 'unread' : '') : null;
}

/* The { light, dark } file paths of `engine`'s icon while its program is not found (missingDrawing), or null. */
function missingIcon(storageDir, engine = 'opencode') {
  const drawn = missingDrawing(engine);
  const files = drawn ? written({ [MISSING.state]: drawn }, storageDir, engine) : null;
  return files ? files[MISSING.state] : null;
}

/*
 * The tab icons by agent, as { [state]: { light, dark } } of uri(file), or null; with `unread`, those with the bell of a
 * reply nobody has read. An agent's set is made the first time it is asked for and the same objects come back after
 * that, so a tab that is given the icon it has does not draw it again.
 */
function tabIconSets({ extensionPath, storageDir, uri, unread = false }) {
  const kept = new Map();
  return (engine = 'opencode') => {
    if (!kept.has(engine)) {
      const files = tabIcons(extensionPath, storageDir, engine, { unread });
      kept.set(engine, files ? Object.fromEntries(Object.entries(files).map(([s, v]) => [s, { light: uri(v.light), dark: uri(v.dark) }])) : null);
    }
    return kept.get(engine);
  };
}

/* The icon by agent of an agent whose program is not found, as { light, dark } of uri(file), or null; made once for each
   agent, as tabIconSets() makes its sets. */
function missingIconSets({ storageDir, uri }) {
  const kept = new Map();
  return (engine = 'opencode') => {
    if (!kept.has(engine)) {
      const files = missingIcon(storageDir, engine);
      kept.set(engine, files ? { light: uri(files.light), dark: uri(files.dark) } : null);
    }
    return kept.get(engine);
  };
}

module.exports = { logoFiles, tabIcons, tabDrawings, tabIconSets, missingDrawing, missingIcon, missingIconSets, towerBlocks, blocksOf, stewardOf, THEMES, DOTS,
  TAB_STATES, CLOSED_STATES, ICON_STATES, STEWARD_STATES, TAB_LOOK, TAB_BLOCKS, LETTERS, TAB_SQUARE, TAB_LETTER, TAB_FRAME, TAB_DOT, TAB_STEWARD, TAB_UNREAD, MISSING,
  letterTransform, letterWidth };
