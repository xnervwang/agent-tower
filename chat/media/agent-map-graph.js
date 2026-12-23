// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The agent map view's picture, laid out: where each card, chip, heading and line goes around this conversation, from
 * the agent map the page holds and what links it to other conversations ('agentLinks', core.depGraph.of(); chat-panel.js
 * postLinks). media/agent-map-view.js draws the result with media/graph-cards.js and takes clicks by the ids given here.
 *
 * Three columns, each a stack of sections under a small heading, a section left out when it has nothing:
 *   left    Supervised by (a lead's line 'manage', an observer's 'observe', into this conversation), Waiting on this (the
 *           conversations whose plan rows wait on it, 'wait', 'mutual' where it waits on them too), Messages (relays and
 *           messages, 'relay' with their count)
 *   middle  this conversation's card, its rows doing or waiting under it as chips ("2.1. title"), a row waiting on
 *           another row joined to it by a small curve at the chips' left
 *   right   Started here (subagents, the same title once with ×n; background work; then its timers, whose line comes
 *           into this conversation; what ended folded into one card unless `showAll`), Manages (the conversations it
 *           supervises), Waits on (what its waiting rows wait on: another conversation, You, ?, or what is no
 *           conversation, a line from each row)
 * A conversation is drawn once, in the first of Supervised by, Manages, Waits on, Waiting on this and Messages that has
 * it; each of those shows at most MAX_PER_SECTION of them and a chip for the rest. A column with no section is left out.
 *
 * With `narrow`, for a page too narrow for three columns, the left column's sections go in the right one, above its own.
 *
 * build({ map, links, me, showAll, lang, now, narrow, maxWidth }) returns { width, height, headings, cards, chips, edges, curves, legend,
 * nodes }: positions are centres in the picture's own pixels; `nodes` maps each card's and chip's id ('n0'…) to what it
 * stands for, { kind, title, tip, key?, sourceId?, sessionId?, detail?, row? }, `kind` being 'me', 'conv', 'sub',
 * 'work', 'timer', 'row', 'you', 'unknown', 'outside', 'ended' or 'more'; `detail` is the agent map key of the item whose
 * details a click shows. Nothing here reads the page: the tests load it directly.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ChatMapGraph = api;
}(typeof self !== 'undefined' ? self : this, () => {
  /* media/graph-cards.js CARD_W and CARD_H. */
  const CARD_W = 200;
  const CARD_H = 44;
  const CHIP_H = 22;
  const PAD = 24;
  const GUTTER = 64;
  const CARD_GAP = 12;
  const CHIP_GAP = 8;
  /* A heading's line, and the room under it before its first card. */
  const HEAD_H = 20;
  const SECTION_GAP = 18;
  const MAX_PER_SECTION = 6;
  /* At most this many items of the work started here are drawn, the rest folded with what ended. */
  const MAX_WORK = 10;
  const MAX_ROWS = 12;

  const WORDS = Object.freeze({
    en: Object.freeze({
      supervisedBy: 'Supervised by', waitingOnThis: 'Waiting on this', messages: 'Messages', thisConversation: 'This conversation',
      underWay: 'Under way', startedHere: 'Started here', manages: 'Manages', waitsOn: 'Waits on',
      here: 'this window', window: 'another window', background: 'Agent Tower background', none: 'not open',
      activity: { working: 'working', needs: 'waiting', background: 'work in the background', idle: 'idle' },
      lead: 'lead', observer: 'observer', you: 'You', waitsYou: 'waits on you', doing: 'doing', unnamed: '?', unnamedTip: 'Waits on a conversation the plan does not name',
      done: 'done', dropped: 'dropped', missing: 'not in the plan', moreRunning: (n) => `${n} more running; the List shows them all`,
      ended: (n) => `${n} ended`, hideEnded: 'Hide ended', endedTip: 'Show what ended', hideTip: 'Fold what ended', more: (n) => `${n} more`,
      sub: 'sub-agent', bgTask: 'background task', detached: 'left running', worker: 'claude -p', bgSession: 'claude --bg', run: 'opencode run',
      exec: 'codex exec', scheduled: 'scheduled prompt', wakeup: 'wake-up', goal: 'goal', task: 'scheduled task', waits: 'waits', failed: 'failed',
      endedWord: 'ended', every: (m) => `every ${m}m`, build: 'CI or a build', someone: 'someone else', other: 'something else', messagesCount: (n) => `${n} messages`,
      legend: { manage: 'supervises', observe: 'observes', start: 'started here', relay: 'relayed or messaged', wait: 'waits on',
        mutual: 'wait on each other', you: 'waits on you', row: 'waits on a row', timer: 'timer', here: 'this window',
        window: 'another window', background: 'Agent Tower background', none: 'not open' },
    }),
    zh: Object.freeze({
      supervisedBy: '主管', waitingOnThis: '在等本对话', messages: '消息', thisConversation: '本对话', underWay: '在做、在等',
      startedHere: '本对话起的', manages: '监督', waitsOn: '在等',
      here: '本窗口', window: '别的窗口', background: 'Tower 后台', none: '未打开',
      activity: { working: '在做', needs: '在等', background: '后台在跑', idle: '空闲' },
      lead: '主管', observer: '旁观', you: '你', waitsYou: '等你', doing: '在做', unnamed: '?', unnamedTip: '在等别的对话，计划没写是哪个',
      done: '已完成', dropped: '已放弃', missing: '计划里没有', moreRunning: (n) => `另有 ${n} 个在跑，列表里都有`,
      ended: (n) => `已结束 ${n} 个`, hideEnded: '收起已结束', endedTip: '展开已结束的', hideTip: '收起已结束的', more: (n) => `其他 ${n} 个`,
      sub: '子 agent', bgTask: '后台任务', detached: '遗留进程', worker: 'claude -p', bgSession: 'claude --bg', run: 'opencode run',
      exec: 'codex exec', scheduled: '定时提示', wakeup: '唤醒', goal: '目标', task: '定时任务', waits: '在等', failed: '失败',
      endedWord: '已结束', every: (m) => `每 ${m} 分钟`, build: 'CI 或构建', someone: '别人', other: '别的事', messagesCount: (n) => `${n} 条消息`,
      legend: { manage: '主管', observe: '旁观', start: '本对话起的', relay: '转话或消息', wait: '在等', mutual: '互相等',
        you: '在等你', row: '在等另一行', timer: '定时', here: '本窗口', window: '别的窗口', background: 'Tower 后台', none: '未打开' },
    }),
  });
  const wordsOf = (lang) => (/^zh/i.test(String(lang || '')) ? WORDS.zh : WORDS.en);

  const list = (v) => (Array.isArray(v) ? v.filter((x) => x && typeof x === 'object') : []);
  const str = (v) => (typeof v === 'string' ? v : v == null ? '' : String(v));
  const ended = (e) => e.ended === true || (e.kind === 'subagent' && e.dot === 'stopped') || (e.kind === 'session' && ['done', 'failed', 'stopped', 'died'].includes(e.state));
  const placeOf = (w) => {
    const kind = w && typeof w === 'object' ? str(w.kind) : str(w);
    return ['here', 'window', 'background', 'none'].includes(kind) ? kind : 'none';
  };
  const whereWords = (w, W) => {
    const kind = placeOf(w);
    if (kind === 'window' && w && w.label) return str(w.label);
    return W[kind];
  };
  /* How long ago `ms` was, as the page writes it: now, 5m, 2h, 3d. */
  const age = (ms, now) => {
    if (!(ms > 0) || !(now > 0)) return '';
    const m = Math.floor(Math.max(0, now - ms) / 60000);
    return m < 1 ? 'now' : m < 60 ? `${m}m` : m < 1440 ? `${Math.floor(m / 60)}h` : `${Math.floor(m / 1440)}d`;
  };
  const DOTS = { working: 'working', waiting: 'needs', background: 'background', stopped: 'idle', idle: 'idle' };

  /*
   * The lines between two columns run in the gap between them as a schematic does: level out of one box, down or up in
   * a lane of their own, and level into the other box, with rounded corners. Rows that share a bus take one lane
   * together; their stubs run level into it, and one line runs from it into what they wait on. Every line or bus that
   * turns has a lane of its own, LANE_STEP or more from the next (the layout widens a gap that needs it); a line between
   * boxes at the same height is straight. The lanes of a gap are put in the order that makes the fewest crossings, a
   * crossing being a level part of one line running over the lane of another, and two lines running along one another
   * (a level part of one into the gap's far side at the height of one of another out of its near side, the stretch
   * between their lanes drawn twice) costing more than any number of crossings: every order for up to MAX_EXACT lines,
   * the best found by moving one line at a time beyond that; among orders as good as each other, the one that keeps each
   * line's lane nearest the side its upper end is on, a bus first, then the longest. Each line gets { d, mid, lane },
   * its path, the point where a count goes and the x of its lane. A count goes where nothing else is drawn within
   * COUNT_ROOMY of it (no other line, count, box, or rect of `avoid`): the place its line's kind gives it if that is
   * free, else the first free place along the line, from the middle of its level part into its target outwards, then of
   * its lane, then of its level part out of its source; with no such place, the one farthest from the rest.
   */
  const LANE_MARGIN = 12;
  const LANE_STEP = 8;
  const MAX_EXACT = 14;
  /* Two level parts closer than this run along one another. */
  const NEAR = 3;
  const SHARED = 1000;
  /* A count's pill: 14 px high, 6 px a figure and 8 px of ends wide (media/agent-map-view.js), and the room it keeps. */
  const COUNT_H = 14;
  const countW = (label) => String(label).length * 6 + 8;
  const COUNT_CLEAR = 3;
  /* The room a count is given where its line has it: on a page drawn smaller, as the narrow one, COUNT_CLEAR alone
     comes out under 3 px. */
  const COUNT_ROOMY = 6;
  /* The distance between the ends of two lines on one side of a box, and between one with a count and the next: its
     pill's half height and the room it keeps, so that the count can sit on its level part. */
  const END_STEP = 8;
  const COUNT_END_STEP = COUNT_H / 2 + COUNT_ROOMY + 1;
  /* The least distance between two ends where room is kept beside a count: past NEAR, so that they do not read as one. */
  const MIN_END_STEP = NEAR + 1;
  /* How much wider a gap is laid out again where a count finds no free place. */
  const COUNT_ROOM = 16;
  /* The level parts of line `e` ({ side: -1 | 1, y }, -1 the gap's left side) and the span of its lane. */
  function partsOf(e) {
    const parts = [...(e.ys || [e.y0]).map((y) => ({ side: e.sideA, y })), { side: e.sideB, y: e.y3 }];
    const ys = parts.map((p) => p.y);
    return { parts, lo: Math.min(...ys), hi: Math.max(...ys) };
  }
  /* How many times lines `a` and `b` cross with `a`'s lane left of `b`'s. */
  function crossLeft(a, b) {
    const inside = (y, q) => y > q.lo + 0.5 && y < q.hi - 0.5;
    let n = 0;
    for (const p of a.geo.parts) if (p.side === 1 && inside(p.y, b.geo)) n++;
    for (const p of b.geo.parts) if (p.side === -1 && inside(p.y, a.geo)) n++;
    return n;
  }
  /* How many level parts of lines `a` and `b`, `a`'s lane left of `b`'s, run along one another: one of `a` into the gap's
     right side and one of `b` out of its left side at about the same height share the stretch between the two lanes. */
  function alongLeft(a, b) {
    let n = 0;
    for (const p of a.geo.parts) if (p.side === 1) for (const q of b.geo.parts) if (q.side === -1 && Math.abs(p.y - q.y) < NEAR) n++;
    return n;
  }
  /* The lanes of one gap in their order, fewest crossings first: an order is a list of the group's indexes. */
  function bestOrder(group, start) {
    const n = group.length;
    const c = group.map((a) => group.map((b) => (a === b ? 0 : crossLeft(a, b) + SHARED * alongLeft(a, b))));
    const costOf = (order) => { let t = 0; for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) t += c[order[i]][order[j]]; return t; };
    let best = start.slice(), bestCost = costOf(best);
    if (!bestCost) return best;
    if (n <= MAX_EXACT) {
      /* Over the sets of lines put leftmost: the least crossings among them, and how. */
      const size = 1 << n;
      const cost = new Float64Array(size).fill(Infinity);
      const prev = new Int32Array(size).fill(-1);
      cost[0] = 0;
      for (let mask = 0; mask < size; mask++) {
        if (cost[mask] === Infinity) continue;
        for (const j of start) {
          if (mask & (1 << j)) continue;
          let add = 0;
          for (let i = 0; i < n; i++) if (mask & (1 << i)) add += c[i][j];
          const next = mask | (1 << j);
          if (cost[mask] + add < cost[next]) { cost[next] = cost[mask] + add; prev[next] = j; }
        }
      }
      if (cost[size - 1] < bestCost) {
        const order = [];
        for (let mask = size - 1; mask; mask &= ~(1 << prev[mask])) order.unshift(prev[mask]);
        best = order;
      }
      return best;
    }
    for (let improved = true; improved;) {
      improved = false;
      for (let i = 0; i < n; i++) {
        for (let j = 0; j < n; j++) {
          if (i === j) continue;
          const order = best.slice();
          const [x] = order.splice(i, 1);
          order.splice(j, 0, x);
          const k = costOf(order);
          if (k < bestCost) { best = order; bestCost = k; improved = true; }
        }
      }
    }
    return best;
  }
  /* The distance between two rects { x1, x2, y1, y2 }, 0 where they meet. */
  const apart = (a, b) => Math.hypot(Math.max(0, a.x1 - b.x2, b.x1 - a.x2), Math.max(0, a.y1 - b.y2, b.y1 - a.y2));
  const seg = (xa, ya, xb, yb) => ({ x1: Math.min(xa, xb), x2: Math.max(xa, xb), y1: Math.min(ya, yb), y2: Math.max(ya, yb) });
  /* Points along a level (`y`) or upright (`x`) part from `a` to `b`, its middle first and then outwards, 2 px apart,
     where a pill `half` long that way lies within it, `inset` short of its ends. */
  function along(a, b, at, level, half, inset) {
    const lo = Math.min(a, b) + half + inset, hi = Math.max(a, b) - half - inset;
    if (hi < lo) return [];
    const mid = (lo + hi) / 2, out = [];
    for (let d = 0; d <= (hi - lo) / 2 + 0.01; d += 2) for (const v of d ? [mid - d, mid + d] : [mid]) out.push(level ? { x: v, y: at } : { x: at, y: v });
    return out;
  }
  /* Puts each line's count where nothing else is within COUNT_CLEAR of its pill (see above). */
  function placeCounts(lines, boxes, avoid) {
    const rects = [...Object.values(boxes).map((b) => seg(b.x - b.w / 2, b.y - b.h / 2, b.x + b.w / 2, b.y + b.h / 2)), ...avoid];
    const pills = [];
    const pill = (p, w) => seg(p.x - w / 2, p.y - COUNT_H / 2, p.x + w / 2, p.y + COUNT_H / 2);
    for (const e of lines) {
      if (!e.label || !e.spots) continue;
      const w = countW(e.label);
      const others = [...lines.filter((o) => o !== e).flatMap((o) => o.pieces || []), ...rects, ...pills];
      const room = (p) => Math.min(Infinity, ...others.map((r) => apart(pill(p, w), r)));
      /* The first place with COUNT_ROOMY around it, else the one with the most room. */
      let roomy = null, best = null, bestRoom = -1;
      for (const p of [e.mid, ...e.spots(w)]) {
        const r = room(p);
        if (r >= COUNT_ROOMY) { roomy = p; break; }
        if (r > bestRoom + 0.01) { best = p; bestRoom = r; }
      }
      const at = roomy || best;
      e.mid = { x: Math.round(at.x * 10) / 10, y: Math.round(at.y * 10) / 10 };
      e.room = room(at);
      pills.push(pill(e.mid, w));
    }
  }
  function routeAll(lines, boxes, busy = new Set(), avoid = []) {
    const f = (v) => (Math.round(v * 10) / 10).toString();
    /* The columns, by the left edge their boxes share, each as wide as its widest box. */
    const colRight = new Map();
    for (const b of Object.values(boxes)) {
      const left = Math.round(b.x - b.w / 2);
      colRight.set(left, Math.max(colRight.get(left) || 0, b.x + b.w / 2));
    }
    const leftOf = (b) => Math.round(b.x - b.w / 2);
    const gaps = new Map();
    for (const e of lines) {
      const a = boxes[e.from], b = boxes[e.to];
      const dir = Math.sign(b.x - a.x) || 1;
      e.x0 = a.x + dir * (a.w / 2 + (e.both ? 3 : 1));
      e.y0 = a.y + (e.offA || 0);
      e.x3 = b.x - dir * (b.w / 2 + 3);
      e.y3 = b.y + (e.offB || 0);
      e.sideA = -dir;
      e.sideB = dir;
      if (e.bus) e.ys = e.bus.map((rid) => boxes[rid].y);
      e.geo = partsOf(e);
      if (!e.bus && Math.abs(e.y3 - e.y0) < 4) continue;
      /* The gap between the column of the box on the left and that of the box on the right. */
      const [l, r] = a.x < b.x ? [a, b] : [b, a];
      const g = `${colRight.get(leftOf(l))}|${leftOf(r)}`;
      if (!gaps.has(g)) gaps.set(g, Object.assign([], { lo: colRight.get(leftOf(l)) + 1 + LANE_MARGIN, hi: leftOf(r) - 3 - LANE_MARGIN }));
      gaps.get(g).push(e);
    }
    for (const group of gaps.values()) {
      const { lo, hi } = group;
      /* The order to start from, left to right: the lines whose upper end is on the left, a bus first and then the
         longest nearest that side, then those whose upper end is on the right, the same from that side. */
      const span = (e) => e.geo.hi - e.geo.lo;
      const upperLeft = (e) => (e.geo.parts.reduce((t, p) => (p.y < t.y ? p : t)).side === -1);
      const rank = (p, q) => (q.bus ? 1 : 0) - (p.bus ? 1 : 0) || span(q) - span(p);
      const idx = group.map((e, i) => i);
      const left = idx.filter((i) => upperLeft(group[i])).sort((i, j) => rank(group[i], group[j]));
      const right = idx.filter((i) => !upperLeft(group[i])).sort((i, j) => rank(group[i], group[j])).reverse();
      const order = bestOrder(group, [...left, ...right]);
      const n = group.length;
      const step = n > 1 ? Math.max(LANE_STEP, (hi - lo) / (n - 1)) : 0;
      const first = n > 1 ? (lo + hi) / 2 - (step * (n - 1)) / 2 : (lo + hi) / 2;
      order.forEach((gi, k) => { group[gi].lane = first + k * step; });
    }
    for (const e of lines) {
      const { x0, y0, x3, y3 } = e;
      if (e.bus) {
        const L = e.lane === undefined ? (x0 + x3) / 2 : e.lane;
        const ys = e.ys;
        const yMin = Math.min(...ys, y3), yMax = Math.max(...ys, y3);
        const s2 = Math.sign(x3 - L) || 1;
        const r = Math.max(0, Math.min(6, Math.abs(x3 - L), (yMax - yMin) / 2));
        const stubs = ys.map((y) => `M${f(x0)},${f(y)} H${f(L)}`).join(' ');
        let trunk;
        if (y3 >= yMax - 0.01) trunk = `M${f(L)},${f(yMin)} V${f(y3 - r)} Q${f(L)},${f(y3)} ${f(L + s2 * r)},${f(y3)} H${f(x3)}`;
        else if (y3 <= yMin + 0.01) trunk = `M${f(L)},${f(yMax)} V${f(y3 + r)} Q${f(L)},${f(y3)} ${f(L + s2 * r)},${f(y3)} H${f(x3)}`;
        else trunk = `M${f(L)},${f(yMin)} V${f(yMax)} M${f(L)},${f(y3)} H${f(x3)}`;
        e.d = `${stubs} ${trunk}`;
        e.joins = ys.map((y) => ({ x: L, y }));
        e.pieces = [...ys.map((y) => seg(x0, y, L, y)), seg(L, yMin, L, yMax), seg(L, y3, x3, y3)];
        e.spots = (w) => [...along(L + s2 * r, x3, y3, true, w / 2, 8), ...along(yMin, yMax, L, false, COUNT_H / 2, 0)];
        /* The count sits on the line into what they wait on, where there is room for it, else on the trunk a little
           before it turns there, clear of the stubs. */
        const back = Math.min(18, (yMax - yMin) / 2);
        e.mid = Math.abs(x3 - L) - r >= 24 ? { x: (L + s2 * r + x3) / 2, y: y3 }
          : y3 >= yMax - 0.01 ? { x: L, y: y3 - back } : y3 <= yMin + 0.01 ? { x: L, y: y3 + back } : { x: (L + x3) / 2, y: y3 };
      } else if (e.lane === undefined) {
        e.d = `M${f(x0)},${f(y0)} L${f(x3)},${f(y3)}`;
        e.mid = { x: (x0 + x3) / 2, y: (y0 + y3) / 2 };
        e.pieces = [seg(x0, y0, x3, y3)];
        e.spots = (w) => along(x0, x3, (y0 + y3) / 2, true, w / 2, 8);
      } else {
        const L = e.lane, dy = Math.sign(y3 - y0);
        const r = Math.max(0, Math.min(6, Math.abs(y3 - y0) / 2, Math.abs(L - x0), Math.abs(x3 - L)));
        const s1 = Math.sign(L - x0) || 1, s2 = Math.sign(x3 - L) || 1;
        e.d = `M${f(x0)},${f(y0)} H${f(L - s1 * r)} Q${f(L)},${f(y0)} ${f(L)},${f(y0 + dy * r)} V${f(y3 - dy * r)} Q${f(L)},${f(y3)} ${f(L + s2 * r)},${f(y3)} H${f(x3)}`;
        /* A count goes on the level part into the target where there is room for it, away from the other lanes; into a
           box many lines come into (`busy`, this conversation's), halfway down its lane. */
        e.mid = !busy.has(e.to) && Math.abs(x3 - L) - r >= 24 ? { x: (L + s2 * r + x3) / 2, y: y3 } : { x: L, y: (y0 + y3) / 2 };
        e.pieces = [seg(x0, y0, L, y0), seg(L, y0, L, y3), seg(L, y3, x3, y3)];
        e.spots = (w) => [...along(L + s2 * r, x3, y3, true, w / 2, 8), ...along(y0, y3, L, false, COUNT_H / 2, 0), ...along(x0, L - s1 * r, y0, true, w / 2, 2)];
      }
      if (e.lane !== undefined) e.lane = Math.round(e.lane * 10) / 10;
    }
    placeCounts(lines, boxes, avoid);
    for (const e of lines) for (const k of ['x0', 'y0', 'x3', 'y3', 'ys', 'sideA', 'sideB', 'geo', 'pieces', 'spots']) delete e[k];
    return lines;
  }

  /* How wide the gap between two columns has to be for `n` lanes LANE_STEP apart, past its margins. */
  const gapFor = (n) => Math.max(GUTTER, Math.ceil(2 * LANE_MARGIN + 4 + Math.max(0, n - 1) * LANE_STEP));

  function build({ map = null, links = null, me = {}, showAll = false, lang = 'en', now = 0, narrow = false, maxWidth = Infinity } = {}) {
    const W = wordsOf(lang);
    const m = map && typeof map === 'object' ? map : {};
    const l = links && typeof links === 'object' ? links : null;
    const nodes = {};
    let seq = 0;
    const id = () => `n${seq++}`;
    /* Each column: its sections, each { key, text, items }, an item { id, type: 'card' | 'chip', spec }. */
    const cols = { left: [], mid: [], right: [] };
    const sectionOf = (col, key, text) => {
      let s = cols[col].find((x) => x.key === key);
      if (!s) { s = { key, text, items: [] }; cols[col].push(s); }
      return s;
    };
    const edges = [];
    const curves = [];
    const kinds = new Set();
    const places = new Set();
    const edge = (from, to, kind, extra = {}) => { if (from && to) { edges.push({ from, to, kind, ...extra }); kinds.add(extra.legend || kind); } };

    /* This conversation. */
    const rows = l ? list(l.rows).filter((r) => r.state === 'doing' || r.state === 'waiting') : [];
    const asksN = rows.filter((r) => r.state === 'waiting' && r.waitingOn === 'user').length;
    const unnamedN = rows.filter((r) => r.state === 'waiting' && r.waitingOn === 'session' && !(r.awaits && r.awaits.kind === 'session')).length;
    const meId = id();
    const meDot = DOTS[str(me.dot)] || (str(me.dot) ? 'idle' : '');
    nodes[meId] = { kind: 'me', title: str(me.title), tip: str(me.title), detail: 'me' };
    const meBadges = [...(asksN ? [{ kind: 'you', text: `${W.waitsYou} ${asksN}` }] : []), ...(unnamedN ? [{ kind: 'unknown', text: `?: ${unnamedN}` }] : [])];
    sectionOf('mid', 'me', W.thisConversation).items.push({ id: meId, type: 'card', spec: {
      title: str(me.title) || (l && l.title) || W.thisConversation, meta: [W.activity[meDot] || '', rows.filter((r) => r.state === 'doing').length ? `${W.doing} ${rows.filter((r) => r.state === 'doing').length}` : ''].filter(Boolean).join(' · '),
      engine: str(me.engine) || (l && str(l.key).split(':')[0]) || '', dot: meDot, badges: meBadges, place: 'here', cls: 'gc-me' } });

    /* Other conversations: one card each, in the first section that has it. */
    const placed = new Map();
    const counts = new Map();
    const convCard = (col, key, text, c, metaWords = '') => {
      const k = str(c.key) || `${str(c.sourceId)}:${str(c.sessionId)}`;
      if (placed.has(k)) return placed.get(k);
      const s = sectionOf(col, key, text);
      const n = counts.get(key) || 0;
      counts.set(key, n + 1);
      if (n >= MAX_PER_SECTION) { s.more = (s.more || 0) + 1; return ''; }
      const nid = id();
      const place = placeOf(c.where);
      places.add(place);
      nodes[nid] = { kind: 'conv', key: k, sourceId: str(c.sourceId), sessionId: str(c.sessionId), title: str(c.title),
        tip: [str(c.title), whereWords(c.where, W)].filter(Boolean).join('\n') };
      const badges = [];
      if (Number(c.waitsUser) > 0) badges.push({ kind: 'you', text: `${W.waitsYou} ${Number(c.waitsUser)}` });
      else if (Number(c.doing) > 0) badges.push({ kind: 'count', text: `${W.doing} ${Number(c.doing)}` });
      s.items.push({ id: nid, type: 'card', spec: { title: str(c.title) || '(untitled)', meta: [metaWords, whereWords(c.where, W)].filter(Boolean).join(' · '),
        engine: str(c.sourceId), dot: '', badges, place, steward: !!c.steward } });
      placed.set(k, nid);
      return nid;
    };
    const rowWaitsOn = (r) => (r.state === 'waiting' && r.awaits && r.awaits.kind === 'session' ? str(r.awaits.key) : '');
    const mutual = new Set(rows.filter((r) => r.awaits && r.awaits.kind === 'session' && r.awaits.mutual).map(rowWaitsOn));
    if (l) {
      const waited = new Set(list(l.waitedBy).map((w) => str(w.key)));
      for (const r of rows) { const k = rowWaitsOn(r); if (k && waited.has(k)) mutual.add(k); }
      for (const s of list(l.supervisors)) {
        const nid = convCard('left', 'supervisedBy', W.supervisedBy, { ...s, steward: true }, s.lead ? W.lead : W.observer);
        edge(nid, meId, s.lead ? 'manage' : 'observe');
      }
      for (const c of list(l.manages)) {
        const nid = convCard('right', 'manages', W.manages, c);
        edge(meId, nid, c.lead === false ? 'observe' : 'manage');
      }
    }

    /* Its rows under way, under its card. */
    const rowIds = new Map();
    if (rows.length) {
      const s = sectionOf('mid', 'rows', W.underWay);
      for (const r of rows.slice(0, MAX_ROWS)) {
        const nid = id();
        const asks = r.state === 'waiting' && r.waitingOn === 'user';
        nodes[nid] = { kind: 'row', row: str(r.number), title: str(r.title),
          tip: [`${str(r.number)}. ${str(r.title)}`, r.state === 'doing' ? W.doing : W.waits, asks && r.question ? str(r.question) : ''].filter(Boolean).join('\n') };
        s.items.push({ id: nid, type: 'chip', spec: { kind: 'row', text: `${str(r.number)}. ${str(r.title)}`, w: CARD_W, cls: r.state === 'doing' ? 'am-doing' : asks ? 'am-asks' : 'am-waits' } });
        rowIds.set(str(r.number), nid);
      }
      if (rows.length > MAX_ROWS) s.more = rows.length - MAX_ROWS;
    }

    /* What its waiting rows wait on. */
    let youId = '', unknownId = '';
    const outside = new Map();
    for (const r of rows.slice(0, MAX_ROWS)) {
      if (r.state !== 'waiting') continue;
      const from = rowIds.get(str(r.number));
      const a = r.awaits && typeof r.awaits === 'object' ? r.awaits : null;
      if (r.waitingOn === 'user') {
        if (!youId) {
          youId = id();
          nodes[youId] = { kind: 'you', title: W.you, tip: '' };
          sectionOf('right', 'waitsOn', W.waitsOn).items.push({ id: youId, type: 'chip', spec: { kind: 'you', text: W.you, w: 72 } });
        }
        if (r.question) nodes[youId].tip = [nodes[youId].tip, `${str(r.number)}. ${str(r.question)}`].filter(Boolean).join('\n');
        edge(from, youId, 'you');
      } else if (a && a.kind === 'session') {
        const k = str(a.key);
        const nid = convCard('right', 'waitsOn', W.waitsOn, a);
        edge(from, nid || '', mutual.has(k) ? 'mutual' : 'wait', { toKey: k });
      } else if (a && a.kind === 'row') {
        const to = rowIds.get(str(a.row));
        /* A row that names itself waits on nothing that can be drawn. */
        if (str(a.row) === str(r.number)) continue;
        if (to) { curves.push({ from, to }); kinds.add('row'); }
        else {
          if (!outside.has(`row:${a.row}`)) {
            const nid = id();
            /* A row of this plan that is not under way: closed (`state` done or dropped), or not in the plan (null). */
            const said = a.state === 'done' || a.state === 'dropped' ? W[a.state] : a.state === null ? W.missing : '';
            const text = `${str(a.row)}. ${str(a.title)}${said ? ` · ${said}` : ''}`;
            nodes[nid] = { kind: 'row', row: str(a.row), title: str(a.title), tip: text };
            sectionOf('right', 'waitsOn', W.waitsOn).items.push({ id: nid, type: 'chip', spec: { kind: 'other', text, w: 160 } });
            outside.set(`row:${a.row}`, nid);
          }
          edge(from, outside.get(`row:${a.row}`), 'row');
        }
      } else if (r.waitingOn === 'session') {
        if (!unknownId) {
          unknownId = id();
          nodes[unknownId] = { kind: 'unknown', title: '?', tip: W.unnamedTip };
          sectionOf('right', 'waitsOn', W.waitsOn).items.push({ id: unknownId, type: 'chip', spec: { kind: 'unknown', text: W.unnamed, w: 48, tip: W.unnamedTip } });
        }
        edge(from, unknownId, 'wait');
      } else {
        const what = W[r.waitingOn] || W.other;
        /* Its hover lists the rows that wait on it, each with its note, which says who or what it waits for. */
        const line = `${str(r.number)}. ${str(r.title)}${str(r.note) ? ` · ${str(r.note)}` : ''}`;
        if (!outside.has(what)) {
          const nid = id();
          nodes[nid] = { kind: 'outside', title: what, tip: line };
          sectionOf('right', 'waitsOn', W.waitsOn).items.push({ id: nid, type: 'chip', spec: { kind: 'other', text: what, w: 120 } });
          outside.set(what, nid);
        } else nodes[outside.get(what)].tip += `\n${line}`;
        edge(from, outside.get(what), 'wait');
      }
    }

    if (l) {
      for (const w of list(l.waitedBy)) {
        const k = str(w.key);
        const n = list(w.rows).length;
        const tip = list(w.rows).map((x) => `${str(x.number)}. ${str(x.title)}`).join('\n');
        /* One that this conversation waits on too has its line from the row already: that line gets a head at both
           ends and their count. */
        if (mutual.has(k)) {
          /* Their count once, on the first of those lines. */
          let counted = false;
          for (const e of edges) {
            if (e.kind !== 'mutual' || e.toKey !== k) continue;
            Object.assign(e, { both: true, label: !counted && n > 1 ? String(n) : '', tip });
            counted = true;
          }
          if (placed.has(k)) continue;
        }
        const nid = convCard('left', 'waitingOnThis', W.waitingOnThis, w);
        edge(nid, meId, mutual.has(k) ? 'mutual' : 'wait', { label: n > 1 ? String(n) : '', tip });
      }
      for (const r of list(l.relays)) {
        const nid = convCard('left', 'messages', W.messages, r);
        const label = Number(r.count) > 1 ? String(Number(r.count)) : '';
        if (r.direction === 'out') edge(meId, nid, 'relay', { label });
        else edge(nid, meId, 'relay', { label });
      }
      for (const t of list(l.talks)) {
        const nid = convCard('left', 'messages', W.messages, t);
        edge(nid, meId, 'relay', { label: Number(t.count) > 1 ? String(Number(t.count)) : '', tip: W.messagesCount(Number(t.count) || 1) });
      }
    }

    /* Rows that wait on the same thing share one line, as a bus: a short stub out of each row into one lane, and one
       line from the lane into what they wait on, with their count on it. Two rows on the user are enough for it, three
       on anything else. */
    const rowSet = new Set(rowIds.values());
    const byTarget = new Map();
    for (const e of edges) {
      if (!rowSet.has(e.from)) continue;
      const k = `${e.to}|${e.kind}`;
      if (!byTarget.has(k)) byTarget.set(k, []);
      byTarget.get(k).push(e);
    }
    for (const group of byTarget.values()) {
      if (group.length < (group[0].kind === 'you' ? 2 : 3)) continue;
      const rowsOf = group.map((e) => e.from);
      const tip = rowsOf.map((rid) => `${nodes[rid].row}. ${nodes[rid].title}`).join('\n');
      for (const e of group) edges.splice(edges.indexOf(e), 1);
      edges.push({ from: rowsOf[0], to: group[0].to, kind: group[0].kind, bus: rowsOf, label: String(group.length), tip, toKey: group[0].toKey });
    }

    /* The work it started, and its timers. */
    const done = [];
    /* Running work past MAX_WORK: counted on a chip of its own, not with what ended. */
    let overflow = 0;
    const started = sectionOf('right', 'started', W.startedHere);
    let shown = 0;
    const workCard = (spec, info, toMe = false) => {
      const nid = id();
      nodes[nid] = info;
      started.items.push({ id: nid, type: 'card', spec: { place: 'thing', ...spec } });
      if (toMe) edge(nid, meId, 'row', { legend: 'timer', cls: 'am-timer' }); else edge(meId, nid, 'start');
      return nid;
    };
    const subs = list(m.subagents);
    const groups = new Map();
    for (const s of subs) {
      if (ended(s)) { done.push(s); continue; }
      const k = str(s.title) || W.sub;
      if (!groups.has(k)) groups.set(k, []);
      groups.get(k).push(s);
    }
    for (const [title, same] of groups) {
      if (shown++ >= MAX_WORK) { overflow += same.length; continue; }
      const first = same[0];
      const waits = same.some((s) => s.dot === 'waiting' || s.waiting === true);
      const dot = waits ? 'needs' : DOTS[str(first.dot)] || 'working';
      workCard({ title, meta: [W.sub, age(first.startMs, now)].filter(Boolean).join(' · '), engine: { mark: 'S', tone: 'sub' }, dot,
        badges: same.length > 1 ? [{ kind: 'count', text: `×${same.length}` }] : [] },
      { kind: 'sub', title, tip: same.map((s) => s.title || W.sub).join('\n'), detail: str(first.key), keys: same.map((s) => str(s.key)),
        sourceId: str(first.source), sessionId: first.source ? str(first.id) : '' });
    }
    const WORK = [['background', 'B', W.bgTask], ['detached', 'D', W.detached], ['runs', 'R', W.run], ['codexExec', 'E', W.exec],
      ['workers', 'P', W.worker], ['claudeWorkers', 'P', W.worker], ['claudeBg', 'G', W.bgSession], ['sessions', 'G', W.bgSession]];
    for (const [field, mark, kindWords] of WORK) {
      for (const e of list(m[field])) {
        if (ended(e)) { done.push(e); continue; }
        if (shown++ >= MAX_WORK) { overflow++; continue; }
        const title = str(e.title || e.task || e.command || e.name || e.sessionId) || kindWords;
        workCard({ title, meta: [kindWords, e.state && field === 'sessions' ? str(e.state) : age(e.startMs, now)].filter(Boolean).join(' · '), engine: { mark, tone: 'work' },
          dot: e.state === 'blocked' ? 'needs' : 'working' },
        { kind: 'work', title, tip: str(e.commandLine || e.command || e.title || e.task || ''), detail: str(e.key), field });
      }
    }
    const timers = [
      ...list(m.scheduled).map((e) => ({ e, title: str(e.prompt) || W.scheduled, meta: W.scheduled })),
      ...list(m.wakeups).map((e) => ({ e, title: str(e.prompt) || W.wakeup, meta: [W.wakeup, Number(e.everyMinutes) > 0 ? W.every(Number(e.everyMinutes)) : ''].filter(Boolean).join(' · ') })),
      ...list(m.schedules).map((e) => ({ e, title: str(e.name) || W.task, meta: [W.task, e.status && e.status.text ? str(e.status.text) : ''].filter(Boolean).join(' · ') })),
      ...(m.goal && typeof m.goal === 'object' ? [{ e: m.goal, title: str(m.goal.objective) || W.goal, meta: [W.goal, str(m.goal.status)].filter(Boolean).join(' · ') }] : []),
    ];
    for (const t of timers.slice(0, MAX_WORK)) {
      workCard({ title: t.title.replace(/\s+/g, ' '), meta: t.meta, engine: { mark: 'T', tone: 'timer' }, dot: '' },
        { kind: 'timer', title: t.title, tip: str(t.e.prompt || t.e.objective || t.e.name || ''), detail: str(t.e.key) }, true);
    }
    if (overflow) {
      const nid = id();
      nodes[nid] = { kind: 'more', title: '', tip: W.moreRunning(overflow) };
      started.items.push({ id: nid, type: 'chip', spec: { kind: 'more', text: W.more(overflow), w: 100, tip: W.moreRunning(overflow) } });
    }
    if (done.length) {
      if (showAll) {
        for (const e of done.slice(0, MAX_WORK * 2)) {
          const title = str(e.title || e.task || e.command) || W.endedWord;
          const failed = e.status === 'failed' || e.state === 'failed';
          workCard({ title, meta: [e.kind === 'subagent' ? W.sub : W.bgTask, failed ? W.failed : W.endedWord].join(' · '),
            engine: { mark: e.kind === 'subagent' ? 'S' : 'B', tone: e.kind === 'subagent' ? 'sub' : 'work' }, dot: 'idle', cls: 'am-ended' },
          { kind: e.kind === 'subagent' ? 'sub' : 'work', title, tip: str(e.summary || e.result || e.title || ''), detail: str(e.key),
            sourceId: str(e.source), sessionId: e.source ? str(e.id) : '' });
        }
      }
      const nid = id();
      nodes[nid] = { kind: 'ended', title: '', tip: showAll ? W.hideTip : W.endedTip };
      started.items.push({ id: nid, type: 'chip', spec: { kind: 'more', text: showAll ? W.hideEnded : W.ended(done.length), w: 120, tip: nodes[nid].tip } });
    }

    /* The chips that stand for the conversations past a section's limit. */
    for (const col of Object.values(cols)) {
      for (const s of col) {
        if (!(s.more > 0)) continue;
        const nid = id();
        nodes[nid] = { kind: 'more', title: '', tip: W.more(s.more) };
        s.items.push({ id: nid, type: 'chip', spec: { kind: 'more', text: W.more(s.more), w: 100 } });
      }
    }

    /* Positions: the columns that have something, left to right; in each, its sections top to bottom. */
    /* Narrow: this conversation's column first and one column beside it with every other section, for a page too
       narrow for three. */
    if (narrow) { cols.right = [...cols.left, ...cols.right]; cols.left = []; }
    const order = { left: ['supervisedBy', 'waitingOnThis', 'messages'], mid: ['me', 'rows'],
      right: [...(narrow ? ['supervisedBy', 'waitingOnThis', 'messages'] : []), 'started', 'manages', 'waitsOn'] };
    const used = ['left', 'mid', 'right'].filter((c) => cols[c].some((s) => s.items.length));
    /* Each gap as wide as its lanes need: one for each line between its two columns. */
    const colOf = new Map();
    for (const c of used) for (const sec of cols[c]) for (const it of sec.items) colOf.set(it.id, used.indexOf(c));
    const crossing = used.slice(1).map(() => 0);
    for (const e of edges) {
      const a = colOf.get(e.from), b = colOf.get(e.to);
      if (a === undefined || b === undefined || Math.abs(a - b) !== 1) continue;
      crossing[Math.min(a, b)]++;
    }
    /* The picture laid out with gaps `gutters` wide: places, the ends of the lines on the sides of their boxes, routes. */
    const lay = (gutters) => {
      const headings = [], cards = [], chips = [];
      const boxes = {};
      let height = 0;
      const lefts = used.map((c, i) => PAD + i * CARD_W + gutters.slice(0, i).reduce((t, g) => t + g, 0));
      used.forEach((c, i) => {
        const left = lefts[i];
        let y = PAD;
        const sections = cols[c].filter((s) => s.items.length).sort((a, b) => order[c].indexOf(a.key) - order[c].indexOf(b.key));
        sections.forEach((s, si) => {
          if (si) y += SECTION_GAP;
          headings.push({ x: left, y: y + 11, text: s.text, col: c });
          y += HEAD_H;
          s.items.forEach((it, ii) => {
            if (it.type === 'card') {
              if (ii) y += CARD_GAP;
              const box = { x: left + CARD_W / 2, y: y + CARD_H / 2, w: CARD_W, h: CARD_H };
              cards.push({ id: it.id, ...it.spec, ...box });
              boxes[it.id] = box;
              y += CARD_H;
            } else {
              if (ii) y += it.spec.kind === 'row' && s.items[ii - 1].type === 'chip' ? CHIP_GAP : CARD_GAP;
              const w = Math.min(CARD_W, it.spec.w || CARD_W);
              const box = { x: left + w / 2, y: y + CHIP_H / 2, w, h: CHIP_H };
              chips.push({ id: it.id, ...it.spec, ...box });
              boxes[it.id] = box;
              y += CHIP_H;
            }
          });
        });
        height = Math.max(height, y);
      });
      const width = used.length ? PAD * 2 + used.length * CARD_W + gutters.reduce((t, g) => t + g, 0) : PAD * 2;

      /* Each line leaves its box from the side that faces the other box and comes into the other's facing side; the
         lines on one side of a box are spread along it in the order of their other ends, so that they fan out rather
         than meet in a point. */
      const placedEdges = edges.filter((e) => boxes[e.from] && boxes[e.to]).map((e) => ({ ...e }));
      const ends = new Map();
      for (const e of placedEdges) {
        const a = boxes[e.from], b = boxes[e.to];
        const dir = Math.sign(b.x - a.x) || 1;
        /* A bus leaves each of its rows from the middle of its end; only its end at what they wait on is spread. */
        for (const [box, other, side, at] of e.bus ? [[e.to, a, -dir, 'b']] : [[e.from, b, dir, 'a'], [e.to, a, -dir, 'b']]) {
          const k = `${box}|${side}`;
          if (!ends.has(k)) ends.set(k, []);
          ends.get(k).push({ e, other, at });
        }
      }
      for (const [k, group] of ends) {
        const box = boxes[k.split('|')[0]];
        /* Lines to the same box in one place, one with a count first: at the top of the side it has a neighbour on
           one side only. */
        group.sort((p, q) => p.other.y - q.other.y || (q.e.label ? 1 : 0) - (p.e.label ? 1 : 0));
        const room = Math.max(0, box.h - (box.h > CHIP_H ? 16 : 8));
        /* END_STEP between two ends, COUNT_END_STEP beside one whose line has a count. */
        const counted = group.slice(1).map((p, i) => !!(p.e.label || group[i].e.label));
        let steps = counted.map((c) => (c ? COUNT_END_STEP : END_STEP));
        if (steps.reduce((t, v) => t + v, 0) > room) {
          /* Where that does not fit, a card's side down to its rounded corners, the others closer, down to
             MIN_END_STEP, so that the room beside a count is kept as far as it can be; where even that does not fit,
             all of them as far apart as that lets. */
          const side = box.h > CHIP_H ? box.h - 12 : room;
          const nc = counted.filter(Boolean).length, no = counted.length - nc;
          const other = no ? Math.min(END_STEP, Math.max(MIN_END_STEP, (side - nc * COUNT_END_STEP) / no)) : 0;
          const wide = nc ? Math.min(COUNT_END_STEP, (side - no * other) / nc) : 0;
          steps = nc && wide >= other ? counted.map((c) => (c ? wide : other)) : steps.map(() => Math.min(END_STEP, room / steps.length));
        }
        let at = -steps.reduce((t, v) => t + v, 0) / 2;
        group.forEach((p, i) => { if (i) at += steps[i - 1]; p.e[p.at === 'a' ? 'offA' : 'offB'] = Math.round(at * 10) / 10; });
      }
      /* The small curves from a row to the row it waits on, at the chips' left: no count goes there. */
      const curveRects = curves.filter((c) => boxes[c.from] && boxes[c.to]).map((c) => {
        const a = boxes[c.from], b = boxes[c.to];
        return seg(a.x - a.w / 2 - 11, Math.min(a.y, b.y), a.x - a.w / 2, Math.max(a.y, b.y));
      });
      routeAll(placedEdges, boxes, new Set([meId]), curveRects);
      return { headings, cards, chips, boxes, height, width, edges: placedEdges };
    };
    /* A gap where a count finds no place with COUNT_ROOMY around it is laid out again wider, at most three times, only
       while that gives the least roomy count more room and the picture stays within `maxWidth` (the view's
       widthFor()): its lanes and level parts spread out. */
    let gutters = crossing.map(gapFor);
    let laid = lay(gutters);
    /* The room of the least roomy count of a layout, past which a wider gap gives nothing. */
    const least = (edges) => Math.min(COUNT_ROOMY, ...edges.filter((e) => e.label && e.room !== undefined).map((e) => e.room));
    for (let k = 0; k < 3; k++) {
      const wider = new Set();
      for (const e of laid.edges) {
        const a = colOf.get(e.from), b = colOf.get(e.to);
        if (e.label && e.room < COUNT_ROOMY && a !== undefined && b !== undefined && Math.abs(a - b) === 1) wider.add(Math.min(a, b));
      }
      if (!wider.size) break;
      const next = gutters.map((g, i) => (wider.has(i) ? g + COUNT_ROOM : g));
      const tried = lay(next);
      /* Wider only where that gives a count more room. */
      if (tried.width > maxWidth || least(tried.edges) <= least(laid.edges) + 0.01) break;
      gutters = next;
      laid = tried;
    }
    const { headings, cards, chips, boxes, height, width, edges: placedEdges } = laid;
    for (const e of placedEdges) delete e.room;
    const legend = [...['manage', 'observe', 'start', 'relay', 'wait', 'mutual', 'you', 'row', 'timer'].filter((k) => kinds.has(k)),
      ...['window', 'background', 'none'].filter((k) => places.has(k))].map((kind) => ({ kind, text: W.legend[kind] }));
    return { width, height: height + PAD, headings, cards, chips, edges: placedEdges, curves: curves.filter((c) => boxes[c.from] && boxes[c.to]),
      legend, nodes, boxes, meId };
  }

  return { build, routeAll, crossLeft, wordsOf, WORDS, CARD_W, CARD_H, CHIP_H, PAD, GUTTER, CARD_GAP, MAX_PER_SECTION, LANE_STEP, COUNT_H, COUNT_CLEAR, countW };
}));
