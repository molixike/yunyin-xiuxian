/**
 * 二创第五批数据层:阵法 / 灵符 / 身外化身 / 傀儡 / 灵药园的定义与纯口径。
 * 全部原创命名与文案,只借修仙题材通用路数;CC BY-NC 4.0 署名见 README。
 * 本文件只放定义与纯函数,不读 store;扣费与落账在 core/forge,状态在各 store 分片。
 */
import type { StatMods } from '@/types'

// ============ 阵法 ============

export interface FormationDef {
  id: string
  name: string
  desc: string
  /** 可布阵的最低大境界 */
  minMajor: number
  /** 阵眼每级给的词条(线性叠加,阵眼 1~5 级) */
  perEye: StatMods
  /** 词条的人话说法,与 perEye 同源手写,界面直接读 */
  effectText: string
}

export const FORMATION_EYE_MAX = 5

export const FORMATIONS: FormationDef[] = [
  {
    id: 'fm_julingyin',
    name: '聚灵引阵',
    desc: '引四方灵气归于洞府,坐阵中修炼事半功倍。',
    minMajor: 0,
    perEye: { cultivationSpeed: 0.04, qiRegen: 0.03 },
    effectText: '每级阵眼:修炼速度 +4% · 灵气回复 +3%'
  },
  {
    id: 'fm_jianlan',
    name: '剑澜阵',
    desc: '剑气如澜,层层叠浪,出手愈发凌厉。',
    minMajor: 1,
    perEye: { attackPct: 0.03, critRate: 0.01 },
    effectText: '每级阵眼:攻击 +3% · 暴击率 +1%'
  },
  {
    id: 'fm_wuxinglun',
    name: '五行轮转阵',
    desc: '五气轮转生生不息,护体之力绵长。',
    minMajor: 2,
    perEye: { defensePct: 0.03, maxHpPct: 0.02, damageReduction: 0.01 },
    effectText: '每级阵眼:防御 +3% · 生命上限 +2% · 减伤 +1%'
  },
  {
    id: 'fm_hushan',
    name: '护山青冥阵',
    desc: '青冥为幕罩住山门,雷劫临头亦先过此阵。',
    minMajor: 3,
    perEye: { shieldOnStart: 0.04, tribulationResist: 0.03, defensePct: 0.02 },
    effectText: '每级阵眼:开战护盾 +4% · 天劫抗性 +3% · 防御 +2%'
  }
]

const FORMATION_BY_ID = new Map(FORMATIONS.map(f => [f.id, f]))

export function formationDef(id: string | null | undefined): FormationDef | undefined {
  return id ? FORMATION_BY_ID.get(id) : undefined
}

/** 当前阵法在给定阵眼等级下的词条;无阵法为空 */
export function formationMods(id: string | null | undefined, eyeLv: number): StatMods {
  const def = formationDef(id)
  if (!def) return {}
  const lv = Math.max(1, Math.min(FORMATION_EYE_MAX, Math.floor(eyeLv) || 1))
  const out: StatMods = {}
  for (const k in def.perEye) {
    const key = k as keyof StatMods
    out[key] = (def.perEye[key] ?? 0) * lv
  }
  return out
}

// ============ 灵符(消耗品,战斗自动触发) ============

export type TalismanKind = 'attack' | 'shield' | 'escape' | 'heal'

export interface TalismanDef {
  id: string
  name: string
  kind: TalismanKind
  desc: string
  /** 制符耗灵草(株,品阶随当前境界) */
  herb: number
  /** 制符耗灵石的层级折算基数(stoneByTier 的 amount) */
  stoneAmt: number
}

