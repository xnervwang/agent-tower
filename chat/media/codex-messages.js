// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * How a Codex conversation's page draws the messages and replies that Codex's own panel draws its own way: a reply's
 * link to a file (its file's icon and "(line N)"), inline code that is not a link, a reply's images as small pictures
 * side by side and their larger view, an image at a relative path as an empty square with an image's icon, images
 * turned off as "[Image]", a message that set a goal (/goal <objective>) as its objective, what went with a message
 * above it (its pictures, then a pill for each file and selection), the message box's cards for a selection added from
 * the editor, and a long paste that goes with the message as a file of its own. The functions with no DOM are for the
 * tests; create() gives the page (media/chat.js) what it calls. The page loads this as window.CodexMessages before
 * chat.js, and uses it only in a Codex conversation.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.CodexMessages = api;
}(typeof self !== 'undefined' ? self : this, () => {
  /* Codex's panel's file names and extensions of code, which it labels with a line even at line 1. */
  const CODE_NAMES = new Set(['.env', '.env.example', '.env.local', '.gitignore', '.npmrc', '.prettierignore', '.prettierrc', 'dockerfile', 'makefile', 'requirements.txt']);
  const CODE_EXTS = new Set(['bash', 'c', 'cc', 'cfg', 'conf', 'cpp', 'css', 'cxx', 'go', 'h', 'har', 'hh', 'hpp', 'htm', 'html', 'hxx', 'ini', 'ipynb', 'java', 'js',
    'json', 'json5', 'jsonl', 'jsx', 'less', 'lock', 'm', 'mjs', 'mts', 'php', 'phtml', 'ps1', 'py', 'pyi', 'rb', 'rs', 'sass', 'scss', 'sh', 'sql', 'toml', 'ts', 'tsx',
    'vue', 'webmanifest', 'xhtml', 'xml', 'yaml', 'yml', 'zsh']);
  /* Extensions longer than four letters that Codex's panel still takes for a file's. */
  const LONG_EXTS = new Set(['asciidoc', 'backup', 'bundle', 'config', 'deploy', 'design', 'docbook', 'dockerfile', 'dockerignore', 'editorconfig', 'eslintignore',
    'gitattributes', 'gitignore', 'gitkeep', 'gradle', 'graphqls', 'ignore', 'ipynb', 'keynote', 'lockfile', 'markdown', 'markup', 'matlab', 'mkdocs', 'module',
    'notebook', 'npmignore', 'output', 'parquet', 'pickle', 'policy', 'postcssrc', 'prettierignore', 'python', 'readme', 'schema', 'shader', 'sqlite', 'sqlite3',
    'storyboard', 'styles', 'target', 'terraform', 'webpackrc', 'workspace', 'xcodeproj', 'yarnlock']);
  /* The codicon a file link starts with, by the file's extension; a folder's, and any other file's. */
  const ICONS = Object.freeze({ py: 'python', pyi: 'python', ipynb: 'python', json: 'json', json5: 'json', jsonl: 'json', md: 'markdown', markdown: 'markdown',
    rb: 'ruby', go: 'go', sh: 'terminal-bash', bash: 'terminal-bash', zsh: 'terminal-bash', png: 'file-media', jpg: 'file-media', jpeg: 'file-media', gif: 'file-media',
    webp: 'file-media', svg: 'file-media', pdf: 'file-pdf', zip: 'file-zip', gz: 'file-zip', tgz: 'file-zip', tar: 'file-zip' });
  const FOLDER_ICON = 'folder';
  const FILE_ICON = 'file';
  const CODE_ICON = 'file-code';
  /* Codex's panel's words in its larger view of an image, and for an image turned off. */
  const CLOSE_IMAGE = 'Close image preview';
  const IMAGE_OFF = '[Image]';
  /* The name of an image it cannot show with no alt text, and the codicon its square falls back on. */
  const IMAGE_UNAVAILABLE = 'Image unavailable';
  const IMAGE_ICON = 'file-media';
  /* A paste this long goes with the message as a file, as in Codex's panel, under this name. */
  const PASTE_ATTACH_CHARS = 5000;
  const PASTE_NAME = 'Pasted text.txt';
  const PASTE_TITLE = 'Pasted text';
  const PASTE_SHOW = 'Show in text field';
  const PASTE_ADDING = 'Adding pasted text\u2026';
  const PASTE_REMOVE = 'Remove pasted text attachment';
  const PASTE_PREVIEW_CHARS = 80;

  const basename = (p) => String(p || '').split(/[\\/]/).filter(Boolean).pop() || String(p || '');

  /* The objective of a message that set a goal in Codex's panel ("/goal <objective>"), or '' for any other text. */
  function goalObjective(text) {
    const m = /^\/goal[ \t]+(\S[\s\S]*)$/i.exec(String(text == null ? '' : text).trim());
    return m ? m[1].trim() : '';
  }
  /* A user message as the page draws it: one that set a goal shows its objective, marked as a goal. */
  function userItem(item) {
    if (!item || item.kind !== 'user' || item.supervisor || item.sender) return item;
    const objective = goalObjective(item.text);
    return objective ? { ...item, text: objective, goal: true } : item;
  }

  /*
   * Where a link's address or words point in a file, as Codex's panel reads them: { path, line, col, endLine } with 0 for
   * none, from :line, :line:col, :line-end, #Lline, #LlineCcol or #Lline-Lend at its end; null for an empty one.
   */
  function locationOf(text) {
    let p = String(text == null ? '' : text).trim();
    if (!p) return null;
    let line = 0, col = 0, endLine = 0;
    const hash = /#L(\d{1,7})(?:C(\d{1,5}))?(?:-L?(\d{1,7})(?:C\d{1,5})?)?$/.exec(p);
    if (hash) {
      line = Number(hash[1]); col = Number(hash[2]) || 0; endLine = Number(hash[3]) || 0;
      p = p.slice(0, hash.index);
    } else {
      const at = /:(\d{1,7})(?::(\d{1,5}))?(?:-(\d{1,7}))?$/.exec(p);
      if (at && at.index > 0 && !/^[A-Za-z]$/.test(p.slice(0, at.index))) {
        line = Number(at[1]); col = Number(at[2]) || 0; endLine = Number(at[3]) || 0;
        p = p.slice(0, at.index);
      }
    }
    return { path: p, line, col, endLine: endLine && endLine !== line ? endLine : 0 };
  }
  /* "line 3", "lines 3-5", "line 3, column 4" as Codex's panel writes a location, or ''. */
  function locationText(ref) {
    if (!ref || !(ref.line > 0)) return '';
    const parts = [ref.endLine > 0 && ref.endLine !== ref.line ? `lines ${ref.line}-${ref.endLine}` : `line ${ref.line}`];
    if (ref.col > 0) parts.push(`column ${ref.col}`);
    return parts.join(', ');
  }
  const extOf = (name) => {
    const m = /(?:^|[\\/])[^\\/]+\.(?!\d+$)([^\\/.]+)$/i.exec(String(name || ''));
    return m ? m[1] : '';
  };
  /* Whether `text` reads as a file's path rather than words, as Codex's panel decides when a link's words name its
     file: a location at its end, or a name with an extension that is short or one it knows. */
  function looksLikeFile(text) {
    const ref = locationOf(text);
    if (!ref) return false;
    const p = ref.path;
    if (/^[a-z][a-z0-9+.-]*:\/\//i.test(p) || /^www\./i.test(p) || /^(mailto|tel):/i.test(p)) return false;
    if (ref.line > 0) return true;
    const ext = extOf(p);
    if (!ext) return false;
    if (/[\\/]/.test(p)) return true;
    if (/^[A-Za-z_$][\w.$]*\(\)$/.test(p) || (/[a-z]/.test(ext) && /[A-Z]/.test(ext.slice(1)))) return false;
    const e = ext.toLowerCase();
    return e.length <= 4 || LONG_EXTS.has(e);
  }
  /* Whether two paths name one file, one of them perhaps relative to the other's folder. */
  function samePath(a, b) {
    const x = String(a || '').replace(/\\/g, '/').replace(/\/+$/, '');
    const y = String(b || '').replace(/\\/g, '/').replace(/\/+$/, '');
    return !!x && !!y && (x === y || y.endsWith(`/${x}`) || x.endsWith(`/${y}`));
  }

  /*
   * The words of a reply's link to a file, as Codex's panel writes them: `label` is what the reply wrote, `href` where
   * it points, `target` the { path, line, col } the page opens (media/chat.js linkFile). A link whose words are its
   * address, or none, is the file's name with its location ("budget.py (line 3)"); one whose words name the file gets
   * the location after them; other words keep theirs, with the location after them ("the limits (line 5)").
   */
  function fileLinkText(label, href, target) {
    const raw = String(label == null ? '' : label).trim();
    const words = /^`[^`]+`$/.test(raw) ? raw.slice(1, -1) : raw;
    const at = locationOf(href) || { path: '', line: 0, col: 0, endLine: 0 };
    const ref = { path: (target && target.path) || at.path, line: (target && target.line) || at.line, col: (target && target.col) || at.col, endLine: at.endLine };
    const where = locationText(ref);
    const suffix = where ? ` (${where})` : '';
    const full = ref.path + suffix;
    if (!words || words === String(href || '').trim() || words === full) return basename(ref.path) + suffix;
    if (!suffix) return words;
    const said = locationOf(words);
    if (said && samePath(said.path, ref.path)) return looksLikeFile(words) ? said.path + suffix : (words.endsWith(suffix) ? words : words + suffix);
    return words.endsWith(suffix) ? words : words + suffix;
  }
  /* The codicon in front of a link to `path`: a folder's when it ends in a slash, else by its extension. */
  function fileIcon(path) {
    const p = String(path || '');
    if (/[\\/]$/.test(p)) return FOLDER_ICON;
    const name = basename(p).toLowerCase();
    const ext = extOf(name).toLowerCase();
    if (ICONS[ext]) return ICONS[ext];
    return CODE_NAMES.has(name) || CODE_EXTS.has(ext) ? CODE_ICON : FILE_ICON;
  }
  /* The hover text of a file link: the path and its location, as Codex's panel shows it. */
  function fileLinkTitle(target) {
    const where = locationText({ line: target && target.line, col: target && target.col });
    return `${(target && target.path) || ''}${where ? ` (${where})` : ''}`;
  }

  /* Where Previous and Next image show in the larger view of image `at` of `count`: none before the first or after the
     last, as in Codex's panel; and the view does not write "2 of 3". */
  function viewerArrows(at, count) {
    const n = Number(count) || 0;
    return { prev: n > 1 && at > 0, next: n > 1 && at < n - 1, count: '' };
  }
  /* Codex's panel's view has no keys for the zoom; only its - and + buttons change it. */
  const viewerZoomKey = () => false;

  /* An image turned off (agentTower.chat.replyImages) in Codex's panel's words: "[Image]" in the text, with its path
     to hover; a web image stays a link. */
  function imageOffParts(src) {
    const s = String(src || '');
    return { text: IMAGE_OFF, title: /^data:/i.test(s) ? '' : s };
  }

  /* Whether a reply's image at `src` is one Codex's panel draws as an empty square with an image's icon rather than as
     a picture or a link: one that is neither a picture's data, a local file nor a web address, such as a path relative
     to nothing the panel knows (artifacts/chart.png). */
  const imageBlankFor = (src) => {
    const s = String(src || '');
    return !!s && !/^(?:https?:)?\/\//i.test(s) && !/^data:image\/(?:png|jpeg|gif|webp|svg\+xml)[;,]/i.test(s) && !/^(?:file:\/\/|\/|[A-Za-z]:[\\/])/.test(s);
  };

  /* A file or selection that went with a message or waits in the message box, as Codex's panel labels it: `name` the
     file's name, `lines` "2-3" (or "2") for a selection, and `type` its extension in capitals (PY). `a` is a message's
     attachment ({ kind, name: "budget.py:2-3", path }) or a selection ({ path, name, startLine, endLine }). */
  function resourceParts(a) {
    const x = a || {};
    let name = String(x.name || basename(x.path || ''));
    let lines = '';
    if (Number(x.startLine) > 0) {
      const end = Number(x.endLine) > Number(x.startLine) ? Number(x.endLine) : 0;
      lines = end ? `${Number(x.startLine)}-${end}` : String(Number(x.startLine));
    } else if (x.kind === 'selection') {
      const m = /^(.*?):(\d{1,7}(?:-\d{1,7})?)$/.exec(name);
      if (m) { name = m[1]; lines = m[2]; }
    }
    const ext = extOf(name);
    return { name, lines, type: ext ? ext.toUpperCase() : '', path: typeof x.path === 'string' ? x.path : '', line: lines ? Number(lines.split('-')[0]) : 0 };
  }

  /* Whether a paste of `text` goes as a file of its own: at PASTE_ATTACH_CHARS characters or more. */
  const pasteAttaches = (text) => typeof text === 'string' && text.length >= PASTE_ATTACH_CHARS;
  /* A pasted file's card title, as Codex's panel writes it: the paste trimmed, every run of white space as one space,
     cut to PASTE_PREVIEW_CHARS characters, the last of them "…"; "Pasted text" for one with no words. The message names
     the paste to Codex by the same words (src/engines/codex/pasted.js previewOf). */
  function pastePreview(text) {
    let out = '';
    for (let rest = String(text == null ? '' : text).trim(); rest && out.length <= PASTE_PREVIEW_CHARS;) {
      const c = rest.charAt(0).trim();
      out += c || ' ';
      rest = c ? rest.slice(1) : rest.trimStart();
    }
    if (!out) return PASTE_TITLE;
    return out.length > PASTE_PREVIEW_CHARS ? out.replace(/[\uD800-\uDBFF]?..$/, '…') : out;
  }

  /* `text` without the @-tokens of the selections that go with it as cards (`tokens`, such as @budget.py#L2-3), as Codex's
     panel sends only the words around them: each token goes with the spaces after it, or the one before it when
     punctuation follows; the rest of the text is left as it was. */
  function withoutTokens(text, tokens) {
    const was = String(text == null ? '' : text);
    let t = was;
    for (const token of Array.isArray(tokens) ? tokens : []) {
      if (typeof token !== 'string' || !token) continue;
      const esc = token.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      t = t.replace(new RegExp(`[ \\t]${esc}(?=[.,;:!?)])`, 'g'), '');
      t = t.replace(new RegExp(`(^|[ \\t\\n])${esc}(?=$|\\s)[ \\t]*`, 'g'), '$1');
    }
    return t === was ? was : t.trim();
  }

  /*
   * What the page calls in a Codex conversation. deps: el(tag, cls, text), icon(name), linkFile(href) (media/chat.js),
   * api (the webview's), input (the message box), render() to draw the message box's cards again, and note(text) to say
   * why a paste could not be attached.
   */
  function create({ el, icon, linkFile, api, input, render, note } = {}) {
    /* An image at a relative path with reply images on, as Codex's panel draws one it cannot show: a 96px square with an
       image's icon, which does nothing when clicked. */
    function imageBlank(alt, title) {
      const b = el('button', 'cx-image-blank');
      b.type = 'button';
      b.disabled = true;
      b.setAttribute('aria-label', String(alt || '') || IMAGE_UNAVAILABLE);
      if (title) b.title = String(title);
      b.append(pictureIcon());
      return b;
    }
    /* A picture's outline, with a sun and a hill in it, 28px; the codicon of a picture file where there is no document. */
    function pictureIcon() {
      if (typeof document === 'undefined' || typeof document.createElementNS !== 'function') return icon(IMAGE_ICON);
      const NS = 'http://www.w3.org/2000/svg';
      const svg = document.createElementNS(NS, 'svg');
      for (const [k, v] of [['class', 'cx-image-icon'], ['viewBox', '0 0 24 24'], ['width', '28'], ['height', '28'], ['fill', 'none'], ['stroke', 'currentColor'],
        ['stroke-width', '1.6'], ['stroke-linecap', 'round'], ['stroke-linejoin', 'round'], ['aria-hidden', 'true']]) svg.setAttribute(k, v);
      const add = (tag, attrs) => { const e = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v); svg.appendChild(e); };
      add('rect', { x: '3', y: '4.5', width: '18', height: '15', rx: '3' });
      add('circle', { cx: '15.5', cy: '9.5', r: '1.8' });
      add('path', { d: 'M3.5 16.5l4.3-4.3a1.6 1.6 0 0 1 2.3 0l6.8 6.8' });
      return svg;
    }
    /* A pill for a file or selection that went with a message: the file's icon, its name and the selection's lines in
       grey. A click opens it at its first line (media/chat.js opens any .att-card with a data-path). */
    function pill(a) {
      const r = resourceParts(a);
      const card = el('span', `att-card att-${a && a.kind === 'selection' ? 'selection' : 'file'} cx-pill`);
      card.title = r.path || r.name;
      if (r.path) { card.dataset.path = r.path; if (r.line) card.dataset.line = String(r.line); card.classList.add('opens'); }
      const words = el('span', 'cx-pill-words');
      words.append(el('span', 'cx-pill-name', r.name), ...(r.lines ? [el('span', 'cx-pill-lines', r.lines)] : []));
      card.append(icon(fileIcon(r.name)), words);
      return card;
    }
    /* What went with message `entry` (media/chat.js), as Codex's panel puts it above the message: its pictures in a row,
       drawn by `card` (the page's attachmentEl), then a pill for each file and selection. */
    function userAttachments(entry, list, card) {
      const att = entry && entry.att;
      if (!att) return;
      att.classList.add('cx-att');
      if (entry.box && att.nextElementSibling !== entry.box && typeof entry.box.before === 'function') entry.box.before(att);
      const all = Array.isArray(list) ? list : [];
      const pics = all.filter((a) => a && a.kind === 'image');
      const rest = all.filter((a) => a && a.kind !== 'image');
      const rows = [];
      if (pics.length) { const r = el('div', 'cx-att-pics'); r.append(...pics.map(card)); rows.push(r); }
      if (rest.length) { const r = el('div', 'cx-att-pills'); r.append(...rest.map(pill)); rows.push(r); }
      att.replaceChildren(...rows);
    }
    /* A card in the message box for a selection that goes with the message, as Codex's panel draws one: the file's icon
       in a square, its name, and its type and lines; × removes it. `remove` is the page's own removal: a button with
       data-remove (`removeKey`, which the page's own listener reads), or a function. */
    function resourceCard(a, remove) {
      const r = resourceParts(a);
      const card = el('span', 'att-card cx-res');
      card.title = r.path || r.name;
      const box = el('span', 'cx-res-icon');
      box.append(icon(fileIcon(r.name)));
      const words = el('span', 'cx-res-words');
      words.append(el('span', 'cx-res-name', r.name), el('span', 'cx-res-sub', [r.type, r.lines].filter(Boolean).join(' \u00b7 ')));
      const x = el('button', 'cx-res-remove');
      x.type = 'button';
      x.title = `Remove ${r.name}`;
      x.setAttribute('aria-label', `Remove ${r.name}`);
      x.append(icon('close'));
      if (typeof remove === 'string') x.dataset.remove = remove;
      else if (typeof remove === 'function') x.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); remove(); });
      card.append(box, words, x);
      return card;
    }
    /* Puts `text` back in the message box where its caret is, as if typed there. */
    function insertText(text) {
      if (!input) return;
      const at = typeof input.selectionStart === 'number' ? input.selectionStart : input.value.length;
      const end = typeof input.selectionEnd === 'number' ? input.selectionEnd : at;
      input.value = input.value.slice(0, at) + text + input.value.slice(end);
      input.selectionStart = input.selectionEnd = at + text.length;
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.focus();
    }
    /* Draws each link of a reply's that opens a file as Codex's panel does: the file's icon, then its words with the
       location (fileLinkText); the hover shows where it goes. Links to images, conversations and web pages, and those
       already drawn, stay as they are. */
    function fileLinks(target) {
      if (!target || typeof linkFile !== 'function') return;
      for (const a of [...target.querySelectorAll('a[href]')]) {
        if (a.classList.contains('image-link') || a.classList.contains('conv-link') || a.classList.contains('file-link') || a.classList.contains('cx-file')) continue;
        const href = a.getAttribute('href') || '';
        const to = linkFile(href);
        if (!to) continue;
        const text = fileLinkText(a.textContent, href, to);
        a.classList.add('cx-file');
        a.title = fileLinkTitle(to);
        a.replaceChildren(icon(fileIcon(to.path)), el('span', 'cx-file-name', text));
      }
    }
    /* "[Image]" in an image's place, with its path to hover. */
    function imageOff(src) {
      const p = imageOffParts(src);
      const s = el('span', 'cx-image-off', p.text);
      if (p.title) s.title = p.title;
      return s;
    }
    /* The larger view's parts as Codex's panel has them, once it is built: Close image preview after Download, Codex's
       icons for Download and the arrows at its sides. */
    function dressViewer(view, close) {
      if (!view || view.closeBtn) return;
      const b = el('button', 'iv-ctl iv-close');
      b.type = 'button';
      b.title = CLOSE_IMAGE;
      b.setAttribute('aria-label', CLOSE_IMAGE);
      b.append(icon('close'));
      b.addEventListener('click', (e) => { e.stopPropagation(); close(); });
      view.download.after(b);
      view.closeBtn = b;
      for (const [btn, name] of [[view.download, 'download'], [view.prev, 'arrow-left'], [view.next, 'arrow-right']]) {
        const i = btn.querySelector('.codicon');
        if (i) i.className = `codicon codicon-${name}`;
      }
    }
    /* Previous and Next image and the count for image `at` of `count`. */
    function paintViewer(view, at, count) {
      const a = viewerArrows(at, count);
      view.prev.hidden = !a.prev;
      view.next.hidden = !a.next;
      view.count.textContent = a.count;
      view.count.hidden = true;
    }
    /*
     * Long pastes waiting in the message box, each { id, text, path, name, pending } until the message goes: a card
     * each (pasteChips), with its first line and Show in text field, which puts its words back in the box; the file
     * goes with the message (pasteFiles) once the extension has written it ('pastedFile').
     */
    const pastes = [];
    let pasteSeq = 0;
    const redraw = () => { if (typeof render === 'function') render(); };
    /* Selections the editor added to the message box ('compose' refs with lines): a card each rather than their token in
       the box's words, as Codex's panel has them; they go with the message as its ranges (rangeFiles). */
    const ranges = [];
    function takeRanges(refs) {
      const rest = [];
      for (const r of Array.isArray(refs) ? refs : []) {
        if (!r || !(Number(r.startLine) > 0) || typeof r.path !== 'string') { rest.push(r); continue; }
        const endLine = Number(r.endLine) >= Number(r.startLine) ? Number(r.endLine) : Number(r.startLine);
        if (!ranges.some((x) => x.path === r.path && x.startLine === Number(r.startLine) && x.endLine === endLine)) {
          ranges.push({ path: r.path, name: String(r.name || basename(r.path)), startLine: Number(r.startLine), endLine });
        }
      }
      if (rest.length !== (Array.isArray(refs) ? refs.length : 0)) redraw();
      return rest;
    }
    const rangeChips = () => ranges.map((r) => resourceCard(r, () => { const i = ranges.indexOf(r); if (i >= 0) ranges.splice(i, 1); redraw(); }));
    const rangeFiles = () => ranges.map((r) => ({ ...r }));
    function takeBack(p, restore) {
      const i = pastes.indexOf(p);
      if (i < 0) return;
      pastes.splice(i, 1);
      if (p.path && api) api.postMessage({ type: 'pasteDrop', path: p.path });
      if (restore) insertText(p.text);
      redraw();
    }
    function pasteCard(p) {
      const card = el('span', 'att-card att-paste');
      card.title = p.path || PASTE_NAME;
      card.append(icon('note'));
      const words = el('span', 'cx-paste-words');
      words.append(el('span', 'att-name', pastePreview(p.text)));
      if (p.pending) words.append(el('span', 'cx-paste-sub', PASTE_ADDING));
      else {
        const show = el('button', 'cx-paste-show', PASTE_SHOW);
        show.type = 'button';
        show.append(icon('chevron-right'));
        show.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); takeBack(p, true); });
        words.append(show);
      }
      card.append(words);
      const x = el('button', 'att-remove', '\u00d7');
      x.type = 'button';
      x.title = PASTE_REMOVE;
      x.setAttribute('aria-label', PASTE_REMOVE);
      x.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); takeBack(p, false); });
      card.append(x);
      return card;
    }
    /* A paste into the message box: a long one goes as a file of its own (true), anything else is left to the box. */
    function onPaste(e) {
      const text = e && e.clipboardData && typeof e.clipboardData.getData === 'function' ? e.clipboardData.getData('text/plain') : '';
      if (!pasteAttaches(text) || !api) return false;
      e.preventDefault();
      const p = { id: `paste${++pasteSeq}`, text, path: '', name: PASTE_NAME, pending: true };
      pastes.push(p);
      api.postMessage({ type: 'pasteFile', id: p.id, text });
      redraw();
      return true;
    }
    function pasteAnswered(m) {
      const p = pastes.find((x) => x.id === String((m && m.id) || ''));
      if (!p) { if (m && typeof m.path === 'string' && m.path && api) api.postMessage({ type: 'pasteDrop', path: m.path }); return; }
      if (m.error || typeof m.path !== 'string' || !m.path) {
        pastes.splice(pastes.indexOf(p), 1);
        if (typeof note === 'function') note(String(m.error || 'The pasted text could not be attached.'));
        insertText(p.text);
      } else {
        p.path = m.path;
        p.name = typeof m.name === 'string' && m.name ? m.name : PASTE_NAME;
        p.pending = false;
      }
      redraw();
    }
    const pasteChips = () => pastes.map(pasteCard);
    const pasteFiles = () => pastes.filter((p) => p.path && !p.pending).map((p) => ({ path: p.path, name: p.name }));
    const hasPastes = () => pastes.length > 0;
    /* Whether a card of this file waits in the message box: a paste or a selection. */
    const hasCards = () => pastes.length > 0 || ranges.length > 0;
    /* The message went: its pastes and selections went with it. */
    const sent = () => { pastes.length = 0; ranges.length = 0; };
    return { userItem, fileLinks, imageOff, imageBlankFor, imageBlank, userAttachments, resourceCard, dressViewer, paintViewer, viewerZoomKey, withoutTokens, onPaste,
      pasteAnswered, pasteChips, pasteFiles, hasPastes, takeRanges, rangeChips, rangeFiles, hasCards, sent };
  }

  return { goalObjective, userItem, withoutTokens, locationOf, locationText, looksLikeFile, samePath, fileLinkText, fileIcon, fileLinkTitle, viewerArrows, viewerZoomKey,
    imageOffParts, imageBlankFor, resourceParts, pasteAttaches, pastePreview, create, CLOSE_IMAGE, IMAGE_OFF, IMAGE_UNAVAILABLE, PASTE_ATTACH_CHARS, PASTE_NAME, PASTE_SHOW };
}));
