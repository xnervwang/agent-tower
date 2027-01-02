// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The pictures, files and @ references the chat sidebar's home page sends with its message, on the home page of every
 * agent (chat/src/host/chat-sidebar.js embeds this file with media/sketch.js and media/composer.js). As on a
 * conversation's page, a picture goes in by a paste into the box, a drop of image files from the system anywhere on the
 * page, the "+" menu, and Sketch:
 *
 *   a drop            files from the system go in as pasted ones do, told apart as a conversation's page tells them
 *                     (composer.js attachKind, readsAsText): a picture as a picture, a PDF or a text file as a card,
 *                     what the agent of the home page takes (takes(): every file on Codex's) as a card, the rest named
 *                     as left out; a screen reader is told of those that went in (composer.js attachedWords). Files
 *                     VS Code drags from its Explorer or an editor tab, read as a conversation's page reads them
 *                     (dropPaths, dragKinds: media/chat.js), go to the host (homeDropFiles), which on Codex's home page
 *                     sorts them as its Files and folders does, and on another's makes them @ references as it does for
 *                     a conversation's page ('homeRefs' { refs, note }): their words go into the box, `note` names those
 *                     left out. A drag of files VS Code takes from the page because Shift is not held has the host say
 *                     to hold Shift (homeDropHint), as on a conversation's page (composer.js shiftHint)
 *
 *   the "+" menu      on Codex's home page its own (media/codex-home.js), whose Files and folders gives the images
 *                     picked as pictures (the host's homePicked `images`) and whose Add group has Sketch's row; on the
 *                     others a "+" at the box's bottom left, as a Claude Code or OpenCode page has it, whose rows are
 *                     that page's (composer.js addMenu): Attach file, VS Code's open dialog read by the host
 *                     (homeAttachPick, answered by homeAttachPicked), whose files go in as the same files dropped from
 *                     the system do, and Sketch's row
 *   Sketch            the editor of a conversation's page (media/sketch.js), offered while the page takes pictures and,
 *                     on Codex's home page, no goal is set, as Codex offers it; what is drawn goes in as Sketch.png, and
 *                     its card opens the editor again with the drawing, a new one taking the old one's place
 *
 * Each picture is a card over the box, as on a conversation's page: a thumbnail, its name (Image, or Image 2 and on for
 * pasted ones) and × to take it out; a file is a card of its icon, its name and ×. At most MAX_IMAGES go with a message and each at most MAX_IMAGE_BYTES,
 * a larger one made smaller first, as a conversation's page makes it for the agent of the home page (composer.js
 * imageFit, fitImage: the host names that agent in homeCodex's `agent`); one left out says why, in a conversation's page's words: in a banner at the top of the box on Claude Code's and OpenCode's home
 * page, with × to dismiss it, and in a note at the top of the page on Codex's, as that page says it. The pictures go
 * with the message that starts the conversation (message()), as a conversation's page sends them, with the files and
 * the @ references still named in the box's words, and go with the page: a draft keeps the words of a box, not its
 * pictures (src/host/kept-drafts.js).
 *
 * Nothing runs until a picture comes or "+" is pressed: no timer and no poll, and the "+" menu's keys and a press
 * outside it are listened for only while it is open; the editor's files load the first time Sketch opens
 * (media/sketch.js).
 *
 * create({ doc, win, api, box, C, Sketch, icons, codex: { toast, goal, holdDialog }, read?, tools? }) makes it on the page:
 * C is composer.js, Sketch media/sketch.js, `icons` the marks of its menu's rows and of a file's card (upload, plus,
 * file), `codex` what Codex's home page part gives (media/codex-home.js), `read(file)` a Promise of a file's data: URL
 * (FileReader by default), `tools` what a picture is made smaller with (composer.js imageTools() on `win` by default).
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.HomeAttach = api;
}(typeof self !== 'undefined' ? self : this, () => {
  /* As a conversation's page (media/chat.js MAX_IMAGES, composer.js MAX_IMAGE_BYTES). */
  const MAX_IMAGES = 8;
  const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
  const IMAGE_TYPES = Object.freeze(['image/png', 'image/jpeg', 'image/gif', 'image/webp']);
  /* The words of a conversation's page for a picture left out, and for its card; composer.js IMAGE_WORDS for one too
     large. */
  const WORDS = Object.freeze({
    tooMany: `A message can have at most ${MAX_IMAGES} images.`,
    unread: (name) => `${name || 'That file'} could not be read as an image.`,
    remove: 'Remove attachment', dismiss: 'Dismiss error', add: 'Add',
  });

  /* The types VS Code gives a drag of files from its Explorer or of editor tabs, and how a conversation's page reads them
     (media/chat.js dragKinds, uriPath, dropPaths, whose words these follow): whether a drag carries files from the
     system (`files`) and files VS Code drags (`resources`), and the paths such a drop carries, once each. */
  const URI_LIST = 'application/vnd.code.uri-list';
  const RESOURCE_URLS = 'resourceurls';
  const CODE_EDITORS = 'codeeditors';
  function dragKinds(types) {
    const list = types ? [...types].map((t) => String(t)) : [];
    const lower = list.map((t) => t.toLowerCase());
    return { files: list.includes('Files'), resources: [URI_LIST, RESOURCE_URLS, CODE_EDITORS].some((t) => lower.includes(t)) };
  }
  const drivePath = (p) => (/^\/[A-Za-z]:\//.test(p) ? p.charAt(1).toLowerCase() + p.slice(2) : p);
  function uriPath(uri) {
    const u = String(uri || '').trim().replace(/[?#][\s\S]*$/, '');
    let p;
    if (u.startsWith('file://')) {
      p = u.slice('file://'.length);
      if (p && !p.startsWith('/')) p = `//${p}`;
    } else if (u.startsWith('vscode-remote://')) {
      const i = u.indexOf('/', 'vscode-remote://'.length);
      if (i < 0) return null;
      p = u.slice(i);
    } else return null;
    try { p = decodeURIComponent(p); } catch (_) { return null; }
    return p ? drivePath(p) : null;
  }
  function dropPaths(get) {
    const read = (t) => { try { return String(get(t) || ''); } catch (_) { return ''; } };
    const json = (t) => { try { const v = JSON.parse(read(t)); return Array.isArray(v) ? v : []; } catch (_) { return []; } };
    const list = read(URI_LIST);
    const items = list ? list.split(/\r?\n/) : [...json(RESOURCE_URLS), ...json(CODE_EDITORS)];
    const out = [];
    for (const it of items) {
      let p = null;
      if (typeof it === 'string') p = uriPath(it);
      else if (it && typeof it === 'object' && it.resource && typeof it.resource === 'object') {
        const r = it.resource;
        if (typeof r.external === 'string' && r.external) p = uriPath(r.external);
        else if (r.scheme === 'vscode-remote' && typeof r.path === 'string' && r.path) p = drivePath(r.path);
      }
      if (p && !out.includes(p)) out.push(p);
    }
    return out;
  }

  /* A picture's name on its card, as on a conversation's page: a pasted one (image.png) is Image, or Image N where the
     message has more than one; another its file's name. */
  function label(images, img) {
    if (img.name !== 'image.png') return img.name;
    return images.length > 1 ? `Image ${images.indexOf(img) + 1}` : 'Image';
  }
  /* What the agent of a home page takes from the computer besides pictures, as its conversation's page takes them, for
     a drop and for Attach file alike (the host reads what Attach file picks by `other`, chat/src/host/chat-sidebar.js
     takeAttached): every file on Codex's, PDF and text files on another's. */
  const TAKES = Object.freeze({ codex: Object.freeze({ images: true, text: true, anyFile: true }), other: Object.freeze({ images: true, pdf: true, text: true }) });
  /* The rows of a "+" other than Codex's: a Claude Code or OpenCode page's (composer.js addMenu) for a message that
     takes what TAKES.other names, Sketch's row (media/sketch.js addRow) while it is offered. */
  function plusRows(C, sketchRow) {
    return C.addMenu({ ...TAKES.other, sketch: sketchRow && typeof sketchRow === 'object' ? sketchRow : false });
  }
  /* What a message carries of the pictures: { mediaType, data, name } each, as a conversation's page sends them. */
  function forMessage(images) {
    return (Array.isArray(images) ? images : []).map((i) => ({ mediaType: i.mediaType, data: i.data, name: i.name }));
  }
  /* What the host takes of the pictures a home page sends: at most MAX_IMAGES, each of a type a chat page attaches, with
     base64 data no longer than MAX_IMAGE_BYTES make, and a name; the others are left out. */
  function fromPage(list) {
    const most = Math.ceil(MAX_IMAGE_BYTES / 3) * 4;
    return (Array.isArray(list) ? list : []).filter((i) => i && IMAGE_TYPES.includes(i.mediaType) && typeof i.data === 'string' && i.data.length > 0
      && i.data.length <= most && /^[A-Za-z0-9+/]+={0,2}$/.test(i.data))
      .slice(0, MAX_IMAGES).map((i) => ({ mediaType: i.mediaType, data: i.data, name: String(typeof i.name === 'string' && i.name ? i.name : 'image').slice(0, 200) }));
  }

  /* The kinds of file a home page's message carries besides pictures, as a conversation's page sends them (media/chat.js
     documents): a PDF, a text file, and on Codex's home page a file of another type. */
  const DOCUMENT_TYPES = Object.freeze({ pdf: 'application/pdf', text: 'text/plain', file: 'application/octet-stream' });
  /* What a message carries of the files: { kind, name, mediaType, data } each. */
  function documentsForMessage(documents) {
    return (Array.isArray(documents) ? documents : []).map((d) => ({ kind: d.kind, name: d.name, mediaType: d.mediaType, data: d.data }));
  }
  /* What the host takes of the files a home page sends: at most `C.MAX_DOCUMENTS` of a kind above (C: composer.js),
     each with base64 data no larger than C.MAX_DOCUMENT_BYTES and all together no larger than C.MAX_DOCUMENTS_BYTES,
     and a name: { kind, name, mediaType, data, size } each. */
  function documentsFromPage(list, C) {
    const out = [];
    let total = 0;
    for (const d of Array.isArray(list) ? list : []) {
      if (!d || !Object.prototype.hasOwnProperty.call(DOCUMENT_TYPES, d.kind) || typeof d.data !== 'string' || !d.data || d.data.length % 4 !== 0
        || !/^[A-Za-z0-9+/]+={0,2}$/.test(d.data)) continue;
      const size = Math.floor(d.data.length * 3 / 4) - (d.data.endsWith('==') ? 2 : d.data.endsWith('=') ? 1 : 0);
      if (!size || out.length >= C.MAX_DOCUMENTS || size > C.MAX_DOCUMENT_BYTES || total + size > C.MAX_DOCUMENTS_BYTES) continue;
      total += size;
      const name = String(typeof d.name === 'string' && d.name ? d.name : 'Document').split(/[\\/]/).pop().slice(0, 200) || 'Document';
      out.push({ kind: d.kind, name, mediaType: DOCUMENT_TYPES[d.kind], data: d.data, size });
    }
    return out;
  }

  /* ---------- the page ---------- */

  function create(deps) {
    const { doc, win, api, box, C } = deps;
    if (!doc || !box || !C) return null;
    const $ = (id) => doc.getElementById(id);
    const row = $('homeImages'), plusBtn = $('homeAttach'), pop = $('homeAttachPop'), note = $('homeNote'), form = $('home');
    const cx = deps.codex || {};
    const node = (tag, cls, text) => { const e = doc.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
    const read = typeof deps.read === 'function' ? deps.read : (file) => new Promise((resolve, reject) => {
      const r = new win.FileReader();
      r.onload = () => resolve(String(r.result || ''));
      r.onerror = () => reject(new Error('unreadable'));
      r.readAsDataURL(file);
    });
    /* Whether the page is Codex's home page now (homeCodex), whose own "+" is Codex's and whose notes are its own. */
    let codexOn = false;
    /* The agent of the home page, by its name ('Codex' on Codex's, else homeCodex's `agent`, '' before the host says),
       for how far a picture is made smaller (composer.js imageFit). */
    let agent = '';
    let tools = deps.tools || null;
    const fitTools = () => tools || (tools = C.imageTools(win));
    const images = [];
    /* The files that go with the message, and the sizes of those being read. */
    const documents = [];
    const documentsReading = [];
    /* The @ references the host made of files dragged from the Explorer (homeRefs), which go with the message while
       the box names them. */
    const picked = [];
    let seq = 0;
    let reading = 0;
    /* What the agent of the home page takes from the computer (TAKES). */
    const takes = () => (codexOn ? TAKES.codex : TAKES.other);
    /* Words for a screen reader alone, in a status region made the first time, as a conversation's page has
       (media/chat.js sayToReader). */
    let liveSay = null;
    const tellReader = (words) => {
      if (!words) return;
      if (!liveSay) {
        liveSay = node('div', 'live-say');
        liveSay.setAttribute('role', 'status');
        liveSay.setAttribute('aria-live', 'polite');
        doc.body.append(liveSay);
      }
      liveSay.textContent = '';
      win.setTimeout(() => { liveSay.textContent = words; }, 50);
    };

    /* ---- what was left out ---- */
    const say = (text) => {
      const t = String(text || '').trim();
      if (codexOn && typeof cx.toast === 'function') { if (t) cx.toast(t); return; }
      if (!note) return;
      const [head, rest] = C.noticeHead(t);
      const words = note.querySelector('.home-note-text');
      if (words) words.replaceChildren(node('span', 'home-note-head', head), doc.createTextNode(rest));
      note.hidden = !t;
    };
    if (note) {
      const x = note.querySelector('.home-note-x');
      if (x) x.addEventListener('click', () => { say(''); box.focus(); });
    }

    /* ---- the cards ---- */
    /* A card's name, outside Codex's home page as a conversation's page writes it (media/chat.js attName): where the
       card is too narrow for it, the first part is cut short and its extension stays (composer.js attName). */
    const nameOf = (name) => (codexOn ? node('span', 'att-name', name) : C.attName(node, name));
    /* The cards are widened where that adds no line to their row, as on a conversation's page (composer.js
       fitCardRow); the style sheet widens them only outside Codex's home page. */
    if (row) C.fitCardRow(row);
    function paint() {
      if (!row) return;
      const docCard = (d) => {
        const chip = node('span', 'att-chip att-document');
        chip.title = d.name;
        const mark = node('span', 'home-doc-icon');
        mark.setAttribute('aria-hidden', 'true');
        mark.innerHTML = (deps.icons && deps.icons.file) || '';
        const x = node('button', 'att-remove', '×');
        x.type = 'button';
        x.title = WORDS.remove;
        x.setAttribute('aria-label', `${WORDS.remove} ${d.name}`);
        x.setAttribute('data-remove', String(d.id));
        chip.append(mark, nameOf(d.name), x);
        return chip;
      };
      row.replaceChildren(...images.map((img) => {
        const name = label(images, img);
        const chip = node('span', 'att-chip att-image');
        chip.title = img.name;
        /* A sketch's card opens its editor again, as on a conversation's page; the home page has no viewer for the
           others. */
        if (img.sketch) {
          chip.setAttribute('data-sketch', String(img.id));
          chip.setAttribute('role', 'button');
          chip.setAttribute('aria-label', name);
          chip.tabIndex = 0;
        }
        const thumb = node('img');
        thumb.setAttribute('src', img.url);
        thumb.setAttribute('alt', img.name);
        const x = node('button', 'att-remove', '×');
        x.type = 'button';
        x.title = WORDS.remove;
        x.setAttribute('aria-label', `${WORDS.remove} ${name}`);
        x.setAttribute('data-remove', String(img.id));
        chip.append(thumb, nameOf(name), x);
        return chip;
      }), ...documents.map(docCard));
      row.hidden = !images.length && !documents.length;
    }
    /* `file` added as a picture, in place of picture `replace` (a sketch opened again) when it is there; why one is left
       out goes to say(), or into `more` when given. `sketch` is what the editor keeps with it, `added()` called once it
       is in. */
    function add(file, more, { replace = null, sketch = null, added = null, settled = null } = {}) {
      const done = (ok) => { if (typeof settled === 'function') settled(ok); };
      const out = (s) => { if (Array.isArray(more)) more.push(s); else say(s); done(false); };
      const name = String((file && file.name) || 'image').slice(0, 200);
      const swap = replace != null && images.some((i) => i.id === replace);
      if (!swap && images.length + reading >= MAX_IMAGES) { out(WORDS.tooMany); return false; }
      if (!file) { out(WORDS.unread(name)); return false; }
      if (!swap) reading += 1;
      const left = (s) => { if (!swap) reading -= 1; say(s); done(false); };
      /* Larger than a message carries: made smaller first, as on a conversation's page (media/chat.js addImageFile). */
      const fit = C.imageFit(agent);
      const smaller = file.size > fit.bytes ? Promise.resolve().then(() => C.fitImage(file, fit, fitTools())) : Promise.resolve({ file });
      smaller.then((r) => {
        if (!r || !r.file) { left(r && r.why === 'size' ? C.IMAGE_WORDS.unfit(name, fit.bytes) : WORDS.unread(name)); return; }
        Promise.resolve().then(() => read(r.file)).then((url) => {
          const img = C.imageOfDataUrl(url);
          if (!img || !IMAGE_TYPES.includes(img.mediaType)) { left(WORDS.unread(name)); return; }
          if (!swap) reading -= 1;
          const at = swap ? images.findIndex((i) => i.id === replace) : -1;
          const item = { id: at >= 0 ? images[at].id : ++seq, mediaType: img.mediaType, data: img.data, name, url, ...(sketch ? { sketch } : {}) };
          if (at >= 0) images[at] = item; else images.push(item);
          paint();
          if (typeof added === 'function') added();
          done(true);
        }, () => left(WORDS.unread(name)));
      }, () => left(WORDS.unread(name)));
      return true;
    }
    /* `file` read into a card of kind `kind`, as a conversation's page reads it (media/chat.js addDocument); why one is
       left out goes into `refused`. A Promise of its name once it is in, '' when it is left out. */
    function addDocument(file, kind, refused) {
      const name = String(file.name || 'Document').slice(0, 200);
      if (!file.size) { refused.empty.push(name); return Promise.resolve(''); }
      const over = C.documentFits(file.size, [...documents.map((d) => d.size), ...documentsReading]);
      if (over) { refused[over].push(name); return Promise.resolve(''); }
      documentsReading.push(file.size);
      const settle = () => { documentsReading.splice(documentsReading.indexOf(file.size), 1); };
      const unread = () => { settle(); say(`Couldn’t attach ${name}. It could not be read.`); return ''; };
      return Promise.resolve().then(() => read(file)).then((url) => {
        const at = String(url || '').indexOf(',');
        const data = at >= 0 ? String(url).slice(at + 1) : '';
        if (!data) return unread();
        settle();
        documents.push({ id: ++seq, kind, name, mediaType: DOCUMENT_TYPES[kind], data, size: file.size });
        paint();
        return name;
      }, unread);
    }
    /* Files pasted, dropped or picked, told apart as a conversation's page tells them (media/chat.js addFiles): a
       picture as a picture, a PDF or a text file as a card and, on Codex's home page, a file of another type as a card;
       the rest named as left out in a conversation's page's words (composer.js attachRefusal) for what this agent takes
       (takes()), with those the host already left out (`given`: empty, unsupported and words of its own, `more`).
       Files dropped (`dropped`) are named to a screen reader once those that went in are read. */
    async function addFiles(list, { dropped = false, given = null } = {}) {
      const refused = { empty: [], unsupported: [], tooMany: [], tooLarge: [], overTotal: [], more: [] };
      for (const k of ['empty', 'unsupported', 'more']) if (given && Array.isArray(given[k])) refused[k].push(...given[k]);
      const took = takes();
      const reads = [];
      for (const f of Array.from(list || [])) {
        if (!f) continue;
        const name = String(f.name || 'a file').slice(0, 200);
        let kind = C.attachKind(f.type, f.name);
        if (kind === 'unsupported' && took.text) {
          let start = null;
          try { start = new Uint8Array(await f.slice(0, C.SNIFF_BYTES).arrayBuffer()); } catch (_) { start = null; }
          if (start && C.readsAsText(start)) kind = 'text';
        }
        if (kind === 'image') {
          if (!f.size) refused.empty.push(name);
          else reads.push(new Promise((resolve) => { add(f, refused.more, { settled: (ok) => resolve(ok ? name : '') }); }));
        } else if ((kind === 'pdf' && took.pdf) || (kind === 'text' && took.text)) reads.push(addDocument(f, kind, refused));
        else if (took.anyFile) reads.push(addDocument(f, 'file', refused));
        else refused.unsupported.push(name);
      }
      say(C.attachRefusal(refused, took));
      if (dropped && reads.length) Promise.all(reads).then((names) => tellReader(C.attachedWords(names)));
    }
    /* The @ references the host made of files dragged from the Explorer ('homeRefs'): their words go into the box at
       its caret, as a conversation's page puts them in (composer.js insertRefs), and they go with the message while the
       box names them; `note` names those left out. */
    function addRefs(m) {
      const refs = (Array.isArray(m && m.refs) ? m.refs : []).slice(0, 50).filter((r) => r && typeof r.token === 'string' && r.token
        && typeof r.path === 'string' && r.path && typeof r.rel === 'string' && r.rel);
      for (const r of refs) if (!picked.some((x) => x.path === r.path && x.token === r.token)) picked.push({ path: r.path, name: String(r.name || ''), rel: r.rel, token: r.token });
      if (refs.length) {
        const at = doc.activeElement === box ? box.selectionStart : box.value.length;
        const put = C.insertRefs(box.value, at, refs);
        box.value = put.text;
        box.focus();
        box.setSelectionRange(put.caret, put.caret);
        if (typeof win.Event === 'function') box.dispatchEvent(new win.Event('input', { bubbles: true }));
      }
      if (m && typeof m.note === 'string' && m.note) say(m.note);
      else if (refs.length) say('');
    }
    /* A picture the host read as a data: URL (Files and folders, Attach file), as a File; one larger than the host reads
       comes with its size alone (composer.js IMAGE_READ_MAX). */
    function fileOf(img, more) {
      const name = String((img && img.name) || 'image').slice(0, 200);
      if (img && typeof img.dataUrl !== 'string' && Number(img.size) > 0) { more.push(C.IMAGE_WORDS.unpicked(name)); return null; }
      const m = img && typeof img.dataUrl === 'string' ? /^data:(image\/[a-z0-9.+-]+);base64,([A-Za-z0-9+/=]+)$/.exec(img.dataUrl) : null;
      if (!m) return null;
      let bin = '';
      try { bin = win.atob(m[2]); } catch (_) { return null; }
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      return new win.File([bytes], name, { type: m[1] });
    }
    /* A PDF or a text file the host read for Attach file ({ kind, name, size, data }), as a File; one with no data, past
       the limits by its size alone, as one of that size, which addFiles names as too large before it reads anything. */
    function documentOf(d) {
      if (!d || (d.kind !== 'pdf' && d.kind !== 'text')) return null;
      const name = String(d.name || 'Document').slice(0, 200);
      const type = DOCUMENT_TYPES[d.kind];
      if (typeof d.data !== 'string' || !d.data) return Number(d.size) > 0 ? { name, type, size: Number(d.size) } : null;
      let bin = '';
      try { bin = win.atob(d.data); } catch (_) { return null; }
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      return new win.File([bytes], name, { type });
    }
    /* What Attach file picked on a home page other than Codex's, as the host read it ('homeAttachPicked'): its pictures
       and its PDF and text files go in as the same files dropped from the system do (addFiles), those the host left out
       named with them in the same words. */
    function addAttached(m) {
      const r = m && m.refused && typeof m.refused === 'object' ? m.refused : {};
      const names = (l) => (Array.isArray(l) ? l : []).slice(0, 20).map((n) => String(n || 'a file').slice(0, 200));
      const given = { empty: names(r.empty), unsupported: names(r.unsupported), more: [] };
      const files = [];
      for (const img of Array.isArray(m && m.images) ? m.images.slice(0, 50) : []) { const f = fileOf(img, given.more); if (f) files.push(f); }
      for (const d of Array.isArray(m && m.documents) ? m.documents.slice(0, 50) : []) { const f = documentOf(d); if (f) files.push(f); }
      addFiles(files, { given });
      box.focus();
    }
    /* The images Codex's Files and folders picked ('homePicked'). */
    function addPicked(m) {
      const refused = { empty: [], unsupported: [], more: [] };
      const r = m && m.refused && typeof m.refused === 'object' ? m.refused : {};
      const names = (l) => (Array.isArray(l) ? l : []).slice(0, 20).map((n) => String(n || 'a file').slice(0, 200));
      refused.empty.push(...names(r.empty));
      refused.unsupported.push(...names(r.unsupported));
      for (const img of Array.isArray(m && m.images) ? m.images.slice(0, 50) : []) {
        const f = fileOf(img, refused.more);
        if (f) add(f, refused.more);
      }
      say(C.attachRefusal(refused, { images: true }));
      box.focus();
    }
    if (row) {
      row.addEventListener('mousedown', (e) => { if (!e.target.closest('button')) e.preventDefault(); });
      row.addEventListener('click', (e) => {
        const x = e.target.closest('button[data-remove]');
        if (x) {
          const id = x.getAttribute('data-remove');
          const i = images.findIndex((img) => String(img.id) === id);
          if (i >= 0) images.splice(i, 1);
          const d = documents.findIndex((one) => String(one.id) === id);
          if (d >= 0) documents.splice(d, 1);
          paint();
          box.focus();
          return;
        }
        const chip = e.target.closest('.att-chip[data-sketch]');
        const item = chip ? images.find((img) => String(img.id) === chip.getAttribute('data-sketch')) : null;
        if (item && SK) SK.reopen(item);
      });
      row.addEventListener('keydown', (e) => {
        const chip = e.target && typeof e.target.getAttribute === 'function' && e.target.getAttribute('data-sketch') ? e.target : null;
        if (!chip || (e.key !== 'Enter' && e.key !== ' ')) return;
        e.preventDefault();
        const item = images.find((img) => String(img.id) === chip.getAttribute('data-sketch'));
        if (item && SK) SK.reopen(item);
      });
    }

    /* ---- Sketch ---- */
    const offered = () => !!deps.Sketch && deps.Sketch.offered({ images: true, waiting: false, goal: codexOn && typeof cx.goal === 'function' && cx.goal() === true });
    /* A drawing attached as a picture added is, or in place of the one it was opened again from: true once it goes in,
       else { refused } with the page's words for why (the message has its 8 pictures), the editor then staying open. */
    function sketchImage(file, opts) {
      const refused = [];
      add(file, refused, opts);
      if (!refused.length) return true;
      say(refused.join(' '));
      return { refused: refused.join(' ') };
    }
    const SK = deps.Sketch ? deps.Sketch.create({ offered, addImage: (f, o) => sketchImage(f, o), attachments: () => row, showNote: (t) => say(t), focusBack: () => box.focus(),
      /* Codex's home page holds the editor's keys as its dialogs do, as a Codex page does. */
      get holdDialog() { return codexOn && cx.holdDialog ? cx.holdDialog : null; } }) : null;

    /* ---- the "+" of a home page other than Codex's ---- */
    let menu = null;
    const rowIcon = (it) => {
      if (it.sketch && deps.Sketch) return deps.Sketch.mark(doc);
      const s = node('span', 'home-glyph');
      s.innerHTML = (deps.icons && deps.icons[it.id === 'upload' ? 'upload' : 'plus']) || '';
      return s;
    };
    function drawMenu() {
      if (!pop || !menu) return;
      pop.replaceChildren(...menu.items.map((it, i) => {
        const b = node('button', `home-item${i === menu.index ? ' active' : ''}`);
        b.type = 'button';
        b.setAttribute('role', 'menuitem');
        if (it.title) b.title = it.title;
        const words = node('span', 'home-words home-line');
        words.append(node('span', 'home-name', it.name));
        if (it.hint) words.append(node('span', 'home-desc', it.hint));
        b.append(rowIcon(it), words);
        b.addEventListener('mousedown', (e) => e.preventDefault());
        b.addEventListener('click', () => pick(it));
        return b;
      }));
    }
    /* The menu's keys and a press outside it, heard only while it is open. */
    function menuKey(e) {
      if (!menu) return;
      const n = menu.items.length;
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeMenu(true); return; }
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        e.stopPropagation();
        menu.index = (menu.index + (e.key === 'ArrowDown' ? 1 : n - 1)) % n;
        drawMenu();
        return;
      }
      if ((e.key === 'Enter' || e.key === 'Tab') && !e.shiftKey && !e.isComposing) {
        e.preventDefault();
        e.stopPropagation();
        pick(menu.items[menu.index]);
      }
    }
    function pressOutside(e) { if (menu && pop && !pop.contains(e.target) && !(plusBtn && plusBtn.contains(e.target))) closeMenu(false); }
    function closeMenu(refocus) {
      if (!menu) return;
      menu = null;
      doc.removeEventListener('keydown', menuKey, true);
      doc.removeEventListener('mousedown', pressOutside, true);
      if (pop) { pop.hidden = true; pop.replaceChildren(); }
      if (plusBtn) plusBtn.setAttribute('aria-expanded', 'false');
      if (refocus) box.focus();
    }
    function openMenu() {
      if (!pop || !plusBtn) return;
      menu = { items: plusRows(C, offered() ? deps.Sketch.addRow() : false), index: 0 };
      doc.addEventListener('keydown', menuKey, true);
      doc.addEventListener('mousedown', pressOutside, true);
      drawMenu();
      pop.hidden = false;
      plusBtn.setAttribute('aria-expanded', 'true');
      /* Over the "+", its left edge with the button's, as a conversation's page opens its menu over the box. */
      const r = plusBtn.getBoundingClientRect();
      pop.style.left = `${Math.max(8, Math.round(r.left))}px`;
      pop.style.top = '';
      pop.style.bottom = `${Math.max(0, Math.round((win.innerHeight || 0) - r.top + 4))}px`;
    }
    function pick(it) {
      closeMenu(false);
      if (it.sketch) { if (SK) SK.open(); return; }
      if (it.id === 'upload') api.postMessage({ type: 'homeAttachPick' });
      box.focus();
    }
    if (plusBtn) {
      plusBtn.addEventListener('mousedown', (e) => e.preventDefault());
      plusBtn.addEventListener('click', () => { box.focus(); if (menu) closeMenu(false); else openMenu(); });
    }
    const paintPlus = () => {
      if (plusBtn) plusBtn.hidden = codexOn;
      if (form) form.classList.toggle('home-attaching', !codexOn && !!plusBtn);
      if (codexOn) { closeMenu(false); if (note) note.hidden = true; }
    };
    paintPlus();

    /* ---- pastes and drops ---- */
    box.addEventListener('paste', (e) => {
      const items = [...((e.clipboardData && e.clipboardData.items) || [])];
      const files = items.filter((i) => i.kind === 'file').map((i) => i.getAsFile()).filter(Boolean);
      if (!files.length) return;
      /* Pictures pasted with words (an office program gives a picture of what it copied) go with the words, as on a
         conversation's page; any other file in place of them. */
      const withWords = files.every((f) => /^image\//.test(f.type)) && !!e.clipboardData.getData('text/plain');
      if (!withWords) e.preventDefault();
      addFiles(withWords ? files.filter((f) => C.attachKind(f.type, f.name) === 'image') : files);
    });
    doc.addEventListener('dragover', (e) => { const k = dragKinds(e.dataTransfer && e.dataTransfer.types); if (k.files || k.resources) e.preventDefault(); });
    /* A drag VS Code takes from the page because Shift is not held: the host says to hold Shift, as on a conversation's
       page (media/chat.js, composer.js shiftHint). */
    const hint = typeof C.shiftHint === 'function' ? C.shiftHint() : null;
    if (hint) {
      const moved = (e) => { const k = dragKinds(e.dataTransfer && e.dataTransfer.types); hint.moved({ type: e.type, shiftKey: e.shiftKey === true, relatedTarget: e.relatedTarget, files: k.files || k.resources }); };
      doc.addEventListener('dragenter', moved, true);
      doc.addEventListener('dragover', moved, true);
      doc.addEventListener('dragleave', (e) => { if (hint.left({ relatedTarget: e.relatedTarget })) api.postMessage({ type: 'homeDropHint' }); }, true);
      for (const type of ['drop', 'dragend', 'mousemove']) doc.addEventListener(type, () => hint.ended(), true);
    }
    doc.addEventListener('drop', (e) => {
      const dt = e.dataTransfer;
      if (!dt) return;
      /* VS Code's own files, from its Explorer or an editor tab: their paths go to the host, as files picked. */
      if (dragKinds(dt.types).resources) {
        const paths = dropPaths((t) => dt.getData(t));
        if (paths.length) {
          e.preventDefault();
          api.postMessage({ type: 'homeDropFiles', paths });
          box.focus();
          return;
        }
      }
      const files = [...(dt.files || [])];
      if (!files.length) return;
      e.preventDefault();
      addFiles(files, { dropped: true });
      box.focus();
    });

    return {
      /* The host's messages: Codex's home page or not (homeCodex), and what Files and folders or Attach file picked. */
      onMessage(m) {
        if (!m || typeof m.type !== 'string') return false;
        if (m.type === 'homeCodex') {
          codexOn = m.on === true && m.signIn !== true;
          agent = m.on === true ? 'Codex' : typeof m.agent === 'string' ? m.agent.slice(0, 40) : '';
          paintPlus();
          return false;
        }
        if (m.type === 'homePicked' && Array.isArray(m.images)) { addPicked(m); return true; }
        if (m.type === 'homeAttachPicked') { addAttached(m); return true; }
        if (m.type === 'homeRefs') { addRefs(m); return true; }
        return false;
      },
      /* The pictures for the message, then let go of. */
      take() {
        const out = forMessage(images);
        images.splice(0, images.length);
        paint();
        say('');
        return out;
      },
      /* What the message of words `text` carries, then let go of: its pictures, its files, and the paths of the @
         references the words still name (composer.js filesInText), each { path, name }. */
      message(text) {
        const files = C.filesInText(text, picked).filter((f) => !f.startLine).map((f) => ({ path: f.path, name: f.name }));
        const out = { images: forMessage(images), documents: documentsForMessage(documents), files };
        images.splice(0, images.length);
        documents.splice(0, documents.length);
        picked.splice(0, picked.length);
        paint();
        say('');
        return out;
      },
      /* Sketch's row of Codex's home page's "+" while it is offered, else false; and whether its "/" has it. */
      sketchRow: () => (SK && offered() ? deps.Sketch.plusRow() : false),
      sketchOffered: () => !!SK && offered(),
      openSketch: () => (SK ? SK.open() : false),
      /* Whether the "+" menu here is open, for the box's keys. */
      menuOpen: () => !!menu,
      count: () => images.length + documents.length,
    };
  }

  return { MAX_IMAGES, MAX_IMAGE_BYTES, IMAGE_TYPES, DOCUMENT_TYPES, TAKES, WORDS, label, plusRows, forMessage, fromPage, documentsForMessage, documentsFromPage, dragKinds, dropPaths, create };
}));
