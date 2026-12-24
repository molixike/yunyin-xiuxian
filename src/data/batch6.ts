/**
 * 二创第六批数据层:宗门 / 拍卖 / 寿元 / 海域猎妖 / 古传送阵 / 虫群 /
 * 真灵血脉 / 洞府扩建 / 开宗立派 / 苟道事件的定义与纯口径。
 * 命名原创,只借修仙题材通用路数;CC BY-NC 4.0 署名见 README。
 * 只放定义与纯函数,不读 store;扣费落账在 core/forge 第六批服务段,状态在 dongfu 分片。
 */
import type { StatMods } from '@/types'
import { asFiniteNumber } from '@/utils/saveShape'

// ============ 状态形状 ============

export interface Batch6State {
  /** 宗门 id,未入门为 null */
  sectId: string | null
  /** 宗门贡献点 */
  contribution: number
  /** 师门任务完成数(决定宗门位阶) */
  sectTasksDone: number
  /** 师门任务冷却截止时间戳 */
  sectTaskReadyAt: number
  /** 宗门大比胜场 / 上次大比时间戳 */
  sectContestWins: number
  sectContestAt: number
  /** 拍卖场次序号(决定拍品轮换) / 已拍下的场次拍品下标 */
  auctionRound: number
  auctionBought: number[]
  auctionAt: number
  /** 延寿丹服用数(每味有上限,防无限续命) */
  longevityPills: number
  /** 海域猎妖:胜场 / 妖丹存量 / 冷却截止 */
  seaWins: number
  demonCores: number
  seaReadyAt: number
  /** 古传送阵修复进度 0~3 / 传送次数 */
  portalStage: number
  portalUses: number
  /** 虫群:虫数 / 喂养进度 / 虫王阶 0~3 */
  wormCount: number
  wormFeed: number
  wormKing: number
  /** 真灵精血:形态 id -> 精血数;当前变身形态 */
  bloodEssence: Record<string, number>
  bloodForm: string | null
  /** 洞府扩建等级:灵脉洞天 / 静室 / 兽栏扩建 / 丹房扩建,各 0~5 */
  cave: { vein: number; quiet: number; beastPen: number; alchemyRoom: number }
  /** 自建势力:等级 0 未建 / 弟子数 / 累计收益领取时间戳 */
  factionLv: number
  factionDisciples: number
  factionClaimAt: number
  /** 苟道:被追杀层数(事件与拍卖被盯上累积,传送/改头换面消解) */
  hunted: number
}

export function defaultBatch6(): Batch6State {
  return {
    sectId: null,
    contribution: 0,
    sectTasksDone: 0,
    sectTaskReadyAt: 0,
    sectContestWins: 0,
    sectContestAt: 0,
    auctionRound: 0,
    auctionBought: [],
    auctionAt: 0,
    longevityPills: 0,
    seaWins: 0,
    demonCores: 0,
    seaReadyAt: 0,
    portalStage: 0,
    portalUses: 0,
    wormCount: 0,
    wormFeed: 0,
    wormKing: 0,
    bloodEssence: {},
    bloodForm: null,
    cave: { vein: 0, quiet: 0, beastPen: 0, alchemyRoom: 0 },
    factionLv: 0,
    factionDisciples: 0,
    factionClaimAt: 0,
    hunted: 0
  }
}

const int = (v: unknown, min: number, max: number) => Math.floor(asFiniteNumber(v, min, min, max))

