/**
 * 青云遗篇(二创第四批)—— 终局十件套:九件装备 + 一件法宝,全混沌灵宝档。
 *
 * 最小侵入:独立数组,只并入 equipment/artifacts 的 BY_ID 查表,
 * 不进 EQUIPMENT_TEMPLATES / ARTIFACTS 本体 —— 掉落池、坊市、锻造、
 * inflation 模型一概不沾,获取只有天界道源兑换一条线(core/endgameService)。
 * 装备实例 quality 存 divine 过 sanitize,chaos 标记使平铺倍率与显示名
 * 走 rank 9 混沌灵宝口径;法宝件发放时写 artifactQualityRank=9,
 * 走本命升品已有的混沌通道(artifactValue 唯一出口)。
 * 全部原创命名与文案,只借修仙题材通用路数;CC BY-NC 4.0 署名见 README。
 */
import type { ArtifactDef, EquipmentTemplate } from '@/types'

export const QINGYUN_SET_ID = 's_qingyun'
export const QINGYUN_SWORD_ID = 'qy_canghuang_sword'
export const QINGYUN_ARTIFACT_ID = 'af_guixu_ding'

/**
 * 道源兑换价(终局量级标定):一枚道果 200 缕道源(data/endgame.DAO_SOURCE_PER_FRUIT),
 * 武器/法宝各 100(半枚道果),余八件各 60,全套 680 缕 ≈ 3.4 枚道果 ——
 * 终局套装与道果同池竞争,不另开货币,也不便宜到顺手集齐。
 */
export const QINGYUN_PRICES: Record<string, number> = {
  qy_canghuang_sword: 100,
  qy_shilun_crown: 60,
  qy_wuyue_robe: 60,
  qy_yangjian_wrist: 60,
  qy_liusha_belt: 60,
  qy_leipeng_boots: 60,
  qy_jingshi_necklace: 60,
  qy_dongqing_ring: 60,
  qy_duanliu_talisman: 60,
  af_guixu_ding: 100
}

function q(tpl: Omit<EquipmentTemplate, 'tier' | 'set' | 'chaos'>): EquipmentTemplate {
  return { ...tpl, tier: 32, set: QINGYUN_SET_ID, chaos: true }
}

/** 九件装备:平铺基数与 32 阶同档,差别写在 fixedMods;无随机词条,成色恒定 */
export const QINGYUN_TEMPLATES: EquipmentTemplate[] = [
  q({
    id: QINGYUN_SWORD_ID,
    name: '苍篁听潮剑',
    slot: 'weapon',
    icon: 'sword',
    base: { attack: 20 },
    desc: '剑身是苍篁老竹的心,出鞘时听得见远潮;剑阵在侧时,潮声更盛',
    fixedMods: { damageBonus: 0.14, critRate: 0.04, comboRate: 0.05 }
  }),
  q({
    id: 'qy_shilun_crown',
    name: '时轮宝鉴冠',
    slot: 'head',
    icon: 'crown',
    base: { defense: 8, maxHp: 32 },
    desc: '冠上宝鉴映着时轮的刻度,神识过处,悟道如看旧事',
    fixedMods: { cultivationSpeed: 0.12, breakthroughRate: 0.03, accuracy: 0.05 }
  }),
  q({
    id: 'qy_wuyue_robe',
    name: '五岳镇山袍',
    slot: 'body',
    icon: 'shirt',
    base: { defense: 14, maxHp: 62 },
    desc: '袍纹是五岳的轮廓,穿上便如背着五座山,风吹不动',
    fixedMods: { damageReduction: 0.1, defensePct: 0.08 }
  }),
  q({
    id: 'qy_yangjian_wrist',
    name: '养剑葫芦腕',
    slot: 'wrist',
    icon: 'watch',
    base: { attack: 6, defense: 6 },
    desc: '腕上小葫芦里养着一缕剑气,出手时先于剑到',
    fixedMods: { critRate: 0.05, counterRate: 0.08, comboDamage: 0.25 }
  }),
  q({
    id: 'qy_liusha_belt',
    name: '流沙时漏绦',
    slot: 'belt',
    icon: 'link',
    base: { defense: 6, maxHp: 46 },
    desc: '绦上时漏里的沙永远漏不完,身形也总比人快半拍',
    fixedMods: { dodgeRate: 0.07, maxHpPct: 0.08 }
  }),
  q({
    id: 'qy_leipeng_boots',
    name: '雷鹏双翼履',
    slot: 'boots',
    icon: 'footprints',
    base: { defense: 7, maxHp: 26 },
    desc: '履侧各绣一翼,踏地时有雷声,人已在十丈外',
    fixedMods: { speed: 0.1, dodgeRate: 0.04 }
  }),
  q({
    id: 'qy_jingshi_necklace',
    name: '净时玉瓶坠',
    slot: 'necklace',
    icon: 'gem',
    base: { maxHp: 45 },
    desc: '小玉瓶里封着一滴净时之水,贴身清心,伤处自缓',
    fixedMods: { regenPerRound: 0.025, qiRegen: 0.16, overhealShield: 0.3 }
  }),
  q({
    id: 'qy_dongqing_ring',
    name: '东青神木戒',
    slot: 'ring',
    icon: 'circle-dot',
    base: { attack: 7, maxHp: 20 },
    desc: '东青神木的芯磨成的戒,戴着修炼如坐在古木下,守炉亦安',
    fixedMods: { cultivationSpeed: 0.1, alchemyYield: 0.15 }
  }),
  q({
    id: 'qy_duanliu_talisman',
    name: '断流火符',
    slot: 'talisman',
    icon: 'scroll',
    base: { maxHp: 40, attack: 6 },
    // 常驻符宝:混沌套装件不做限次(限次会与套装计数/兑换价冲突);真限次在第五批灵符消耗品线
    desc: '常驻符宝:断流火纹封于符面,佩之增威',
    fixedMods: { damageBonus: 0.16, critDamage: 0.25 }
  })
]

/** 法宝位一件:出生 divine,兑换发放时写 rank 9 覆盖走混沌通道 */
export const QINGYUN_ARTIFACT: ArtifactDef = {
  id: QINGYUN_ARTIFACT_ID,
  name: '归墟宝鼎',
  kind: 'array',
  desc: '鼎口对着归墟,收宝镇敌,吸进去的再也吐不出来',
  icon: 'amphora',
  quality: 'divine',
  fromTier: 32,
  passive: { attackPct: 0.06, defensePct: 0.05, damageReduction: 0.03 },
  active: {
    name: '归墟一吸',
    desc: '每 4 回合鼎口一吸,造成 240% 攻击伤害并回复其中 50%',
    interval: 4,
    effect: { type: 'drain', mult: 2.4, healPct: 0.5 }
  }
}

/** 十件全表(兑换 UI 与判据同读):装备九件在前,法宝一件在后 */
export const QINGYUN_PIECES: { id: string; name: string; slotLabel: string; price: number; isArtifact: boolean }[] = [
  ...QINGYUN_TEMPLATES.map(t => ({
    id: t.id,
    name: t.name,
    slotLabel: t.slot,
    price: QINGYUN_PRICES[t.id] ?? 0,
    isArtifact: false
  })),
  {
    id: QINGYUN_ARTIFACT.id,
    name: QINGYUN_ARTIFACT.name,
    slotLabel: 'artifact',
    price: QINGYUN_PRICES[QINGYUN_ARTIFACT.id] ?? 0,
    isArtifact: true
  }
]
