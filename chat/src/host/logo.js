// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The logo Agent Tower draws beside this extension's conversations. It is read as an SVG file, where currentColor has
 * no theme to follow, so the OpenCode mark (images/sidebar.svg) is copied into the extension's storage twice, once
 * in each default theme's icon colour, and rewritten only when the icon changes. Claude Code's and Codex's conversations
 * get the marks Agent Tower draws for them (images/marks/<engine>.svg) the same way, as their logo while their official
 * extension is not installed.
 *
 * A chat tab's icon (tabIcons) is the same logo with a dot for the conversation's state, in the colours Claude Code
 * Plus and Codex Plus use for their tabs: green while a turn runs, a green ring while only its background work runs,
 * red while it waits for the user, none once it has stopped. The logo is cut away round the dot so the dot reads at tab
 * size. While Claude Code's or Codex's official extension is installed, the tabs of its conversations carry that
 * extension's own logo instead, read from the folder it is installed in and dotted as Claude Code Plus and Codex Plus
 * dot their tabs (officialTabIcons); where those files are missing or drawn otherwise, the tabs keep the mark. File
 * names carry a hash of the drawing: VS Code keeps an image it has loaded for as long as its URL stays the same.
 */
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const COLORS = { light: '#424242', dark: '#c5c5c5' };
/* A string is a filled dot; { ring } a ring of that colour, for the background state. */
const DOTS = { working: '#22c55e', waiting: '#ef4444', background: { ring: '#22c55e' } };
const TAB_STATES = ['stopped', 'working', 'waiting', 'background'];
/* The files in an official extension's folder that its conversations' tab icons are drawn from: Claude Code's logo,
   the same in both themes, and its badged logo, whose one blue dot is drawn again in each state's style; Codex's logo
   in each theme, which gets a dot of its own. */
const OFFICIAL = Object.freeze({
  claude: Object.freeze({ plain: 'resources/claude-logo.svg', badged: 'resources/claude-logo-pending.svg' }),
  codex: Object.freeze({ light: 'resources/blossom-black.svg', dark: 'resources/blossom-white.svg' }),
});
const BOX = 24;
/* The badge of Claude Code's badged logo, and the circle its mask cuts out of the logo round it. */
const BADGE_DOT = /<circle cx="[\d.]+" cy="[\d.]+" r="([\d.]+)" fill="#3b82f6"\s*\/>/gi;
const BADGE_CUT = /<circle cx="[\d.]+" cy="[\d.]+" r="([\d.]+)" fill="black"\s*\/>/gi;
/* How much larger than the badge the dot is drawn. The cut keeps its size, so the dot takes no more of the logo than the
   badge does, and the gap round it narrows instead. A ring's outer edge is where the dot's edge is. */
const BADGE_GROW = 1;
const BADGE_RING = 2.2;
/* The dot on Codex's logo: its radius, the gap cut round it, and a ring's line, in the 24-unit box. */
const CODEX_DOT = Object.freeze({ r: 5.5, gap: 1, ring: 2 });

function keep(file, body) {
  let old = null;
  try { old = fs.readFileSync(file, 'utf8'); } catch (_) { /* not written yet */ }
  if (old === body) return;
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, body);
  fs.renameSync(tmp, file);
}

/* The 24-unit logo in `color`; with `dot` set, a dot or ring (DOTS) sits at its top right. */
function withDot(svg, color, dot) {
  const body = svg.replace(/currentColor/g, color);
  if (!dot) return body;
  const open = body.indexOf('>', body.indexOf('<svg')) + 1;
  const close = body.lastIndexOf('</svg>');
  if (open <= 0 || close < open) return body;
  return `${body.slice(0, open)}
  <defs><mask id="cut"><rect width="24" height="24" fill="white" stroke="none"/><circle cx="19" cy="5" r="6" fill="black" stroke="none"/></mask></defs>
  <g mask="url(#cut)">${body.slice(open, close)}</g>
  ${typeof dot === 'string' ? `<circle cx="19" cy="5" r="4.5" fill="${dot}" stroke="none"/>` : `<circle cx="19" cy="5" r="3.5" fill="none" stroke="${dot.ring}" stroke-width="2"/>`}
${body.slice(close)}`;
}

