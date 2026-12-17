/**
 * 本命法宝(二创第二批)—— 金丹起可择一件已拥有法宝认主温养。
 *
 * 机制口径:温养按随身时长累积(在线心跳与离线结算同源),十层封顶;
 * 祭炼升阶三阶,耗玄铁/器灵尘/灵石;剑类本命另有成套剑阵三档(12/24/36 口),
 * 口数由境界与温养层共同解锁。全部加成封顶、入原曲线:满温养+满阶
 * 约等于该法宝被动再放大三成,不盖过祭炼重数与品阶两条主轴。
 */
import type { ArtifactDef, QualityId, StatMods } from '@/types'
import { artifactValue } from './artifacts'
import { CHAOS_RANK, QUALITIES, qualityDef } from './qualities'

/** 认主门槛:金丹(major 2)——丹成之后方有丹田温养本命 */
export const BENMING_UNLOCK_MAJOR = 2
/** 温养层数上限 */
export const BENMING_MAX_WARMTH_LAYER = 10
/** 每层温养所需点数(1 点 = 随身 1 分钟) */
export const BENMING_WARMTH_PER_LAYER = 100
export const BENMING_MAX_WARMTH = BENMING_MAX_WARMTH_LAYER * BENMING_WARMTH_PER_LAYER
/** 祭炼升阶上限 */
export const BENMING_MAX_GRADE = 3
/** 换本命冷却(毫秒):认主不是换衣服,三日之内不得再换 */
export const BENMING_SWAP_COOLDOWN_MS = 3 * 24 * 3600 * 1000
/** 换本命时温养保留比例(新主旧情,温养散去大半) */
export const BENMING_SWAP_WARMTH_KEEP = 0.25

export function benmingWarmthLayer(points: number): number {
  const p = Number.isFinite(points) ? Math.max(0, Math.min(BENMING_MAX_WARMTH, points)) : 0
  return Math.floor(p / BENMING_WARMTH_PER_LAYER)
}

/** 温养+升阶对本命被动的额外放大比例(封顶 0.10 + 0.15 = 0.25) */
export function benmingAmplify(warmthPoints: number, grade: number): number {
  const g = Math.max(0, Math.min(BENMING_MAX_GRADE, Math.floor(grade || 0)))
  return benmingWarmthLayer(warmthPoints) * 0.01 + g * 0.05
}

/**
 * 成套剑阵档位:剑类本命才有。口数由境界解锁、温养跟上才催得动:
 * 金丹 12 口 / 元婴 24 口 / 化神 36 口,且温养层须达 3/6/9。
 * 返回当前可催动的口数(0 = 未成阵)。
 */
export function swordArrayCount(
  def: ArtifactDef,
  major: number,
  warmthPoints: number,
  qualityRank = 0
): number {
  if (def.kind !== 'sword') return 0
  const layer = benmingWarmthLayer(warmthPoints)
  // 混沌灵宝剑阵再进一档:72 口(升品后温养散三成,须重新温养回 9 层)
  if (qualityRank >= CHAOS_RANK && major >= 9 && layer >= 9) return 72
  if (major >= 4 && layer >= 9) return 36
  if (major >= 3 && layer >= 6) return 24
  if (major >= 2 && layer >= 3) return 12
  return 0
}

/** 剑阵加成:12 口攻+3% / 24 口攻+6%暴+2% / 36 口攻+10%暴+4% */
export function swordArrayMods(count: number): StatMods {
  if (count >= 72) return { attackPct: 0.14, critRate: 0.06 }
  if (count >= 36) return { attackPct: 0.1, critRate: 0.04 }
  if (count >= 24) return { attackPct: 0.06, critRate: 0.02 }
  if (count >= 12) return { attackPct: 0.03 }
  return {}
}

/**
 * 本命额外属性(属性汇总唯一出口):本命被动 × 温养升阶放大 + 剑阵。
 * 只在本命随身时由 inventory.equipMods 调用。
 */
export interface BenmingLinkOpts {
  /** 已装备武器为苍篁听潮剑(青云遗篇):剑阵额外加成 */
  qingyunSword?: boolean
  /** 主修功法为苍篁云剑诀:剑阵额外加成,与听潮剑可叠加 */
  canghuangGongfa?: boolean
}

/** 苍篁联动单项加成(剑/诀各一份,叠加两份):只在剑阵已成时生效 */
export const CANGHUANG_LINK_MODS: StatMods = { attackPct: 0.03, critRate: 0.01 }

export function benmingMods(
  def: ArtifactDef,
  level: number,
  warmthPoints: number,
  grade: number,
  major: number,
  quality: QualityId | number = def.quality,
  link: BenmingLinkOpts = {}
): StatMods {
  const amp = benmingAmplify(warmthPoints, grade)
  const out: StatMods = {}
  if (amp > 0) {
    const passive = artifactValue(def, level, quality).passive
    for (const k in passive) {
      const key = k as keyof StatMods
      out[key] = (passive[key] ?? 0) * amp
    }
  }
  const arrayCount = swordArrayCount(
    def,
    major,
    warmthPoints,
    typeof quality === 'number' ? quality : qualityDef(quality).rank
  )
  const array = swordArrayMods(arrayCount)
  for (const k in array) {
    const key = k as keyof StatMods
    out[key] = (out[key] ?? 0) + (array[key] ?? 0)
  }
  // 苍篁联动(二创第四批):听潮剑在手 / 主修苍篁云剑诀,剑阵各再盛一分;未成阵不生效
  if (arrayCount > 0) {
    const links = (link.qingyunSword ? 1 : 0) + (link.canghuangGongfa ? 1 : 0)
    for (let i = 0; i < links; i += 1) {
      for (const k in CANGHUANG_LINK_MODS) {
        const key = k as keyof StatMods
        out[key] = (out[key] ?? 0) + (CANGHUANG_LINK_MODS[key] ?? 0)
      }
    }
  }
  return out
}

