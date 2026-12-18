/**
 * 二创第六批 · 苟道事件链:杀人夺宝 / 被追杀 / 改头换面 / 闭关百年等
 * 谨慎求生向事件。带「谨慎惜命」天赋者本有闪避减伤词条,事件中另设
 * 谨慎选项为稳妥路;文案原创,只借题材通用路数。
 */
import type { EventChoice, EventDef, EventEffect, EventOutcome } from '@/types'

function o(weight: number, text: string, ...effects: EventEffect[]): EventOutcome {
  return { weight, text, effects: effects.length ? effects : [{ type: 'nothing' }] }
}
function c(label: string, outcomes: EventOutcome[], opts: Partial<Omit<EventChoice, 'label' | 'outcomes'>> = {}): EventChoice {
  return { label, outcomes, ...opts }
}
function ev(id: string, title: string, text: string, choices: EventChoice[], minRealm = 0): EventDef {
  return { id, title, text, tags: ['general'], choices, weight: 90, minRealm }
}

export const GOUDAO_EVENTS: EventDef[] = [
  ev(
    'ev_gou_loot',
    '林中横财',
    '林深处躺着一名气绝的修士,储物袋还系在腰间,四下无人——也可能,只是看不见人。',
    [
      c('摸尸夺宝', [
        o(55, '袋中灵石丹药不少,你收好便走,不留痕迹。', { type: 'stone', tierAmount: 60 }, { type: 'pill', count: 1 }),
        o(45, '刚弯腰,林后窜出埋伏之人!你拼着受创遁走。', { type: 'buff', id: 'injury' })
      ]),
      c('谨慎绕行', [o(100, '命只有一条。你绕开此地,心中默念:横财不沾。', { type: 'exp', secs: 45 })], { isDefault: true })
    ]
  ),
  ev(
    'ev_gou_hunted',
    '追兵将至',
    '身后数道遁光咬得极紧,来人显然冲着你囊中之物。',
    [
      c('弃宝保命', [o(100, '你抛出一袋灵石引开追兵,遁入山雾。', { type: 'stone', tierAmount: -40 })]),
      c('回身一战', [
        o(50, '你且战且退,反夺了对方的储物袋。', { type: 'stone', tierAmount: 90 }, { type: 'material', id: 'dust', amount: 8 }),
        o(50, '寡不敌众,你负伤遁走。', { type: 'buff', id: 'injury' })
      ]),
      c('改头换面', [o(100, '你换了衣着气息混入坊市人群,追兵扑了个空。', { type: 'exp', secs: 60 })], { isDefault: true })
    ],
    1
  ),
  ev(
    'ev_gou_disguise',
    '坊市风声',
    '坊市茶棚里有人打听你的相貌来历,出价不低。',
    [
      c('易容避祸', [o(100, '你买了易容丹改换面貌,风声渐渐淡了。', { type: 'stone', tierAmount: -25 }, { type: 'exp', secs: 40 })]),
      c('装作不知', [
        o(60, '你低头喝茶,对方没认出来。', { type: 'nothing' }),
        o(40, '对方盯上了你,你连夜出城。', { type: 'buff', id: 'injury' })
      ], { isDefault: true })
    ]
  ),
  ev(
    'ev_gou_seclusion',
    '闭关百年',
    '洞府深处灵气如潮,正是闭死关的好时机——只是这一闭,不知人间几度春秋。',
    [
      c('闭死关', [
        o(70, '出关之日,修为大进,故人已成传说。', { type: 'exp', secs: 120 }),
        o(30, '心魔趁虚而入,你强行出关调息。', { type: 'buff', id: 'injury' }, { type: 'exp', secs: 100 })
      ]),
      c('浅闭即出', [o(100, '你稳扎稳打,小有所得便出关。', { type: 'exp', secs: 80 })], { isDefault: true })
    ],
    2
  ),
  ev(
    'ev_gou_ambush',
    '秘境伏击',
    '秘境出口处灵光闪烁,分明有人布了阵等你出来。',
    [
      c('绕道侧门', [o(100, '你早探过侧门,悄然脱身,还顺手摘了几株灵草。', { type: 'material', id: 'herb', amount: 15 })]),
      c('强闯出口', [
        o(45, '你破阵而出,反手夺了阵眼材料。', { type: 'material', id: 'ore', amount: 25 }),
        o(55, '阵光绞来,你负伤冲出。', { type: 'buff', id: 'injury' })
      ], { isDefault: true })
    ],
    1
  ),
  ev(
    'ev_gou_oldfriend',
    '故人重逢',
    '坊市长街,你与一位故人擦肩——对方如今已是宗门长老,正四处寻你叙旧。',
    [
      c('谨慎相认', [o(100, '故人念旧,赠你一瓶丹药与几句提点。', { type: 'pill', count: 1 }, { type: 'exp', secs: 90 })]),
      c('装作路人', [o(100, '多一事不如少一事。你低头走过,心中微叹。', { type: 'exp', secs: 30 })], { isDefault: true })
    ]
  )
]
