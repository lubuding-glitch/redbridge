// Heuristic + AI-merged detector for marketing accounts, undisclosed soft ads,
// and private-traffic lead-gen funnels ("营销号 / 软广 / 引流帖") on Xiaohongshu.
//
// Pure module — shared by sidepanel, service worker, prompts, and unit tests.

export const MARKETING_LEVELS = Object.freeze({
  none: 0,
  possible: 1,
  likely: 2,
});

// 1. Explicit sponsorship / PR / ad markers (weight 3 -> immediate 'likely')
const SPONSORED_RE =
  /(?:品牌合作|广告合作|商业合作|推广合作|利益相关|品牌赠送|公关品|品牌提供|合作推广|\[广告\]|【广告】|(?:^|[#\s])(?:广告|品牌合作|合作|恰饭|赞助|推广|PR礼盒)(?:$|[\s#，。！!]))/i;

// 2. Private-traffic / DM / WeChat funneling ("引流帖", weight 2-3)
const LEAD_GEN_STRONG_RE =
  /(?:私信我|私我发|后台滴我|后台滴滴|私信领|私信发你|评论区扣\s*[0-9a-zA-Z一二三68]+|扣\s*(?:1|666|888)\s*(?:发|领|送)|加我?(?:微信|微|V|v|薇)|[➕+]\s*(?:v|V|vx|VX|威|薇)|微信号|主页置顶|置顶笔记有|进粉丝群|领(?:取)?资料|免费领(?:取)?|找我(?:预定|预订|报名|安排|定制)|包车联系|需要代购)/i;

const LEAD_GEN_WEAK_RE =
  /(?:滴滴我|留言发你|评论区留言|有需要的姐妹|想要的宝子|拉你进群|看我主页|戳我头像)/i;

// 3. Commercial / agency / shop account naming patterns (weight 2)
const COMMERCIAL_AUTHOR_RE =
  /(?:定制游|旅行社|地接|旅游管家|自由行管家|包车|租车|民宿|酒店预订|旗舰店|专卖店|专营店|官方号|官方旗舰|工作室|留学中介|移民|房产|置业|医美|整形|旅拍|跟拍|代购|源头工厂|批发|供应链|培训机构|教培)/i;

// 4. Affiliate / promo code / shop-link hard sell (weight 2)
const PROMO_PITCH_RE =
  /(?:优惠码|折扣码|专属暗号|报我名字|团购价|左下角(?:同款|链接|小黄车)|点左下角|我的橱窗|主页橱窗|购买链接|专属福利价|限时团购|领券立减)/i;

// 5. Formulaic traffic-farming copywriting hooks (weight 1)
const CLICKBAIT_RE =
  /(?:99%\s*的人都?不知道|大数据把我推给|熬夜整理了?|吐血整理|建议反复观看|赶紧码住|不看后悔|删前速看|内部渠道|同行勿扰)/i;

/**
 * Analyse a card or full note for marketing / promotional signals.
 *
 * @param {object} item
 * @param {string} [item.title]
 * @param {string} [item.desc]
 * @param {string} [item.author]
 * @param {string[]} [item.tags]
 * @param {string[]} [item.comments]
 * @param {boolean} [item.sponsored]  true if DOM showed an explicit ad/sponsor badge
 * @returns {{ level: 'none'|'possible'|'likely', score: number, codes: string[] }}
 */
export function analyzeMarketing(item = {}) {
  let score = 0;
  const codes = [];
  const add = (code, points) => {
    score += points;
    if (!codes.includes(code)) codes.push(code);
  };

  const title = String(item.title || '');
  const desc = String(item.desc || '');
  const author = String(item.author || '');
  const tags = Array.isArray(item.tags) ? item.tags.join(' ') : '';
  const topComments = Array.isArray(item.comments) ? item.comments.slice(0, 4).join('\n') : '';
  const fullText = `${title}\n${desc}\n${tags}`;
  const textWithComments = `${fullText}\n${topComments}`;

  if (item.sponsored || SPONSORED_RE.test(fullText)) {
    add('sponsored', 3);
  }

  if (LEAD_GEN_STRONG_RE.test(textWithComments)) {
    add('lead_gen', 3);
  } else if (LEAD_GEN_WEAK_RE.test(textWithComments)) {
    add('lead_gen', 1);
  }

  if (author && COMMERCIAL_AUTHOR_RE.test(author)) {
    add('commercial_account', 2);
  }

  if (PROMO_PITCH_RE.test(textWithComments)) {
    add('promo_pitch', 2);
  }

  if (CLICKBAIT_RE.test(fullText)) {
    add('clickbait_template', 1);
  }

  const level = score >= 3 ? 'likely' : score >= 1 ? 'possible' : 'none';
  return { level, score, codes };
}

/**
 * Merge local heuristic result with an optional AI semantic verdict
 * `{ level: 'none'|'possible'|'likely', reason?: string }`.
 */
export function mergeMarketing(heuristic, aiVerdict) {
  const base = heuristic || { level: 'none', score: 0, codes: [] };
  if (!aiVerdict || typeof aiVerdict !== 'object') {
    return { ...base, aiReason: '' };
  }
  const aiLevel = aiVerdict.level in MARKETING_LEVELS ? aiVerdict.level : 'none';
  const aiReason = String(aiVerdict.reason || '').trim();
  const level = MARKETING_LEVELS[aiLevel] > MARKETING_LEVELS[base.level] ? aiLevel : base.level;
  const codes = [...base.codes];
  if (MARKETING_LEVELS[aiLevel] > 0 && !codes.length) {
    codes.push('ai_flagged');
  }
  const score = Math.max(base.score, aiLevel === 'likely' ? 3 : aiLevel === 'possible' ? 1 : 0);
  return { level, score, codes, aiReason };
}

/** Attach `.marketing` metadata to an array of sources (non-mutating). */
export function annotateSources(sources = []) {
  return sources.map((s) => ({
    ...s,
    marketing: s.marketing?.level ? s.marketing : analyzeMarketing(s),
  }));
}