export function sanitizeBatch6(raw: unknown): Batch6State {
  const d = defaultBatch6()
  if (!raw || typeof raw !== 'object') return d
  const r = raw as Record<string, unknown>
  const caveRaw = (r.cave && typeof r.cave === 'object' ? r.cave : {}) as Record<string, unknown>
  const bloodRaw = (r.bloodEssence && typeof r.bloodEssence === 'object' ? r.bloodEssence : {}) as Record<string, unknown>
  const bloodEssence: Record<string, number> = {}
  for (const f of BLOOD_FORMS) {
    const n = int(bloodRaw[f.id], 0, 999)
    if (n > 0) bloodEssence[f.id] = n
  }
  return {
    sectId: typeof r.sectId === 'string' && sectDef(r.sectId) ? r.sectId : null,
    contribution: int(r.contribution, 0, 1_000_000),
    sectTasksDone: int(r.sectTasksDone, 0, 100_000),
    sectTaskReadyAt: int(r.sectTaskReadyAt, 0, 4_102_444_800_000),
    sectContestWins: int(r.sectContestWins, 0, 100_000),
    sectContestAt: int(r.sectContestAt, 0, 4_102_444_800_000),
    auctionRound: int(r.auctionRound, 0, 1_000_000),
    auctionBought: Array.isArray(r.auctionBought)
      ? [...new Set(r.auctionBought.filter((x): x is number => typeof x === 'number' && Number.isFinite(x)).map(x => Math.floor(x)))].filter(x => x >= 0 && x < AUCTION_LOTS.length)
      : [],
    auctionAt: int(r.auctionAt, 0, 4_102_444_800_000),
    longevityPills: int(r.longevityPills, 0, LONGEVITY_PILL_MAX),
    seaWins: int(r.seaWins, 0, 1_000_000),
    demonCores: int(r.demonCores, 0, 1_000_000),
    seaReadyAt: int(r.seaReadyAt, 0, 4_102_444_800_000),
    portalStage: int(r.portalStage, 0, 3),
    portalUses: int(r.portalUses, 0, 1_000_000),
    wormCount: int(r.wormCount, 0, WORM_MAX),
    wormFeed: int(r.wormFeed, 0, 1_000_000),
    wormKing: int(r.wormKing, 0, 3),
    bloodEssence,
    bloodForm: typeof r.bloodForm === 'string' && bloodFormDef(r.bloodForm) && (bloodEssence[r.bloodForm] ?? 0) >= BLOOD_FORM_NEED ? r.bloodForm : null,
    cave: {
      vein: int(caveRaw.vein, 0, CAVE_MAX_LV),
      quiet: int(caveRaw.quiet, 0, CAVE_MAX_LV),
      beastPen: int(caveRaw.beastPen, 0, CAVE_MAX_LV),
      alchemyRoom: int(caveRaw.alchemyRoom, 0, CAVE_MAX_LV)
    },
    factionLv: int(r.factionLv, 0, FACTION_MAX_LV),
    factionDisciples: int(r.factionDisciples, 0, 999),
    factionClaimAt: int(r.factionClaimAt, 0, 4_102_444_800_000),
    hunted: int(r.hunted, 0, 9)
  }
}

// ============ 1. 宗门 ============

export interface SectDef {
  id: string
  name: string
  desc: string
  /** 入门最低大境界 */
  minMajor: number
  /** 位阶词条(外门起,每升一位阶线性叠加,共 4 阶) */
  perRank: StatMods
  effectText: string
}

export const SECTS: SectDef[] = [
  {
    id: 'sect_canglan',
    name: '沧澜剑宗',
    desc: '临海而建的剑修宗门,沈孤鸿早年在此挂名长老。',
    minMajor: 0,
    perRank: { attackPct: 0.02, critRate: 0.005 },
    effectText: '每位阶:攻击 +2% · 暴击率 +0.5%'
  },
  {
    id: 'sect_qingnang',
    name: '青囊药谷',
    desc: '以丹入道的药谷,谷中灵草四季不绝。',
    minMajor: 0,
    perRank: { alchemyYield: 0.03, cultivationSpeed: 0.02 },
    effectText: '每位阶:双枚成丹 +3% · 修炼速度 +2%'
  },
  {
    id: 'sect_xuanji',
    name: '玄机阁',
    desc: '阵法傀儡并重的机关宗门,阁中弟子多善巧思。',
    minMajor: 1,
    perRank: { defensePct: 0.02, qiRegen: 0.03 },
    effectText: '每位阶:防御 +2% · 灵气回复 +3%'
  }
]

export const SECT_RANKS = ['外门弟子', '内门弟子', '真传弟子', '长老'] as const
/** 升位阶所需累计师门任务数(下标=位阶) */
export const SECT_RANK_TASKS = [0, 5, 15, 30] as const
export const SECT_TASK_COOLDOWN_MS = 30 * 60 * 1000
export const SECT_CONTEST_COOLDOWN_MS = 24 * 3600 * 1000

export function sectDef(id: string | null | undefined): SectDef | undefined {
  return id ? SECTS.find(s => s.id === id) : undefined
}

export function sectRank(tasksDone: number): number {
  let rank = 0
  for (let i = 0; i < SECT_RANK_TASKS.length; i++) if (tasksDone >= SECT_RANK_TASKS[i]!) rank = i
  return rank
}

