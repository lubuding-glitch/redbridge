import { test } from 'node:test';
import assert from 'node:assert/strict';
import { analyzeMarketing, mergeMarketing, annotateSources } from '../src/lib/marketing.js';

test('organic personal review is not flagged', () => {
  const res = analyzeMarketing({
    author: '爱吃小笼包的阿May',
    title: '上海周末两天一夜自由行真实感受',
    desc: '周六早上去吃了佳家汤包，排队20分钟但蟹粉汤包真的很鲜！下午去外滩散步吹风很舒服。',
    comments: ['我也觉得他家鲜肉的好吃', '请问几点去不用排队呀'],
  });
  assert.equal(res.level, 'none');
  assert.equal(res.score, 0);
  assert.deepEqual(res.codes, []);
});

test('flags explicit sponsorship or DOM sponsored badge as likely', () => {
  const domAd = analyzeMarketing({ title: '护肤分享', sponsored: true });
  assert.equal(domAd.level, 'likely');
  assert.ok(domAd.codes.includes('sponsored'));

  const textAd = analyzeMarketing({ title: '近期爱用面霜', desc: '感谢品牌赠送 #品牌合作 真实体验分享' });
  assert.equal(textAd.level, 'likely');
  assert.ok(textAd.codes.includes('sponsored'));
});

test('flags DM / WeChat traffic-farming lead-gen posts ("引流帖") as likely', () => {
  const dm = analyzeMarketing({
    author: '小鹿在成都',
    title: '成都三天两夜攻略',
    desc: '完整版路线图放不下啦，需要的宝子评论区扣666发你，或者后台滴我！',
  });
  assert.equal(dm.level, 'likely');
  assert.ok(dm.codes.includes('lead_gen'));
});

test('flags commercial / agency author names and promo pitches', () => {
  const agency = analyzeMarketing({
    author: '云南阿杰定制游管家',
    title: '丽江大理5天路线分享',
    desc: '纯玩小团不踩雷',
  });
  assert.equal(agency.level, 'possible');
  assert.ok(agency.codes.includes('commercial_account'));

  const agencyWithFunnel = analyzeMarketing({
    author: '川西户外旅行社',
    title: '四姑娘山拼车攻略',
    desc: '需要包车联系我，点左下角同款链接领优惠码',
  });
  assert.equal(agencyWithFunnel.level, 'likely');
  assert.ok(agencyWithFunnel.codes.includes('commercial_account'));
  assert.ok(agencyWithFunnel.codes.includes('lead_gen'));
  assert.ok(agencyWithFunnel.codes.includes('promo_pitch'));
});

test('mergeMarketing combines heuristic signals with AI semantic verdict', () => {
  const heuristic = analyzeMarketing({ author: '普通用户', title: '超好住的酒店' });
  assert.equal(heuristic.level, 'none');

  const merged = mergeMarketing(heuristic, {
    level: 'likely',
    reason: 'Reads like an undisclosed hotel PR placement with promotional pricing.',
  });
  assert.equal(merged.level, 'likely');
  assert.deepEqual(merged.codes, ['ai_flagged']);
  assert.match(merged.aiReason, /undisclosed hotel PR/);

  // Heuristic 'likely' is never downgraded by AI 'none'
  const strong = analyzeMarketing({ title: '好物', sponsored: true });
  const kept = mergeMarketing(strong, { level: 'none', reason: '' });
  assert.equal(kept.level, 'likely');
  assert.ok(kept.codes.includes('sponsored'));
});

test('annotateSources attaches marketing analysis without mutating input', () => {
  const raw = [{ title: '普通笔记' }, { title: '私信我发你攻略' }];
  const out = annotateSources(raw);
  assert.equal(raw[0].marketing, undefined);
  assert.equal(out[0].marketing.level, 'none');
  assert.equal(out[1].marketing.level, 'likely');
});
