// BSD 3-Clause License
// Copyright (c) 2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Traditional Chinese beside every table of Simplified Chinese interface words. Each src/l10n/<name>.zh-cn.js has a
 * <name>.zh-tw.js, and package.nls.zh-cn.json a package.nls.zh-tw.json that the package ships, with the same keys; each
 * shipped source file has as many Traditional tables ('zh-tw' keys) as Simplified ones ('zh-cn' or zh keys); the tables
 * the modules give have the same keys in both; wherever the Simplified words are Chinese the Traditional ones are too, and
 * no Traditional word holds a character only Simplified Chinese writes. Then what each module picks for VS Code's
 * display language: Traditional Chinese for zh-tw, zh-hk, zh-mo and zh-hant, Simplified for Simplified, English for the
 * rest.
 */
const fs = require('fs');
const path = require('path');

/* Characters written only in Simplified Chinese: a Traditional word with one of them was not converted. */
const SIMPLIFIED = new Set([...'个们时间没运开关发设置项务计划择删复击显览进过还后机网链线条为样说问题认让请记录档资处态状动员区钟标图签组数据应该实现闲将并报导则类试'
  + '验证错误读写门专业术东乐习书买乱亲亿仅从价众优会传伤体侧储儿两兴养册军农决况净减凭刚创别剧办劳势医华协单卖卫却厂历压县参双变叙叠号吗听启响园围圆块坏'
  + '坚场声备够头夹夺奋奖学宁宝审对寻尔层属岁币师带帮广庆库废异弃张弹强归当彻径忆忧怀总恶惊惯愿戏战执扩扫扰护担拟拥挂挡挤挥损换据摆敌无旧晓暂杀杂权来杨'
  + '极构枪柜栏树桥梦检楼欢毕气汇汉污沟泽洁浅测济浏浓涂涨渐温湾湿满滞滤灭灯灵灾炉点烟烦烧热爱犹独献环电画疗盖盘矿码础确种积称稳笔简纠红纤约级纪纯纳纵'
  + '纸纹练细织终绍经结绕给络绝统继绩续维综绿缓编缘缩罗罚胜脑脚脸艺节苹荣药获蓝虑虚补见观规视觉触订讨训议讯讲许论访评识诉诊词译诗诚话询详语课谁调谈谢负'
  + '责财败货质购贯贴贵费赖赛赞赶跃践踪车轨转轮软轻载较辅辆辑输辞边达迁迈违连迟适选递逻遗邮释针钢钥钱铁银锁锅键镜长闪闭闯阅队阳阴阵阶际陆险随隐难静须预'
  + '领频颜额风飞饭饰馆驱驶驾骗鱼鲜鸟麦齐龙与丢严举义乡亏产仓仪伦伪侦党内冻刘励厅吓唤团圣壳妇孙宽宾寿尝岛岭帐帜帧庄弯惨愤扑抚抢拦拨挣捡携摄摊撑敛晋晒晕'
  + '栋渊滚潜烂焕爷牵狭猎琐盐监职联聪肠肤肿胁胆胶脉脏腾舰艰荐荡莲萝虏虽蚁蛮袭装觅誉贝贞贡贫贬贱贸贺贼赋赌赏赔赠赵趋轰辈辩迹逊邓邻郑钉钓钝钞钩钻铃铅铜铭'
  + '铺锋锐锡锦镇闷闸闹闻阀阁阐陈隶雾韧韩顶顺顽顾顿颁颂颇颈颗饥饮饱饲饼饿馈驳驻骂骄骑骤鲁鸡鸣鸭齿龄龟着']);
const CJK = /[\u3400-\u9fff\uf900-\ufaff]/;
const unescape = (s) => s.replace(/\\u([0-9a-fA-F]{4})/g, (_, h) => String.fromCharCode(parseInt(h, 16)));
/* A table's shape: its keys, each with what it is, nested tables and lists followed. */
const shape = (v) => (typeof v === 'function' ? 'function' : Array.isArray(v) ? v.map(shape)
  : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, shape(v[k])])) : typeof v);
/* Each word of a table by where it is: a string as it is, a function by its source with escapes read. */
const leaves = (v, at = '', out = {}) => {
  if (typeof v === 'string') out[at] = v;
  else if (typeof v === 'function') out[at] = unescape(String(v));
  else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) leaves(x, at ? `${at}.${k}` : k, out);
  return out;
};
const simplifiedIn = (text) => [...new Set([...String(text)].filter((c) => SIMPLIFIED.has(c)))].join('');