export function sectMods(state: Batch6State): StatMods {
  const def = sectDef(state.sectId)
  if (!def) return {}
  const mult = sectRank(state.sectTasksDone) + 1
  const out: StatMods = {}
  for (const k in def.perRank) {
    const key = k as keyof StatMods
    out[key] = (def.perRank[key] ?? 0) * mult
  }
  return out
}

/** 贡献兑换货架:贡献点 -> 既有资源/丹药 */
export const SECT_EXCHANGE = [
  { id: 'ex_herb', name: '灵草一捆', cost: 20, kind: 'herb' as const, amount: 30 },
  { id: 'ex_ore', name: '玄铁一筐', cost: 20, kind: 'ore' as const, amount: 20 },
  { id: 'ex_dust', name: '器灵尘一囊', cost: 40, kind: 'dust' as const, amount: 15 },
  { id: 'ex_wudao', name: '悟道残页', cost: 60, kind: 'wudao' as const, amount: 25 },
  { id: 'ex_pill', name: '凝元丹', cost: 80, kind: 'pill' as const, amount: 1 }
]

// ============ 2. 坊市拍卖会 ============

/**
 * 拍卖会三席(1.50.0 独立页):常席材料丹药 / 珍席神兵·灵宝·仙品神兽 / 压轴神品神兽·混沌残件。
 * 每场三席各轮换一件,稀有物场场可见但价随境界曲线走(stoneByTier),前期买不起、后期有处可拍。
 * 混沌整件不进拍卖:青云遗篇只走天界道源兑换,拍卖只出「混沌残件」(器灵尘+悟道+精血),
 * 不冲垮混沌灵宝靠本命升品养出的定位。
 */
export interface AuctionLot {
  id: string
  name: string
  desc: string
  /** 席位:常席 / 珍席 / 压轴(界面标稀有度) */
  seat: 'common' | 'rare' | 'ultra'
  /** 起拍价 stoneByTier amount / NPC 最高出价倍率 */
  baseAmt: number
  npcCapMult: number
  reward: {
    kind: 'ore' | 'dust' | 'wudao' | 'herb' | 'pill' | 'essence' | 'pet' | 'equip' | 'artifact' | 'chaos'
    amount: number
    pillId?: string
    petId?: string
    artifactId?: string
  }
}

export const AUCTION_COMMON_LOTS: AuctionLot[] = [
  { id: 'lot_ore', name: '深海玄铁锭', desc: '海底矿脉所出,炼器上品。', seat: 'common', baseAmt: 60, npcCapMult: 2.2, reward: { kind: 'ore', amount: 60 } },
  { id: 'lot_dust', name: '器灵尘玉盒', desc: '整盒器灵尘,祭炼法宝正缺。', seat: 'common', baseAmt: 90, npcCapMult: 2.4, reward: { kind: 'dust', amount: 40 } },
  { id: 'lot_page', name: '古修士手札', desc: '残缺手札,字里行间有悟道之意。', seat: 'common', baseAmt: 80, npcCapMult: 2.0, reward: { kind: 'wudao', amount: 60 } },
  { id: 'lot_herb', name: '千年灵草束', desc: '药香透盒,炼丹主药。', seat: 'common', baseAmt: 70, npcCapMult: 2.1, reward: { kind: 'herb', amount: 80 } },
  { id: 'lot_pill', name: '抱丹丸一枚', desc: '结丹关口的保命丹药。', seat: 'common', baseAmt: 150, npcCapMult: 2.6, reward: { kind: 'pill', amount: 1, pillId: 'p_baodanwan' } },
  { id: 'lot_essence', name: '真灵精血一滴', desc: '不知名真灵遗血,惊蛰变或可借力。', seat: 'common', baseAmt: 200, npcCapMult: 2.8, reward: { kind: 'essence', amount: 1 } }
]

