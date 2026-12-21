// 回响生成器：完全在本地运行，不联网、不调用任何外部模型。
// 它不是“神谕”，而是根据你话语中的主题，给出的一段安静陪伴。

export const TONES = {
  surrender: {
    id: 'surrender', zh: '交托', en: 'SURRENDER', code: 'TONE-01',
    color: '#B7A6E3', pattern: 'zigzag',
    keywords: ['焦虑', '压力', '担心', '害怕', '恐惧', '不安', '紧张', '失眠', '睡不着', '好累', '太累', '很累', '撑不住', '扛不住', '崩溃', '喘不过气', '难受', '痛苦', '难过', '委屈', '忧虑', '交托', '放心', '放手', '疲惫', '筋疲力尽', '慌乱', '失控', '心慌', '压抑', '熬不住', '无助', '辛苦', '煎熬', '烦恼', '心事', '喘口气', '累'],
  },
  ask: {
    id: 'ask', zh: '求问', en: 'SEEKING', code: 'TONE-02',
    color: '#A5D6C5', pattern: 'arch',
    keywords: ['选择', '决定', '方向', '指引', '带领', '该怎么办', '怎么办', '怎么选', '要不要', '迷茫', '困惑', '找不到', '看不清', '下一步', '未来', '前途', '工作', '考研', '考试', '面试', 'offer', '机会', '路径', '计划', '旨意', '呼召', '适合', '犹豫', '纠结', '答案', '等待', '等候', '什么时候', '为什么', '去哪里', '该不该', '能不能', '怎么走', '抉择'],
  },
  love: {
    id: 'love', zh: '爱', en: 'LOVE', code: 'TONE-03',
    color: '#F0B4AA', pattern: 'loops',
    keywords: ['想念', '思念', '家人', '父母', '妈妈', '爸爸', '母亲', '父亲', '孩子', '朋友', '恋人', '伴侣', '婚姻', '关系', '孤独', '寂寞', '原谅', '和解', '陪伴', '离开', '失去', '去世', '想他', '想她', '想你', '男朋友', '女朋友', '丈夫', '妻子', '分手', '复合', '暗恋', '亲情', '友情', '爱情', '牵挂', '舍不得', '心里的人', '爱', '在乎'],
  },
  thanks: {
    id: 'thanks', zh: '感恩', en: 'GRATITUDE', code: 'TONE-04',
    color: '#EBD99B', pattern: 'circles',
    keywords: ['感谢', '谢谢', '感恩', '顺利', '通过', '实现', '开心', '喜乐', '太好了', '幸运', '得到了', '录取', '康复', '痊愈', '平安', '满足', '幸福', '好消息', '成功', '升职', '加薪', '毕业', '结婚', '谢天谢地', '赞美', '恩典', '祝福', '感激', '走运', '如愿', '不错'],
  },
  repent: {
    id: 'repent', zh: '回转', en: 'RETURN', code: 'TONE-05',
    color: '#AFC1DD', pattern: 'squares',
    keywords: ['对不起', '抱歉', '后悔', '错了', '罪', '赦免', '悔改', '愧疚', '自责', '内疚', '伤害了', '不该', '坏习惯', '拖延', '沉迷', '恶习', '懒惰', '撒谎', '冲动', '脾气', '亏欠', '改过', '回头', '软弱', '失败', '搞砸', '做错', '戒', '悔', '原谅我'],
  },
  awe: {
    id: 'awe', zh: '敬畏', en: 'AWE', code: 'TONE-06',
    color: '#E8E5DE', pattern: 'triangles',
    keywords: ['上帝', '主啊', '天父', '宇宙', '生命', '意义', '为什么活着', '活着为什么', '渺小', '伟大', '奇迹', '创造', '敬畏', '荣耀', '存在', '永恒', '灵魂', '真理', '圣洁', '全能', '起初', '末后', '仰望', '浩瀚', '命运', '世界', '奥秘', '你是谁', '你在吗', '你在哪', '神', '主', '光', '道路'],
  },
  voice: {
    id: 'voice', zh: '心声', en: 'VOICE', code: 'TONE-00',
    color: '#D6D3CB', pattern: 'waves',
    keywords: [],
  },
};

export const TONE_ORDER = ['thanks', 'love', 'surrender', 'ask', 'repent', 'awe'];

const CRISIS_PATTERNS = [
  /自杀/, /不想活/, /活不下去/, /不想再活/, /想死(?!你)/, /结束(自己的)?生命/, /轻生/,
  /伤害自己/, /自残/, /割腕/, /跳楼/, /跳河/, /一了百了/, /活着没(有)?(意思|意义)/,
  /不如死/, /了结自己/, /不想再醒/, /永远睡过去/, /结束这一切/, /没有我.{0,6}(更好|会更好)/,
  /吞.{0,6}安眠药/, /吃.{0,4}安眠药/, /从楼上跳/, /不想存在/,
];

