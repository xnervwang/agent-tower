// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The logo Agent Tower draws beside this extension's conversations (logoFiles): OpenCode's official logo, packed with
 * Agent Tower in a file for each theme (images/logos/). Claude Code's and Codex's conversations get the marks Agent
 * Tower draws for them (images/marks/<engine>.svg) as their logo while their official extension is not installed; read
 * as an SVG file, where currentColor has no theme to follow, a mark is copied into the extension's storage twice, once
 * in each default theme's icon colour, and rewritten only when it changes.
 *
 * A chat tab's icon (tabIcons) is its agent's official logo, packed with Agent Tower (images/logos/), with a dot for the
 * conversation's state, in the colours Claude Code Plus and Codex Plus use for their tabs: green while a turn runs, a
 * green ring while only its background work runs, red while it waits for the user, none once it has stopped. The logo
 * is cut away round the dot so the dot reads at tab size, as Claude Code Plus and Codex Plus dot their tabs; Claude
 * Code's and Codex's tabs look the same whether their official extension is installed or not. File names carry a hash
 * of the drawing: VS Code keeps an image it has loaded for as long as its URL stays the same.
 */
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const COLORS = { light: '#424242', dark: '#c5c5c5' };
/* A string is a filled dot; { ring } a ring of that colour, for the background state. */
const DOTS = { working: '#22c55e', waiting: '#ef4444', background: { ring: '#22c55e' } };
const TAB_STATES = ['stopped', 'working', 'waiting', 'background'];
/* The agents' official logos (files in images/logos/ by theme), with the line of the ring drawn on them for background
   work. Claude Code's logo is the same in both themes and OpenCode's has a file for each. Codex's is its light theme's,
   in black; a dark theme gets it in white (`dark`), as Codex's own dark logo is. OpenCode's is taller than it is wide,
   so a stopped tab has it in the 24-unit box too (`box`), at the size it has with a dot; drawn as it is, VS Code shows
   it taller than the tab's other icons. */
const LOGOS = Object.freeze({
  claude: Object.freeze({ files: Object.freeze({ light: 'claude.svg', dark: 'claude.svg' }), ring: 2.2 }),
  codex: Object.freeze({ files: Object.freeze({ light: 'codex.svg', dark: 'codex.svg' }), ring: 2, dark: (svg) => svg.replace(/fill="black"/g, 'fill="white"') }),
  opencode: Object.freeze({ files: Object.freeze({ light: 'opencode-light.svg', dark: 'opencode-dark.svg' }), ring: 2, box: true }),
});
const logoFile = (extensionPath, engine, theme) => path.join(extensionPath, 'images', 'logos', LOGOS[engine].files[theme]);
const BOX = 24;
/* The dot on an official logo, at its top right: its radius and the gap cut round it, in the 24-unit box. */
const LOGO_DOT = Object.freeze({ r: 5.5, gap: 1 });

function keep(file, body) {
  let old = null;
  try { old = fs.readFileSync(file, 'utf8'); } catch (_) { /* not written yet */ }
  if (old === body) return;
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, body);
  fs.renameSync(tmp, file);
}

/* An official logo's drawing inside the 24-unit box, centred and scaled to fit; '' for an SVG that is not one element
   with a viewBox. */
function inBox(svg) {
  const text = String(svg || '');
  const open = /<svg\b[^>]*>/i.exec(text);
  const close = text.lastIndexOf('</svg>');
  if (!open || close < open.index) return '';
  const vb = /viewBox\s*=\s*"([^"]+)"/i.exec(open[0]);
  if (!vb) return '';
  return `<svg width="${BOX}" height="${BOX}" viewBox="${vb[1]}" fill="none">${text.slice(open.index + open[0].length, close)}</svg>`;
}

/* An official logo in the 24-unit box with no dot. */
const boxed = (svg) => { const logo = inBox(svg); return logo && `<svg xmlns="http://www.w3.org/2000/svg" width="${BOX}" height="${BOX}" viewBox="0 0 ${BOX} ${BOX}">${logo}</svg>`; };

/* An official logo inside the 24-unit box, with a circle masked out round a dot of `dot`'s style (DOTS) at its top right,
   a ring's line `ring` wide; '' for an SVG that is not one element with a viewBox. */
function dotted(svg, dot, ring) {
  const logo = inBox(svg);
  if (!logo || !dot) return '';
  const { r, gap } = LOGO_DOT;
  const cx = BOX - r, cy = r;
  const mark = typeof dot === 'string' ? `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${dot}"/>`
    : `<circle cx="${cx}" cy="${cy}" r="${r - ring / 2}" fill="none" stroke="${dot.ring}" stroke-width="${ring}"/>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${BOX}" height="${BOX}" viewBox="0 0 ${BOX} ${BOX}">`
    + `<defs><mask id="cut"><rect width="${BOX}" height="${BOX}" fill="white"/><circle cx="${cx}" cy="${cy}" r="${r + gap}" fill="black"/></mask></defs>`
    + `<g mask="url(#cut)">${logo}</g>`
    + `${mark}</svg>`;
}

const prefixOf = (engine) => (!engine || engine === 'opencode' ? '' : `${engine}-`);

/* { light, dark } file paths, or null when the logo cannot be read or the copies cannot be written: OpenCode's packed
   files as they are, the mark of Claude Code or Codex in each theme's colour. */
function logoFiles(extensionPath, storageDir, engine = 'opencode') {
  if (!engine || engine === 'opencode') {
    const files = { light: logoFile(extensionPath, 'opencode', 'light'), dark: logoFile(extensionPath, 'opencode', 'dark') };
    return Object.values(files).every((f) => { try { return fs.statSync(f).isFile(); } catch (_) { return false; } }) ? files : null;
  }
  let svg;
  try { svg = fs.readFileSync(path.join(extensionPath, 'images', 'marks', `${engine}.svg`), 'utf8'); } catch (_) { return null; }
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

/* What the tab icons of `engine`'s conversations draw: { [state]: { light, dark } } of SVG text, or null when its
   logo cannot be read: the agent's official logo once stopped (as it is, or in the box for OpenCode's), dotted for the
   other states. */
function tabDrawings(extensionPath, engine = 'opencode') {
  const logo = LOGOS[engine];
  if (!logo) return null;
  const svg = {};
  try { for (const theme of Object.keys(COLORS)) svg[theme] = fs.readFileSync(logoFile(extensionPath, engine, theme), 'utf8'); } catch (_) { return null; }
  const out = {};
  for (const state of TAB_STATES) {
    out[state] = {};
    for (const theme of Object.keys(COLORS)) {
      const themed = theme === 'dark' && logo.dark ? logo.dark(svg.dark) : svg[theme];
      if (state !== 'stopped') out[state][theme] = dotted(themed, DOTS[state], logo.ring);
      else out[state][theme] = logo.box ? boxed(themed) : themed;
    }
  }
  return TAB_STATES.every((s) => out[s].light && out[s].dark) ? out : null;
}

/* { stopped, working, waiting, background }, each { light, dark } file paths; null on the same failures as logoFiles. */
function tabIcons(extensionPath, storageDir, engine = 'opencode') {
  const drawn = tabDrawings(extensionPath, engine);
  if (!drawn) return null;
  const out = {};
  try {
    fs.mkdirSync(storageDir, { recursive: true });
    for (const state of TAB_STATES) {
      out[state] = {};
      for (const theme of Object.keys(COLORS)) {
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

module.exports = { logoFiles, tabIcons, tabDrawings, tabIconSets, dotted, COLORS, DOTS, TAB_STATES, LOGOS };
