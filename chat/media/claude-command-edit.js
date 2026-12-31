// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A command on a Claude Code request card that the user can change before allowing it, as the Claude Code panel's new
 * look lets one be changed in its box (the look is media/claude-command-edit.css):
 *
 *   the box     a Bash or PowerShell command shows as the call has it and takes typed text (contentEditable
 *               plaintext-only): a text box of several lines to a screen reader, named by the card's question and
 *               described by what the command does. Once changed it is marked `data-edited`, and its lines are laid
 *               out as typed. Esc there does nothing, and Tab leaves it for the answers.
 *   the answer  an allow sends the command as the box then reads (textOf) in place of the call's own (changedOf); the
 *               answer that allows it from now on stays only while every rule it grants covers the changed command
 *               (grantCovers), and No and the box for other words then move up a number (answerKeys), as they do on
 *               any request that offers no such answer
 *   hidden characters  a command with a character that would not show as what it is (a direction mark, embedding,
 *               override or isolate; a control character or a zero width character out of place) shows each as
 *               «U+XXXX» (media/command-odd.js visible) and cannot be changed: the box takes the focus and its text can
 *               be selected, and a line under the box says why
 *   kept        a changed command stays with its request while the card is drawn again
 *
 * chat.js calls command() for the text to fill a box with, typing() before filling it again, paint() once it is filled,
 * answerKeys() as it draws the answers, changedOf() as an answer is sent, and edited() for the call's row. The tests
 * require this file; the page loads it as window.ClaudeCommandEdit before chat.js.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ClaudeCommandEdit = api;
}(typeof self !== 'undefined' ? self : this, () => {
  /* The tools whose command a card lets the user change. */
  const TOOLS = Object.freeze(['Bash', 'PowerShell']);
  /* The characters that turn the direction of the text around them, which a command shown as text would hide. */
  const HIDDEN = /[\u061C\u200E\u200F\u202A-\u202E\u2066-\u2069]/;
  const HIDDEN_ALL = new RegExp(HIDDEN.source, 'g');
  const NOTE = 'This command has hidden characters, so it can’t be edited here. To change it, tell Claude what to do instead.';
  /* The keys that start a new line (enter-keys.js), looked up on each key, whichever of the two files the page loads
     first. */
  const enterKeys = () => (typeof module === 'object' && module.exports ? require('./enter-keys.js') : (typeof self !== 'undefined' && self.EnterKeys) || null);

  /* The command as a card shows it, its hidden characters written as «U+XXXX» (command-odd.js visible), looked up on
     each call, whichever of the two files the page loads first. */
  const odd = () => (typeof module === 'object' && module.exports ? require('./command-odd.js') : (typeof self !== 'undefined' && self.CommandOdd) || null);
  const boxText = (text) => { const s = String(text == null ? '' : text); const o = odd(); return o ? o.visible(s) : shown(s); };
  /* Whether a command has a character its box writes as «U+XXXX», which the box then cannot take typing for. */
  const hasHidden = (text) => boxText(text) !== String(text == null ? '' : text);
  /* `text` with each of those characters that turn the direction of the text as «U+XXXX». */
  const shown = (text) => String(text == null ? '' : text).replace(HIDDEN_ALL, (c) => `«U+${c.codePointAt(0).toString(16).toUpperCase().padStart(4, '0')}»`);
  /* Whether request `req` (a PermissionRequest) asks to run a command a card can show for changing. */
  const changeable = (req) => !!req && TOOLS.includes(String(req.tool || '')) && typeof req.command === 'string';

  /*
   * The command box `box` holds, as it reads once typed in: its text, a line break between two lines (a block, or what
   * follows a <br>) and none for a <br> that ends the last one.
   */
  function textOf(box) {
    const walk = box.ownerDocument.createTreeWalker(box);
    let out = '';
    let broke = false;
    for (let n = walk.nextNode(); n; n = walk.nextNode()) {
      if (broke) out += '\n';
      const edge = n.nodeName === 'DIV' || (!!n.previousSibling && n.previousSibling.nodeName === 'DIV');
      if (edge && out && !out.endsWith('\n')) out += '\n';
      if (n.nodeType === 3) out += n.nodeValue;
      broke = n.nodeName === 'BR';
    }
    return out;
  }

  /* ---------- whether what a grant allows covers a changed command ---------- */

  /* A rule as allowSession names it: "Bash(npm test:*)" as { tool, content }, "Bash" as { tool } for the whole tool. */
  function ruleOf(text) {
    const m = /^([A-Za-z][\w-]*)(?:\(([\s\S]*)\))?$/.exec(String(text || ''));
    return m ? { tool: m[1], content: m[2] } : null;
  }
  /* A command without the spaces, tabs and line breaks at its ends, but for those a backslash before them keeps. */
  function trimmed(command) {
    const s = String(command);
    const blank = (c) => c === ' ' || c === '\t' || c === '\n';
    let from = 0;
    while (from < s.length && blank(s[from])) from++;
    let to = s.length;
    while (to > from && blank(s[to - 1])) {
      let slashes = 0;
      while (to - 2 - slashes >= from && s[to - 2 - slashes] === '\\') slashes++;
      if (slashes % 2 === 1) break;
      to--;
    }
    return s.slice(from, to);
  }
  /* What a command matched against a wildcard rule may hold, for a rule other than one command exactly. */
  const PLAIN = /^[\p{L}\p{N}_ ./\\:=@%+,~*?'"-]*$/u;
  /* Whether rule content `content` is a wildcard: a star that no backslash escapes, and not a prefix rule's ":*". */
  function isWildcard(content) {
    if (content.endsWith(':*')) return false;
    for (let i = 0; i < content.length; i++) {
      if (content[i] !== '*') continue;
      let slashes = 0;
      for (let j = i - 1; j >= 0 && content[j] === '\\'; j--) slashes++;
      if (slashes % 2 === 0) return true;
    }
    return false;
  }
  /* `s` with each run of spaces and tabs one space. */
  const oneSpace = (s) => s.replace(/[ \t]{2,}|\t/g, ' ');
  /*
   * Whether wildcard `pattern` matches command `command`: a star stands for any run of characters, a backslash before a
   * star or a backslash for that character itself, and two stars between slashes for one slash or a run of folders; a
   * pattern that ends in " *" also matches the words before it alone. Runs of spaces count as one, and the command
   * starts with the pattern's words before its first star.
   */
  function wildcardMatches(pattern, command) {
    if (pattern.includes('\u0000')) return false;
    const pat = oneSpace(pattern.trim());
    const cmd = oneSpace(command);
    const lead = pat.replace(/[*\\][\s\S]*$/, '').trimEnd();
    if (!cmd.startsWith(lead)) return false;
    const STAR = '\u0000s\u0000', SLASH = '\u0000b\u0000';
    let marked = '';
    for (let i = 0; i < pat.length; i++) {
      if (pat[i] === '\\' && i + 1 < pat.length && (pat[i + 1] === '*' || pat[i + 1] === '\\')) { marked += pat[i + 1] === '*' ? STAR : SLASH; i++; } else marked += pat[i];
    }
    const literal = marked.replace(/[.+?^${}()|[\]\\'"]/g, '\\$&');
    const segments = literal.split(/\/(?:\*\*\/)+/);
    const pieces = [];
    segments.forEach((seg, g) => {
      const whole = `${g > 0 ? '/' : ''}${seg}${g < segments.length - 1 ? '/' : ''}`;
      whole.split('*').forEach((part, k) => pieces.push({ source: part.split(STAR).join('\\*').split(SLASH).join('\\\\'), back: g > 0 && k === 0 ? 1 : 0 }));
    });
    if (pieces.length === 2 && pieces[0].source && pieces[1].source === '') pieces[0].source = pieces[0].source.replace(/ $/, '(?: |$)');
    let at = 0;
    for (let i = 0; i < pieces.length; i++) {
      const p = pieces[i];
      if (p.source.length > 2 * cmd.length + 7) return false;
      const re = new RegExp(p.source + (i === pieces.length - 1 ? '$' : ''), i === 0 ? 'y' : 'g');
      re.lastIndex = at - p.back;
      if (!re.test(cmd)) return false;
      at = re.lastIndex;
    }
    return true;
  }
  /* Whether a rule of `tool` with content `content` (undefined for the whole tool) allows command `changed`, the
     call's own being `original`: never the rule of the call's own command alone, and a PowerShell rule whatever the
     case of its letters. */
  function ruleCovers(tool, content, original, changed) {
    if (!TOOLS.includes(tool)) return false;
    if (content === undefined) return true;
    if (content === original) return false;
    const ps = tool === 'PowerShell';
    const low = (s) => (ps ? s.toLowerCase() : s);
    const rule = low(content);
    const cmd = low(ps ? changed.trim() : trimmed(changed));
    const prefix = /^(.+):\*$/.exec(rule);
    const kind = prefix ? 'prefix' : isWildcard(rule) ? 'wildcard' : 'exact';
    if (kind !== 'exact' && !PLAIN.test(cmd)) return false;
    if (kind === 'exact') return cmd === (ps ? rule.trim() : rule);
    if (kind === 'prefix') return cmd === prefix[1] || cmd.startsWith(`${prefix[1]} `);
    return wildcardMatches(rule, cmd);
  }
  /* Whether allowSession `grant` (rules, directories, mode) still allows command `changed` in place of `original`: a mode
     alone does, a folder does not, and each rule has to (ruleCovers). */
  function grantCovers(grant, original, changed) {
    if (changed === original) return true;
    const g = grant && typeof grant === 'object' ? grant : {};
    if (Array.isArray(g.directories) && g.directories.length) return false;
    return (Array.isArray(g.rules) ? g.rules : []).every((text) => {
      const r = ruleOf(text);
      return !!r && ruleCovers(r.tool, r.content, original, changed);
    });
  }

  /* ---------- the box on the page ---------- */

  /* The command each request's box was changed to, by request. */
  const kept = new Map();
  /* What each box is for: { requestId, original, open, readOnly }. */
  const boxes = new WeakMap();
  let ids = 0;
  const idOf = (e) => { if (!e.id) e.id = `cc-cmd-${++ids}`; return e.id; };

  /* The text to fill the box of request `requestId` with, `req` its PermissionRequest: the command as the user last
     changed it, else as the call has it, its hidden characters shown; null for a request whose command is not one a
     card lets the user change, or one answered. */
  function command(requestId, req, decided) {
    if (decided || !changeable(req)) { kept.delete(requestId); return null; }
    return kept.has(requestId) ? kept.get(requestId) : boxText(req.command);
  }
  /* Whether `box` holds what the user typed for request `requestId`, which filling it again would undo. */
  function typing(box, requestId) {
    const b = box && boxes.get(box);
    return !!b && b.requestId === requestId && kept.has(requestId) && box.hasAttribute('data-edited');
  }
  /* The command the user changed request `requestId`'s box to, as an allow sends it; null while it is the call's own. */
  function changedOf(requestId, req) {
    if (!kept.has(requestId) || !changeable(req)) return null;
    const text = kept.get(requestId);
    return text === req.command ? null : text;
  }
  /* Whether the box of a card, `box`, was typed in. */
  const edited = (box) => !!box && boxes.has(box) && box.hasAttribute('data-edited');

  /* Puts the caret, while it sits in the box between two of its lines, into the line before it (at the line's end,
     before the break an empty line holds) or into the first line when it is before them all, so that what is typed
     goes into a line. */
  function inLine(box) {
    const doc = box.ownerDocument;
    const sel = doc.getSelection && doc.getSelection();
    if (!sel || !sel.isCollapsed || sel.anchorNode !== box || doc.activeElement !== box || !box.hasAttribute('contenteditable')) return;
    const first = sel.anchorOffset === 0;
    const before = box.childNodes[first ? 0 : sel.anchorOffset - 1];
    const after = box.childNodes[sel.anchorOffset];
    if (!before || before.nodeName !== 'DIV' || (after && after.nodeName !== 'DIV')) return;
    sel.collapse(before, first ? 0 : before.childNodes.length - (before.lastChild && before.lastChild.nodeName === 'BR' ? 1 : 0));
  }
  const watchedDocs = new WeakSet();
  function watchSelection(doc) {
    if (watchedDocs.has(doc)) return;
    watchedDocs.add(doc);
    doc.addEventListener('selectionchange', () => { const a = doc.activeElement; if (a && boxes.has(a)) inLine(a); });
  }

  /* The box's listeners, once: typing marks it changed and keeps the command; Esc does nothing in it; Ctrl+A (Cmd+A)
     in a box that cannot be changed selects its text. */
  function listen(box) {
    box.addEventListener('beforeinput', () => inLine(box));
    box.addEventListener('input', () => {
      const b = boxes.get(box);
      if (!b || !b.open || b.readOnly) return;
      box.setAttribute('data-edited', '');
      box.removeAttribute('data-kept-edit');
      kept.set(b.requestId, textOf(box));
      if (typeof b.changed === 'function') b.changed();
    });
    box.addEventListener('keydown', (e) => {
      const b = boxes.get(box);
      if (!b || !b.open || e.target !== box) return;
      /* Alt+Enter (Option+Enter on a Mac) starts a new line in an editable box, as it does in the panel. */
      const keys = b.readOnly ? null : enterKeys();
      if (keys && keys.altEnterIn(e, box, box.ownerDocument)) return;
      if (e.key === 'Escape' && !b.readOnly) { e.preventDefault(); return; }
      if (b.readOnly && (e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && String(e.key).toLowerCase() === 'a') {
        e.preventDefault();
        e.stopPropagation();
        const sel = box.ownerDocument.getSelection();
        if (sel) sel.selectAllChildren(box);
      }
    });
  }

  const EDIT_ATTRS = ['contenteditable', 'role', 'aria-multiline', 'aria-readonly', 'aria-labelledby', 'aria-describedby', 'spellcheck', 'data-edited', 'data-kept-edit', 'tabindex'];
  /*
   * Makes the box of request card `entry` (chat.js: what, desc, boxes) one the user can change while `open`, for request
   * `requestId` asking `req`: `label` is the card's question, which names the box, and `changed` is called each time
   * the user types in it. A command with hidden characters gets a box that takes the focus but no typing, and the line
   * that says why (entry.cmdNote) after the box and its row. Any other box, or one whose card was answered, is plain again.
   */
  function paint(entry, { requestId, req, open, label = null, changed = null }) {
    const box = entry && entry.what;
    if (!box) return;
    const doc = box.ownerDocument;
    const on = !!open && changeable(req) && !box.hidden;
    const readOnly = on && hasHidden(req.command);
    let b = boxes.get(box);
    if (!on) {
      if (b) { for (const a of EDIT_ATTRS) box.removeAttribute(a); b.open = false; }
      if (entry.cmdNote) entry.cmdNote.hidden = true;
      return;
    }
    if (!b) {
      b = {};
      boxes.set(box, b);
      listen(box);
      watchSelection(doc);
    }
    Object.assign(b, { requestId, original: req.command, open: true, readOnly, changed });
    box.setAttribute('role', 'textbox');
    box.setAttribute('aria-multiline', 'true');
    box.setAttribute('spellcheck', 'false');
    if (label) box.setAttribute('aria-labelledby', idOf(label));
    /* A command filled from what the user changed it to before the card was drawn again. */
    box.toggleAttribute('data-kept-edit', kept.has(requestId) && !box.hasAttribute('data-edited') && kept.get(requestId) !== req.command);
    if (readOnly) {
      box.removeAttribute('contenteditable');
      box.tabIndex = 0;
      box.setAttribute('aria-readonly', 'true');
      if (!entry.cmdNote) {
        entry.cmdNote = doc.createElement('div');
        entry.cmdNote.className = 'perm-cmd-note';
        entry.cmdNote.dataset.caution = '';
        entry.cmdNote.textContent = NOTE;
        if (entry.boxes && entry.boxes.parentNode) entry.boxes.before(entry.cmdNote);
        else box.after(entry.cmdNote);
      }
      entry.cmdNote.hidden = false;
    } else {
      box.setAttribute('contenteditable', 'plaintext-only');
      box.removeAttribute('tabindex');
      box.removeAttribute('aria-readonly');
      if (entry.cmdNote) entry.cmdNote.hidden = true;
    }
    const said = [readOnly && entry.cmdNote ? idOf(entry.cmdNote) : '', entry.desc && !entry.desc.hidden && entry.desc.textContent ? idOf(entry.desc) : ''].filter(Boolean);
    if (said.length) box.setAttribute('aria-describedby', said.join(' '));
    else box.removeAttribute('aria-describedby');
  }
  /* Takes the box of a card that was answered out of typing. */
  function settle(entry) {
    const box = entry && entry.what;
    const b = box && boxes.get(box);
    if (!b) return;
    b.open = false;
    box.removeAttribute('contenteditable');
    box.removeAttribute('tabindex');
  }

  /*
   * The answers of request card `entry` (chat.js: decide, denyRow) for request `requestId` asking `req`, an open one
   * whose answers are its own three, as the panel numbers them: while the request offers no second answer
   * (`noAllowSession`, src/engines/contract.js), or once the command was changed, while what that answer grants does
   * not cover the changed command, that answer is hidden, No is 2 and the box for other words 3; else they are 2, 3
   * and 4. Returns whether it is hidden; the key of the box for other words is entry.denyKey.
   */
  function answerKeys(entry, requestId, req) {
    const changed = changedOf(requestId, req);
    const off = req.noAllowSession === true || (changed !== null && !grantCovers(req.allowSession, req.command, changed));
    const [, always, no] = entry.decide || [];
    if (always) always.hidden = off;
    if (no) no.dataset.key = off ? '2' : '3';
    entry.denyKey = off ? '3' : '4';
    const key = entry.denyRow && entry.denyRow.querySelector('.perm-key');
    if (key && key.textContent !== entry.denyKey) key.textContent = entry.denyKey;
    return off;
  }

  return { TOOLS, NOTE, HIDDEN, hasHidden, shown, changeable, textOf, ruleOf, trimmed, isWildcard, wildcardMatches, ruleCovers, grantCovers,
    command, typing, changedOf, edited, paint, settle, answerKeys };
}));
