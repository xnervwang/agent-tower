// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Every icon that draws Agent Tower's figure, the three linked blocks of images/icon.svg, draws that figure itself,
 * only made smaller or larger: its path is the outline under the mask of images/icon.svg letter for letter, with the
 * same stroke width, joins and ends, and nothing around it but a view box with equal sides and transforms that move it
 * or scale it by one factor in both directions. A figure drawn again on a coarser grid comes out in other proportions.
 * The icons are the ones named in MAGI_ICONS, and any other .svg in the repository whose path starts as the figure's
 * does must be named there too. An icon of BADGED_ICONS draws a badge in a corner as well: the figure in it is held to
 * the same, and beside it there may be the badge's own shapes and a mask that cuts the figure back from the badge.
 */
const fs = require('fs');
const path = require('path');

/* The icons that draw the figure, under the repository root. */
const MAGI_ICONS = ['images/sessions.svg', 'chat/images/open-light.svg', 'chat/images/open-dark.svg'];
/* The icons that draw the figure with a badge: the hourglass button after Open in the editor title bar. */
const BADGED_ICONS = ['chat/images/open-temporary-light.svg', 'chat/images/open-temporary-dark.svg'];
/* The first command of the figure's path, which finds an icon drawing it. */
const START = 'M6.6 2.7';
const SOURCE = 'images/icon.svg';