export const AUCTION_RARE_LOTS: AuctionLot[] = [
  { id: 'lot_equip_divine', name: '神兵利器一件', desc: '神品兵刃,拍下当场验货,部位随缘。', seat: 'rare', baseAmt: 700, npcCapMult: 2.7, reward: { kind: 'equip', amount: 1 } },
  { id: 'lot_pet_yinglong', name: '神兽契·应龙', desc: '四爪生翼,云雨相随;拍下即结缘相伴。', seat: 'rare', baseAmt: 800, npcCapMult: 2.8, reward: { kind: 'pet', amount: 1, petId: 'pet_yinglong' } },
  { id: 'lot_af_hundunfu', name: '灵宝·混沌开天斧', desc: '天品法宝,斧落处混沌初判。', seat: 'rare', baseAmt: 650, npcCapMult: 2.6, reward: { kind: 'artifact', amount: 1, artifactId: 'af_hundunfu' } },
  { id: 'lot_pet_qilin', name: '神兽契·麒麟', desc: '仁兽现世,福泽自生;拍下即结缘相伴。', seat: 'rare', baseAmt: 800, npcCapMult: 2.8, reward: { kind: 'pet', amount: 1, petId: 'pet_qilin' } },
  { id: 'lot_af_fentianji', name: '灵宝·鸿蒙焚天戟', desc: '天品法宝,戟尖一点鸿蒙火。', seat: 'rare', baseAmt: 650, npcCapMult: 2.6, reward: { kind: 'artifact', amount: 1, artifactId: 'af_fentianji' } },
  { id: 'lot_pet_qingluan', name: '神兽契·青鸾', desc: '羽色如洗,鸣声清越;拍下即结缘相伴。', seat: 'rare', baseAmt: 750, npcCapMult: 2.7, reward: { kind: 'pet', amount: 1, petId: 'pet_qingluan' } },
  { id: 'lot_af_benyuanlian', name: '灵宝·本源莲台', desc: '仙品法宝,莲开本源,坐镇识海。', seat: 'rare', baseAmt: 900, npcCapMult: 2.9, reward: { kind: 'artifact', amount: 1, artifactId: 'af_benyuanlian' } }
]

export const AUCTION_ULTRA_LOTS: AuctionLot[] = [
  { id: 'lot_pet_kunpeng', name: '压轴·神兽契·鲲鹏', desc: '北冥有鱼,化而为鹏;神品真灵,拍下即结缘。', seat: 'ultra', baseAmt: 3200, npcCapMult: 3.1, reward: { kind: 'pet', amount: 1, petId: 'pet_kunpeng' } },
  { id: 'lot_chaos_shard', name: '压轴·混沌残件', desc: '混沌灵宝崩落的残件,化开得器灵尘、悟道与真灵精血。', seat: 'ultra', baseAmt: 2400, npcCapMult: 3.0, reward: { kind: 'chaos', amount: 1 } },
  { id: 'lot_pet_baize', name: '压轴·神兽契·白泽', desc: '知万物之名,能言人语;神品真灵,拍下即结缘。', seat: 'ultra', baseAmt: 3200, npcCapMult: 3.1, reward: { kind: 'pet', amount: 1, petId: 'pet_baize' } },
  { id: 'lot_af_shenmojing', name: '压轴·灵宝·神魔镜', desc: '神品法宝,镜照神魔,一念两面。', seat: 'ultra', baseAmt: 2800, npcCapMult: 3.05, reward: { kind: 'artifact', amount: 1, artifactId: 'af_shenmojing' } },
  { id: 'lot_pet_taotie', name: '压轴·神兽契·混沌饕餮', desc: '混沌所孕,吞天噬地;神品真灵,拍下即结缘。', seat: 'ultra', baseAmt: 3400, npcCapMult: 3.15, reward: { kind: 'pet', amount: 1, petId: 'pet_taotie' } }
]

/** 全部拍品(读档校验 auctionBought 上界用) */
export const AUCTION_LOTS: AuctionLot[] = [...AUCTION_COMMON_LOTS, ...AUCTION_RARE_LOTS, ...AUCTION_ULTRA_LOTS]

export const AUCTION_COOLDOWN_MS = 6 * 3600 * 1000
/** 每场上拍件数:常席 + 珍席 + 压轴 */
export const AUCTION_LOTS_PER_ROUND = 3

function pickLot(pool: AuctionLot[], round: number, offset: number): AuctionLot {
  const i = (((round + offset) % pool.length) + pool.length) % pool.length
  return pool[i]!
}

export function auctionLotsOf(round: number): AuctionLot[] {
  return [
    pickLot(AUCTION_COMMON_LOTS, round, 0),
    pickLot(AUCTION_RARE_LOTS, round, 0),
    pickLot(AUCTION_ULTRA_LOTS, round, 0)
  ]
}

