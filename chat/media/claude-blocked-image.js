// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * An image in a reply that a Claude Code page does not load, drawn as the Claude Code panel's new look draws one it does
 * not load. An image named by a path to an image file the panel does not read (a relative one: the page reads an
 * absolute one, chat.js placeImages) is a link that opens the file, its words "[Image: <alt or the file's name>]" after
 * the panel's picture mark, in a box with a solid edge. Any other (an address whose scheme is not http or https, a path
 * that does not end in an image's extension) has the same words after the panel's crossed-out picture in a dashed box,
 * says on hover what was blocked and opens nothing. The brackets are there for a copy and a screen reader and are not
 * drawn (claude-blocked-image.css). A web image stays the page's link that opens it in the browser. The page loads it as
 * window.ClaudeBlockedImage before chat.js; the tests require it.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ClaudeBlockedImage = api;
}(typeof self !== 'undefined' ? self : this, () => {
  const IMAGE_FILE = /\.(?:png|jpe?g|gif|webp|bmp|ico|avif|svg)$/i;
  /* The panel's two marks, paths in a 16-unit square drawn in lines (anthropic.claude-code 2.1.347, webview/index.js). */
  const MARKS = Object.freeze({
    file: Object.freeze([
      ['path', { d: 'M10.675 2.125L5.325 2.125C4.205 2.125 3.645 2.125 3.217 2.343C2.841 2.535 2.535 2.841 2.343 3.217C2.125 3.645 2.125 4.205 2.125 5.325L2.125 10.675C2.125 11.795 2.125 12.355 2.343 12.783C2.535 13.159 2.841 13.465 3.217 13.657C3.645 13.875 4.205 13.875 5.325 13.875L5.325 13.875L10.675 13.875C11.795 13.875 12.355 13.875 12.783 13.657C13.159 13.465 13.465 13.159 13.657 12.783C13.875 12.355 13.875 11.795 13.875 10.675L13.875 5.325L13.875 5.325C13.875 4.205 13.875 3.645 13.657 3.217C13.465 2.841 13.159 2.535 12.783 2.343C12.355 2.125 11.795 2.125 10.675 2.125Z' }],
      ['path', { d: 'M2.125 11.057C2.825 10.257 4 9.1 5 9.1C6.9 9.1 8.05 13.875 10.25 13.875' }],
      ['circle', { cx: '9.5', cy: '7', r: '1.375' }],
    ]),
    blocked: Object.freeze([
      ['path', { d: 'M6 3h6.5A1.5 1.5 0 0 1 14 4.5V11M11 13H3.5A1.5 1.5 0 0 1 2 11.5v-7c0-.5.2-.9.6-1.2M2 11l3-3 4 4M2 1.5 14 14.5M10.5 6.2v.1' }],
    ]),
  });

  /* The file an image's address `raw` (as the reply's markdown gives it) names, as the panel reads one: it ends in an
     image's extension and, once decoded, has no colon, backslash, control character, space, query or fragment and does
     not start with two slashes; else null. */
  function imageFile(raw) {
    const s = String(raw || '');
    if (!IMAGE_FILE.test(s) || /%2f|[?#]/i.test(s)) return null;
    let p;
    try { p = decodeURIComponent(s); } catch (_) { return null; }
    if (/[:\\\s\x00-\x1f\x7f-\x9f]/.test(p) || p.startsWith('//')) return null;
    return p;
  }

  /* What is drawn for the image at `raw`, shown to the reader as `src`, with the words `alt`: { kind: 'file', href,
     name, label } for an image file, else { kind: 'blocked', name, label, title }; `name` is what goes between the
     brackets, '' for none. */
  function shape(raw, src, alt) {
    const words = String(alt || '');
    const file = imageFile(raw);
    if (file !== null) {
      const name = words || file.split('/').pop();
      return { kind: 'file', href: String(raw), name, label: `Image: ${name}` };
    }
    return { kind: 'blocked', name: words, label: words ? `Image blocked: ${words}` : 'Image blocked', title: `Image blocked: ${String(src || '') || 'unknown'}` };
  }
  /* The words as a copy and a screen reader take them. */
  const words = (s) => (s.name ? `[Image: ${s.name}]` : '[Image]');

  const SVG_NS = 'http://www.w3.org/2000/svg';
  function mark(doc, kind) {
    const svg = doc.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('class', 'image-blocked-mark');
    svg.setAttribute('viewBox', '0 0 16 16');
    svg.setAttribute('aria-hidden', 'true');
    for (const [tag, attrs] of MARKS[kind]) {
      const part = doc.createElementNS(SVG_NS, tag);
      for (const [k, v] of Object.entries(attrs)) part.setAttribute(k, v);
      svg.append(part);
    }
    return svg;
  }
  /* The element in the image's place, made in `doc`: an <a class="image-file"> round the box for an image file, else
     the box itself. */
  function draw(doc, s) {
    const box = doc.createElement('span');
    box.className = 'image-blocked';
    box.setAttribute('data-blocked-image', s.kind === 'file' ? 'file' : '');
    box.setAttribute('role', 'img');
    box.setAttribute('aria-label', s.label);
    const open = doc.createElement('span');
    open.textContent = s.name ? '[Image: ' : '[';
    const close = doc.createElement('span');
    close.textContent = ']';
    box.append(mark(doc, s.kind), open, doc.createTextNode(s.name || 'Image'), close);
    if (s.kind !== 'file') {
      box.title = s.title;
      return box;
    }
    const a = doc.createElement('a');
    a.className = 'image-file';
    a.setAttribute('href', s.href);
    a.append(box);
    return a;
  }

  return { IMAGE_FILE, MARKS, imageFile, shape, words, draw };
}));
