// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * How a Codex conversation's page draws the messages and replies that Codex's own panel draws its own way: a reply's
 * link to a file (its file's icon and "(line N)") and only to what reads as a file, inline code that is not a link, a
 * reply's images as small pictures side by side and their larger view, an image at a relative path as an empty square
 * with an image's icon, images turned off as "[Image]", the review comments a reply leaves (::code-comment) as a card,
 * a message that set a goal (/goal <objective>) as its objective and one that carries out the plan as "Yes, implement
 * this plan", a message's time on a line above it and a supervisor's badge or a sender's name at the top of its box,
 * what went with a message above it (its pictures, then Parent chat, a pill for each file and selection and a card for
 * each paste), the message box's cards for a selection added from the editor and for a picture, and a long paste that
 * goes with the message as a file of its own. The functions with no DOM are for the tests; create() gives the page
 * (media/chat.js) what it calls. The page loads this as window.CodexMessages before chat.js, and uses it only in a
 * Codex conversation.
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
  const LONG_EXTS = new Set(['7zipx', 'accdb', 'asarpack', 'asciidoc', 'backup', 'backupdb', 'bundle', 'ccproj', 'cdrdao', 'code-workspace', 'config', 'debugin',
    'deploy', 'design', 'docbook', 'dockerfile', 'dockerignore', 'editorconfig', 'eslintignore', 'gitattributes', 'gitignore', 'gitkeep', 'gradle', 'graphqls',
    'ignore', 'ipynb', 'keychain', 'keynote', 'licensee', 'lockfile', 'markdown', 'markup', 'matlab', 'mkdocs', 'models', 'module', 'msstyle', 'notebook',
    'npmignore', 'output', 'packageinfo', 'parquet', 'pickle', 'plistx', 'policy', 'postcssrc', 'prettierignore', 'projectfile', 'python', 'readme', 'review',
    'robots', 'schema', 'search', 'series', 'settingsjson', 'shader', 'sqlite', 'sqlite3', 'storyboard', 'styles', 'system', 'target', 'terraform', 'update',
    'vertex', 'webapp', 'webdoc', 'webpackrc', 'widget', 'workspace', 'xcodeproj', 'yarnlock']);
  /* A name Codex's panel takes for a function's rather than a file's: foo(), Foo::bar(), a?.b(), f(...). */
  const CALL_NAME = /^[A-Za-z_$](?:[\w.$<>]|\?\.|::|->|, *)*\((?:\.\.\.)?\)$/;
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
  /* A paste longer than this can no longer be put back in the message box. */
  const PASTE_RESTORE_MAX = 25000;
  /* A message that asks Codex to carry out its plan, and what Codex's panel shows in its place. */
  const IMPLEMENT_PLAN = 'Yes, implement this plan';
  /* The words of an image written into the reply as data, turned off and with no alt text. */
  const IMAGE_WRITTEN = 'An image written into the reply';
  /* The first message of a sub-agent that carries on its parent's turns, and the card it shows above it. */
  const PARENT_KIND = 'parent-context';
  const PARENT_CHAT = 'Parent chat';
  /* A card of the review comments a reply leaves (::code-comment{...}) shows this many before Show N more comments. */
  const COMMENTS_SHOWN = 3;
  /* The heading only a screen reader reads before each message, in Codex's panel's words: before your message, and
     before a reply, where the Latest response heading over the message box takes the focus (latestReplyHeading). */
  const ROLE_WORDS = Object.freeze({ user: 'You said:', assistant: 'ChatGPT said:' });
  const ROLE_ATTR = 'data-conversation-role';
  /* The heading of the latest reply of those in `replies` (the log's .msg.reply elements, in order), else null. */
  function latestReplyHeading(replies) {
    const list = Array.isArray(replies) ? replies : [...(replies || [])];
    for (let i = list.length - 1; i >= 0; i--) {
      const h = list[i] && typeof list[i].querySelector === 'function' ? list[i].querySelector(`[${ROLE_ATTR}="assistant"]`) : null;
      if (h) return h;
    }
    return null;
  }

  const basename = (p) => String(p || '').split(/[\\/]/).filter(Boolean).pop() || String(p || '');

  /* The objective of a message that set a goal in Codex's panel ("/goal <objective>"), or '' for any other text. */
  function goalObjective(text) {
    const m = /^\/goal[ \t]+(\S[\s\S]*)$/i.exec(String(text == null ? '' : text).trim());
    return m ? m[1].trim() : '';
  }
  /* Whether a message is the one Codex's panel sends to carry out the plan Codex proposed: "Please implement the plan.",
     or the plan after "PLEASE IMPLEMENT THIS PLAN:". */
  const implementsPlan = (text) => {
    const t = String(text == null ? '' : text);
    return t.trim() === 'Please implement the plan.' || t.trimStart().startsWith('PLEASE IMPLEMENT THIS PLAN:');
  };
  /* A user message as the page draws it: one that set a goal shows its objective, marked as a goal; one that carries out
     the plan shows "Yes, implement this plan" in place of its words, marked so that it offers no Edit message. */
  function userItem(item) {
    if (!item || item.kind !== 'user' || item.supervisor || item.sender) return item;
    if (implementsPlan(item.text)) return { ...item, text: IMPLEMENT_PLAN, implementPlan: true };
    const objective = goalObjective(item.text);
    return objective ? { ...item, text: objective, goal: true } : item;
  }

  const extOf = (name) => {
    const m = /(?:^|[\\/])[^\\/]+\.(?!\d+$)([^\\/.]+)$/i.exec(String(name || ''));
    return m ? m[1] : '';
  };
  /* An absolute path on this machine or another: /x, C:\x, \\host\x. */
  const absolutePath = (p) => /^(?:\/|[A-Za-z]:[\\/]|\\\\)/.test(String(p || ''));
  /* `text` with its %-escapes decoded, an escaped slash kept as it is; `text` itself where it does not decode. */
  const decoded = (text) => {
    try { return decodeURIComponent(String(text).replace(/%(2f)/gi, '%25$1')); } catch (_) { return String(text); }
  };

  /*
   * Where a link's address or words point in a file, as Codex's panel reads them: { path, line, col, endLine, endCol,
   * fragment } with 0 (or '') for none, from :line, :line:col, :line-end, :line:col-end:col, #Lline, #LlineCcol or
   * #Lline-LendCcol at its end; a fragment of any other kind after a file's path is kept as `fragment`. Null for an
   * empty one.
   */
  function locationOf(text) {
    let p = String(text == null ? '' : text).trim();
    if (!p) return null;
    let line = 0, col = 0, endLine = 0, endCol = 0, fragment = '';
    const hash = /#L(\d{1,7})(?:C(\d{1,5}))?(?:-L?(\d{1,7})(?:C(\d{1,5}))?)?$/.exec(p);
    const sharp = p.indexOf('#');
    if (hash) {
      line = Number(hash[1]); col = Number(hash[2]) || 0; endLine = Number(hash[3]) || 0; endCol = Number(hash[4]) || 0;
      p = p.slice(0, hash.index);
    } else if (sharp > 0 && sharp < p.length - 1 && (absolutePath(p.slice(0, sharp)) || extOf(decoded(p.slice(0, sharp))))) {
      fragment = p.slice(sharp + 1);
      p = p.slice(0, sharp);
    } else if (!/^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(?::\d{2})?$/.test(p)) {
      const at = /:(\d{1,7})(?::(\d{1,5}))?(?:[-\u2013](\d{1,7})(?::(\d{1,5}))?)?$/.exec(p);
      if (at && at.index > 0 && !/^[A-Za-z]$/.test(p.slice(0, at.index))) {
        line = Number(at[1]); col = Number(at[2]) || 0; endLine = Number(at[3]) || 0; endCol = Number(at[4]) || 0;
        p = p.slice(0, at.index);
      }
    }
    return { path: p, line, col, endLine: endLine && endLine !== line ? endLine : 0, endCol: endCol && endCol !== col ? endCol : 0, fragment };
  }
  /* "line 3", "lines 3-5", "line 3, column 4", "line 3, columns 4-9" as Codex's panel writes a location, or ''; a
     location that gives only its last line is that line. */
  function locationText(ref) {
    if (!ref) return '';
    const parts = [];
    if (ref.line > 0) parts.push(ref.endLine > 0 && ref.endLine !== ref.line ? `lines ${ref.line}-${ref.endLine}` : `line ${ref.line}`);
    else if (ref.endLine > 0) parts.push(`line ${ref.endLine}`);
    if (ref.col > 0 && ref.endCol > 0 && ref.endCol !== ref.col) parts.push(`columns ${ref.col}-${ref.endCol}`);
    else if (ref.col > 0) parts.push(`column ${ref.col}`);
    else if (ref.endCol > 0) parts.push(`column ${ref.endCol}`);
    return parts.join(', ');
  }
  /* Whether `text` reads as a function's name rather than a file's, as Codex's panel reads it once decoded. */
  const callName = (text) => CALL_NAME.test(decoded(text));
  /* Whether `text` reads as a file's path rather than words, as Codex's panel decides when a link's words name its
     file: a location at its end, or a name with an extension that is short or one it knows. */
  function looksLikeFile(text) {
    const ref = locationOf(text);
    if (!ref) return false;
    const p = ref.path;
    if (/^[a-z][a-z0-9+.-]*:\/\//i.test(p) || /^www\./i.test(p) || /^(mailto|tel):/i.test(p)) return false;
    if (ref.line > 0 || ref.col > 0) return true;
    const ext = extOf(p);
    if (!ext) return false;
    if (/[\\/]/.test(p)) return true;
    if (callName(p) || (/[a-z]/.test(ext) && /[A-Z]/.test(ext.slice(1)))) return false;
    const e = ext.toLowerCase();
    return e.length <= 4 || LONG_EXTS.has(e);
  }
  /* Whether a reply's link to `href` is a link to a file, as Codex's panel decides before it draws one: an absolute
     path or a file: address, or an address or path that reads as a file's (looksLikeFile). [setup](setup) is not. */
  function isFileHref(href) {
    const h = String(href == null ? '' : href).trim();
    const ref = locationOf(h);
    if (!ref) return false;
    const p = ref.path.startsWith('sandbox:') ? ref.path.slice(8) : ref.path;
    if (absolutePath(p) || /^file:/i.test(p)) return true;
    return looksLikeFile(decoded(p)) || looksLikeFile(h);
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
   * address, or none, is the file's name with its fragment and location ("budget.py (line 3)", "README.md#setup");
   * one whose words name the file gets the location after them; other words keep theirs, with the location after them
   * ("the limits (line 5)").
   */
  function fileLinkText(label, href, target) {
    const raw = String(label == null ? '' : label).trim();
    const words = /^`[^`]+`$/.test(raw) ? raw.slice(1, -1) : raw;
    const at = locationOf(href) || { path: '', line: 0, col: 0, endLine: 0, endCol: 0, fragment: '' };
    const ref = { path: (target && target.path) || at.path, line: (target && target.line) || at.line, col: (target && target.col) || at.col, endLine: at.endLine,
      endCol: at.endCol };
    const where = locationText(ref);
    const suffix = where ? ` (${where})` : '';
    const frag = at.fragment ? `#${at.fragment}` : '';
    const full = ref.path + frag + suffix;
    if (!words || words === String(href || '').trim() || words === full) return basename(ref.path) + frag + suffix;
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
  /* The hover text of a file link: the path, its fragment and its location, as Codex's panel shows it. */
  function fileLinkTitle(target) {
    const t = target || {};
    const where = locationText({ line: t.line, col: t.col, endLine: t.endLine, endCol: t.endCol });
    return `${t.path || ''}${t.fragment ? `#${t.fragment}` : ''}${where ? ` (${where})` : ''}`;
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
     to hover, or for an image written into the reply as data its alt text, else "An image written into the reply"; a
     web image stays a link. */
  function imageOffParts(src, alt) {
    const s = String(src || '');
    return { text: IMAGE_OFF, title: /^data:/i.test(s) ? String(alt || '') || IMAGE_WRITTEN : s };
  }

  /* Whether a reply's image stands alone in its paragraph, with nothing but other images, spaces and line breaks
     beside it: Codex's panel lets such an image take the reply's width, and keeps one among words 200px wide. */
  function aloneInParagraph(img) {
    const p = img && img.parentElement;
    if (!p || String(p.tagName).toUpperCase() !== 'P') return false;
    for (const n of [...p.childNodes]) {
      if (n.nodeType === 3) { if (String(n.textContent).trim()) return false; continue; }
      if (n.nodeType !== 1) continue;
      const tag = String(n.tagName).toUpperCase();
      if (tag === 'BR' || (tag === 'IMG' && n.classList.contains('reply-image'))) continue;
      return false;
    }
    return true;
  }

  /*
   * The review comments a Codex reply leaves as directives on lines of their own, ::code-comment{title="…" body="…"
   * file="…" start=3 end=5 priority=1}, as Codex's panel reads them: title, body and file are needed, the rest is
   * optional. Each is { title, body, file, start, end, priority } with start and end lines from 1 (end no less than
   * start) and priority 'P1' and so on, from the attribute or from a "[P1]" at the start of the title, else ''.
   */
  const COMMENT_LINE = /^[ \t]{0,3}::code-comment(\{[\s\S]*\})?[ \t]*$/;
  function directiveAttributes(body) {
    const out = {};
    const src = String(body || '').replace(/^\{|\}$/g, '');
    const re = /([A-Za-z_][\w-]*)(?:\s*=\s*("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|[^\s"'=<>`}]+))?/g;
    for (let m = re.exec(src); m; m = re.exec(src)) {
      const v = m[2];
      if (v == null) { out[m[1]] = 'true'; continue; }
      const q = v[0] === '"' || v[0] === "'" ? v.slice(1, -1).replace(/\\(["'\\])/g, '$1').replace(/\\n/g, '\n') : v;
      out[m[1]] = q.replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
    }
    return out;
  }
  function codeCommentOf(line) {
    const m = COMMENT_LINE.exec(String(line || ''));
    if (!m || !m[1]) return null;
    const a = directiveAttributes(m[1]);
    const word = (k) => (typeof a[k] === 'string' ? a[k].trim() : '');
    const int = (k) => { const n = Math.trunc(Number(word(k))); return word(k) && Number.isFinite(n) ? n : null; };
    let title = word('title');
    const body = word('body'), file = word('file');
    if (!title || !body || !file) return null;
    const start = Math.max(1, int('start') == null ? 1 : int('start'));
    const end = Math.max(start, int('end') == null ? start : int('end'));
    let priority = int('priority') == null ? '' : `P${int('priority')}`;
    const named = /^(?:<sub>\s*)*\[(p\d)\](?:\s*<\/sub>)*\s*(.*)$/i.exec(title);
    if (named) { priority = named[1].toUpperCase(); title = named[2].trim() || title; }
    return { title, body, file, start, end, priority };
  }
  /*
   * A reply's text with its review comments taken out, as Codex's panel hides each ::code-comment line: each run of
   * them on lines next to each other (blank lines between them included) becomes one card, put where they were as a
   * paragraph of `token(n)` alone, and a line that starts as one but does not read as a comment is left out. Lines in
   * a fenced code block are words. { text, groups } with groups[n] the comments of card n; the text as it was, and no
   * groups, for a reply with none.
   */
  function takeCodeComments(text, token) {
    const t = String(text == null ? '' : text);
    if (!t.includes('::code-comment')) return { text: t, groups: [] };
    const out = [];
    let run = null;
    let fence = '';
    for (const line of t.split('\n')) {
      const f = /^[ \t]{0,3}(`{3,}|~{3,})/.exec(line);
      if (f && (!fence || f[1][0] === fence[0])) fence = fence ? '' : f[1];
      if (!fence && !f && /^[ \t]{0,3}::code-comment(?:[{\s]|$)/.test(line)) {
        if (!run) { run = []; out.push(run); }
        const c = codeCommentOf(line);
        if (c) run.push(c);
        continue;
      }
      if (run && !line.trim()) continue;
      run = null;
      out.push(line);
    }
    const groups = [];
    const lines = [];
    for (const x of out) {
      if (typeof x === 'string') lines.push(x);
      else if (x.length) { groups.push(x); lines.push('', token(groups.length - 1), ''); }
    }
    return { text: lines.join('\n'), groups };
  }
  /* The words of a review comment's card: "2 comments", "View <title> in <file>:<lines>", "Show 1 more comment". */
  const commentsTitle = (n) => `${n} comment${n === 1 ? '' : 's'}`;
  const commentWhere = (c, path) => `${path}:${c.end > c.start ? `${c.start}-${c.end}` : c.start}`;
  const commentLabel = (c, path) => `View ${c.title} in ${commentWhere(c, path)}`;
  const commentsMore = (n) => `Show ${n} more comment${n === 1 ? '' : 's'}`;
  const COMMENTS_LESS = 'Collapse comments';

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
   * api (the webview's), input (the message box), render() to draw the message box's cards again, note(text) to say
   * why a paste could not be attached, and inFolder(path) to write a path relative to the conversation's folder.
   */
  function create({ el, icon, linkFile, api, input, render, note, inFolder } = {}) {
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
    /* The card of a sub-agent's first message that carries on its parent's turns, as Codex's panel puts it among what
       went with the message: Parent chat, which opens the conversation that started it. */
    function parentPill() {
      const card = el('span', 'att-card att-parent cx-pill opens');
      card.title = PARENT_CHAT;
      card.setAttribute('role', 'button');
      card.tabIndex = 0;
      const words = el('span', 'cx-pill-words');
      words.append(el('span', 'cx-pill-name', PARENT_CHAT));
      card.append(icon('comment-discussion'), words);
      const open = (e) => { if (e) { e.preventDefault(); e.stopPropagation(); } if (api) api.postMessage({ type: 'openParent' }); };
      card.addEventListener('click', open);
      card.addEventListener('keydown', (e) => { if (e && (e.key === 'Enter' || e.key === ' ')) open(e); });
      return card;
    }
    /* A long paste that went with a message, as Codex's panel draws it on the message: the card of the message box, its
       first words over "Pasted text", which opens the pasted file (media/chat.js opens any .att-card with a data-path). */
    function sentPasteCard(a) {
      const card = el('span', 'att-card att-paste cx-sent-paste');
      const path = typeof a.path === 'string' ? a.path : '';
      card.title = path || PASTE_NAME;
      if (path) { card.dataset.path = path; card.classList.add('opens'); }
      card.append(icon('note'));
      const words = el('span', 'cx-paste-words');
      words.append(el('span', 'att-name', String(a.name || '').trim() || PASTE_TITLE), el('span', 'cx-paste-sub', PASTE_TITLE));
      card.append(words);
      return card;
    }
    /* What went with message `entry` (media/chat.js), as Codex's panel puts it above the message: its pictures in a row,
       drawn by `card` (the page's attachmentEl), then Parent chat, and a pill for each file and selection and a card for
       each paste. */
    function userAttachments(entry, list, card) {
      const att = entry && entry.att;
      if (!att) return;
      att.classList.add('cx-att');
      if (entry.box && att.nextElementSibling !== entry.box && typeof entry.box.before === 'function') entry.box.before(att);
      const all = Array.isArray(list) ? list : [];
      const pics = all.filter((a) => a && a.kind === 'image');
      const rest = all.filter((a) => a && a.kind !== 'image');
      rest.sort((a, b) => (b.kind === PARENT_KIND) - (a.kind === PARENT_KIND));
      const rows = [];
      if (pics.length) { const r = el('div', 'cx-att-pics'); r.append(...pics.map(card)); rows.push(r); }
      if (rest.length) {
        const r = el('div', 'cx-att-pills');
        r.append(...rest.map((a) => (a.kind === PARENT_KIND ? parentPill() : a.kind === 'paste' ? sentPasteCard(a) : pill(a))));
        rows.push(r);
      }
      att.replaceChildren(...rows);
    }
    /*
     * Lays message `entry` (media/chat.js) out as Codex's panel does, once it is drawn: its time on a line of its own
     * above it, and a supervisor's badge or the name of the conversation it came from at the top of its box, above its
     * words. A message that carries out the plan is marked so that it offers no Edit message.
     */
    /* The heading only a screen reader reads before a message (ROLE_WORDS), put before `before`, its message's own
       part: a reply's may take the focus. */
    function roleHeading(msg, role, before) {
      if (!msg || !before || before.parentElement !== msg) return null;
      let h = msg.cxRole;
      if (!h) {
        h = el('h4', 'cx-role-heading', ROLE_WORDS[role]);
        h.setAttribute(ROLE_ATTR, role);
        if (role === 'assistant') h.setAttribute('tabindex', '-1');
        msg.cxRole = h;
      }
      if (h.nextElementSibling !== before || h.parentElement !== msg) before.before(h);
      return h;
    }
    function userEntry(entry) {
      if (!entry || !entry.el || !entry.box) return;
      if (entry.meta && entry.el.firstChild !== entry.meta) entry.el.prepend(entry.meta);
      roleHeading(entry.el, 'user', entry.box);
      const from = [entry.sup && entry.sup.box, entry.peer && entry.peer.box].filter(Boolean);
      if (from.length && !entry.cxHead) {
        entry.cxHead = el('div', 'cx-head');
        entry.box.prepend(entry.cxHead);
      }
      if (entry.cxHead) {
        for (const b of from) if (b.parentElement !== entry.cxHead) entry.cxHead.append(b);
        entry.cxHead.hidden = !from.length;
      }
      entry.el.classList.toggle('cx-implement', !!(entry.item && entry.item.implementPlan));
    }
    /* A picture waiting in the message box, as Codex's panel names it: "Remove <its name>" on its ×, read out too, and
       "User attachment" as the picture's alt text. */
    function imageChip(chip, img) {
      const name = String((img && img.name) || 'image');
      const x = chip && chip.querySelector('.att-remove');
      if (x) { x.title = `Remove ${name}`; x.setAttribute('aria-label', `Remove ${name}`); }
      const pic = chip && chip.querySelector('img');
      if (pic) pic.alt = 'User attachment';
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
    /* A card in the message box for a whole file that goes with the message, as Codex's panel draws a context file: a
       122px square with the file's glyph in its upper part and, in a bar along its foot, the file's icon and its
       name; × removes it (`remove` as for resourceCard). */
    function fileTile(a, remove) {
      const r = resourceParts(a);
      const card = el('span', 'att-card cx-file-tile');
      card.title = r.path || r.name;
      const top = el('span', 'cx-tile-top');
      top.append(icon('file'));
      const bar = el('span', 'cx-tile-bar');
      bar.append(icon(fileIcon(r.name)), el('span', 'cx-tile-name', r.name));
      const x = el('button', 'cx-res-remove');
      x.type = 'button';
      x.title = `Remove ${r.name}`;
      x.setAttribute('aria-label', `Remove ${r.name}`);
      x.append(icon('close'));
      if (typeof remove === 'string') x.dataset.remove = remove;
      else if (typeof remove === 'function') x.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); remove(); });
      card.append(top, bar, x);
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
    /*
     * Draws a rendered reply as Codex's panel does, after the page has drawn it (media/chat.js renderMarkdown): each
     * link that opens a file with the file's icon, then its words with the location (fileLinkText), the hover showing
     * where it goes, and a link whose address does not read as a file's (isFileHref) left a plain link; a link to
     * another conversation with the page's own hover label (the [data-tip] labels media/codex-timeline.js draws) for the
     * browser's late one; an image alone in its paragraph as wide as the reply allows (cx-wide); and the card of each
     * run of review comments takeComments() took out, in its place. Links to images and web pages, and those already
     * drawn, stay as they are.
     */
    function fileLinks(target) {
      if (!target) return;
      const msg = target.parentElement;
      if (msg && msg.classList && msg.classList.contains('msg') && msg.classList.contains('reply')) roleHeading(msg, 'assistant', target);
      for (const a of [...target.querySelectorAll('a[href]')]) {
        if (a.classList.contains('conv-link')) {
          const tip = a.getAttribute('title');
          if (tip) { a.dataset.tip = tip; a.removeAttribute('title'); }
          continue;
        }
        if (typeof linkFile !== 'function') continue;
        if (a.classList.contains('image-link') || a.classList.contains('file-link') || a.classList.contains('cx-file')) continue;
        const href = a.getAttribute('href') || '';
        if (!isFileHref(href)) continue;
        const to = linkFile(href);
        if (!to) continue;
        const at = locationOf(href) || {};
        const text = fileLinkText(a.textContent, href, to);
        a.classList.add('cx-file');
        a.title = fileLinkTitle({ ...to, endLine: at.endLine, endCol: at.endCol, fragment: at.fragment });
        a.replaceChildren(icon(fileIcon(to.path)), el('span', 'cx-file-name', text));
      }
      if (typeof target.querySelectorAll === 'function') {
        for (const img of [...target.querySelectorAll('img.reply-image')]) img.classList.toggle('cx-wide', aloneInParagraph(img));
      }
      placeComments(target);
    }

    /* Review comments taken out of replies, by the token that holds their card's place, until the reply is drawn. */
    const commentGroups = new Map();
    let commentSeq = 0;
    const COMMENT_TOKEN = 'cxcodecomments';
    /* A reply's text without its ::code-comment lines, a token in place of each card, for the page to render as
       Markdown; fileLinks() then puts the cards in. */
    function takeComments(text) {
      const tokens = [];
      const got = takeCodeComments(text, () => { const t = `${COMMENT_TOKEN}${++commentSeq}x`; tokens.push(t); return t; });
      got.groups.forEach((g, i) => commentGroups.set(tokens[i], g));
      while (commentGroups.size > 200) commentGroups.delete(commentGroups.keys().next().value);
      return got.text;
    }
    function placeComments(target) {
      if (!commentGroups.size || typeof target.querySelectorAll !== 'function') return;
      for (const p of [...target.querySelectorAll('p')]) {
        const key = String(p.textContent || '').trim();
        const group = commentGroups.get(key);
        if (!group) continue;
        commentGroups.delete(key);
        p.replaceWith(commentsCard(group));
      }
    }
    /* The path a comment's card shows: relative to the conversation's folder where it is in it. */
    const shownPath = (file) => {
      const p = String(file || '');
      if (typeof inFolder !== 'function') return p;
      try { return String(inFolder(p) || p); } catch (_) { return p; }
    };
    /*
     * The card of a run of review comments, as Codex's panel draws it in the reply: "N comments", then a row each with
     * its priority, its title and where it is; past COMMENTS_SHOWN of them Show N more comments, and once they are all
     * shown Collapse comments. A row opens its file at its first line; its title and words show on pointing at it.
     */
    function commentsCard(list) {
      const card = el('div', 'cx-comments');
      const head = el('div', 'cx-comments-head');
      const badge = el('span', 'cx-comments-icon');
      badge.append(icon('comment'));
      head.append(badge, el('span', 'cx-comments-title', commentsTitle(list.length)));
      const rows = el('div', 'cx-comments-rows');
      card.append(head, rows);
      let all = false;
      const row = (c) => {
        const path = shownPath(c.file);
        const b = el('button', 'cx-comment');
        b.type = 'button';
        b.setAttribute('aria-label', commentLabel(c, path));
        b.dataset.tip = `${c.title}\n\n${c.body}`;
        const pri = el('span', 'cx-comment-pri');
        if (c.priority) pri.append(el('span', 'cx-comment-badge', c.priority));
        const where = el('span', 'cx-comment-where');
        where.append(el('span', 'cx-comment-path', commentWhere(c, path)));
        b.append(pri, el('span', 'cx-comment-title', c.title), where);
        b.addEventListener('click', (e) => {
          e.preventDefault();
          e.stopPropagation();
          if (api) api.postMessage({ type: 'openFile', path: c.file, line: c.start, col: 0 });
        });
        return b;
      };
      const paint = () => {
        const shown = all ? list : list.slice(0, COMMENTS_SHOWN);
        const kids = shown.map(row);
        const hidden = list.length - shown.length;
        if (hidden > 0 || (all && list.length > COMMENTS_SHOWN)) {
          const more = el('button', 'cx-comments-more');
          more.type = 'button';
          more.setAttribute('aria-expanded', all ? 'true' : 'false');
          more.append(el('span', 'cx-comments-more-words', hidden > 0 ? commentsMore(hidden) : COMMENTS_LESS), icon('chevron-down'));
          more.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); all = !all; paint(); });
          kids.push(more);
        }
        rows.replaceChildren(...kids);
      };
      paint();
      return card;
    }
    /* "[Image]" in an image's place, with its path (or its alt text) to hover. */
    function imageOff(src, alt) {
      const p = imageOffParts(src, alt);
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
     * each (pasteChips), with its first line and Show in text field, which puts its words back in the box (for a paste
     * of at most PASTE_RESTORE_MAX characters; a longer one says Pasted text), and a click on it opens the pasted file;
     * the file goes with the message (pasteFiles) once the extension has written it ('pastedFile').
     */
    const pastes = [];
    let pasteSeq = 0;
    const redraw = () => { if (typeof render === 'function') render(); };
    /* Files and selections the editor added to the message box ('compose' refs): a card each rather than their token
       in the box's words, as Codex's panel adds a context file (Add to Codex Chat, Add File to Codex Chat); a selection
       goes with the message as one of its ranges (rangeFiles), a whole file as one of its files (pasteFiles). */
    const ranges = [];
    function takeRanges(refs) {
      const rest = [];
      for (const r of Array.isArray(refs) ? refs : []) {
        if (!r || typeof r.path !== 'string' || !r.path) { rest.push(r); continue; }
        const name = String(r.name || basename(r.path));
        if (!(Number(r.startLine) > 0)) {
          if (!ranges.some((x) => x.path === r.path && !x.startLine)) ranges.push({ path: r.path, name, startLine: 0, endLine: 0 });
          continue;
        }
        const endLine = Number(r.endLine) >= Number(r.startLine) ? Number(r.endLine) : Number(r.startLine);
        if (!ranges.some((x) => x.path === r.path && x.startLine === Number(r.startLine) && x.endLine === endLine)) {
          ranges.push({ path: r.path, name, startLine: Number(r.startLine), endLine });
        }
      }
      if (rest.length !== (Array.isArray(refs) ? refs.length : 0)) redraw();
      return rest;
    }
    const rangeChips = () => ranges.map((r) => (r.startLine ? resourceCard : fileTile)(r, () => { const i = ranges.indexOf(r); if (i >= 0) ranges.splice(i, 1); redraw(); }));
    const rangeFiles = () => ranges.filter((r) => r.startLine > 0).map((r) => ({ ...r }));
    const wholeFiles = () => ranges.filter((r) => !r.startLine).map((r) => ({ path: r.path, name: r.name }));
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
      else if (String(p.text).length > PASTE_RESTORE_MAX) words.append(el('span', 'cx-paste-sub', PASTE_TITLE));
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
      if (p.path && !p.pending) card.classList.add('opens');
      card.addEventListener('click', (e) => {
        if (!p.path || p.pending || !api) return;
        e.preventDefault();
        api.postMessage({ type: 'openFile', path: p.path, line: 0, col: 0 });
      });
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
    /* The files the box's cards send whole: its written pastes and the files the editor added. */
    const pasteFiles = () => [...pastes.filter((p) => p.path && !p.pending).map((p) => ({ path: p.path, name: p.name })), ...wholeFiles()];
    const hasPastes = () => pastes.length > 0;
    /* Whether a card of this file waits in the message box: a paste, a file or a selection. */
    const hasCards = () => pastes.length > 0 || ranges.length > 0;
    /* The message went: its pastes, files and selections went with it. */
    const sent = () => { pastes.length = 0; ranges.length = 0; };
    return { userItem, userEntry, fileLinks, latestReplyHeading, takeComments, imageOff, imageBlankFor, imageBlank, imageChip, userAttachments, resourceCard, dressViewer, paintViewer,
      viewerZoomKey, withoutTokens, onPaste, pasteAnswered, pasteChips, pasteFiles, hasPastes, takeRanges, rangeChips, rangeFiles, hasCards, sent, fileTile };
  }

  return { ROLE_WORDS, latestReplyHeading, goalObjective, userItem, implementsPlan, withoutTokens, locationOf, locationText, looksLikeFile, isFileHref, samePath, fileLinkText, fileIcon, fileLinkTitle,
    viewerArrows, viewerZoomKey, imageOffParts, aloneInParagraph, imageBlankFor, resourceParts, pasteAttaches, pastePreview, codeCommentOf, takeCodeComments, create,
    CLOSE_IMAGE, IMAGE_OFF, IMAGE_UNAVAILABLE, IMAGE_WRITTEN, IMPLEMENT_PLAN, PARENT_CHAT, PASTE_ATTACH_CHARS, PASTE_RESTORE_MAX, PASTE_NAME, PASTE_SHOW };
}));