/** NPC 出价倍率:由场次+拍品确定性生成 1.1~npcCapMult,玩家出价须高过它才拍下 */
export function npcBidMult(round: number, lotIdx: number): number {
  const lot = auctionLotsOf(round)[lotIdx]
  if (!lot) return 1
  const seed = Math.abs(Math.sin(round * 127.1 + lotIdx * 311.7) * 43758.5453) % 1
  return 1.1 + seed * (lot.npcCapMult - 1.1)
}

// ============ 3. 寿元 ============

/** 延寿丹:每服一枚 +20 载,全程至多 10 枚(与续命膏/延寿丹既有线并行,封顶防无限) */
export const LONGEVITY_PILL_YEARS = 20
export const LONGEVITY_PILL_MAX = 10
/** 寿元剩余比例低于此值提示「寿元将尽」;后果只提示不惩罚删档(死亡走既有轮回) */
export const LIFESPAN_WARN_RATIO = 0.15

export function lifespanWarn(age: number, lifespanMax: number): boolean {
  return lifespanMax > 0 && age / lifespanMax >= 1 - LIFESPAN_WARN_RATIO
}

// ============ 4. 海域猎妖 ============

export interface SeaZoneDef {
  id: string
  name: string
  desc: string
  minMajor: number
  /** 胜率基准(境界高出门槛每阶 +8%,封顶 95%) */
  baseWin: number
  /** 妖丹掉落数(胜场) */
  cores: number
}

export const SEA_ZONES: SeaZoneDef[] = [
  { id: 'sea_qian', name: '浅海渔场', desc: '近岸浅海,低阶海妖出没。', minMajor: 1, baseWin: 0.8, cores: 1 },
  { id: 'sea_wulan', name: '雾澜海域', desc: '雾锁千里,妖兽成群。', minMajor: 2, baseWin: 0.65, cores: 2 },
  { id: 'sea_shenyuan', name: '深渊海沟', desc: '海沟深处有大妖盘踞,妖丹品质极佳。', minMajor: 4, baseWin: 0.5, cores: 4 }
]

export const SEA_COOLDOWN_MS = 20 * 60 * 1000

export function seaWinRate(zone: SeaZoneDef, major: number): number {
  return Math.min(0.95, Math.max(0.05, zone.baseWin + 0.08 * (major - zone.minMajor)))
}

/** 妖丹炼丹:妖丹入药换既有丹药(接通炼丹线) */
export const DEMON_CORE_RECIPES = [
  { id: 'core_ningyuan', name: '妖丹炼凝元丹', cores: 2, pillId: 'p_ningyuan', amount: 1 },
  { id: 'core_baodan', name: '妖丹炼抱丹丸', cores: 6, pillId: 'p_baodanwan', amount: 1 }
]

// ============ 5. 古传送阵 ============

export const PORTAL_STAGES = ['残阵', '阵纹修复', '阵眼点亮', '古阵全开'] as const
/** 每阶修复耗玄铁/器灵尘 */
export const PORTAL_REPAIR_COST = [
  { ore: 50, dust: 10 },
  { ore: 150, dust: 40 },
  { ore: 400, dust: 120 }
] as const

/** 传送收益:跨界寻宝(灵石折算量随修复阶),并消解被追杀层数 */
export function portalRewardAmt(stage: number): number {
  return [0, 40, 90, 180][Math.max(0, Math.min(3, stage))] ?? 0
}

// ============ 6. 虫群培养 ============

export const WORM_MAX = 100
export const WORM_PET_ID = 'pet_shijin_chongqun'
/** 喂养:每喂一次耗灵草,虫数 +2,喂养进度累积;进度满阈值虫王进阶 */
export const WORM_FEED_HERB = 10
export const WORM_KING_FEED_NEED = [0, 10, 30, 60] as const

export function wormKingOf(feed: number): number {
  let king = 0
  for (let i = 0; i < WORM_KING_FEED_NEED.length; i++) if (feed >= WORM_KING_FEED_NEED[i]!) king = i
  return king
}

/** 虫群出战放大:虫数每 10 只 +3%,虫王每阶 +10%,封顶 +60%(乘在噬金灵虫群词条上) */
export function wormMult(state: Batch6State): number {
  return 1 + Math.min(0.6, Math.floor(state.wormCount / 10) * 0.03 + state.wormKing * 0.1)
}

// ============ 7. 真灵血脉 ============

export interface BloodFormDef {
  id: string
  name: string
  desc: string
  mods: StatMods
  effectText: string
}