const NUM = '[-+]?(?:\\d+\\.?\\d*|\\.\\d+)(?:[eE][-+]?\\d+)?';
const attrsOf = (tag) => Object.fromEntries([...tag.matchAll(/([\w:-]+)\s*=\s*"([^"]*)"/g)].map((m) => [m[1], m[2]]));
const elementsOf = (svg) => [...svg.matchAll(/<([\w:-]+)\b([^>]*?)\/?>/g)].map((m) => ({ name: m[1], attrs: attrsOf(m[2]) }));

/* The figure's outline in images/icon.svg: the first path under its mask, with its stroke. */
function figureOf(svg) {
  const mask = /<mask\b[^>]*>([\s\S]*?)<\/mask>/.exec(svg);
  const first = mask && elementsOf(mask[1]).find((e) => e.name === 'path');
  return first ? { d: first.attrs.d, width: first.attrs['stroke-width'], join: first.attrs['stroke-linejoin'], cap: first.attrs['stroke-linecap'] } : null;
}

/* What is wrong with `transform`, or '' when it only moves and scales by one factor. */
function transformFault(transform) {
  const rest = transform.replace(new RegExp(`\\s*(translate|scale)\\(\\s*(${NUM})(?:\\s*[ ,]\\s*(${NUM}))?\\s*\\)\\s*`, 'g'), (all, fn, a, b) => {
    if (fn === 'scale' && b !== undefined && Number(a) !== Number(b)) return `scale(${a} ${b}) `;
    return '';
  });
  return rest.trim() ? `transform="${transform}" does more than move and scale by one factor (${rest.trim()})` : '';
}

/* What is wrong with the icon `svg` against `figure`, as a list. With `badged`, the icon draws a badge too: shapes of
   its own and a mask besides the figure's path, which is still held to the figure. */
function faultsOf(svg, figure, { badged = false } = {}) {
  const faults = [];
  const els = elementsOf(svg);
  const top = els[0];
  if (!top || top.name !== 'svg') return ['it is not an <svg> drawing'];
  const allowed = badged ? ['svg', 'g', 'path', 'title', 'defs', 'mask', 'rect'] : ['svg', 'g', 'path', 'title'];
  const others = [...new Set(els.map((e) => e.name).filter((n) => !allowed.includes(n)))];
  if (others.length) faults.push(`it draws more than the figure${badged ? ' and its badge' : ''}: ${others.join(', ')}`);
  const vb = (top.attrs.viewBox || '').trim().split(/[\s,]+/).map(Number);
  if (vb.length !== 4 || vb.some((n) => !Number.isFinite(n))) faults.push('it has no view box of four numbers');
  else if (vb[2] !== vb[3]) faults.push(`its view box ${top.attrs.viewBox} is not square`);
  if ((top.attrs.width !== undefined || top.attrs.height !== undefined) && top.attrs.width !== top.attrs.height) {
    faults.push(`its width ${top.attrs.width} and height ${top.attrs.height} differ`);
  }
  for (const e of els) {
    if (e.attrs.transform !== undefined) { const f = transformFault(e.attrs.transform); if (f) faults.push(f); }
    if (e.attrs['shape-rendering'] !== undefined) faults.push(`its <${e.name}> sets shape-rendering="${e.attrs['shape-rendering']}"`);
  }
  const paths = els.filter((e) => e.name === 'path');
  if (badged) {
    const own = paths.filter((e) => e.attrs.d === figure.d).length;
    if (own !== 1) faults.push(`it draws the figure's path ${own} times, not once`);
  } else if (paths.length !== 1) faults.push(`it has ${paths.length} paths, not the figure's one`);
  /* Each path's stroke as drawn: the attribute on the path, else on the nearest element around it that sets it. A
     badge's paths are left alone. */
  const nest = [];
  for (const m of svg.matchAll(/<(\/?)([\w:-]+)\b([^>]*?)(\/?)>/g)) {
    if (m[1]) { nest.pop(); continue; }
    const attrs = attrsOf(m[3]);
    if (m[2] === 'path' && !(badged && attrs.d !== figure.d)) {
      const look = (k) => { for (const a of [attrs, ...nest.slice().reverse()]) if (a[k] !== undefined) return a[k]; return undefined; };
      if (attrs.d !== figure.d) faults.push(`its path is not the figure's: d="${attrs.d}"`);
      const drawn = { width: look('stroke-width'), join: look('stroke-linejoin'), cap: look('stroke-linecap') };
      for (const k of ['width', 'join', 'cap']) if (drawn[k] !== figure[k]) faults.push(`its stroke ${k} is ${drawn[k]}, the figure's ${figure[k]}`);
      if (look('fill') !== 'none') faults.push(`its path is filled with ${look('fill')}, not left as an outline`);
      if (!look('stroke') || look('stroke') === 'none') faults.push('its path has no stroke');
    }
    if (!m[4]) nest.push(attrs);
  }
  return faults;
}

/* The .svg files of the repository, as paths under `root` with forward slashes. */
function svgFiles(root) {
  const out = [];
  const walk = (dir) => {
    for (const e of fs.readdirSync(path.join(root, dir), { withFileTypes: true })) {
      if (e.name.startsWith('.') || e.name === 'node_modules') continue;
      const rel = dir ? `${dir}/${e.name}` : e.name;
      if (e.isDirectory()) walk(rel); else if (e.name.endsWith('.svg')) out.push(rel);
    }
  };
  walk('');
  return out.sort();
}

module.exports = async ({ ok, bad, eq, root }) => {
  const figure = figureOf(fs.readFileSync(path.join(root, SOURCE), 'utf8'));
  if (!figure || !figure.d || !figure.d.startsWith(START)) { bad(`${SOURCE} has no path under its mask starting ${START}`); return; }
  ok(`${SOURCE} draws the figure under its mask, stroke ${figure.width} with ${figure.join} joins and ${figure.cap} ends`);
  const found = svgFiles(root).filter((f) => f !== SOURCE && fs.readFileSync(path.join(root, f), 'utf8').includes(`d="${START}`));
  eq(found, [...MAGI_ICONS, ...BADGED_ICONS].sort(), `the .svg files whose path starts ${START} are the icons named as the figure's`);
  for (const f of [...MAGI_ICONS, ...BADGED_ICONS]) {
    const file = path.join(root, f);
    if (!fs.existsSync(file)) { bad(`${f} is named as an icon of the figure but is not there`); continue; }
    const badged = BADGED_ICONS.includes(f);
    const faults = faultsOf(fs.readFileSync(file, 'utf8'), figure, { badged });
    if (faults.length) bad(`${f} does not draw ${SOURCE}'s figure only scaled: ${faults.join('; ')}`);
    else ok(`${f} draws ${SOURCE}'s figure, only scaled${badged ? ', with a badge' : ''}`);
  }
};

module.exports.faultsOf = faultsOf;
module.exports.figureOf = figureOf;
