// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The Supervisor panel (src/supervisors/view.js) is sent its whole list again each time what it shows changes, which
 * with a row's "N minutes ago" is most of its ticks. A list drawn between the press and the release of a tick or a
 * button would take that tick or button away under the pointer, and the click with it; a list drawn while the keyboard
 * is on a tick would send the focus to the page. So a list that arrives during a press on the list waits until the press
 * ends, and is then drawn after the click; and the tick, box or button that had the focus has it again in the new list.
 */
const path = require('path');
const vmod = require('vm');

module.exports = async ({ eq, root }) => {
  const view = require(path.join(root, 'src', 'supervisors', 'view.js'));
  const page = view.shell('', 'n', 'x');

  /* ── A list that arrives during a press waits for its end ── */
  const hold = /\nlet held = null[\s\S]*?\nwindow\.addEventListener\('blur', unpress\);\n/.exec(page);
  eq(!!hold, true, 'the panel\'s script keeps a list back while a press on the list is under way');
  if (hold) {
    const on = { window: {}, document: {} };
    const listen = (where) => (type, fn) => { (on[where][type] = on[where][type] || []).push(fn); };
    const timers = [];
    const drawn = [];
    const ctx = {
      window: { addEventListener: listen('window') },
      document: { activeElement: null, addEventListener: listen('document') },
      setTimeout: (fn) => { timers.push(fn); },
      apply: (html) => { drawn.push(html); },
    };
    vmod.runInNewContext(hold[0], ctx);
    const fire = (where, type, ev) => { for (const fn of on[where][type] || []) fn(ev); };
    const later = () => { while (timers.length) timers.shift()(); };
    const list = (html) => fire('window', 'message', { data: { type: 'body', html } });
    const inBody = { closest: (s) => (s === '#body' ? {} : null) };
    const outside = { closest: () => null };
    list('a');
    eq(drawn, ['a'], 'with nothing pressed, a list is drawn as it comes');
    fire('document', 'pointerdown', { target: inBody });
    list('b');
    list('c');
    later();
    eq(drawn, ['a'], 'pressed on the list, the lists that come wait: the tick or button under the pointer stays for its click');
    fire('document', 'pointerup', {});
    eq(drawn, ['a'], 'not drawn in the release itself, which the click follows');
    later();
    eq(drawn, ['a', 'c'], 'then the last of them is drawn, once');
    fire('document', 'pointerdown', { target: outside });
    list('d');
    eq(drawn, ['a', 'c', 'd'], 'a press outside the list keeps nothing back');
    fire('document', 'pointerup', {});
    later();
    fire('document', 'pointerdown', { target: inBody });
    list('e');
    fire('document', 'pointercancel', {});
    later();
    eq(drawn, ['a', 'c', 'd', 'e'], 'a press the browser takes back ends as a release does');
    fire('document', 'pointerdown', { target: inBody });
    list('f');
    fire('window', 'blur', {});
    later();
    eq(drawn, ['a', 'c', 'd', 'e', 'f'], 'and so does the panel losing the focus with the button down, which sends no release');
    ctx.document.activeElement = { matches: (s) => s === 'select[data-subject]' };
    list('g');
    eq(drawn.length, 5, 'with the Supervisor box open, a list waits as before');
    ctx.document.activeElement = null;
    fire('document', 'focusout', { target: { matches: (s) => s === 'select[data-subject]' } });
    later();
    eq(drawn[5], 'g', 'and is drawn once the box loses the focus');
  }

  /* ── The focus comes back to what had it ── */
  const focus = /\nconst FOCUS_KEYS = [\s\S]*?\nconst refocus = [^\n]*\n/.exec(page);
  eq(!!focus, true, 'the panel\'s script finds what had the focus again in a new list');
  if (focus) {
    const el = (tag, attrs) => ({ tagName: tag.toUpperCase(), attrs, focused: 0,
      hasAttribute: (k) => k in attrs, getAttribute: (k) => (k in attrs ? attrs[k] : null), focus() { this.focused += 1; } });
    let kids = [];
    const body = { contains: (n) => kids.includes(n), querySelectorAll: (sel) => {
      const m = /^(\w+)\[([\w-]+)\]$/.exec(sel);
      return m ? kids.filter((n) => n.tagName.toLowerCase() === m[1] && m[2] in n.attrs) : [];
    } };
    const ctx = { document: { activeElement: null, getElementById: (id) => (id === 'body' ? body : null) } };
    vmod.runInNewContext(`${focus[0]}\nthis.focusOf = focusOf; this.refocus = refocus;`, ctx);
    const tick = el('input', { type: 'checkbox', 'data-key': 'codex:A1' });
    const lead = el('button', { 'data-lead': 'codex:S1' });
    kids = [tick, lead];
    ctx.document.activeElement = tick;
    const was = ctx.focusOf();
    const tick2 = el('input', { type: 'checkbox', 'data-key': 'codex:A1' }), other = el('input', { type: 'checkbox', 'data-key': 'codex:B2' });
    kids = [other, tick2];
    ctx.refocus(was);
    eq([JSON.stringify(was), tick2.focused, other.focused], [JSON.stringify(['input', 'data-key', 'codex:A1']), 1, 0],
      'the tick that had the focus has it again in the new list, found by its conversation');
    kids = [tick, lead];
    ctx.document.activeElement = lead;
    const was2 = ctx.focusOf();
    const lead2 = el('button', { 'data-lead': 'codex:S1' });
    kids = [lead2];
    ctx.refocus(was2);
    eq(lead2.focused, 1, 'and so does a button, by what it is for');
    ctx.document.activeElement = body;
    eq(ctx.focusOf(), null, 'with the focus on nothing in the list, nothing is given it after');
  }
  eq(/const apply = \(html\) => \{ away\(\); const f = focusOf\(\); document\.getElementById\('body'\)\.innerHTML = html; refocus\(f\);/.test(page), true,
    'a list is drawn with the focus kept');
};
