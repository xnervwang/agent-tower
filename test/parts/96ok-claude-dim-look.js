// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Claude Code page's dialogs drawn as Claude Code 2.1.352's new look has them (media/claude-look.css,
 * media/claude-extras.js), beyond what they mark as working (96oi, 96oj):
 *   off       a dialog's button that cannot be pressed is on the fill of one that cannot be used, in the words of one,
 *             with no edge and not bold, where it was faded to half; dashed with no fill in a high contrast theme
 *   loading   a dialog's loading words at the chat's size, Status's and Context usage's in the quiet ink and the
 *             others in the text colour; Sandbox's and Memory's centred, 16px above and under them; Slash commands'
 *             Loading skills… centred at the foot of the list and kept in sight there on the raised surface
 *   plugin    a plugin being worked on has the turning ring for its status dot after its name, with no words beside it
 *   page      each rule is a Claude Code page's, so that a Codex or OpenCode page draws its dialogs as before
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, root }) => {
  const palette = require(path.join(root, 'chat', 'test', 'ui', 'palette.js'));
  /* claude-look.css with each palette.css colour it takes written out. */
  const look = palette.resolve(fs.readFileSync(path.join(root, 'chat', 'media', 'claude-look.css'), 'utf8'));
  const extras = fs.readFileSync(path.join(root, 'chat', 'media', 'claude-extras.js'), 'utf8');
  const P = 'body[data-agent="Claude Code"][data-look="panel"]';
  const HC = 'body.vscode-high-contrast[data-agent="Claude Code"][data-look="panel"]';
  const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  /* The declarations of every rule whose last selector is `sel`. */
  const block = (sel) => [...look.matchAll(new RegExp(`\\n\\s*${esc(sel)} \\{([^}]*)\\}`, 'g'))].map((m) => m[1]).join('\n');
  const has = (sel, ...decls) => decls.map((d) => block(sel).includes(d));
  const all = (n) => Array(n).fill(true);

  /* ── off ── */
  {
    const off = `${P} [role="dialog"] button.cl-action:disabled`;
    eq(has(off, 'border-color: transparent;', 'background: var(--cc-disabled-fill);', 'color: var(--cc-disabled-text);', 'opacity: 1;', 'cursor: default;', 'font-weight: 400;'), all(6),
      'off: a dialog\'s button that cannot be pressed is drawn as one, not faded');
    eq(has(`${HC} [role="dialog"] button.cl-action:disabled`, 'border-style: dashed;', 'border-color: var(--vscode-contrastBorder);', 'background: transparent;', 'color: var(--cc-quiet);'), all(4),
      'off: dashed, with no fill, in a high contrast theme');
    eq(look.indexOf(`\n${off} {`) < look.indexOf(`\n${P} [role="dialog"] button[data-working]:disabled {`), true,
      'off: before the rules for a button that works, which keep its words in the text colour');
  }

  /* ── loading ── */
  {
    eq(has(`${P} [role="dialog"] :not(button, span)[data-working]`, 'font-size: var(--vscode-chat-font-size, 13px);'), all(1), 'loading: at the chat\'s size');
    eq(has(`${P} .cl-cover > .cl-dialog-box :is(.cl-dialog-message, .cl-help)[data-working]`, 'color: var(--cc-primary);'), all(1), 'loading: in the text colour');
    eq(new RegExp(`\\n${esc(`${P} .cl-cover > .cl-dialog-box .cl-dialog-message.cl-loading-quiet[data-working]`)},\\n${esc(`${P} [role="dialog"] .cu-message[data-working]`)} \\{\\s*color: var\\(--cc-quiet\\);\\s*opacity: 1;\\s*font-style: normal;\\s*\\}`).test(look),
      true, 'loading: Status\'s and Context usage\'s in the quiet ink');
    eq(has(`${P} .cl-dialog-content > .cl-loading[data-working]`, 'margin-block: 0;', 'padding-block: 16px;', 'text-align: center;'), all(3), 'loading: Sandbox\'s and Memory\'s centred, 16px above and under');
    eq(/const CENTRED_LOADING = new Set\(\['sandbox', 'memory'\]\);/.test(extras) && /CENTRED_LOADING\.has\(kind\) \? ' cl-loading'/.test(extras), true,
      'loading: Sandbox\'s and Memory\'s loading words are the centred ones');
    eq(/const QUIET_LOADING = new Set\(\['status'\]\);/.test(extras) && /QUIET_LOADING\.has\(kind\) \? ' cl-loading-quiet'/.test(extras), true,
      'loading: Status\'s are the quiet ones');
    const foot = `${P} .cl-slash-box > .cl-dialog-content > [data-foot][data-working]`;
    eq(has(foot, 'position: sticky;', 'bottom: 0;', 'background: var(--at-raised);', 'box-shadow: 0 -4px 4px var(--at-raised);', 'text-align: center;'), all(5),
      'loading: Loading skills… kept in sight at the foot of the list, on the raised surface');
    eq(has(`${HC} .cl-slash-box > .cl-dialog-content > [data-foot][data-working]`, 'box-shadow: 0 -1px var(--at-hairline);'), all(1), 'loading: a hairline over it in high contrast');
    eq(has(`${P} .cl-slash-box .cl-skill-list:has(+ [data-foot]) .cl-skill`, 'scroll-margin-bottom: calc(1lh + 12px);'), all(1), 'loading: a row moved to is not left under it');
  }

  /* ── plugin ── */
  {
    const ring = `${P} .cl-plugin-name > .cl-plugin-dot[data-busy]`;
    eq(has(ring, 'width: var(--cl-busy-ring);', 'margin-left: 6px;', `border: 1.5px solid ${palette.colour('claude-code', 'orange')};`, 'border-top-color: transparent;', 'border-radius: 50%;', 'background: none;', 'animation: cl-working-turn 1s linear infinite;'), all(7),
      'plugin: the status dot after the name is the turning ring');
    eq(/if \(r\.dot \|\| busy\) \{/.test(extras) && /if \(busy\) dot\.setAttribute\('data-busy', ''\);/.test(extras) && !/cl-plugin-busy/.test(extras), true,
      'plugin: the row marks its dot busy and writes no words beside it');
  }

  /* ── page ── */
  {
    const text = look.replace(/\/\*[\s\S]*?\*\//g, '');
    const heads = [...text.matchAll(/(^|\})\s*([^{}@]+)\{/g)].map((m) => m[2].trim()).filter((h) => /cl-action:disabled|cl-loading|cl-plugin-dot\[data-busy\]|\[data-foot\]\[data-working\]|cu-message\[data-working\]/.test(h));
    const loose = heads.flatMap((h) => h.split(/,\n/)).map((s) => s.trim()).filter((s) => !/^body(\.[a-z-]+)*\[data-agent="Claude Code"\]\[data-look="panel"\] /.test(s));
    eq(loose, [], 'page: every rule of these is a Claude Code page\'s');
  }
};
