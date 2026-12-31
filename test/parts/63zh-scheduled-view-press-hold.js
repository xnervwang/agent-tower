// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The Scheduled tasks view (src/scheduled-tasks/view.js) is sent its whole body again each time what it shows changes,
 * which with a task's "N minutes ago" and its countdown is at least once a minute. A body drawn between the press and the
 * release of a button or link would take it away under the pointer, and the click with it; a body drawn while the
 * keyboard is on a button would send the focus to the page. So a body that arrives during a press on it waits until the
 * press ends, and is then drawn after the click; and the button or link that had the focus has it again in the new body,
 * found by what it does and for which task.
 */
const path = require('path');
const vmod = require('vm');

module.exports = async ({ eq, root }) => {
  const view = require(path.join(root, 'src', 'scheduled-tasks', 'view.js'));
  const page = view.shell('', 'n', 'x');

  /* ── A body that arrives during a press waits for its end ── */
  const hold = /\nlet held = null[\s\S]*?\nwindow\.addEventListener\('blur', unpress\);\n/.exec(page);
  eq(!!hold, true, 'the view\'s script keeps a body back while a press on it is under way');
  if (hold) {
    const on = { window: {}, document: {} };
    const listen = (where) => (type, fn) => { (on[where][type] = on[where][type] || []).push(fn); };
    const timers = [];
    const drawn = [];
    const ctx = {
      window: { addEventListener: listen('window') },
      document: { addEventListener: listen('document') },
      setTimeout: (fn) => { timers.push(fn); },
      apply: (html) => { drawn.push(html); },
    };
    vmod.runInNewContext(hold[0], ctx);
    const fire = (where, type, ev) => { for (const fn of on[where][type] || []) fn(ev); };
    const later = () => { while (timers.length) timers.shift()(); };
    const body = (html) => fire('window', 'message', { data: { type: 'body', html } });
    const inBody = { closest: (s) => (s === '#body' ? {} : null) };
    const outside = { closest: () => null };
    body('a');
    eq(drawn, ['a'], 'with nothing pressed, a body is drawn as it comes');
    fire('document', 'pointerdown', { target: inBody });
    body('b');
    body('c');
    later();
    eq(drawn, ['a'], 'pressed on the view, the bodies that come wait: the button under the pointer stays for its click');
    fire('document', 'pointerup', {});
    eq(drawn, ['a'], 'not drawn in the release itself, which the click follows');
    later();
    eq(drawn, ['a', 'c'], 'then the last of them is drawn, once');
    fire('document', 'pointerdown', { target: outside });
    body('d');
    eq(drawn, ['a', 'c', 'd'], 'a press outside the body keeps nothing back');
    fire('document', 'pointerup', {});
    later();
    fire('document', 'pointerdown', { target: inBody });
    body('e');
    fire('document', 'pointercancel', {});
    later();
    eq(drawn, ['a', 'c', 'd', 'e'], 'a press the browser takes back ends as a release does');
    fire('document', 'pointerdown', { target: inBody });
    body('f');
    fire('window', 'blur', {});
    later();
    eq(drawn, ['a', 'c', 'd', 'e', 'f'], 'and so does the view losing the focus with the button down, which sends no release');
  }

  /* ── The focus comes back to what had it ── */
  const focus = /\nconst FOCUS_KEYS = [\s\S]*?\nconst refocus = [^\n]*\n/.exec(page);
  eq(!!focus, true, 'the view\'s script finds what had the focus again in a new body');
  if (focus) {
    const el = (tag, attrs) => ({ tagName: tag.toUpperCase(), attrs, focused: 0,
      hasAttribute: (k) => k in attrs, getAttribute: (k) => (k in attrs ? attrs[k] : null), focus() { this.focused += 1; } });
    let kids = [];
    const node = { contains: (n) => kids.includes(n), querySelectorAll: (sel) => {
      const m = /^(\w+)\[([\w-]+)\]$/.exec(sel);
      return m ? kids.filter((n) => n.tagName.toLowerCase() === m[1] && m[2] in n.attrs) : [];
    } };
    const ctx = { document: { activeElement: null, getElementById: (id) => (id === 'body' ? node : null) } };
    vmod.runInNewContext(`${focus[0]}\nthis.focusOf = focusOf; this.refocus = refocus;`, ctx);
    const pause = el('button', { 'data-act': 'pause', 'data-id': 'T1' }), pauseOther = el('button', { 'data-act': 'pause', 'data-id': 'T2' });
    kids = [pauseOther, pause];
    ctx.document.activeElement = pause;
    const was = ctx.focusOf();
    const pause2 = el('button', { 'data-act': 'pause', 'data-id': 'T1' }), run2 = el('button', { 'data-act': 'run', 'data-id': 'T1' }),
      pauseOther2 = el('button', { 'data-act': 'pause', 'data-id': 'T2' });
    kids = [pauseOther2, run2, pause2];
    ctx.refocus(was);
    eq([pause2.focused, run2.focused, pauseOther2.focused], [1, 0, 0],
      'the Pause button that had the focus has it again in the new body: the same act for the same task');
    const all = el('button', { 'data-act': 'pauseAll' });
    kids = [all];
    ctx.document.activeElement = all;
    const was2 = ctx.focusOf();
    const all2 = el('button', { 'data-act': 'pauseAll' });
    kids = [all2];
    ctx.refocus(was2);
    eq(all2.focused, 1, 'and so does a button for no one task, such as Pause All');
    const twist = el('button', { 'data-toggle': 'T1' });
    kids = [twist];
    ctx.document.activeElement = twist;
    const was3 = ctx.focusOf();
    const twist2 = el('button', { 'data-toggle': 'T1' });
    kids = [twist2];
    ctx.refocus(was3);
    eq(twist2.focused, 1, 'and a task\'s Show the latest runs button');
    ctx.document.activeElement = node;
    eq(ctx.focusOf(), null, 'with the focus on nothing in the body, nothing is given it after');
  }
  eq(/const apply = \(html\) => \{ const f = focusOf\(\); document\.getElementById\('body'\)\.innerHTML = html; untitle\(\); refocus\(f\); toReveal\(\); retip\(\); \};/.test(page), true,
    'a body is drawn with its hover texts moved off the browser\'s titles, the focus kept, scrolled to the task the window marked, if any, and the hover text shown put on what is now under the pointer');
};
