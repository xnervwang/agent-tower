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
 * bottom right one's blue for OpenCode; the agent's letter (LETTERS), C, X or O, is drawn as paths, not text, so that it
 * looks the same whatever fonts a machine has. How it is drawn (TAB_LOOK) says, the same for every agent, whether the
 * conversation is started, open in a tab or run in the background: the square filled with the agent's colour and the
 * letter white; or not: a rounded frame with the letter in that colour. A chat tab is open, so its icon is always the
 * filled one; the rows of conversations not started, the New bar and the icons of restored tabs not shown yet draw the
 * frame. A dot at the top right says what it does, the same dots for every agent (DOTS): green while a turn or only its
 * background work runs, red while it waits for the user, none otherwise. The square is the same size with a dot or
 * without; the dot sits inside the icon on the square's top right corner, in a black ring that parts it from the
 * square and from the background in either theme, and the letter moves a little down and left, not smaller, out of its
 * way. A reply nobody has read is not marked on the icon: the window puts an envelope after the tab's title (src/shared/title-marks.js). File names carry a hash of the drawing: VS Code keeps an image it has loaded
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
   logo in white, as Codex's own dark logo is. */
const LOGO_FILES = Object.freeze({
  claude: Object.freeze({ light: 'logos/claude.svg', dark: 'logos/claude.svg' }),
  codex: Object.freeze({ light: 'logos/codex.svg', dark: 'logos/codex-dark.svg' }),
  opencode: Object.freeze({ light: 'logos/opencode-light.svg', dark: 'logos/opencode-dark.svg' }),
});
const BOX = 24;
/* The block of Agent Tower's icon whose colour an agent's tab icon takes, and the agent's letter (LETTERS). */
const TAB_BLOCKS = Object.freeze({
  claude: Object.freeze({ block: 'top', letter: 'C' }),
  codex: Object.freeze({ block: 'left', letter: 'X' }),
  opencode: Object.freeze({ block: 'right', letter: 'O' }),
});
/* The letters, as path data in the 24-unit box, stroked TAB_LETTER.width wide, 2.3px at 16px: an extra bold capital
   about 12.5 units tall and 11 wide, 8px by 7px at 16px, in the middle of the square. */
const LETTERS = Object.freeze({
  C: 'M14.8 9 A4 4.5 0 1 0 14.8 16',
  X: 'M8.3 8 L15.7 17 M15.7 8 L8.3 17',
  O: 'M12 8 A3.9 4.5 0 1 0 12 17 A3.9 4.5 0 1 0 12 8 Z',
});
/* The rounded square of a tab icon, and the white of a filled square's letter and the letter's stroke width, in the
   24-unit box. A frame is drawn inside the same square, its line TAB_FRAME.width wide, 1.5px at 16px; Codex's green is
   pale on a light tab bar, so there its frame is TAB_FRAME.light.codex wide, 2px at 16px. */
const TAB_SQUARE = Object.freeze({ x: 1, y: 1, size: 22, r: 5 });
const TAB_LETTER = Object.freeze({ colour: '#FFFFFF', width: 3.4 });
const TAB_FRAME = Object.freeze({ width: 2.2, light: Object.freeze({ codex: 2.8 }), dark: Object.freeze({}) });
/* With a dot, the letter moves this far left and down, out of the dot's way, in the 24-unit box: 0.8px each at 16px. */
const TAB_SHIFT = 'translate(-1.25 1.2)';
/* The dot on the square's top right corner: its centre and the middle of its black ring, `r` from the centre and `edge`
   wide, in the 24-unit box: its colour 4.5px across at 16px in a ring 0.8px wide, reaching 4.6 from its centre, a tenth
   short of the icon's top and right edges, and a third of a unit short of the moved letter's strokes. */
const TAB_DOT = Object.freeze({ cx: 19.3, cy: 4.7, r: 4, edge: 1.2, edgeColour: '#000000' });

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
   white, and otherwise a frame with the letter in `fill`; with a `dot` colour, the dot in its black ring on the
   square's top right corner and the letter moved out of its way (TAB_SHIFT). */
function tabDrawing(fill, letter, solid, frame = TAB_FRAME.width, dot = '') {
  const { x, y, size, r: corner } = TAB_SQUARE;
  const square = solid ? `<rect x="${x}" y="${y}" width="${size}" height="${size}" rx="${corner}" fill="${fill}"/>`
    : `<rect x="${x + frame / 2}" y="${y + frame / 2}" width="${size - frame}" height="${size - frame}" rx="${corner - frame / 2}" fill="none" stroke="${fill}" stroke-width="${frame}"/>`;
  const moved = dot ? ` transform="${TAB_SHIFT}"` : '';
  const figure = square + `<path d="${LETTERS[letter]}" fill="none" stroke="${solid ? TAB_LETTER.colour : fill}" stroke-width="${TAB_LETTER.width}" stroke-linecap="round" stroke-linejoin="round"${moved}/>`;
  const open = `<svg xmlns="http://www.w3.org/2000/svg" width="${BOX}" height="${BOX}" viewBox="0 0 ${BOX} ${BOX}">`;
  if (!dot) return `${open}${figure}</svg>`;
  const { cx, cy, r, edge, edgeColour } = TAB_DOT;
  return `${open}${figure}<circle cx="${cx}" cy="${cy}" r="${r}" fill="${dot}" stroke="${edgeColour}" stroke-width="${edge}"/></svg>`;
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

/* What the tab icons of `engine`'s conversations draw: { [state]: { light, dark } } of SVG text (ICON_STATES), or null
   for an engine with no block or when Agent Tower's icon cannot be read: the agent's letter icon in its block's colour,
   drawn as the state's TAB_LOOK says. */
function tabDrawings(extensionPath, engine = 'opencode') {
  const kind = TAB_BLOCKS[engine];
  if (!kind) return null;
  const blocks = towerBlocks(extensionPath);
  if (!blocks) return null;
  const fill = blocks[kind.block].fill;
  const out = {};
  for (const state of ICON_STATES) {
    out[state] = {};
    for (const theme of THEMES) {
      const look = TAB_LOOK[state];
      out[state][theme] = tabDrawing(fill, kind.letter, look.solid, TAB_FRAME[theme][engine] || TAB_FRAME.width, look.dot ? DOTS[look.dot] : '');
    }
  }
  return out;
}

/* The tab icons' { light, dark } file paths for each of ICON_STATES; null when Agent Tower's icon cannot be read or the
   icons cannot be written. */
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

module.exports = { logoFiles, tabIcons, tabDrawings, tabIconSets, towerBlocks, blocksOf, THEMES, DOTS, TAB_STATES, CLOSED_STATES, ICON_STATES, TAB_LOOK, TAB_BLOCKS, LETTERS, TAB_SQUARE, TAB_LETTER, TAB_FRAME, TAB_SHIFT, TAB_DOT };
