// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Two looks of the Supervisor panel (src/supervisors/view.js) that follow VS Code's own. The heading keeps its title
 * whole while the panel is as wide as the title's words: the switches and buttons beside them go to the next line
 * together first.
 * Where even the title's words have no room, the title is cut to the letters that fit and an ellipsis by the panel's
 * script, so that the colon and count come right after the ellipsis, with the whole title as its hover; the style's own
 * cut would keep the room of the letters it hides, a gap before the colon. Its boxes are drawn as VS Code draws the checkbox of its Settings editor:
 * 18px, the theme's checkbox colours and border, the check or the dash of 16px in the checkbox's foreground, and an
 * unticked row's box and dot at full strength while the rest of the row is fainter.
 */
const path = require('path');
const vmod = require('vm');

module.exports = async ({ eq, root }) => {
  const view = require(path.join(root, 'src', 'supervisors', 'view.js'));
  const page = view.shell('', 'n', 'x');
  const style = (/<style>([\s\S]*?)<\/style>/.exec(page) || ['', ''])[1];

  /* ── The heading's title cut by the script ── */
  const src = /\nconst fitTitle = \(\) => \{[\s\S]*?\n\};\n/.exec(page);
  eq(!!src, true, 'the panel\'s script has a step that cuts the heading\'s title to what fits');
  if (src) {
    /* A title whose letters are 8px each, in a line that leaves it `room` px: its box is as wide as its letters while they
       fit, and the room when they do not, as a box that may shrink in a row is. */
    const title = (text) => {
      const t = { dataset: {}, attrs: {}, classes: new Set(), text, room: 1000,
        get textContent() { return this.text; }, set textContent(v) { this.text = String(v); },
        get scrollWidth() { return Array.from(this.text).length * 8; }, get clientWidth() { return Math.min(this.room, this.scrollWidth); },
        get title() { return this.attrs.title || ''; }, set title(v) { this.attrs.title = String(v); },
        removeAttribute(n) { delete this.attrs[n]; }, classList: null };
      t.classList = { add: (c) => t.classes.add(c), remove: (c) => t.classes.delete(c) };
      return t;
    };
    const run = (t) => vmod.runInNewContext(`${src[0]}\nfitTitle();`, { document: { querySelector: (s) => (s === '.who .t' ? t : null) } });
    const seen = (t) => [t.textContent, t.title, t.classes.has('cut')];
    const t = title('Release supervisor');
    t.room = 200;
    run(t);
    eq(seen(t), ['Release supervisor', '', false], 'a title that fits is left whole, with no hover and not marked cut');
    t.room = 100;
    run(t);
    eq(seen(t), ['Release sup…', 'Release supervisor', true],
      'a title with no room is cut to the letters that fit with the ellipsis (11 letters and it, 96px of 100), the whole title its hover');
    eq(t.scrollWidth <= t.clientWidth, true, 'what is left fits its box, so the style hides no letter and leaves no gap before the colon');
    t.room = 72;
    run(t);
    eq(seen(t)[0], 'Release…', 'the space before the cut is dropped, so the ellipsis comes after the last letter');
    t.room = 200;
    run(t);
    eq(seen(t), ['Release supervisor', '', false], 'with room again, the whole title is back, from the one kept when it was first cut');
    const e = title('Docs \u{1f4dd} pass');
    e.room = 56;
    run(e);
    eq(e.textContent, 'Docs \u{1f4dd}…', 'a title is cut between characters, not inside one written as two code units');
    eq(page.includes('window.addEventListener(\'resize\', fitTitle);') && /const apply = \(html\) => \{[^\n]*fitTitle\(\);/.test(page) && /\nmixed\(\);\nfitTitle\(\);\n/.test(page), true,
      'the title is cut again when the panel is resized, when a new list is drawn, and when the panel opens');
  }
  eq(/\.who \.t\{overflow:hidden;text-overflow:ellipsis;min-width:0\}\.who \.t\.cut\{text-overflow:clip\}/.test(style), true,
    'a title the script has cut is clipped rather than cut again by the style, which would put a second ellipsis in place of its last letters');
  const who = (/\.who\{([^}]*)\}/.exec(style) || ['', ''])[1];
  eq([['flex:1 1 auto', 'min-width:0', 'max-width:100%'].filter((d) => !who.includes(d)), /flex:[^;]*em/.test(who)], [[], false],
    'the heading\'s words go on their line at their whole width, at most the panel\'s, so that the switches and buttons go to the next line before the title is cut');
  const ctl = (/\.ctl\{([^}]*)\}/.exec(style) || ['', ''])[1];
  const head = view.body({ why: '', front: { key: 'codex:S', title: 'Release supervisor', agent: 'Codex', manageable: true }, choose: null, ledBy: null,
    all: false, newer: false, count: 0, closed: 0, observed: 0, full: false, stale: false, groups: [], envelope: '' });
  eq([['display:flex', 'flex-wrap:wrap', 'flex:0 1 auto', 'min-width:0', 'max-width:100%'].filter((d) => !ctl.includes(d)),
    /<\/span><\/span><span class="ctl"><label class="every"[^]*data-switch="all"[^]*data-switch="new"[^]*<span class="acts">(?:<span class="box"[^>]*>)?<button data-act="selectAll"[^>]*>Select all<\/button>(?:<\/span>)?(?:<span class="box"[^>]*>)?<button data-act="clear"[^>]*>Clear<\/button>(?:<\/span>)?<\/span><span class="acts"[^>]*><button data-act="archivePlans"[^>]*>Archive closed plan rows<\/button><\/span><\/span><\/div>/.test(head)],
  [[], true], 'the two switches and the three buttons go together after the heading\'s words, on its line or the next, and wrap among themselves where the panel is narrower than all five');

  /* ── The boxes, as the Settings editor's checkbox ── */
  const rule = (sel) => { const at = style.indexOf(`${sel}{`); return at < 0 ? '' : style.slice(at + sel.length + 1, style.indexOf('}', at)); };
  const box = rule('input[type=checkbox]');
  eq(['appearance:none', 'box-sizing:border-box', 'width:18px', 'height:18px', 'margin:0', 'border:1px solid var(--vscode-checkbox-border)', 'border-radius:3px',
    'background:var(--vscode-checkbox-background)', 'color:var(--vscode-checkbox-foreground)'].filter((d) => !box.includes(d)), [],
  'every box of the panel is 18px with the theme\'s checkbox border, background and foreground, rounded by 3px, as the Settings editor\'s checkbox');
  eq(/input\[type=checkbox\]:disabled\{background:var\(--vscode-checkbox-disabled-background,var\(--vscode-checkbox-background\)\);border-color:var\(--vscode-checkbox-disabled-background,var\(--vscode-checkbox-border\)\);\ncolor:var\(--vscode-checkbox-disabled-foreground,var\(--vscode-checkbox-foreground\)\)/.test(style),
    true, 'a greyed-out box takes the theme\'s colours for a disabled checkbox');
  const mark = rule('input[type=checkbox]:checked:not(:indeterminate)::before,input[type=checkbox]:indeterminate::before');
  eq([['content:\'\'', 'left:0', 'top:0', 'width:16px', 'height:16px', 'background:currentColor'].filter((d) => !mark.includes(d)), /transform|left:-|top:-/.test(mark)], [[], false],
    'a ticked box has a mark of 16px inside its border, in the box\'s foreground, the size of the check in the Settings editor\'s box');
  eq([/input\[type=checkbox\]:checked:not\(:indeterminate\)::before\{clip-path:path\('M13\.6572 3\.13573[^']*'\)\}/.test(style),
    /input\[type=checkbox\]:indeterminate::before\{clip-path:path\('M5 8\.5C[^']*'\)\}/.test(style)], [true, true],
  'the mark is the outline of VS Code\'s check icon, and a group with a part of it ticked has its dash');
  eq([style.includes('.row:not(.managed)>:not(input):not(.box):not(.dot){opacity:.7}'), /\.row:not\(\.managed\)\{opacity/.test(style)], [true, false],
    'an unticked row is fainter in all but its box, which stays as VS Code draws an unticked one, and its dot, which keeps its fixed colour');
  eq([style.includes('.row .doing,.row .by{order:2;flex:1 1 0;min-width:0;margin-left:calc(18px + 6px + 4.6em * .85 + 6px + 8px + 6px)}'), style.includes('.row .questions,.row .take{order:2}')
    && style.includes('.row:has(.doing) .name,.row:has(.by) .name{flex:1 1 0}'),
    style.includes('.row:has(.doing)::before,.row:has(.by)::before{content:\'\';order:1;flex-basis:100%;height:0}')], [true, true, true],
    'in a narrow panel, a ticked row\'s state, its questions and Lead it from here, and a supervisor\'s "a supervisor", go on a line of their own under the row, indented past the 18px box, the role of 4.6em in its .85em font, the 8px dot and the row\'s three gaps so they start under the title');
};