const TEXTS = {
  surrender: {
    leads: [
      '你不必先变得坚强，才配开口。',
      '那些你还没说完的累，祂已经听见了。',
      '扛了这么久，你可以先把肩膀放下来。',
      '你不需要立刻想出办法；此刻，只要说出来就好。',
      '连你说不出口的那部分，也没有被漏掉。',
    ],
    bodies: [
      '你说：「{fragment}」。这句话听起来很重，但它没有把你压垮——你还在把它说出来，这本身就是一种勇气。交托不是撒手不管，而是承认：有些担子，本来就不该由你一个人扛。',
      '「{fragment}」——你把它说出口的时候，它就不再只盘踞在你心里了。你不需要今天就看见答案；被听见，本身就是第一步。',
      '你提到「{fragment}」。先别急着责怪自己不够镇定。人会在风里摇晃，不是因为没有信心，而是因为风真的很大。',
      '你说：「{fragment}」。祂没有责备你的担忧，也没有催你快点好起来。祂只是先陪你把这一口气，慢慢喘完。',
    ],
    steps: [
      '今晚睡前，把最放不下的那件事写成一句话，读一遍，然后停十秒——这十秒里，什么都不用解决。',
      '现在做三次慢呼吸：吸气数四下，停一下，再慢慢呼出去。把第一口呼出的气，当作交出去的那一部分。',
      '找一张纸，写下「我控制不了的」和「我今天能做的一小步」，只圈出后者的第一项。',
      '今天找一个能信任的人，只说一句：「我最近有点累。」不必解释全部。',
    ],
  },
  ask: {
    leads: [
      '你不需要先看清整条路，才配迈出下一步。',
      '问题问出口的时候，答案还没有来——但你已经不再独自摸索。',
      '犹豫不代表你不够坚定；它只说明你很在乎。',
      '有些路不是想明白才走的，是走着走着，光才照出来。',
      '真正的指引，常常不是一声巨响，而是一个让你心里稍微安稳一点的念头。',
    ],
    bodies: [
      '你问的是「{fragment}」。在等待答案的日子里，最磨人的往往不是不知道，而是觉得自己必须马上知道。把时间表交出去一点，你不必今天就替未来作完所有的决定。',
      '「{fragment}」——你正在几个方向之间张望。先别催自己。真正的带领，不会只让你害怕，它也会在你心里留下一点安静。',
      '你写下「{fragment}」。求问不是要求一个预定的标准答案，而是愿意在每一个选择里，让心变得更诚实、更柔软。',
      '关于「{fragment}」，可以试着把问题换个问法：不是「哪条路最安全」，而是「哪一步最像爱、最像真实的你」。',
    ],
    steps: [
      '把选项各写一行，在每个后面补一句：「如果选它，我愿意承担的是什么？」写完先不决定，隔一晚再看。',
      '今天只做下一步最小的那个动作，不必顺手把后面十步都想完。',
      '找一个安静的五分钟，写下你现在最怕失去的东西。看清它在乎什么，选择会容易一点。',
      '问一个你信任、也活得清醒的人：「如果是你，你会注意什么？」然后只听，不急着反驳。',
    ],
  },
  love: {
    leads: [
      '你心里装着一个人，所以才会疼，也才会在这里。',
      '爱从来不是软弱的证据，它只是说明你真的在乎。',
      '思念没有惊动对方，却已经先惊动了你。',
      '有些话不必说得漂亮，能被放在这里，就已经很真。',
      '你不是太过敏感；你只是有一颗还会为别人跳动的心。',
    ],
    bodies: [
      '你提到「{fragment}」。关系里的难，很少能用一句对错讲完。你可以既爱一个人，也对某件事感到疲惫；这两件事并不矛盾。',
      '「{fragment}」——这句话里有牵挂，也许还有没来得及说出口的委屈。神看见的不只是表面发生的事，也看见你藏在沉默里的那部分。',
      '你说：「{fragment}」。如果此刻不能立刻和好、不能立刻见到、不能立刻放下，也没有关系。爱有时候不是抓住，而是在远处仍然愿意祝福。',
      '关于「{fragment}」，愿你先被温柔地对待，再去温柔地对待别人。你不需要把自己掏空，才算爱得够。',
    ],
    steps: [
      '如果那个人还在你身边，今天对 ta 说一句具体的话：「谢谢你___」或「我在意你」。不必等到气氛完美。',
      '如果这份牵挂已经无法当面说出口，就写一封不寄出的短笺，把想说的说完，然后决定把它留在哪里。',
      '先照顾好自己的身体：好好吃一顿饭、睡一觉。爱人如己，也包括那个正在难过的你。',
      '为 ta 做一件很小的事，或只是在心里安静地为 ta 祝福一分钟。',
    ],
  },
  thanks: {
    leads: [
      '好消息值得被认真地说一遍。',
      '你记得回来说谢谢，这件事本身就很珍贵。',
      '喜乐说出口，不会变少，反而会照亮更多地方。',
      '今天，先把「还不够好」放一放，好好看看已经临到你的。',
      '感恩不是假装一切都好，而是承认：在不容易里，也有光留了下来。',
    ],
    bodies: [
      '你说：「{fragment}」。把这份喜悦说出来吧，不必压低声音，也不必立刻担心它会不会失去。好的东西，值得被完整地领受。',
      '「{fragment}」——这是一份真实的礼物。它也许不能解决所有问题，但它证明了：你的日子并非只有负重，也有恩典经过。',
      '你提到「{fragment}」。别忘了回头看看，这段路是谁陪你走过来的；也别忘了，对那个曾经咬牙撑住的自己说一声辛苦。',
      '你说：「{fragment}」。感恩不是欠下必须回报的债，而是让心在领受之后，变得更宽阔一点。',
    ],
    steps: [
      '把这份感谢具体地说给一个人听：是谁帮过你，或陪你等到了今天？发一条消息给 ta。',
      '写下今天三件很小、但真实的好事，哪怕只是「今天的风很舒服」。',
      '在下次遇到困难之前，把今天这句话记下来，作为以后的自己可以回来看的证据。',
      '为这份喜乐留出十分钟，不做任何「有用」的事，只是好好享受它。',
    ],
  },
  repent: {
    leads: [
      '愿意回头的人，脚下永远还有路。',
      '你不需要先惩罚自己，才配得到原谅。',
      '懊悔说明你的心还是软的——这是一件好事。',
      '祂看见的不是你最糟的那一天，还有你今天愿意转过来的这一步。',
      '承认「我错了」很难，但你已经在这里了。',
    ],
    bodies: [
      '你说：「{fragment}」。承认它，不是为了让谁抓住你把柄，而是为了不再假装。真正的回转，不是把自己骂到抬不起头，而是转过身，往不一样的方向走。',
      '「{fragment}」——你心里的愧疚是真的，但愧疚不是终点。把它变成一句具体的道歉、一个具体的改变，比在心里反复惩罚自己更有力量。',
      '你写下「{fragment}」。如果还能弥补，就求勇气去弥补；如果已经无法回头，就求恩典，让你带着教训继续往前，而不是永远停在原地。',
      '关于「{fragment}」，请记得：你做过的事不等于你的全部。怜悯先临到，改变才有力气发生。',
    ],
    steps: [
      '把需要道歉的事写成一句具体的话，不要加「但是」。如果合适，今天就把它发给那个人；如果不合适，先对神说出来。',
      '找出一个可以替代旧习惯的小动作，写下来，并为它设一个今天的提醒。',
      '把「我真糟糕」改写成「我做错了那件事，但我愿意改变」。两句话的重量不一样。',
      '今天为自己安排一次修复：早睡半小时、把手机放远一点，或删掉一个让你反复失足的东西。',
    ],
  },
  awe: {
    leads: [
      '你问的那些很大的问题，祂不嫌你问得太深。',
      '人在伟大面前安静下来，不是失去自己，而是终于看见自己在何处。',
      '有些问题没有答案，但可以被承载。',
      '你不需要把神想清楚，才能对祂说话。',
      '在浩瀚面前承认「我不知道」，也是一种诚实。',
    ],
    bodies: [
      '你说：「{fragment}」。人很小，小到连烦恼都显得琐碎；可你也很大，大到能追问永恒、能去爱、能在无边的沉默里发出声音。你本就是照着比你自己更大的心意，被放在这里的。',
      '「{fragment}」——你正在寻找意义。意义不总是被想出来的，它也藏在今天的空气、身边人和你仍愿意仰望的心里。',
      '你写下「{fragment}」。敬畏不是害怕到不敢靠近，而是知道有一位比你更懂你的存在，所以你终于不用再扮演神。',
      '关于「{fragment}」，可以试着不急着给出答案。站在问题面前，像站在海边一样，先看一会儿。',
    ],
    steps: [
      '今天花三分钟看看天空、树，或远处任何比你更大的东西。什么都不用想，只是看。',
      '写下一句：「我不明白的，我交给你；我今天能珍惜的，是___。」把后半句填完。',
      '对一段喜欢的音乐或一处风景，完整地、不拍照地感受一分钟。',
      '找一处安静的角落，只说一句：「我在这里。」然后听自己的呼吸。',
    ],
  },
  voice: {
    leads: [
      '你愿意开口，这件事本身就有分量。',
      '有些话不需要归类，它们只是需要被听见。',
      '你说出口的，祂都接住了。',
    ],
    bodies: [
      '你说：「{fragment}」。它也许不是一个「问题」，也没有明确的求告；但神听得见一声叹息里的全部内容。',
      '「{fragment}」——把它留在这里吧。不是每句话都要有用，有些话只要被听见，就已经完成了它的使命。',
      '你写下「{fragment}」。不必急着解释自己，也不必替这段话找一个结论。你来了，就已经很好。',
    ],
    steps: [
      '安静十秒，对心里那句话再说一遍：「我说完了。」',
      '把此刻的感受用一个词记下来，存在祷告簿里，过些日子再回头看。',
      '喝一口水，看看窗外。让刚刚说出口的话，在心里再落一会儿。',
    ],
  },
};

