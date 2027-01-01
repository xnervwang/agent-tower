// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * How a Codex conversation's page draws the messages and replies that Codex's own panel draws its own way: a reply's
 * link to a file (its file's icon and "(line N)") and only to what reads as a file, inline code that is not a link, a
 * reply's images as small pictures side by side and their larger view, an image at a relative path as an empty square
 * with an image's icon, images turned off as "[Image]", the review comments a reply leaves (::code-comment) as a card
 * whose rows show Codex's card on hover, a message that set a goal (/goal <objective>) as its objective and one that
 * carries out the plan as "Yes, implement this plan", a plugin a message names as the plugin's icon and name, what went
 * with a message above it (its pictures, then Parent chat, and a pill for each file, selection and long paste it went
 * with), and the message box's cards for a file or selection added from the editor and for a long
 * paste that goes with the message as a file of its own. The functions with no DOM are for the tests; create() gives
 * the page (media/chat.js) what it calls. The page loads this as window.CodexMessages before chat.js, and uses it only
 * in a Codex conversation.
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
  /* Codex's panel's words in its larger view of an image. */
  const CLOSE_IMAGE = 'Close image preview';
  /* A paste this long goes with the message as a file, as in Codex's panel, under this name; a message that went with
     one shows it as a file it went with, named by its first words (sentPaste). */
  const PASTE_ATTACH_CHARS = 5000;
  const PASTE_NAME = 'Pasted text.txt';
  const PASTE_TITLE = 'Pasted text';
  const PASTE_SHOW = 'Show in text field';
  const PASTE_ADDING = 'Adding pasted text…';
  const PASTE_REMOVE = 'Remove pasted text attachment';
  const PASTE_PREVIEW_CHARS = 80;
  /* A paste longer than this can no longer be put back in the message box. */
  const PASTE_RESTORE_MAX = 25000;
  const SAME_WAIT_MS = 5000;
  /* The × of the message box's cards (a paste's, a selection's and a whole file's), Codex's own: its 12px cross. */
  const REMOVE_SVG = '<svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><path d="M8.2125 3.215625c0.159375-0.159375 0.4125-0.159375 0.571875 0 0.159375 0.159375 0.159375 0.4125 0 0.571875l-2.221875 2.2125 2.221875 2.2125c0.159375 0.159375 0.159375 0.4125 0 0.571875-0.159375 0.159375-0.4125 0.159375-0.571875 0l-2.2125-2.221875-2.2125 2.221875c-0.159375 0.159375-0.4125 0.159375-0.571875 0-0.159375-0.159375-0.159375-0.4125 0-0.571875l2.221875-2.2125-2.221875-2.2125c-0.159375-0.159375-0.159375-0.4125 0-0.571875 0.159375-0.159375 0.4125-0.159375 0.571875 0l2.2125 2.221875 2.2125-2.221875z" fill="currentColor"/></svg>';
  /* What Codex's panel shows in place of a message that carries out a changed plan (implementsChangedPlan). */
  const IMPLEMENT_PLAN = 'Yes, implement this plan';
  /* The words of an image written into the reply as data, turned off and with no alt text. */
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
  /* Whether a message carries out a plan that was changed before it went: the plan after "PLEASE IMPLEMENT THIS PLAN:".
     "Please implement the plan." itself, clicked or typed, is no such message: Codex's panel sends those words from its
     message box with a line break at the end, and its own check wants the bare words, so it draws them as written. */
  const implementsChangedPlan = (text) => String(text == null ? '' : text).trimStart().startsWith('PLEASE IMPLEMENT THIS PLAN:');
  /* A user message as the page draws it: one that set a goal shows its objective, marked as a goal; one that carries out
     a changed plan shows "Yes, implement this plan" in place of its words, marked so that it offers no Edit message. */
  function userItem(item) {
    if (!item || item.kind !== 'user' || item.supervisor || item.sender) return item;
    if (implementsChangedPlan(item.text)) return { ...item, text: IMPLEMENT_PLAN, implementPlan: true };
    const objective = goalObjective(item.text);
    return objective ? { ...item, text: objective, goal: true } : item;
  }

  /* The parts of a message that answers the model's questions (`questionReply`, [{ question, answer }]), as Codex's
     page draws it: each question on a line of its own in a quieter colour (`question` true), its answer under it, and a
     blank line before the next question; the parts read as the message's text. Null for a message with no answers. */
  function replyParts(reply) {
    const list = Array.isArray(reply) ? reply.filter((a) => a && typeof a.answer === 'string') : [];
    if (!list.length) return null;
    const out = [];
    list.forEach((a, i) => {
      if (i) out.push({ text: '\n\n' });
      const q = String(a.question || '');
      if (q) out.push({ text: q, question: true }, { text: '\n' });
      out.push({ text: a.answer });
    });
    return out;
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
  /* A path with forward slashes, a \\?\ prefix left out, and no / before a drive letter ("/C:/x" is C:/x). */
  const forward = (p) => {
    const s = String(p || '').replace(/^\\\\\?\\UNC\\/i, '\\\\').replace(/^\\\\[?.]\\(?=[A-Za-z]:[\\/])/, '').replace(/\\/g, '/');
    return /^\/[A-Za-z]:\//.test(s) ? s.slice(1) : s;
  };
  /* Whether a path (with forward slashes) is a Windows one, on a drive or a share, whose case does not count. */
  const windowsPath = (p) => /^[A-Za-z]:\//.test(p) || /^\/\/[^/]+\/[^/]+/.test(p);
  const comparable = (p) => { const s = forward(p); const t = s.replace(/\/+$/, '') || s; return windowsPath(t) ? t.toLowerCase() : t; };
  const absolute = (p) => (p.startsWith('/') && !p.startsWith('//')) || windowsPath(p);
  /*
   * Where a review comment's card says its file is, as Codex's page writes it: relative to the one of the
   * conversation's folders (`roots`, the conversation's own first) that the file is in, the longest where it is in
   * more than one, with forward slashes. A Windows path is matched without regard to case, as VS Code names a folder
   * with a lower-case drive letter and a program prints an upper-case one. A file in no folder is shown in full with
   * forward slashes; one given relative, as given but for the folder's own name at its start. With no folder it is
   * shown as it was written.
   */
  function commentPath(file, roots) {
    const p = String(file || '');
    const folders = (Array.isArray(roots) ? roots : []).map((r) => String(r || '')).filter(Boolean);
    if (!p || !folders.length) return p;
    const f = forward(p);
    const whole = comparable(absolute(f) ? f : `${forward(folders[0]).replace(/\/+$/, '')}/${f}`);
    let root = folders[0];
    let longest = -1;
    for (const r of folders) {
      const k = comparable(r);
      if ((whole === k || whole.startsWith(k === '/' ? '/' : `${k}/`)) && k.length > longest) { root = r; longest = k.length; }
    }
    const base = forward(root).replace(/\/+$/, '');
    const fold = windowsPath(base) ? (s) => s.toLowerCase() : (s) => s;
    const at = fold(f);
    if (at.startsWith(`${fold(base)}/`)) return f.slice(base.length + 1);
    if (absolute(f)) return f;
    const name = `${fold(base).split('/').pop()}/`;
    const i = at.indexOf(name);
    return i === 0 || (i > 0 && at[i - 1] === '/') ? f.slice(i + name.length) : f;
  }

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

  /*
   * The words of a message you sent, split where they name a plugin the message went with (`names`, each as many times
   * as it went): [{ text } | { mention: name }], a mention being "@<name>" at the start or after white space, and not
   * running on into a letter or digit. Words that name nothing stay one { text }.
   */
  function mentionParts(text, names) {
    const t = String(text == null ? '' : text);
    const left = new Map();
    for (const n of Array.isArray(names) ? names : []) if (typeof n === 'string' && n) left.set(n, (left.get(n) || 0) + 1);
    if (!left.size) return [{ text: t }];
    const out = [];
    let from = 0;
    for (let at = 0; at < t.length; at++) {
      if (t[at] !== '@' || (at > 0 && !/\s/.test(t[at - 1]))) continue;
      const name = [...left.keys()].filter((n) => left.get(n) > 0 && t.startsWith(n, at + 1) && !/[\p{L}\p{N}_]/u.test(t.charAt(at + 1 + n.length)))
        .sort((a, b) => b.length - a.length)[0];
      if (!name) continue;
      if (at > from) out.push({ text: t.slice(from, at) });
      out.push({ mention: name });
      left.set(name, left.get(name) - 1);
      from = at + 1 + name.length;
      at = from - 1;
    }
    if (from < t.length) out.push({ text: t.slice(from) });
    return out.length ? out : [{ text: t }];
  }
  /* Whether what went with a message is a plugin or an app it named (plugin://<id>, app://<id>), which its words show. */
  const isMention = (a) => !!a && /^(?:plugin|app):\/\//.test(String(a.path || ''));
  const isPlugin = (a) => !!a && /^plugin:\/\//.test(String(a.path || '')) && typeof a.name === 'string' && !!a.name;
  /* A click on a plugin a message names: the Plugins section of Codex Settings. */
  const PLUGIN_SETTINGS = Object.freeze({ type: 'pageCommand', name: 'settings', text: 'plugins' });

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

  /* Puts the id of a hover card in `node`'s aria-describedby (`on`), or takes it out, keeping the ids already there, as
     the hover boxes of codex-chrome.js do (describedBy there). */
  function describedBy(node, id, on) {
    const ids = String(node.getAttribute('aria-describedby') || '').split(/\s+/).filter((x) => x && x !== id);
    if (on) ids.push(id);
    if (ids.length) node.setAttribute('aria-describedby', ids.join(' '));
    else node.removeAttribute('aria-describedby');
  }
  /* Numbers the hover cards of the pages made here, so that each has an id of its own. */
  let hoverSeq = 0;

  /*
   * What the page calls in a Codex conversation. deps: el(tag, cls, text), icon(name), linkFile(href) (media/chat.js),
   * api (the webview's), input (the message box), render() to draw the message box's cards again, note(text) to say
   * why a paste could not be attached, and inFolder(path) to write a path relative to the conversation's folder.
   */
  function create({ el, icon, linkFile, api, input, render, note, inFolder } = {}) {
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
    /* A long paste that went with a message, as Codex's panel draws one on a message of a conversation on this computer:
       a file the message went with, named by the paste's first words ("Pasted text" for one with none), with no card of
       its own. It is the chip `card` draws for a file, as for the other files the message went with, and opens the
       pasted file (media/chat.js opens any .att-card with a data-path). */
    function sentPaste(a, card) {
      const chip = card({ kind: 'file', name: String(a.name || '').trim() || PASTE_TITLE, path: typeof a.path === 'string' ? a.path : '' });
      chip.classList.add('cx-sent-paste');
      return chip;
    }
    /* What went with message `entry` (media/chat.js), above its words in its box as the Claude Code panel draws it: a
       chip each, drawn by `card` (the page's attachmentEl), Parent chat first. Only Parent chat, which opens the
       conversation a sub-agent carries on, keeps Codex's look; a long paste sent as a file is a file's chip (sentPaste).
       A plugin or an app the message named has no card: its words show it (userEntry). */
    function userAttachments(entry, list, card) {
      const att = entry && entry.att;
      if (!att) return;
      const all = (Array.isArray(list) ? list : []).filter((a) => a && !isMention(a));
      all.sort((a, b) => (b.kind === PARENT_KIND) - (a.kind === PARENT_KIND));
      att.replaceChildren(...all.map((a) => (a.kind === PARENT_KIND ? parentPill() : a.kind === 'paste' ? sentPaste(a, card) : card(a))));
    }
    /* A plugin a message names, as Codex's page draws it in the message's words: the plugin's mark and its name in the
       link colour, with no @; it opens the Plugins section of Codex Settings. */
    function pluginMention(name) {
      const m = el('span', 'cx-plugin-mention');
      m.setAttribute('role', 'link');
      m.tabIndex = 0;
      m.append(icon('extensions'), el('span', 'cx-plugin-name', name));
      const open = (e) => { if (e) { e.preventDefault(); e.stopPropagation(); } if (api) api.postMessage({ ...PLUGIN_SETTINGS }); };
      m.addEventListener('click', open);
      m.addEventListener('keydown', (e) => { if (e && (e.key === 'Enter' || e.key === ' ')) open(e); });
      return m;
    }
    /* The words of message `entry` with each "@<name>" of a plugin it went with drawn as the plugin (pluginMention);
       the page draws the words anew on each fill, and code in them is left alone. */
    function dressMentions(entry) {
      const item = entry.item || {};
      const names = (Array.isArray(item.attachments) ? item.attachments : []).filter(isPlugin).map((a) => a.name);
      if (!names.length || !entry.body || item.supervisor || typeof document === 'undefined') return;
      for (const n of [...entry.body.childNodes]) {
        if (n.nodeType !== 3) continue;
        const parts = mentionParts(n.textContent, names);
        for (const p of parts) if (p.mention) names.splice(names.indexOf(p.mention), 1);
        if (parts.some((p) => p.mention)) n.replaceWith(...parts.map((p) => (p.mention ? pluginMention(p.mention) : document.createTextNode(p.text))));
        if (!names.length) break;
      }
    }
    /*
     * Lays message `entry` (media/chat.js) out once it is drawn: the heading only a screen reader reads before it. The
     * name of the conversation it came from stays on the line over its box and a supervisor's line under it, as on the
     * other agents' pages; its time stays at the start of its words, as the Claude Code panel's new look writes it, under
     * a wake-up's badge where it has one (wakeTime). A message that carries out the plan is marked so that it offers no
     * Edit message.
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
      roleHeading(entry.el, 'user', entry.box);
      entry.el.classList.toggle('cx-implement', !!(entry.item && entry.item.implementPlan));
      const parts = entry.item && entry.body ? replyParts(entry.item.questionReply) : null;
      if (parts) entry.body.replaceChildren(...parts.map((x) => el('span', x.question ? 'cx-reply-q' : 'cx-reply-a', x.text)));
      else dressMentions(entry);
      /* The page shows the row of cards when the message went with anything; a plugin it named has no card. */
      if (entry.att) entry.att.hidden = !entry.att.children.length;
      wakeTime(entry);
    }
    /* A wake-up's badge, the first thing in the message's words (media/chat.js paintWakeup), heads the message on a line
       of its own and the time starts the line under it, as the Claude Code panel heads a scheduled prompt. The time
       floats at the start of the words, and a block after a float is laid out as if the float were not there, so the
       time goes right after the badge rather than before it, where the badge would be drawn over it. Without a badge,
       the time is back at the start of the words; a sender's line, which the page moves over the box, is left there. */
    function wakeTime(entry) {
      const { meta, body, clip, wake } = entry;
      if (!meta || !body || !clip) return;
      if (wake && wake.parentNode === body) {
        if (wake.nextSibling !== meta) wake.after(meta);
      } else if (!meta.parentNode || meta.parentNode === body) clip.prepend(meta);
    }
    /* A card's ×, Codex's cross, for the file named `name`; `remove` as for resourceCard. */
    function removeButton(name, remove) {
      const x = el('button', 'cx-res-remove');
      x.type = 'button';
      x.title = `Remove ${name}`;
      x.setAttribute('aria-label', `Remove ${name}`);
      x.innerHTML = REMOVE_SVG;
      if (typeof remove === 'string') x.dataset.remove = remove;
      else if (typeof remove === 'function') x.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); remove(); });
      return x;
    }
    /* A click on a selection's or a whole file's card opens its file, at the selection's first line (`line`), as a click
       on Codex's card opens it; a click on its × does not (the × stops it). */
    function opensFile(card, file, line) {
      if (!file) return;
      card.addEventListener('click', (e) => {
        if (!api || (e.target && typeof e.target.closest === 'function' && e.target.closest('.cx-res-remove'))) return;
        e.preventDefault();
        api.postMessage({ type: 'openFile', path: file, line: line || 0, col: 0 });
      });
    }
    /* A card in the message box for a selection that goes with the message, as Codex's panel draws one: the file's icon
       in a square, its name, and its type and lines; × removes it, and a click elsewhere on it opens its lines. `remove`
       is the page's own removal: a button with data-remove (`removeKey`, which the page's own listener reads), or a
       function. */
    function resourceCard(a, remove) {
      const r = resourceParts(a);
      const card = el('span', 'att-card cx-res');
      card.title = r.path || r.name;
      const box = el('span', 'cx-res-icon');
      box.append(icon(fileIcon(r.name)));
      const words = el('span', 'cx-res-words');
      words.append(el('span', 'cx-res-name', r.name), el('span', 'cx-res-sub', [r.type, r.lines].filter(Boolean).join(' \u00b7 ')));
      card.append(box, words, removeButton(r.name, remove));
      opensFile(card, r.path, r.line);
      return card;
    }
    /* A card in the message box for a whole file that goes with the message, as Codex's panel draws a context file: a
       122px square with the file's glyph in its upper part and, in a bar along its foot, the file's icon and its
       name; × removes it (`remove` as for resourceCard), and a click elsewhere on it opens the file. */
    function fileTile(a, remove) {
      const r = resourceParts(a);
      const card = el('span', 'att-card cx-file-tile');
      card.title = r.path || r.name;
      const top = el('span', 'cx-tile-top');
      top.append(icon('file'));
      const bar = el('span', 'cx-tile-bar');
      bar.append(icon(fileIcon(r.name)), el('span', 'cx-tile-name', r.name));
      card.append(top, bar, removeButton(r.name, remove));
      opensFile(card, r.path, 0);
      return card;
    }
    /*
     * Draws a rendered reply as Codex's panel does, after the page has drawn it (media/chat.js renderMarkdown): each
     * link that opens a file with the file's icon, then its words with the location (fileLinkText), the hover showing
     * where it goes, and a link whose address does not read as a file's (isFileHref) left a plain link; a link to
     * another conversation with the page's own hover label (the [data-tip] labels media/codex-timeline.js draws) for the
     * browser's late one; and the card of each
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
    /* The conversation's folders, as the page's body names them, one a line: its own folder, then its real path. */
    const pageFolders = () => {
      const body = typeof document !== 'undefined' && document.body;
      return String((body && body.dataset && body.dataset.cwd) || '').split('\n').filter(Boolean);
    };
    /* The path a comment's card shows: where it is in the conversation's folder, as Codex's page writes it
       (commentPath); with no folder, as inFolder leaves it. */
    const shownPath = (file) => {
      const p = String(file || '');
      let roots = [];
      try { roots = pageFolders() || []; } catch (_) { roots = []; }
      if (roots.length) return commentPath(p, roots) || p;
      if (typeof inFolder !== 'function') return p;
      try { return String(inFolder(p) || p); } catch (_) { return p; }
    };
    /*
     * The card a review comment's row shows while the pointer or the focus is on it, as Codex's page draws it over the
     * row: its priority and where it is, a line, then its title and its words; as wide as the comments' card less
     * HOVER_INSET at each side, HOVER_GAP above the row, or under it where there is no room above. One card serves
     * every row, on the page's body so that no reply's edge cuts it. While it shows, its row refers to it with
     * aria-describedby, as Codex's tooltip is referred to by its trigger; a change to the page that takes the row out
     * (the reply drawn again, Show N more comments) or hides it takes the card away, since neither fires mouseleave or
     * blur. That check reads no layout.
     */
    const HOVER_INSET = 32;
    const HOVER_GAP = 12;
    let hoverCard = null;
    let hoverFor = null;
    let hoverWatch = null;
    const hideHover = () => {
      if (hoverWatch) { hoverWatch.disconnect(); hoverWatch = null; }
      if (hoverFor) { describedBy(hoverFor, hoverCard.id, false); hoverFor = null; }
      if (hoverCard) hoverCard.hidden = true;
    };
    const watchHover = () => {
      if (hoverWatch || typeof MutationObserver !== 'function') return;
      hoverWatch = new MutationObserver(() => {
        if (hoverFor && (!hoverFor.isConnected || (typeof hoverFor.closest === 'function' && hoverFor.closest('[hidden]')))) hideHover();
      });
      hoverWatch.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['hidden'] });
    };
    function showHover(row, c, path) {
      if (!hoverCard) {
        if (typeof document === 'undefined' || !document.body) return;
        hoverCard = el('div', 'cx-comment-hover');
        hoverCard.setAttribute('role', 'tooltip');
        hoverCard.id = `cx-comment-hover-${++hoverSeq}`;
        document.body.append(hoverCard);
        if (typeof document.addEventListener === 'function') document.addEventListener('scroll', hideHover, true);
      }
      if (hoverFor && hoverFor !== row) describedBy(hoverFor, hoverCard.id, false);
      hoverFor = row;
      describedBy(row, hoverCard.id, true);
      watchHover();
      const head = el('div', 'cx-comment-hover-head');
      if (c.priority) head.append(el('span', 'cx-comment-badge', c.priority));
      head.append(el('span', 'cx-comment-hover-where', commentWhere(c, path)));
      hoverCard.replaceChildren(head, el('div', 'cx-comment-hover-title', c.title), el('div', 'cx-comment-hover-body', c.body));
      hoverCard.hidden = false;
      const card = (typeof row.closest === 'function' && row.closest('.cx-comments')) || row;
      const at = card.getBoundingClientRect();
      const r = row.getBoundingClientRect();
      const vw = typeof window !== 'undefined' && window.innerWidth > 0 ? window.innerWidth : at.right + 6;
      const vh = typeof window !== 'undefined' && window.innerHeight > 0 ? window.innerHeight : r.bottom + 6;
      const width = Math.min(Math.max(240, at.width - 2 * HOVER_INSET), vw - 12);
      hoverCard.style.width = `${width}px`;
      hoverCard.style.left = `${Math.max(6, Math.min(at.left + HOVER_INSET, vw - width - 6))}px`;
      const h = hoverCard.offsetHeight;
      const above = r.top - h - HOVER_GAP;
      hoverCard.style.top = `${above >= 6 ? above : Math.max(6, Math.min(r.bottom + HOVER_GAP, vh - h - 6))}px`;
    }
    /*
     * The card of a run of review comments, as Codex's panel draws it in the reply: "N comments", then a row each with
     * its priority, its title and where it is; past COMMENTS_SHOWN of them Show N more comments, and once they are all
     * shown Collapse comments. A row opens its file at its first line, and shows its card (showHover) on pointing at it.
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
        const show = () => showHover(b, c, path);
        b.addEventListener('mouseenter', show);
        b.addEventListener('focus', show);
        b.addEventListener('mouseleave', hideHover);
        b.addEventListener('blur', hideHover);
        const pri = el('span', 'cx-comment-pri');
        if (c.priority) pri.append(el('span', 'cx-comment-badge', c.priority));
        const where = el('span', 'cx-comment-where');
        where.append(el('span', 'cx-comment-path', commentWhere(c, path)));
        b.append(pri, el('span', 'cx-comment-title', c.title), where);
        b.addEventListener('click', (e) => {
          e.preventDefault();
          e.stopPropagation();
          hideHover();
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
    /*
     * Long pastes waiting in the message box, each { id, text, path, name, pending } until the message goes: a card
     * each over the box (pasteChips), with its first words and Show in text field, which puts its words back in the box
     * (for a paste of at most PASTE_RESTORE_MAX characters; a longer one says Pasted text), and a click on it opens the
     * pasted file; the file goes with the message (pasteFiles) once the extension has written it ('pastedFile').
     */
    const pastes = [];
    let pasteSeq = 0;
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
      const x = el('button', 'att-remove');
      x.type = 'button';
      x.innerHTML = REMOVE_SVG;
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
    /*
     * Whether a dropped or pasted file is the same file as one that a card in the box refers to in full (not a range
     * of its lines): same name and same bytes, as the extension reads them ('sameFile', chat/src/host/codex-files.js).
     * The page keeps only one of the two, as Codex's panel does with a file picked twice. Resolves false, which keeps
     * the file, when no card has that name or the extension gives no answer within SAME_WAIT_MS.
     */
    const sameAsked = new Map();
    let sameSeq = 0;
    function sameAsCard(name, data) {
      const paths = ranges.filter((r) => !r.startLine && r.name === name).map((r) => r.path);
      if (!paths.length || !api || typeof data !== 'string' || !data) return Promise.resolve(false);
      const id = `same-${++sameSeq}`;
      return new Promise((resolve) => {
        const answer = (same) => { clearTimeout(timer); sameAsked.delete(id); resolve(same === true); };
        const timer = setTimeout(() => answer(false), SAME_WAIT_MS);
        sameAsked.set(id, answer);
        api.postMessage({ type: 'sameFile', id, paths, data });
      });
    }
    /* The extension's answer to sameAsCard ('sameFile' { id, same }). */
    function sameAnswered(m) {
      const answer = sameAsked.get(String((m && m.id) || ''));
      if (answer) answer(m.same === true);
    }
    return { userItem, userEntry, fileLinks, latestReplyHeading, takeComments, userAttachments, resourceCard, dressViewer, paintViewer,
      viewerZoomKey, withoutTokens, onPaste, pasteAnswered, pasteChips, pasteFiles, hasPastes, takeRanges, rangeChips, rangeFiles, hasCards, sent, fileTile,
      sameAsCard, sameAnswered };
  }

  return { ROLE_WORDS, latestReplyHeading, goalObjective, userItem, replyParts, implementsChangedPlan, withoutTokens, locationOf, locationText, looksLikeFile, isFileHref, samePath, fileLinkText, fileIcon, fileLinkTitle,
    viewerArrows, viewerZoomKey, resourceParts, mentionParts, pasteAttaches, pastePreview, codeCommentOf, takeCodeComments, commentPath, create,
    CLOSE_IMAGE, IMPLEMENT_PLAN, PARENT_CHAT, PASTE_ATTACH_CHARS, PASTE_RESTORE_MAX, PASTE_NAME, PASTE_SHOW, REMOVE_SVG };
}));