module.exports = async ({ eq, root }) => {
  const req = (p) => require(path.join(root, p));
  /* What is wrong with Traditional table `tw` beside Simplified table `zh`: keys that differ, words Chinese in Simplified
     and not in Traditional, and Traditional words with Simplified characters. [] when nothing is. */
  const faults = (zh, tw) => {
    if (!tw || typeof tw !== 'object') return ['no Traditional table'];
    const out = [];
    if (JSON.stringify(shape(zh)) !== JSON.stringify(shape(tw))) out.push('its keys differ from the Simplified table\'s');
    const a = leaves(zh), b = leaves(tw);
    for (const [k, v] of Object.entries(a)) if (CJK.test(v) && !(k in b && CJK.test(b[k]))) out.push(`${k} is not Chinese`);
    for (const [k, v] of Object.entries(b)) if (simplifiedIn(v)) out.push(`${k} has ${simplifiedIn(v)}`);
    return out;
  };

  /* ── The files of words ── */
  const l10n = path.join(root, 'src', 'l10n');
  const simplifiedFiles = fs.readdirSync(l10n).filter((f) => f.endsWith('.zh-cn.js')).sort();
  eq(simplifiedFiles.length > 0, true, 'src/l10n has Simplified Chinese files');
  eq(simplifiedFiles.filter((f) => !fs.existsSync(path.join(l10n, f.replace('.zh-cn.js', '.zh-tw.js')))), [],
    'each Simplified Chinese file in src/l10n has a Traditional Chinese one beside it');
  eq(Object.fromEntries(simplifiedFiles.map((f) => {
    const twFile = path.join(l10n, f.replace('.zh-cn.js', '.zh-tw.js'));
    if (!fs.existsSync(twFile)) return [f, ['no file']];
    const text = fs.readFileSync(twFile, 'utf8').replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '');
    const bad = faults(req(path.join('src', 'l10n', f)), req(path.join('src', 'l10n', path.basename(twFile))));
    if (simplifiedIn(text)) bad.push(`the file has ${simplifiedIn(text)}`);
    return [f, bad];
  })), Object.fromEntries(simplifiedFiles.map((f) => [f, []])),
  'and it has the same keys, in Traditional characters wherever the Simplified one is Chinese');

  const nls = (f) => JSON.parse(fs.readFileSync(path.join(root, f), 'utf8'));
  const nlsTw = fs.existsSync(path.join(root, 'package.nls.zh-tw.json')) ? nls('package.nls.zh-tw.json') : null;
  eq([Object.keys(nls('package.nls.zh-cn.json')).sort(), faults(nls('package.nls.zh-cn.json'), nlsTw)],
    [Object.keys(nls('package.nls.json')).sort(), []],
    "package.nls.zh-tw.json has every key of package.nls.zh-cn.json and package.nls.json, in Traditional characters, so the manifest's names and setting descriptions are Traditional in a Traditional Chinese VS Code");
  eq(/\bpackage\.nls\.zh-tw\.json\b/.test(fs.readFileSync(path.join(root, 'build', 'pack.sh'), 'utf8')), true,
    'build/pack.sh packs it beside package.nls.zh-cn.json');

  /* ── Every table in the shipped source ── */
  const SHIPPED = ['src', path.join('chat', 'src'), path.join('chat', 'media'), path.join('shared', 'page')];
  const files = [];
  const walk = (dir) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) walk(p); else if (e.name.endsWith('.js')) files.push(p);
    }
  };
  for (const d of SHIPPED) walk(path.join(root, d));
  files.push(path.join(root, 'extension.js'), path.join(root, 'chat', 'index.js'));
  const SIMPLIFIED_KEY = /(?:^|[{,])\s*(?:zh|'zh'|"zh"|'zh-cn'|"zh-cn")\s*:/gm;
  const TRADITIONAL_KEY = /(?:^|[{,])\s*(?:'zh-tw'|"zh-tw")\s*:/gm;
  const counts = {};
  for (const f of files) {
    const text = fs.readFileSync(f, 'utf8');
    const zh = (text.match(SIMPLIFIED_KEY) || []).length, tw = (text.match(TRADITIONAL_KEY) || []).length;
    if (zh || tw) counts[path.relative(root, f).split(path.sep).join('/')] = [zh, tw];
  }
  eq(Object.keys(counts).length >= 10, true, 'the scan finds the tables of words in the shipped source');
  eq(Object.entries(counts).filter(([, [zh, tw]]) => zh !== tw).map(([f, [zh, tw]]) => `${f}: ${zh} Simplified, ${tw} Traditional`), [],
    'every shipped source file has a Traditional Chinese table for each Simplified Chinese one');

  /* The tables the modules give, Simplified beside Traditional. */
  const at = (f) => req(f);
  const P = at('chat/media/chat.js');
  const TT = at('chat/media/tower-tips.js');
  const LM = at('chat/media/line-msg.js');
  const TABLES = [
    ['agent-install', at('chat/src/host/agent-install.js').wordsOf('zh-cn'), at('chat/src/host/agent-install.js').wordsOf('zh-tw')],
    ['reply-streaming-item', at('chat/src/host/reply-streaming-item.js').wordsOf('zh-cn'), at('chat/src/host/reply-streaming-item.js').wordsOf('zh-tw')],
    ['global-conversations-view', at('src/global-conversations-view.js').wordsFor('zh-cn'), at('src/global-conversations-view.js').wordsFor('zh-tw')],
    ['dep-graph-view', at('src/dep-graph-view.js').wordsFor('zh-cn'), at('src/dep-graph-view.js').wordsFor('zh-tw')],
    ['agent-map-tables', at('chat/media/agent-map-tables.js').WORDS.zh, at('chat/media/agent-map-tables.js').WORDS['zh-tw']],
    ['agent-map-graph', at('chat/media/agent-map-graph.js').WORDS.zh, at('chat/media/agent-map-graph.js').WORDS['zh-tw']],
    ['agent-map-view', at('chat/media/agent-map-view.js').WORDS.zh, at('chat/media/agent-map-view.js').WORDS['zh-tw']],
    ['line-msg', { wake: LM.WAKE.zh, tip: LM.WAKE_TIP.zh, task: LM.TASK.zh }, { wake: LM.WAKE['zh-tw'], tip: LM.WAKE_TIP['zh-tw'], task: LM.TASK['zh-tw'] }],
    ['chat.js', { installResent: P.INSTALL_RESENT.zh }, { installResent: P.INSTALL_RESENT['zh-tw'] }],
    ['chat/media/plan-bar.js', at('chat/media/plan-bar.js').SAY.zh, at('chat/media/plan-bar.js').SAY['zh-tw']],
    ['shared/page/plan-bar.js', at('shared/page/plan-bar.js').SAY.zh, at('shared/page/plan-bar.js').SAY['zh-tw']],
    ['tower-tips', { link: TT.LINK.zh, tips: TT.TIPS.map((t) => t.words.zh) }, { link: TT.LINK['zh-tw'], tips: TT.TIPS.map((t) => t.words['zh-tw']) }],
  ];
  eq(Object.fromEntries(TABLES.map(([name, zh, tw]) => [name, faults(zh, tw)])), Object.fromEntries(TABLES.map(([name]) => [name, []])),
    'each table the modules give in Simplified Chinese has the same keys in Traditional, in Traditional characters');

  /* ── What each picks for VS Code's display language ── */
  const ct = at('src/conversations-text.js');
  const TRADITIONAL = ['zh-tw', 'zh-TW', 'zh-hk', 'zh-mo', 'zh-hant', 'zh-Hant-TW', 'zh_TW'];
  const SIMPLE = ['zh-cn', 'zh-CN', 'zh', 'zh-hans', 'zh-sg'];
  const OTHER = ['en', 'en-us', 'ja', 'ko', 'fr', ''];
  eq([TRADITIONAL.map(ct.language), SIMPLE.map(ct.language), OTHER.map(ct.language)],
    [TRADITIONAL.map(() => 'zh-tw'), SIMPLE.map(() => 'zh-cn'), OTHER.map(() => 'en')],
    'the Conversations, Answer and Work plan views take Traditional Chinese for a Traditional Chinese VS Code, Simplified for a Simplified one, English for any other');
  eq(ct.LANGUAGES.includes('zh-tw'), true, 'so the Answer view knows the head of an answer sent in Traditional Chinese (src/answer-log.js)');
  eq([ct.textFor(ct.language('zh-tw')).view, ct.textFor(ct.language('zh-cn')).view, ct.textFor(ct.language('ja')).view], ['對話', '对话', 'Conversations'],
    "the Conversations view's name in each");
  eq([ct.textFor('zh-tw').awaitsRow('9', '', null), ct.textFor('zh-cn').awaitsRow('9', '', null), ct.textFor('en').awaitsRow('9', '', null)],
    ['在等第 9 行（沒有這一行）', '在等第 9 行（没有这一行）', 'waiting for row 9 (no such row)'],
    "a Work plan row's waiting words, in the plan bar's Traditional words");
  eq([ct.textFor('zh-tw').alarmCommand, ct.textFor('zh-cn').alarmCommand, ct.textFor('en').alarmCommand],
    ['排程任務的命令可以喚醒這個對話', '定时任务的命令可以唤醒这个对话', "A scheduled task's command can wake this conversation"],
    'the hover of the alarm clock a command task gives a conversation is there in both Chinese tables');

  const st = at('src/scheduled-tasks/text.js');
  eq(['zh-tw', 'zh-hk', 'zh-cn', 'ja'].map((l) => st.textFor(st.langOf(l)).closedLabel), ['關閉時也執行', '關閉時也執行', '关闭时也运行', 'Run While Closed'],
    "the Scheduled tasks view's words follow the same choice");
  const ot = at('src/supervisors/overlap-text.js');
  eq(['zh-tw', 'zh-cn', 'fr'].map((l) => ot.textFor(ot.langOf(l)).overlapBoth), ['兩邊都改了：', '两边都改了：', 'Both changed:'],
    "and so do the overlap mark's words");
  const sv = at('src/supervisors/view.js');
  eq(['zh-tw', 'zh-cn', 'en', 'ja'].map((l) => sv.model(null, null, { lang: l }).lang), ['zh-tw', 'zh-cn', 'en', 'en'],
    'the Supervisor panel keeps the overlap words\' Traditional Chinese');

  const ai = at('chat/src/host/agent-install.js');
  eq(['zh-tw', 'zh-cn', 'ja'].map((l) => ai.wordsOf(ct.language(l)).check), ['裝好了，重新偵測', '装好了，重新检测', 'Installed, Check Again'],
    "the agent install dialog's buttons");
  const rs = at('chat/src/host/reply-streaming-item.js');
  eq(['zh-tw', 'zh-cn', 'ja'].map((l) => rs.wordsOf(ct.language(l)).title), ['回覆顯示方式', '回复出字方式', 'Reply streaming'],
    "the reply streaming status bar item's words");

  const gc = at('src/global-conversations-view.js');
  eq([['zh-tw', 'zh-hk', 'zh-cn', 'zh', 'ja'].map((l) => gc.wordsFor(l).title), gc.wordsFor('zh-tw').states.working, gc.wordsFor('zh-cn').states.working],
    [['所有對話', '所有對話', '所有对话', '所有对话', 'Global Conversations'], ct.textFor('zh-tw').state.working, ct.textFor('zh-cn').state.working],
    'the Global Conversations tab, with the Conversations view\'s names of the states in the same Chinese');
  const dg = at('src/dep-graph-view.js');
  eq([['zh-tw', 'zh-cn', 'ja'].map((l) => dg.wordsFor(l).tabTitle), dg.wordsFor('zh-tw').overlapBoth, dg.wordsFor('zh-cn').overlapBoth],
    [['對話依賴圖', '对话依赖图', 'Conversation dependencies'], '兩邊都改了：', '两边都改了：'],
    'the dependency graph tab, with the overlap mark\'s words in the same Chinese');
  for (const [f, key] of [['chat/media/agent-map-tables.js', 'work'], ['chat/media/agent-map-graph.js', 'thisConversation'], ['chat/media/agent-map-view.js', 'back']]) {
    const m = at(f);
    const wordsOf = typeof m.wordsOf === 'function' ? m.wordsOf : () => ({});
    eq(['zh-tw', 'zh-hk', 'zh-Hant', 'zh-cn', 'zh', 'ja'].map((l) => wordsOf(l)[key]),
      [m.WORDS['zh-tw'], m.WORDS['zh-tw'], m.WORDS['zh-tw'], m.WORDS.zh, m.WORDS.zh, m.WORDS.en].map((w) => w && w[key]),
      `${path.basename(f)}: the agent map takes Traditional for the plan bar's Traditional languages, Simplified for the rest of Chinese, English otherwise`);
  }
};
