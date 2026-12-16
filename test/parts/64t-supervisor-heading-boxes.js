// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A look of the Supervisor panel (src/supervisors/view.js) that follows VS Code's own. The heading's title, where its
 * line has no room for it, is cut to the letters that fit and an ellipsis by the panel's script, so that the colon and
 * count come right after the ellipsis, with the whole title as its hover; the style's own cut would keep the room of the
 * letters it hides, a gap before the colon.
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

};