function hashString(str) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i += 1) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a |= 0;
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function pickUnique(list, rng, avoid) {
  if (!list.length) return '';
  const start = Math.floor(rng() * list.length);
  for (let i = 0; i < list.length; i += 1) {
    const candidate = list[(start + i) % list.length];
    if (candidate !== avoid) return candidate;
  }
  return list[start];
}

export function isCrisis(text) {
  if (!text) return false;
  return CRISIS_PATTERNS.some((pattern) => pattern.test(text));
}

export function detectTone(text, { crisis = false } = {}) {
  if (crisis) return { ...TONES.surrender, crisis: true };
  let best = 'voice';
  let bestScore = 0;
  let bestKeyword = '';
  for (const id of TONE_ORDER) {
    const tone = TONES[id];
    let score = 0;
    let topKeyword = '';
    for (const kw of tone.keywords) {
      if (!text.includes(kw)) continue;
      const weight = kw.length >= 3 ? 3 : kw.length === 2 ? 2 : 1;
      score += weight;
      if (kw.length > topKeyword.length) topKeyword = kw;
    }
    if (score > bestScore) {
      best = id;
      bestScore = score;
      bestKeyword = topKeyword;
    }
  }
  return { ...TONES[best], matchedKeyword: bestKeyword };
}

export function pickFragment(text, keyword = '') {
  const clean = String(text || '').replace(/\s+/g, ' ').trim();
  if (!clean) return '';
  const parts = clean
    .split(/[。！？!?；;\n]+/)
    .map((part) => part.replace(/^[，,、：:\s]+|[，,、：:\s]+$/g, '').trim())
    .filter(Boolean);
  let fragment = (keyword && parts.find((part) => part.includes(keyword))) || parts[0] || clean;
  fragment = fragment.replace(/^[「」“”"'‘’]+|[「」“”"'‘’]+$/g, '').trim();
  const max = 30;
  if (fragment.length > max) {
    let start = 0;
    if (keyword && fragment.includes(keyword)) {
      start = Math.max(0, fragment.indexOf(keyword) - 8);
    }
    let slice = fragment.slice(start, start + max);
    if (start + max < fragment.length) slice = slice.replace(/[，,、；;：:\s]+$/g, '');
    fragment = `${start > 0 ? '…' : ''}${slice}${start + max < fragment.length ? '…' : ''}`;
  }
  return fragment;
}

function crisisEcho(text, tone) {
  const fragment = pickFragment(text, '');
  return {
    tone,
    crisis: true,
    lead: '你刚才说出的痛很重，也很真实。请先不要一个人扛着。',
    mirror: `你说：「${fragment}」。如果此刻你有伤害自己的念头，请立刻联系身边可信任的人，或拨打全国心理援助热线 12356；紧急情况请拨打 120 或 110。神能接住你，但你也值得被真实的人接住——现在，请找一个活生生的人，说一句话。`,
    step: '先离开可能伤害自己的东西，去到有人的地方；把这条消息发给一个你信任的人：「我现在很难受，能陪我说说话吗？」',
  };
}

/**
 * 生成一段回响。
 * @param {string} text 用户的祷告原文
 * @param {{ seed?: number, previousLead?: string }} options
 */
export function generateEcho(text, options = {}) {
  const normalized = String(text || '').trim();
  const crisis = isCrisis(normalized);
  const tone = detectTone(normalized, { crisis });
  if (crisis) return crisisEcho(normalized, tone);

  const pool = TEXTS[tone.id] || TEXTS.voice;
  const seed = options.seed ?? (hashString(normalized) ^ (Date.now() & 0xffffffff));
  const rng = mulberry32(seed);
  const lead = pickUnique(pool.leads, rng, options.previousLead);
  const bodyTemplate = pickUnique(pool.bodies, rng, '');
  const step = pickUnique(pool.steps, rng, '');
  const fragment = pickFragment(normalized, tone.matchedKeyword || '');
  const safeFragment = fragment || normalized.slice(0, 24);

  return {
    tone,
    crisis: false,
    lead,
    mirror: bodyTemplate.replaceAll('{fragment}', safeFragment),
    step,
  };
}