/** 集齐精血数解锁形态 */
export const BLOOD_FORM_NEED = 3

export const BLOOD_FORMS: BloodFormDef[] = [
  {
    id: 'blood_qinglong',
    name: '苍龙变',
    desc: '苍龙精血入体,鳞甲覆身,力能扛山。',
    mods: { attackPct: 0.08, maxHpPct: 0.08 },
    effectText: '攻击 +8% · 生命上限 +8%'
  },
  {
    id: 'blood_leipeng',
    name: '雷鹏变',
    desc: '雷鹏精血入体,背生风雷双翼,遁速无双。',
    mods: { speed: 0.1, dodgeRate: 0.04 },
    effectText: '速度 +10% · 闪避 +4%'
  },
  {
    id: 'blood_xuangui',
    name: '玄龟变',
    desc: '玄龟精血入体,龟甲护体,万法难伤。',
    mods: { defensePct: 0.1, damageReduction: 0.04 },
    effectText: '防御 +10% · 减伤 +4%'
  },
  {
    id: 'blood_huofeng',
    name: '火凤变',
    desc: '火凤精血入体,浴火而生,气血绵长。',
    mods: { qiRegen: 0.12, critDamage: 0.1 },
    effectText: '灵气回复 +12% · 暴伤 +10%'
  }
]

export function bloodFormDef(id: string | null | undefined): BloodFormDef | undefined {
  return id ? BLOOD_FORMS.find(f => f.id === id) : undefined
}

export function bloodMods(state: Batch6State): StatMods {
  return bloodFormDef(state.bloodForm)?.mods ?? {}
}

// ============ 8. 洞府扩建(在既有 7 建筑之外) ============

export const CAVE_MAX_LV = 5

export const CAVE_UPGRADES = [
  { id: 'vein' as const, name: '灵脉洞天', desc: '引地底灵脉入洞府。', perLv: { cultivationSpeed: 0.03, qiRegen: 0.04 } as StatMods, effectText: '每级:修炼速度 +3% · 灵气回复 +4%' },
  { id: 'quiet' as const, name: '静室', desc: '隔绝尘嚣的闭关静室。', perLv: { expGain: 0.03, breakthroughRate: 0.005 } as StatMods, effectText: '每级:修为获取 +3% · 突破率 +0.5%' },
  { id: 'beastPen' as const, name: '兽栏扩建', desc: '扩建兽栏,灵兽住得舒坦。', perLv: { beastPct: 0.04 } as StatMods, effectText: '每级:灵兽词条 +4%' },
  { id: 'alchemyRoom' as const, name: '丹房扩建', desc: '丹房扩建,炉火更旺。', perLv: { alchemyYield: 0.04 } as StatMods, effectText: '每级:双枚成丹 +4%' }
]

export function caveMods(state: Batch6State): StatMods {
  const out: StatMods = {}
  for (const def of CAVE_UPGRADES) {
    const lv = state.cave[def.id]
    if (lv <= 0) continue
    for (const k in def.perLv) {
      const key = k as keyof StatMods
      out[key] = (out[key] ?? 0) + (def.perLv[key] ?? 0) * lv
    }
  }
  return out
}

// ============ 9. 开宗立派 ============

export const FACTION_MAX_LV = 5
/** 建势力最低大境界:化神 */
export const FACTION_MIN_MAJOR = 4
export const FACTION_NAMES = ['未建', '草创山门', '一方势力', '名门正派', '雄踞一方', '开宗立派'] as const

/** 势力弟子上限随等级 */
export function factionDiscipleCap(lv: number): number {
  return lv * 10
}

/** 势力每小时灵石收益折算量(弟子供奉),领取时按时长结算封顶 24 小时 */
export function factionIncomeAmt(lv: number, disciples: number): number {
  return lv * 2 + disciples
}

export function factionMods(state: Batch6State): StatMods {
  if (state.factionLv <= 0) return {}
  return { spiritStoneGain: 0.02 * state.factionLv, expGain: 0.01 * state.factionLv }
}

// ============ 汇总加成(唯一出口,player 属性来源) ============

export function batch6Mods(state: Batch6State): StatMods {
  const out: StatMods = {}
  for (const src of [sectMods(state), bloodMods(state), caveMods(state), factionMods(state)]) {
    for (const k in src) {
      const key = k as keyof StatMods
      out[key] = (out[key] ?? 0) + (src[key] ?? 0)
    }
  }
  return out
}