export const TALISMANS: TalismanDef[] = [
  {
    id: 'tl_liehuo',
    name: '烈火灵符',
    kind: 'attack',
    desc: '开战首回合自燃,化作一团烈火扑向敌手(80% 攻击)。每场至多燃一张。',
    herb: 8,
    stoneAmt: 10
  },
  {
    id: 'tl_hushen',
    name: '护身灵符',
    kind: 'shield',
    desc: '开战即凝起护盾(生命上限 15%)。每场至多燃一张。',
    herb: 6,
    stoneAmt: 8
  },
  {
    id: 'tl_dunguang',
    name: '遁光灵符',
    kind: 'escape',
    desc: '气血跌破四成时自燃,遁光护体凝盾(生命上限 25%)。每场至多燃一张。',
    herb: 7,
    stoneAmt: 9
  },
  {
    id: 'tl_huichun',
    name: '回春灵符',
    kind: 'heal',
    desc: '气血跌破五成时自燃,回春之力疗伤(生命上限 25%)。每场至多燃一张。',
    herb: 7,
    stoneAmt: 9
  }
]

const TALISMAN_BY_ID = new Map(TALISMANS.map(t => [t.id, t]))

export function talismanDef(id: string): TalismanDef | undefined {
  return TALISMAN_BY_ID.get(id)
}

// ============ 身外化身 ============

/** 凝练门槛:元婴境 */
export const AVATAR_MIN_MAJOR = 3
export const AVATAR_MAX_LEVEL = 9

/** 分身等级上限随本体境界抬升:元婴 1 级,每进一大境 +1,封顶 9 */
export function avatarLevelCap(major: number): number {
  return Math.max(0, Math.min(AVATAR_MAX_LEVEL, major - AVATAR_MIN_MAJOR + 1))
}

/** 代修速率:主修的 8% 起,每级 +2%,封顶 24%(不超主修四分之一) */
export function avatarCultRate(level: number): number {
  if (level <= 0) return 0
  return Math.min(0.24, 0.08 + 0.02 * (level - 1))
}

/** 助战出手倍率(占本体攻击):12% 起每级 +2%,封顶 28%,每 3 回合出手一次 */
export function avatarStrikeMult(level: number): number {
  if (level <= 0) return 0
  return Math.min(0.28, 0.12 + 0.02 * (level - 1))
}

/** 升到下一级所需代修秒数 */
export function avatarProgressNeed(level: number): number {
  return 3600 * Math.max(1, level)
}

// ============ 傀儡 ============

export const PUPPET_MAX_GRADE = 3
export const PUPPET_COUNT_HARD_CAP = 12

/**
 * 傀儡编队上限:无功法 2 具;分神御傀术/分神衍念诀各习得 +2、每满 3 层再 +1。
 * 两部都满层时 2 + 5 + 5 = 12,与硬顶齐平。
 */
export function puppetCapOf(yukuiLv: number, yannianLv: number): number {
  const bonus = (lv: number) => (lv > 0 ? 2 + Math.floor(lv / 3) : 0)
  return Math.min(PUPPET_COUNT_HARD_CAP, 2 + bonus(yukuiLv) + bonus(yannianLv))
}

/** 傀儡助战倍率(占本体攻击):每具 2%,阶位每阶 +1%/具,总量封顶 36%,每 2 回合齐射一次 */
export function puppetStrikeMult(count: number, grade: number): number {
  if (count <= 0) return 0
  const per = 0.02 + 0.01 * Math.max(0, Math.min(PUPPET_MAX_GRADE, grade))
  return Math.min(0.36, per * Math.min(PUPPET_COUNT_HARD_CAP, count))
}

// ============ 灵药园 ============

export const GARDEN_PLOTS = 4
/** 一茬生长秒数(2 小时) */
export const GARDEN_GROW_SEC = 7200
/** 下种耗种(株,同品) */
export const GARDEN_SEED_COST = 2
/** 收获株数(同品);佩带青瓷催熟瓶另 +2 */
export const GARDEN_YIELD = 6
export const QINGCI_ARTIFACT_ID = 'af_qingci_cuishu'

/**
 * 青瓷催熟瓶口径:佩带(随身生效)生长 ×2 且收获 +2 株;仅持有未佩生长 ×1.5;无瓶 ×1。
 * 增产不升品:品阶仍由种子品决定,不与灵田前瞻产草抢同一条线。
 */
export function gardenSpeedMult(owned: boolean, equipped: boolean): number {
  if (equipped) return 2
  if (owned) return 1.5
  return 1
}