/* The drawing for `engine`: OpenCode's is images/sidebar.svg, the others' images/marks/<engine>.svg. */
const markFile = (extensionPath, engine) => (!engine || engine === 'opencode'
  ? path.join(extensionPath, 'images', 'sidebar.svg') : path.join(extensionPath, 'images', 'marks', `${engine}.svg`));
const prefixOf = (engine) => (!engine || engine === 'opencode' ? '' : `${engine}-`);

/* { light, dark } file paths, or null when the icon cannot be read or the copies cannot be written. */
function logoFiles(extensionPath, storageDir, engine = 'opencode') {
  let svg;
  try { svg = fs.readFileSync(markFile(extensionPath, engine), 'utf8'); } catch (_) { return null; }
  const out = {};
  try {
    fs.mkdirSync(storageDir, { recursive: true });
    for (const [theme, color] of Object.entries(COLORS)) {
      const file = path.join(storageDir, `${prefixOf(engine)}logo-${theme}.svg`);
      const body = svg.replace(/currentColor/g, color);
      let old = null;
      try { old = fs.readFileSync(file, 'utf8'); } catch (_) { /* not written yet */ }
      if (old !== body) {
        const tmp = `${file}.${process.pid}.tmp`;
        fs.writeFileSync(tmp, body);
        fs.renameSync(tmp, file);
      }
      out[theme] = file;
    }
  } catch (_) { return null; }
  return out;
}

/* Claude Code's badged logo with its badge drawn larger in `dot`'s style (DOTS) and moved in to stay inside the box; ''
   unless the logo has exactly one blue badge and one cut circle. */
function badged(svg, dot) {
  const text = String(svg || '');
  const dots = [...text.matchAll(BADGE_DOT)], cuts = [...text.matchAll(BADGE_CUT)];
  if (dots.length !== 1 || cuts.length !== 1 || !dot) return '';
  const r = Number(dots[0][1]) + BADGE_GROW, c = BOX - r;
  const drawn = typeof dot === 'string' ? `<circle cx="${c}" cy="${r}" r="${r}" fill="${dot}"/>`
    : `<circle cx="${c}" cy="${r}" r="${r - BADGE_RING / 2}" fill="none" stroke="${dot.ring}" stroke-width="${BADGE_RING}"/>`;
  return text.replace(BADGE_DOT, () => drawn).replace(BADGE_CUT, () => `<circle cx="${c}" cy="${r}" r="${cuts[0][1]}" fill="black"/>`);
}

/* Codex's logo inside the 24-unit box, with a circle masked out round a dot of `dot`'s style (DOTS) at its top right; ''
   for an SVG that is not one element with a viewBox, or that holds a script. */
function wrapped(svg, dot) {
  const text = String(svg || '');
  const open = /<svg\b[^>]*>/i.exec(text);
  const close = text.lastIndexOf('</svg>');
  if (!open || close < open.index || !dot) return '';
  const vb = /viewBox\s*=\s*"([^"]+)"/i.exec(open[0]);
  if (!vb) return '';
  const inner = text.slice(open.index + open[0].length, close);
  if (/<script/i.test(inner)) return '';
  const { r, gap, ring } = CODEX_DOT;
  const cx = BOX - r, cy = r;
  const mark = typeof dot === 'string' ? `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${dot}"/>`
    : `<circle cx="${cx}" cy="${cy}" r="${r - ring / 2}" fill="none" stroke="${dot.ring}" stroke-width="${ring}"/>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${BOX}" height="${BOX}" viewBox="0 0 ${BOX} ${BOX}">`
    + `<defs><mask id="cut"><rect width="${BOX}" height="${BOX}" fill="white"/><circle cx="${cx}" cy="${cy}" r="${r + gap}" fill="black"/></mask></defs>`
    + `<g mask="url(#cut)"><svg width="${BOX}" height="${BOX}" viewBox="${vb[1]}" fill="none">${inner}</svg></g>`
    + `${mark}</svg>`;
}

/* The tab icons of `engine`'s conversations ('claude' or 'codex') drawn from its official extension's logo in that
   extension's folder `dir`: the logo itself while stopped, dotted for the other states. The same shape as tabIcons;
   null when the files are not there or not drawn as expected, or the icons cannot be written. */
