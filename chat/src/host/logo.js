// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The logo Agent Tower draws beside each agent's conversations (logoFiles): the agent's official logo, packed with
 * Agent Tower (images/), a file for each theme, whether or not Claude Code's and Codex's official extensions are
 * installed.
 *
 * A chat tab's icon (tabIcons) is its agent's official logo, packed with Agent Tower (images/logos/), with a dot for the
 * conversation's state, in the colours Claude Code Plus and Codex Plus use for their tabs: green while a turn runs, a
 * green ring while only its background work runs, red while it waits for the user, none once it has stopped. The logo
 * is cut away round the dot so the dot reads at tab size, as Claude Code Plus and Codex Plus dot their tabs; Claude
 * Code's and Codex's tabs look the same whether their official extension is installed or not. File names carry a hash
 * of the drawing: VS Code keeps an image it has loaded for as long as its URL stays the same.
 *
 * Claude Code's tabs are badged as the Claude Code panel badges its own tab (its resources/claude-logo-pending.svg and
 * claude-logo-done.svg, and the ring its new look draws while the conversation runs): a blue dot while it waits for
 * the user, a ring in the panel's orange for the theme while a turn or only its background work runs, and an orange dot
 * once it has stopped with a reply nobody has read (`done`, a state only its tabs have), each cut 2 units clear of the
 * logo at its top right.
 */
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const THEMES = Object.freeze(['light', 'dark']);
/* A string is a filled dot; { ring } a ring of that colour, for the background state, or of a colour for each theme
   ({ ring: { light, dark } }). */
const DOTS = { working: '#22c55e', waiting: '#ef4444', background: { ring: '#22c55e' } };
const TAB_STATES = ['stopped', 'working', 'waiting', 'background'];
/* Claude Code's badges, the panel's colours (ThirdPartyNotices.txt): its running ring, its pending dot and its done dot. */
const CLAUDE_RING = Object.freeze({ ring: Object.freeze({ light: '#c6613f', dark: '#d97757' }) });
const CLAUDE_DOTS = Object.freeze({ working: CLAUDE_RING, background: CLAUDE_RING, waiting: '#3B82F6', done: '#D97757' });
/* The agents' official logos (files in images/logos/ by theme), with the line of the ring drawn on them for background
   work. Claude Code's logo is the same in both themes and OpenCode's has a file for each. Codex's is its light theme's,
   in black; a dark theme gets it in white (`dark`), as Codex's own dark logo is. OpenCode's is taller than it is wide,
   so a stopped tab has it in the 24-unit box too (`box`), at the size it has with a dot; drawn as it is, VS Code shows
   it taller than the tab's other icons. Claude Code's has the panel's badges (`dots`, at `dot`, with `done` among its
   `states`). */
const LOGOS = Object.freeze({
  claude: Object.freeze({ files: Object.freeze({ light: 'claude.svg', dark: 'claude.svg' }), ring: 2, dots: CLAUDE_DOTS,
    dot: Object.freeze({ r: 4.5, gap: 2 }), states: Object.freeze([...TAB_STATES, 'done']) }),
  codex: Object.freeze({ files: Object.freeze({ light: 'codex.svg', dark: 'codex.svg' }), ring: 2, dark: (svg) => svg.replace(/fill="black"/g, 'fill="white"') }),
  opencode: Object.freeze({ files: Object.freeze({ light: 'opencode-light.svg', dark: 'opencode-dark.svg' }), ring: 2, box: true }),
});
const logoFile = (extensionPath, engine, theme) => path.join(extensionPath, 'images', 'logos', LOGOS[engine].files[theme]);
/* The files beside an agent's conversations, by theme, under images/: its official logo; for Codex's in a dark theme
   the white copy its restored tabs show (LOGOS.codex.dark). */
const LOGO_FILES = Object.freeze({
  claude: Object.freeze({ light: 'logos/claude.svg', dark: 'logos/claude.svg' }),
  codex: Object.freeze({ light: 'logos/codex.svg', dark: 'tabs/codex-dark.svg' }),
  opencode: Object.freeze({ light: 'logos/opencode-light.svg', dark: 'logos/opencode-dark.svg' }),
});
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
   a ring's line `ring` wide, the dot's radius and the gap round it `at`'s; '' for an SVG that is not one element with a
   viewBox. */
function dotted(svg, dot, ring, at = LOGO_DOT) {
  const logo = inBox(svg);
  if (!logo || !dot) return '';
  const { r, gap } = at;
  const cx = BOX - r, cy = r;
  const mark = typeof dot === 'string' ? `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${dot}"/>`
    : `<circle cx="${cx}" cy="${cy}" r="${r - ring / 2}" fill="none" stroke="${dot.ring}" stroke-width="${ring}"/>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${BOX}" height="${BOX}" viewBox="0 0 ${BOX} ${BOX}">`
    + `<defs><mask id="cut"><rect width="${BOX}" height="${BOX}" fill="white"/><circle cx="${cx}" cy="${cy}" r="${r + gap}" fill="black"/></mask></defs>`
    + `<g mask="url(#cut)">${logo}</g>`
    + `${mark}</svg>`;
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

/* What the tab icons of `engine`'s conversations draw: { [state]: { light, dark } } of SVG text, or null when its
   logo cannot be read: the agent's official logo once stopped (as it is, or in the box for OpenCode's), dotted for the
   other states. */
function tabDrawings(extensionPath, engine = 'opencode') {
  const logo = LOGOS[engine];
  if (!logo) return null;
  const svg = {};
  try { for (const theme of THEMES) svg[theme] = fs.readFileSync(logoFile(extensionPath, engine, theme), 'utf8'); } catch (_) { return null; }
  const states = logo.states || TAB_STATES;
  const dots = logo.dots || DOTS;
  const out = {};
  for (const state of states) {
    out[state] = {};
    for (const theme of THEMES) {
      const themed = theme === 'dark' && logo.dark ? logo.dark(svg.dark) : svg[theme];
      const dot = dots[state] && typeof dots[state].ring === 'object' ? { ring: dots[state].ring[theme] } : dots[state];
      if (state !== 'stopped') out[state][theme] = dotted(themed, dot, logo.ring, logo.dot);
      else out[state][theme] = logo.box ? boxed(themed) : themed;
    }
  }
  return states.every((s) => out[s].light && out[s].dark) ? out : null;
}

/* { stopped, working, waiting, background }, and done for Claude Code's, each { light, dark } file paths; null when the
   logo cannot be read or the icons cannot be written. */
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

module.exports = { logoFiles, tabIcons, tabDrawings, tabIconSets, dotted, THEMES, DOTS, TAB_STATES, LOGOS };
