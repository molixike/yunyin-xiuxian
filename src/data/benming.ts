/**
 * 本命法宝(二创第二批)—— 金丹起可择一件已拥有法宝认主温养。
 *
 * 机制口径:温养按随身时长累积(在线心跳与离线结算同源),十层封顶;
 * 祭炼升阶三阶,耗玄铁/器灵尘/灵石;剑类本命另有成套剑阵三档(12/24/36 口),
 * 口数由境界与温养层共同解锁。全部加成封顶、入原曲线:满温养+满阶
 * 约等于该法宝被动再放大三成,不盖过祭炼重数与品阶两条主轴。
 */
import type { ArtifactDef, StatMods } from '@/types'
import { artifactValue } from './artifacts'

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
export function swordArrayCount(def: ArtifactDef, major: number, warmthPoints: number): number {
  if (def.kind !== 'sword') return 0
  const layer = benmingWarmthLayer(warmthPoints)
  if (major >= 4 && layer >= 9) return 36
  if (major >= 3 && layer >= 6) return 24
  if (major >= 2 && layer >= 3) return 12
  return 0
}

/** 剑阵加成:12 口攻+3% / 24 口攻+6%暴+2% / 36 口攻+10%暴+4% */
export function swordArrayMods(count: number): StatMods {
  if (count >= 36) return { attackPct: 0.1, critRate: 0.04 }
  if (count >= 24) return { attackPct: 0.06, critRate: 0.02 }
  if (count >= 12) return { attackPct: 0.03 }
  return {}
}

/**
 * 本命额外属性(属性汇总唯一出口):本命被动 × 温养升阶放大 + 剑阵。
 * 只在本命随身时由 inventory.equipMods 调用。
 */
export function benmingMods(
  def: ArtifactDef,
  level: number,
  warmthPoints: number,
  grade: number,
  major: number
): StatMods {
  const amp = benmingAmplify(warmthPoints, grade)
  const out: StatMods = {}
  if (amp > 0) {
    const passive = artifactValue(def, level).passive
    for (const k in passive) {
      const key = k as keyof StatMods
      out[key] = (passive[key] ?? 0) * amp
    }
  }
  const array = swordArrayMods(swordArrayCount(def, major, warmthPoints))
  for (const k in array) {
    const key = k as keyof StatMods
    out[key] = (out[key] ?? 0) + (array[key] ?? 0)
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