function officialTabIcons(engine, dir, storageDir) {
  const files = OFFICIAL[engine];
  if (!files || typeof dir !== 'string' || !dir) return null;
  const read = (rel) => fs.readFileSync(path.join(dir, ...rel.split('/')), 'utf8');
  const drawn = {};
  try {
    if (files.badged) {
      const plain = read(files.plain), badge = read(files.badged);
      for (const state of TAB_STATES) {
        const one = state === 'stopped' ? plain : badged(badge, DOTS[state]);
        drawn[state] = { light: one, dark: one };
      }
    } else {
      const logo = { light: read(files.light), dark: read(files.dark) };
      for (const state of TAB_STATES) {
        drawn[state] = state === 'stopped' ? logo : { light: wrapped(logo.light, DOTS[state]), dark: wrapped(logo.dark, DOTS[state]) };
      }
    }
  } catch (_) { return null; }
  if (!Object.values(drawn).every((d) => /<svg\b/i.test(d.light) && /<svg\b/i.test(d.dark))) return null;
  const out = {};
  try {
    fs.mkdirSync(storageDir, { recursive: true });
    for (const state of TAB_STATES) {
      out[state] = {};
      for (const theme of Object.keys(COLORS)) {
        const body = drawn[state][theme];
        const hash = crypto.createHash('sha256').update(body).digest('hex').slice(0, 10);
        const file = path.join(storageDir, `${engine}-official-tab-${state}-${hash}.svg`);
        keep(file, body);
        out[state][theme] = file;
      }
    }
  } catch (_) { return null; }
  return out;
}

/*
 * { stopped, working, waiting, background }, each { light, dark } file paths; null on the same failures as logoFiles.
 * `official`, for Claude Code and Codex, is the folder their official extension is installed in, or '' while it is not:
 * its logo when it can be drawn from there (officialTabIcons), else the mark.
 */
function tabIcons(extensionPath, storageDir, engine = 'opencode', official = '') {
  if (official && OFFICIAL[engine]) {
    const own = officialTabIcons(engine, official, storageDir);
    if (own) return own;
  }
  let svg;
  try { svg = fs.readFileSync(markFile(extensionPath, engine), 'utf8'); } catch (_) { return null; }
  const out = {};
  try {
    fs.mkdirSync(storageDir, { recursive: true });
    for (const state of TAB_STATES) {
      out[state] = {};
      for (const [theme, color] of Object.entries(COLORS)) {
        const body = withDot(svg, color, DOTS[state]);
        const hash = crypto.createHash('sha256').update(body).digest('hex').slice(0, 10);
        const file = path.join(storageDir, `${prefixOf(engine)}tab-${state}-${theme}-${hash}.svg`);
        keep(file, body);
        out[state][theme] = file;
      }
    }
  } catch (_) { return null; }
  return out;
}

/* The folder extension `id` is installed in, or '' while it is not installed. */
function extensionFolder(vscode, id) {
  try {
    const ext = vscode.extensions.getExtension(id);
    return (ext && (ext.extensionPath || (ext.extensionUri && ext.extensionUri.fsPath))) || '';
  } catch (_) { return ''; }
}

/*
 * The tab icons by agent, as { [state]: { light, dark } } of uri(file), or null: `official(engine)` names the folder of
 * the agent's official extension, or ''. An agent's set is made the first time it is asked for, and made again once
 * that folder is another, as when the extension is installed, removed or updated; until then the same objects come
 * back, so a tab that is given the icon it has does not draw it again.
 */
function tabIconSets({ extensionPath, storageDir, official, uri }) {
  const kept = new Map();
  return (engine = 'opencode') => {
    let folder = '';
    try { folder = String(official(engine) || ''); } catch (_) { folder = ''; }
    let k = kept.get(engine);
    if (!k || k.folder !== folder) {
      const files = tabIcons(extensionPath, storageDir, engine, folder);
      k = { folder, set: files ? Object.fromEntries(Object.entries(files).map(([s, v]) => [s, { light: uri(v.light), dark: uri(v.dark) }])) : null };
      kept.set(engine, k);
    }
    return k.set;
  };
}

module.exports = { logoFiles, tabIcons, officialTabIcons, tabIconSets, extensionFolder, withDot, badged, wrapped, COLORS, DOTS, TAB_STATES, OFFICIAL };