/** 祭炼升阶耗材(下一阶):玄铁/器灵尘随阶翻倍,灵石随法宝层级走 */
export function benmingGradeCost(
  def: ArtifactDef,
  grade: number
): { ore: number; dust: number; stoneTier: number } | null {
  const g = Math.max(0, Math.floor(grade || 0))
  if (g >= BENMING_MAX_GRADE) return null
  const next = g + 1
  return { ore: 20 * next * next, dust: 10 * next * next, stoneTier: def.fromTier * next }
}

export const BENMING_GRADE_NAMES = ['未祭', '初祭', '精祭', '圆满祭'] as const

/**
 * 本命升品(二创第三批):仅当前本命可升,一档一档至神品封顶。
 *
 * 三重门槛:境界随目标品阶抬升(良/精金丹、灵元婴、玄化神、地炼虚、
 * 天合体、仙大乘、神真仙);温养层数随档抬升,神品须十层满;
 * 祭炼须圆满(grade=3),升品后祭炼归零重祭、温养散去三成——
 * 养成循环靠这两条,不靠把材料价抬到不可达。
 *
 * 材料标定:玄铁产出约 112/时(214 胜/时 × 0.35 掉率 × 1.5,见 economySim
 * 同口径)+ 灵田至多 36/时;神品一档 5120 玄铁约 35~46 小时量级,
 * 良→神累计玄铁 10200、器灵尘 5100,另每档重祭三阶耗玄铁 280。
 * 灵石按 stoneByTier(该境最高层级, stoneAmount) 折算(服务层),
 * 神品约 9.2e9,真仙境灵石产出约 9.7e8/时,约 9.5 小时——
 * 灵石不是绑定约束,玄铁/温养/重祭才是,免得升品变成纯刷石。
 */
export interface BenmingPromoteReq {
  /** 目标品阶 rank(1 良 .. 8 神) */
  rank: number
  /** 境界门槛 major */
  major: number
  /** 温养层数门槛 */
  warmthLayer: number
  ore: number
  dust: number
  /** 灵石折算量:stoneByTier(maxTierForMajor(major), stoneAmount) */
  stoneAmount: number
}

export const BENMING_PROMOTE_REQS: readonly BenmingPromoteReq[] = [
  { rank: 1, major: 2, warmthLayer: 3, ore: 40, dust: 20, stoneAmount: 160 },
  { rank: 2, major: 2, warmthLayer: 5, ore: 80, dust: 40, stoneAmount: 320 },
  { rank: 3, major: 3, warmthLayer: 6, ore: 160, dust: 80, stoneAmount: 640 },
  { rank: 4, major: 4, warmthLayer: 7, ore: 320, dust: 160, stoneAmount: 1280 },
  { rank: 5, major: 5, warmthLayer: 8, ore: 640, dust: 320, stoneAmount: 2560 },
  { rank: 6, major: 6, warmthLayer: 9, ore: 1280, dust: 640, stoneAmount: 5120 },
  { rank: 7, major: 7, warmthLayer: 9, ore: 2560, dust: 1280, stoneAmount: 10240 },
  { rank: 8, major: 9, warmthLayer: 10, ore: 5120, dust: 2560, stoneAmount: 20480 },
  // 混沌灵宝:神界(神人境)起,全系统最贵一档;只由神品本命升品养出
  { rank: 9, major: 14, warmthLayer: 10, ore: 10240, dust: 5120, stoneAmount: 40960 }
]

/** 升品后温养保留比例(散去三成,须重新温养回门槛) */
export const BENMING_PROMOTE_WARMTH_KEEP = 0.7

/** 有效品阶 rank:升品覆盖与出生品阶取高,夹在 [出生, 混沌灵宝] */
export function effectiveArtifactRank(def: ArtifactDef, overrideRank: number | undefined): number {
  const base = qualityDef(def.quality).rank
  if (typeof overrideRank !== 'number' || !Number.isFinite(overrideRank)) return base
  return Math.max(base, Math.min(CHAOS_RANK, Math.floor(overrideRank)))
}

export function effectiveArtifactQuality(def: ArtifactDef, overrideRank: number | undefined): QualityId {
  // 混沌灵宝不在九档表内:组件口径回落神品,数值与显示名走 rank
  return QUALITIES[Math.min(QUALITIES.length - 1, effectiveArtifactRank(def, overrideRank))]!.id
}

/** 下一档升品要求;已混沌灵宝返回 null */
export function benmingPromoteReq(currentRank: number): BenmingPromoteReq | null {
  return BENMING_PROMOTE_REQS.find(r => r.rank === currentRank + 1) ?? null
}
