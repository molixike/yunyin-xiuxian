/** 炼器服务:强化 / 分解 / 法宝升阶 */
import type { ArtifactDef, EquipmentInstance, GNum } from '@/types'
import { qualityDef } from '@/data/qualities'
import { equipmentTemplate } from '@/data/equipment'
import { artifactDef, artifactSlotsFor, ARTIFACT_MAX_LEVEL, ARTIFACT_UP_STONE_TIER, ARTIFACT_UP_WUDAO_BASE } from '@/data/artifacts'
import {
  BENMING_MAX_GRADE,
  BENMING_UNLOCK_MAJOR,
  benmingGradeCost,
  benmingPromoteReq,
  benmingWarmthLayer,
  type BenmingPromoteReq
} from '@/data/benming'
import { qualityNameByRank } from '@/data/qualities'
import { REALMS } from '@/data/realms'
import { maxTierForMajor } from '@/data/regions'
import { EQUIP_MAX_LEVEL_BASE } from '@/data/constants'
import { stoneByTier, upgradeCost } from './formulas'
import { add, gn, gnZero, isZero, mulN, subClamp } from '@/utils/gnum'
import { formatGN, formatGap } from '@/utils/format'
import {
  artifactBatchDoneToast,
  artifactBatchInterruptedToast,
  artifactCapToast,
  artifactDoneToast,
  artifactShortToast,
  batchDecomposeToast,
  decomposeToast,
  salvageYieldText,
  upgradeCapToast,
  upgradeDoneToast,
  upgradeShortToast,
  upgradeBatchDoneToast
} from '@/ui/forgeText'
import { salvageOf, salvageRefundPhrase } from './salvage'
import { playSfx } from './audio'
import { modOf } from './statsCalc'
import { collect, track } from './progress'
import { noteSmithingUsed } from './loreService'
import { usePlayerStore } from '@/stores/player'
import { useResourcesStore } from '@/stores/resources'
import { useInventoryStore } from '@/stores/inventory'
import { useLoreStore } from '@/stores/lore'
import { useDongfuStore } from '@/stores/dongfu'
import { useUiStore } from '@/stores/ui'
import {
  SECT_TASK_COOLDOWN_MS, SECT_CONTEST_COOLDOWN_MS, SECT_EXCHANGE, sectDef, sectRank,
  AUCTION_COOLDOWN_MS, auctionLotsOf, npcBidMult,
  LONGEVITY_PILL_YEARS, LONGEVITY_PILL_MAX, lifespanWarn,
  SEA_ZONES, SEA_COOLDOWN_MS, seaWinRate, DEMON_CORE_RECIPES,
  PORTAL_REPAIR_COST, portalRewardAmt,
  WORM_MAX, WORM_FEED_HERB, wormKingOf,
  BLOOD_FORMS, BLOOD_FORM_NEED, bloodFormDef,
  CAVE_UPGRADES, CAVE_MAX_LV,
  FACTION_MIN_MAJOR, FACTION_MAX_LV, factionDiscipleCap, factionIncomeAmt,
  type Batch6State
} from '@/data/batch6'
import { herbGradeOfMajor, HERB_GRADE_SHORT, type HerbGrade } from '@/data/herbGrades'
import { generateEquipment } from './equipGen'
import { rng } from '@/utils/random'
import { petDef } from '@/data/pets'
import {
  AVATAR_MIN_MAJOR,
  FORMATION_EYE_MAX,
  GARDEN_GROW_SEC,
  GARDEN_SEED_COST,
  GARDEN_YIELD,
  PUPPET_MAX_GRADE,
  QINGCI_ARTIFACT_ID,
  avatarCultRate,
  avatarLevelCap,
  avatarProgressNeed,
  formationDef,
  gardenSpeedMult,
  talismanDef
} from '@/data/batch5'

export function equipLevelCap(): number {
  return EQUIP_MAX_LEVEL_BASE + useDongfuStore().forgeCapBonus
}

export function equipUpgradeCost(uid: string): { dust: number; stone: GNum } | null {
  const inventory = useInventoryStore()
  const player = usePlayerStore()
  const inst = inventory.findItem(uid)
  if (!inst || inst.level >= equipLevelCap()) return null
  const q = qualityDef(inst.quality)
  return upgradeCost(inst.level, inst.tier, q.rank, modOf(player.finalStats.mods, 'forgeDiscount'))
}

/** 这次强化缺哪一样,付得起为 null;提示与结算共用 */
export function upgradeShort(cost: { dust: number; stone: GNum }): 'stone' | 'dust' | null {
  const resources = useResourcesStore()
  if (!resources.hasSmall('dust', cost.dust)) return 'dust'
  if (!resources.hasStone(cost.stone)) return 'stone'
  return null
}

/** 强化这一级两样各差多少;界面价签、置灰与提示共用 */
export function upgradeShortfall(cost: { dust: number; stone: GNum }): { dust: number; stone: GNum } {
  const resources = useResourcesStore()
  return {
    dust: Math.max(0, cost.dust - resources.dust),
    stone: subClamp(cost.stone, resources.spiritStone)
  }
}

export function upgradeEquipment(uid: string, opts: { quiet?: boolean } = {}): boolean {
  const inventory = useInventoryStore()
  const resources = useResourcesStore()
  const ui = useUiStore()
  const inst = inventory.findItem(uid)
  const cost = equipUpgradeCost(uid)
  if (!inst || !cost) {
    if (!opts.quiet) {
      playSfx('warn')
      ui.toast(upgradeCapToast(), 'warn')
    }
    return false
  }
  const short = upgradeShort(cost)
  if (short) {
    if (!opts.quiet) {
      playSfx('warn')
      const gap = upgradeShortfall(cost)
      ui.toast(upgradeShortToast(short, { stone: formatGap(gap.stone), dust: gap.dust }), 'warn')
    }
    return false
  }
  resources.spendSmall('dust', cost.dust)
  resources.spendStone(cost.stone)
  // 记账实付强化成本(折扣按当时),分解返还按此账
  const invested = inst.invested ?? { dust: 0, stone: gnZero() }
  inventory.replaceItem({
    ...inst,
    level: inst.level + 1,
    invested: { dust: invested.dust + cost.dust, stone: add(invested.stone, cost.stone) }
  })
  track('upgrades')
  const t = equipmentTemplate(inst.templateId)
  // 强化也算图鉴「亲手用过」
  useLoreStore().noteEquipUsed(inst.templateId)
  // 矿材记「上手过」;矿石进通晓/锻造技艺的唯一来源
  noteSmithingUsed(inst.tier, true)
  if (!opts.quiet) {
    playSfx('success')
    ui.toast(upgradeDoneToast(t?.name ?? '此器', inst.level + 1), 'success')
  }
  return true
}

export interface UpgradeBatchPlan {
  /** 能连升的级数(受上限与余额约束) */
  levels: number
  /** 总耗器灵尘 */
  dust: number
  /** 总耗灵石 */
  stone: GNum
  /** 因到上限而停(非缺料) */
  atCap: boolean
}

/** 强化连升计划(只算不扣):逐级累加到上限或余额不足;界面预览与批量执行共用 */
export function upgradeBatchPlan(uid: string): UpgradeBatchPlan {
  const inventory = useInventoryStore()
  const resources = useResourcesStore()
  const player = usePlayerStore()
  const inst = inventory.findItem(uid)
  if (!inst) return { levels: 0, dust: 0, stone: gnZero(), atCap: false }
  const cap = equipLevelCap()
  if (inst.level >= cap) return { levels: 0, dust: 0, stone: gnZero(), atCap: true }
  const q = qualityDef(inst.quality)
  const discount = modOf(player.finalStats.mods, 'forgeDiscount')
  let lv = inst.level
  let dust = 0
  let stone = gnZero()
  while (lv < cap) {
    const c = upgradeCost(lv, inst.tier, q.rank, discount)
    if (!resources.hasSmall('dust', dust + c.dust) || !resources.hasStone(add(stone, c.stone))) break
    dust += c.dust
    stone = add(stone, c.stone)
    lv += 1
  }
  return { levels: lv - inst.level, dust, stone, atCap: lv >= cap }
}

/**
 * 强化连升:逐级走 upgradeEquipment quiet 版(记账/图鉴/炼器照常),只报一次提示。
 * 返回实际升的级数;0 = 未升。
 */
export function upgradeEquipmentBatch(uid: string): number {
  const plan = upgradeBatchPlan(uid)
  if (plan.levels === 0) {
    playSfx('warn')
    // 缺料判定看下一级报价:连一级都不够时计划金额为 0
    const next = equipUpgradeCost(uid)
    const short = next ? upgradeShort(next) : null
    const gap = next ? upgradeShortfall(next) : { dust: 0, stone: gnZero() }
    useUiStore().toast(
      plan.atCap ? upgradeCapToast() : upgradeShortToast(short ?? 'stone', { stone: formatGap(gap.stone), dust: gap.dust }),
      'warn'
    )
    return 0
  }
  for (let i = 0; i < plan.levels; i += 1) upgradeEquipment(uid, { quiet: true })
  const inst = useInventoryStore().findItem(uid)
  playSfx('success')
  useUiStore().toast(upgradeBatchDoneToast(plan.levels, inst?.level ?? 0, plan.dust, formatGN(plan.stone)), 'success')
  return plan.levels
}

export function decomposeEquipment(uid: string, opts: { quiet?: boolean } = {}): boolean {
  const inventory = useInventoryStore()
  const resources = useResourcesStore()
  const ui = useUiStore()
  const inst = inventory.findItem(uid)
  if (!inst || inst.locked) return false
  const gain = salvageOf(inst)
  inventory.removeEquipment(uid)
  resources.addSmall('dust', gain.dust)
  resources.addStone(gain.stone)
  track('decomposed')
  if (!opts.quiet) {
    playSfx('success')
    ui.toast(
      isZero(gain.stone)
        ? decomposeToast(gain.dust)
        : decomposeToast(gain.dust, formatGN(gain.stone), salvageRefundPhrase()),
      'success'
    )
  }
  return true
}

export interface DecomposeBatch {
  count: number
  dust: number
  stone: GNum
}

/** 批量分解账目文案;批量路径唯一措辞 */
export function batchYieldText(b: DecomposeBatch): string {
  return salvageYieldText(b.dust, isZero(b.stone) ? undefined : formatGN(b.stone))
}

/** 批量分解:逐件结算不弹提示(提示窗只留 5 条,会顶掉总账);调用方按总量报一次 */
export function decomposeBatch(items: readonly EquipmentInstance[]): DecomposeBatch {
  const total: DecomposeBatch = { count: 0, dust: 0, stone: gnZero() }
  for (const it of items) {
    if (!decomposeEquipment(it.uid, { quiet: true })) continue
    const gain = salvageOf(it)
    total.count += 1
    total.dust += gain.dust
    total.stone = add(total.stone, gain.stone)
  }
  return total
}

/** 行囊中勾选品质的未锁定装备;预告与下手共用 */
function decomposeTargets(ranks: readonly number[]): EquipmentInstance[] {
  const wanted = new Set(ranks)
  return useInventoryStore().bagItems.filter(it => !it.locked && wanted.has(qualityDef(it.quality).rank))
}

/** 分解预告:会拆几件、拿回什么 */
export function decomposePreview(ranks: readonly number[]): DecomposeBatch {
  const total: DecomposeBatch = { count: 0, dust: 0, stone: gnZero() }
  for (const it of decomposeTargets(ranks)) {
    const gain = salvageOf(it)
    total.count += 1
    total.dust += gain.dust
    total.stone = add(total.stone, gain.stone)
  }
  return total
}

/** 一键分解:按一次总账报出,返回件数 */
export function decomposeByRanks(ranks: readonly number[]): number {
  const ui = useUiStore()
  const got = decomposeBatch(decomposeTargets(ranks))
  if (got.count > 0) {
    playSfx('success') // 逐件走 quiet,总账只发一声
    ui.toast(batchDecomposeToast(got.count, batchYieldText(got)), 'success')
  }
  return got.count
}

/**
 * 法宝某一重的单次炼化代价;level ≥ 满重 → null。
 * level 须收成有限整数:内存直塞、$patch 后立刻渲染不经 inventory.sanitize,
 * NaN 会让炼化不扣悟道点、重数涨到顶。
 */
export function artifactUpCostAt(def: ArtifactDef, level: number): { wudao: number; stone: GNum } | null {
  const lv = Number.isFinite(level) ? Math.max(0, Math.floor(level)) : 0
  if (lv >= ARTIFACT_MAX_LEVEL) return null
  return {
    wudao: Math.ceil(ARTIFACT_UP_WUDAO_BASE * Math.pow(1.6, lv) * (1 + qualityDef(def.quality).rank * 0.3)),
    stone: stoneByTier(def.fromTier, ARTIFACT_UP_STONE_TIER * (1 + lv))
  }
}

export function artifactUpCost(defId: string): { wudao: number; stone: GNum } | null {
  const inventory = useInventoryStore()
  const owned = inventory.artifacts.find(a => a.defId === defId)
  const def = artifactDef(defId)
  if (!owned || !def) return null
  return artifactUpCostAt(def, owned.level)
}

export interface ArtifactShortfall {
  /** 提示报的那一样;都缺时报悟道点 */
  short: 'wudao' | 'stone' | null
  /** 悟道点缺口,够则 0 */
  wudao: number
  /** 灵石缺口,够则 0 */
  stone: GNum
}

/** 这一重两样各差多少;界面置灰、价签与提示共用 */
export function artifactShortfall(cost: { wudao: number; stone: GNum }): ArtifactShortfall {
  const resources = useResourcesStore()
  const wudao = resources.hasSmall('wudao', cost.wudao) ? 0 : Math.max(0, cost.wudao - resources.wudao)
  const stone = resources.hasStone(cost.stone) ? gnZero() : subClamp(cost.stone, resources.spiritStone)
  return {
    short: wudao > 0 ? 'wudao' : stone.m > 0 ? 'stone' : null,
    wudao,
    stone
  }
}

/** 这一重缺哪一样,付得起为 null;服务与界面共用 */
export function artifactShort(cost: { wudao: number; stone: GNum }): 'wudao' | 'stone' | null {
  return artifactShortfall(cost).short
}

export function upgradeArtifact(defId: string, opts: { quiet?: boolean } = {}): boolean {
  const inventory = useInventoryStore()
  const resources = useResourcesStore()
  const ui = useUiStore()
  const cost = artifactUpCost(defId)
  const def = artifactDef(defId)
  if (!cost || !def) {
    if (!opts.quiet) {
      playSfx('warn')
      ui.toast(artifactCapToast(), 'warn')
    }
    return false
  }
  const short = artifactShort(cost)
  if (short) {
    if (!opts.quiet) {
      playSfx('warn')
      const gap = artifactShortfall(cost)
      ui.toast(artifactShortToast(short, { wudao: gap.wudao, stone: formatGap(gap.stone) }), 'warn')
    }
    return false
  }
  resources.spendSmall('wudao', cost.wudao)
  resources.spendStone(cost.stone)
  inventory.levelUpArtifact(defId)
  if (!opts.quiet) {
    playSfx('success')
    ui.toast(artifactDoneToast(def.name), 'success')
  }
  return true
}

export interface ArtifactBatchPlan {
  /** 能连炼的重数(受满重与余额约束) */
  levels: number
  /** 总耗悟道 */
  wudao: number
  /** 总耗灵石 */
  stone: GNum
  /** 因满重而停(非缺料) */
  atCap: boolean
}

/** 祭炼连升计划(只算不扣):逐重累加到满重或余额不足;界面预览与批量执行共用 */
export function artifactBatchPlan(defId: string): ArtifactBatchPlan {
  const inventory = useInventoryStore()
  const resources = useResourcesStore()
  const owned = inventory.artifacts.find(a => a.defId === defId)
  const def = artifactDef(defId)
  if (!owned || !def) return { levels: 0, wudao: 0, stone: gnZero(), atCap: false }
  // 起手重数收成有限整数:NaN/小数会画出「第 NaN 重」「第 2.7 重」(直塞与 $patch 不经 sanitize)
  const from = Number.isFinite(owned.level) ? Math.max(0, Math.floor(owned.level)) : 0
  if (from >= ARTIFACT_MAX_LEVEL) return { levels: 0, wudao: 0, stone: gnZero(), atCap: true }
  let lv = from
  let wudao = 0
  let stone = gnZero()
  // lv < 满重,artifactUpCostAt 必非 null
  while (lv < ARTIFACT_MAX_LEVEL) {
    const c = artifactUpCostAt(def, lv)!
    if (!resources.hasSmall('wudao', wudao + c.wudao) || !resources.hasStone(add(stone, c.stone))) break
    wudao += c.wudao
    stone = add(stone, c.stone)
    lv += 1
  }
  return { levels: lv - from, wudao, stone, atCap: lv >= ARTIFACT_MAX_LEVEL }
}

/**
 * 祭炼连升:逐重走 upgradeArtifact quiet 版,只报一次提示与一声响。
 * 返回实际炼的重数;0 = 未炼。
 */
export function upgradeArtifactBatch(defId: string): number {
  const plan = artifactBatchPlan(defId)
  if (plan.levels === 0) {
    playSfx('warn')
    const next = artifactUpCost(defId)
    const short = next ? artifactShort(next) : null
    // 计划 0 而仍有下一重即卡在余额,short 必非 null;兜底退回通用句,报「悟道点」会指错
    const gap = next ? artifactShortfall(next) : null
    const text = plan.atCap
      ? artifactCapToast()
      : short && gap
        ? artifactShortToast(short, { wudao: gap.wudao, stone: formatGap(gap.stone) })
        : '祭炼未成'
    useUiStore().toast(text, 'warn')
    return 0
  }
  // 同步执行且刚验过账,不应中断;中断则照实报
  let done = 0
  let spentWudao = 0
  let spentStone = gnZero()
  const startLevel = useInventoryStore().artifacts.find(a => a.defId === defId)?.level ?? 0
  const def = artifactDef(defId)
  for (let i = 0; i < plan.levels; i += 1) {
    const stepCost = def ? artifactUpCostAt(def, startLevel + i) : null
    if (!upgradeArtifact(defId, { quiet: true })) break
    done += 1
    if (stepCost) {
      spentWudao += stepCost.wudao
      spentStone = add(spentStone, stepCost.stone)
    }
  }
  const owned = useInventoryStore().artifacts.find(a => a.defId === defId)
  const complete = done === plan.levels
  playSfx(complete ? 'success' : 'warn')
  useUiStore().toast(
    complete
      ? artifactBatchDoneToast(done, owned?.level ?? 0, spentWudao, formatGN(spentStone))
      : artifactBatchInterruptedToast(done, owned?.level ?? 0, spentWudao, formatGN(spentStone)),
    complete ? 'success' : 'warn'
  )
  return done
}

/** 二创法宝锻造耗材:玄铁/器灵尘/灵石随层级与品阶走;不可锻造返回 null */
export function artifactCraftCost(defId: string): { ore: number; dust: number; stone: GNum } | null {
  const def = artifactDef(defId)
  if (!def?.craftable) return null
  const rank = qualityDef(def.quality).rank
  return {
    ore: 10 + def.fromTier * 2 + rank * 10,
    dust: 5 + def.fromTier + rank * 5,
    stone: stoneByTier(def.fromTier, 2 + rank)
  }
}

/** 炼器台锻造二创法宝(确定获取线;历练掉落池照常) */
export function craftArtifact(defId: string): boolean {
  const inventory = useInventoryStore()
  const resources = useResourcesStore()
  const ui = useUiStore()
  const def = artifactDef(defId)
  const cost = artifactCraftCost(defId)
  if (!def || !cost || inventory.artifacts.some(a => a.defId === defId)) return false
  if (!resources.hasSmall('ore', cost.ore)) {
    playSfx('warn')
    ui.toast(`玄铁尚差 ${cost.ore - resources.ore}`, 'warn')
    return false
  }
  if (!resources.hasSmall('dust', cost.dust)) {
    playSfx('warn')
    ui.toast(`器灵尘尚差 ${cost.dust - resources.dust}`, 'warn')
    return false
  }
  if (!resources.hasStone(cost.stone)) {
    playSfx('warn')
    ui.toast('灵石不足', 'warn')
    return false
  }
  resources.spendSmall('ore', cost.ore)
  resources.spendSmall('dust', cost.dust)
  resources.spendStone(cost.stone)
  inventory.addArtifact(defId)
  collect('artifact', defId)
  playSfx('success')
  ui.toast(`锻成${def.name}`, 'success')
  return true
}

/** 本命法宝(二创):认主/换主/祭炼升阶把关与扣费 */
export type BenmingBindResult = 'bound' | 'swapped' | 'locked' | 'cooldown' | 'rejected'

/** 认主/换本命:金丹起;换主有三日冷却,温养散去大半(见 stores/inventory.bindBenming) */
export function bindBenming(defId: string, nowMs = Date.now()): BenmingBindResult {
  const inventory = useInventoryStore()
  const player = usePlayerStore()
  const ui = useUiStore()
  const def = artifactDef(defId)
  if (!def || !inventory.artifacts.some(a => a.defId === defId)) return 'rejected'
  if (player.major < BENMING_UNLOCK_MAJOR) {
    playSfx('warn')
    ui.toast('金丹境认主', 'warn')
    return 'locked'
  }
  if (inventory.benmingId && inventory.benmingId !== defId && inventory.benmingSwapCooldownLeft(nowMs) > 0) {
    playSfx('warn')
    ui.toast('换主冷却中', 'warn')
    return 'cooldown'
  }
  const swapping = !!inventory.benmingId
  inventory.benmingMajor = player.major
  if (!inventory.bindBenming(defId, nowMs)) return 'rejected'
  // 认主即随身:不在祭炼位则祭上(槽满替下最早一件,同 toggleArtifact 口径)
  if (!inventory.equippedArtifacts.includes(defId)) {
    inventory.toggleArtifact(defId, artifactSlotsFor(player.major))
  }
  playSfx('success')
  ui.toast(swapping ? '本命已换' : '认主成功', 'success')
  return swapping ? 'swapped' : 'bound'
}

/** 祭炼升阶耗费(灵石按法宝层级折算,与祭炼重数同尺量级) */
export function benmingGradeCostNow(): { ore: number; dust: number; stone: ReturnType<typeof gn> } | null {
  const inventory = useInventoryStore()
  if (!inventory.benmingId) return null
  const def = artifactDef(inventory.benmingId)
  if (!def) return null
  const cost = benmingGradeCost(def, inventory.benmingGrade)
  if (!cost) return null
  return { ore: cost.ore, dust: cost.dust, stone: mulN(gn(500), cost.stoneTier * cost.stoneTier) }
}

export function gradeUpBenming(): boolean {
  const inventory = useInventoryStore()
  const resources = useResourcesStore()
  const ui = useUiStore()
  const cost = benmingGradeCostNow()
  if (!cost) {
    playSfx('warn')
    ui.toast(inventory.benmingId ? '祭炼已满' : '未认本命', 'warn')
    return false
  }
  if (!resources.hasSmall('ore', cost.ore)) {
    playSfx('warn')
    ui.toast(`玄铁尚差 ${cost.ore - resources.ore}`, 'warn')
    return false
  }
  if (!resources.hasSmall('dust', cost.dust)) {
    playSfx('warn')
    ui.toast(`器灵尘尚差 ${cost.dust - resources.dust}`, 'warn')
    return false
  }
  if (!resources.hasStone(cost.stone)) {
    playSfx('warn')
    ui.toast('灵石不足', 'warn')
    return false
  }
  resources.spendSmall('ore', cost.ore)
  resources.spendSmall('dust', cost.dust)
  resources.spendStone(cost.stone)
  inventory.gradeUpBenming()
  playSfx('success')
  ui.toast('祭炼升阶', 'success')
  return true
}

/** 本命升品(二创第三批):当前→下一品阶、门槛与成本、逐项缺口;界面与结算共用 */
export interface BenmingPromoteInfo {
  def: ArtifactDef
  currentRank: number
  req: BenmingPromoteReq
  cost: { ore: number; dust: number; stone: GNum }
  /** 逐项缺口文案(空 = 可升) */
  missing: string[]
}

export function benmingPromoteInfo(): BenmingPromoteInfo | null {
  const inventory = useInventoryStore()
  const player = usePlayerStore()
  const resources = useResourcesStore()
  if (!inventory.benmingId) return null
  const def = artifactDef(inventory.benmingId)
  if (!def) return null
  const currentRank = inventory.effectiveRankOf(def.id)
  const req = benmingPromoteReq(currentRank)
  if (!req) return null
  const cost = {
    ore: req.ore,
    dust: req.dust,
    stone: stoneByTier(maxTierForMajor(req.major), req.stoneAmount)
  }
  const missing: string[] = []
  if (player.major < req.major) missing.push(`${REALMS[req.major]?.name ?? ''}境`)
  if (benmingWarmthLayer(inventory.benmingWarmth) < req.warmthLayer) {
    missing.push(`温养 ${req.warmthLayer} 层`)
  }
  if (inventory.benmingGrade < BENMING_MAX_GRADE) missing.push('祭炼圆满')
  if (!resources.hasSmall('ore', cost.ore)) missing.push(`玄铁尚差 ${cost.ore - resources.ore}`)
  if (!resources.hasSmall('dust', cost.dust)) missing.push(`器灵尘尚差 ${cost.dust - resources.dust}`)
  if (!resources.hasStone(cost.stone)) missing.push('灵石不足')
  return { def, currentRank, req, cost, missing }
}

export function promoteBenming(): boolean {
  const inventory = useInventoryStore()
  const resources = useResourcesStore()
  const ui = useUiStore()
  const info = benmingPromoteInfo()
  if (!info) {
    playSfx('warn')
    ui.toast(inventory.benmingId ? '已至混沌灵宝' : '未认本命', 'warn')
    return false
  }
  if (info.missing.length) {
    playSfx('warn')
    ui.toast(info.missing[0]!, 'warn')
    return false
  }
  resources.spendSmall('ore', info.cost.ore)
  resources.spendSmall('dust', info.cost.dust)
  resources.spendStone(info.cost.stone)
  if (!inventory.promoteBenming()) return false
  playSfx('success')
  ui.toast(`升品${qualityNameByRank(info.req.rank)}`, 'success')
  return true
}

/** 本命温养心跳(引擎每 tick 调;离线结算在 offline 同口径) */
export function tickBenmingWarmth(dtMinutes: number): void {
  const inventory = useInventoryStore()
  inventory.benmingMajor = usePlayerStore().major
  inventory.gainBenmingWarmth(dtMinutes)
}

// ============ 二创第五批服务:阵法 / 身外化身 / 傀儡 / 灵药园 / 灵符 ============

/** 布阵/换阵耗:玄铁 + 灵石(层级折算同 pillCraftCost 一把尺) */
export function formationDeployCost(): { ore: number; stone: GNum } {
  const player = usePlayerStore()
  const dongfu = useDongfuStore()
  return { ore: 5 * dongfu.formation.eyeLv, stone: stoneByTier(maxTierForMajor(player.major), 20 + 10 * dongfu.formation.eyeLv) }
}

export function deployFormation(id: string): boolean {
  const player = usePlayerStore()
  const dongfu = useDongfuStore()
  const resources = useResourcesStore()
  const ui = useUiStore()
  const def = formationDef(id)
  if (!def) return false
  if (dongfu.levels.mansion < 1) {
    ui.toast('洞府未建', 'warn')
    return false
  }
  if (player.major < def.minMajor) {
    ui.toast(`需${REALMS[def.minMajor]?.name ?? ''}境`, 'warn')
    return false
  }
  if (dongfu.formation.id === id) return false
  const cost = formationDeployCost()
  if (!resources.hasSmall('ore', cost.ore)) {
    ui.toast(`玄铁尚差 ${cost.ore - resources.ore}`, 'warn')
    return false
  }
  if (!resources.hasStone(cost.stone)) {
    ui.toast('灵石不足', 'warn')
    return false
  }
  resources.spendSmall('ore', cost.ore)
  resources.spendStone(cost.stone)
  dongfu.formation = { ...dongfu.formation, id }
  playSfx('success')
  ui.toast(`已布${def.name}`, 'success')
  return true
}

/** 升阵眼耗:随目标等级涨 */
export function formationEyeCost(): { ore: number; stone: GNum } | null {
  const player = usePlayerStore()
  const dongfu = useDongfuStore()
  const next = dongfu.formation.eyeLv + 1
  if (next > FORMATION_EYE_MAX) return null
  return { ore: 10 * next, stone: stoneByTier(maxTierForMajor(player.major), 30 * next) }
}

export function upgradeFormationEye(): boolean {
  const dongfu = useDongfuStore()
  const resources = useResourcesStore()
  const ui = useUiStore()
  const cost = formationEyeCost()
  if (!cost) {
    ui.toast('阵眼已满级', 'warn')
    return false
  }
  if (!resources.hasSmall('ore', cost.ore)) {
    ui.toast(`玄铁尚差 ${cost.ore - resources.ore}`, 'warn')
    return false
  }
  if (!resources.hasStone(cost.stone)) {
    ui.toast('灵石不足', 'warn')
    return false
  }
  resources.spendSmall('ore', cost.ore)
  resources.spendStone(cost.stone)
  dongfu.formation = { ...dongfu.formation, eyeLv: dongfu.formation.eyeLv + 1 }
  playSfx('success')
  ui.toast(`阵眼 ${dongfu.formation.eyeLv} 级`, 'success')
  return true
}

/** 凝练身外化身耗:悟道点 + 灵石 */
export function avatarCondenseCost(): { wudao: number; stone: GNum } {
  const player = usePlayerStore()
  return { wudao: 20, stone: stoneByTier(maxTierForMajor(player.major), 80) }
}

export function condenseAvatar(): boolean {
  const player = usePlayerStore()
  const resources = useResourcesStore()
  const ui = useUiStore()
  if (player.avatar) return false
  if (player.major < AVATAR_MIN_MAJOR) {
    ui.toast('需元婴境', 'warn')
    return false
  }
  const cost = avatarCondenseCost()
  if (!resources.hasSmall('wudao', cost.wudao)) {
    ui.toast(`悟道点尚差 ${cost.wudao - resources.wudao}`, 'warn')
    return false
  }
  if (!resources.hasStone(cost.stone)) {
    ui.toast('灵石不足', 'warn')
    return false
  }
  resources.spendSmall('wudao', cost.wudao)
  resources.spendStone(cost.stone)
  player.avatar = { level: 1, progressSec: 0 }
  playSfx('success')
  ui.toast('身外化身已凝', 'success')
  return true
}

/** 制造一具傀儡耗:玄铁/器灵尘/灵石随编队规模与阶位涨 */
export function puppetCraftCost(): { ore: number; dust: number; stone: GNum } {
  const player = usePlayerStore()
  const inventory = useInventoryStore()
  const { count, grade } = inventory.puppets
  return {
    ore: 12 + count * 2 + grade * 8,
    dust: 6 + count + grade * 4,
    stone: stoneByTier(maxTierForMajor(player.major), 15 + count * 3 + grade * 10)
  }
}

export function craftPuppet(cap: number): boolean {
  const inventory = useInventoryStore()
  const resources = useResourcesStore()
  const ui = useUiStore()
  if (inventory.puppets.count >= cap) {
    ui.toast(`编队已满 ${cap} 具`, 'warn')
    return false
  }
  const cost = puppetCraftCost()
  if (!resources.hasSmall('ore', cost.ore)) {
    ui.toast(`玄铁尚差 ${cost.ore - resources.ore}`, 'warn')
    return false
  }
  if (!resources.hasSmall('dust', cost.dust)) {
    ui.toast(`器灵尘尚差 ${cost.dust - resources.dust}`, 'warn')
    return false
  }
  if (!resources.hasStone(cost.stone)) {
    ui.toast('灵石不足', 'warn')
    return false
  }
  resources.spendSmall('ore', cost.ore)
  resources.spendSmall('dust', cost.dust)
  resources.spendStone(cost.stone)
  if (!inventory.addPuppet(cap)) return false
  playSfx('success')
  ui.toast(`傀儡 ${inventory.puppets.count} 具`, 'success')
  return true
}

/** 傀儡编队升阶耗:整队同升,耗随具数与目标阶涨 */
export function puppetGradeCost(): { ore: number; dust: number; stone: GNum } | null {
  const player = usePlayerStore()
  const inventory = useInventoryStore()
  const { count, grade } = inventory.puppets
  if (count <= 0 || grade >= PUPPET_MAX_GRADE) return null
  const next = grade + 1
  return {
    ore: count * 8 * next,
    dust: count * 5 * next,
    stone: stoneByTier(maxTierForMajor(player.major), count * 12 * next)
  }
}

export function upgradePuppets(): boolean {
  const inventory = useInventoryStore()
  const resources = useResourcesStore()
  const ui = useUiStore()
  const cost = puppetGradeCost()
  if (!cost) {
    ui.toast(inventory.puppets.count <= 0 ? '暂无傀儡' : '傀儡已满阶', 'warn')
    return false
  }
  if (!resources.hasSmall('ore', cost.ore)) {
    ui.toast(`玄铁尚差 ${cost.ore - resources.ore}`, 'warn')
    return false
  }
  if (!resources.hasSmall('dust', cost.dust)) {
    ui.toast(`器灵尘尚差 ${cost.dust - resources.dust}`, 'warn')
    return false
  }
  if (!resources.hasStone(cost.stone)) {
    ui.toast('灵石不足', 'warn')
    return false
  }
  resources.spendSmall('ore', cost.ore)
  resources.spendSmall('dust', cost.dust)
  resources.spendStone(cost.stone)
  if (!inventory.gradeUpPuppets()) return false
  playSfx('success')
  ui.toast(`傀儡 ${inventory.puppets.grade} 阶`, 'success')
  return true
}

/** 青瓷催熟瓶状态:持有/佩带(随身生效) */
export function qingciState(): { owned: boolean; equipped: boolean } {
  const inventory = useInventoryStore()
  return {
    owned: inventory.artifacts.some(a => a.defId === QINGCI_ARTIFACT_ID),
    equipped: inventory.currentArtifacts.some(a => a.defId === QINGCI_ARTIFACT_ID)
  }
}

/** 灵药园下种:耗同品灵草作种,品阶随当前境界 */
export function plantGarden(plotIdx: number): boolean {
  const player = usePlayerStore()
  const dongfu = useDongfuStore()
  const resources = useResourcesStore()
  const ui = useUiStore()
  const plot = dongfu.garden[plotIdx]
  if (!plot || plot.grade > 0) return false
  const grade = herbGradeOfMajor(player.major)
  if (!resources.hasHerb(grade, GARDEN_SEED_COST)) {
    ui.toast(`${HERB_GRADE_SHORT[grade]}灵草尚差 ${GARDEN_SEED_COST - resources.herbOf(grade)}`, 'warn')
    return false
  }
  resources.spendHerb(grade, GARDEN_SEED_COST)
  dongfu.garden = dongfu.garden.map((g, i) => (i === plotIdx ? { grade, growthSec: 0 } : g))
  playSfx('success')
  ui.toast('已下种', 'success')
  return true
}

/** 灵药园收获:熟了才收,入 resources.herbByGrade 供炼丹 */
export function harvestGarden(plotIdx: number): boolean {
  const dongfu = useDongfuStore()
  const resources = useResourcesStore()
  const ui = useUiStore()
  const plot = dongfu.garden[plotIdx]
  if (!plot || plot.grade <= 0 || plot.growthSec < GARDEN_GROW_SEC) return false
  const grade = plot.grade as HerbGrade
  const amount = GARDEN_YIELD + (qingciState().equipped ? 2 : 0)
  resources.addHerb(grade, amount)
  dongfu.garden = dongfu.garden.map((g, i) => (i === plotIdx ? { grade: 0, growthSec: 0 } : g))
  playSfx('success')
  ui.toast(`${HERB_GRADE_SHORT[grade]}灵草 +${amount}`, 'success')
  return true
}

/** 制一张灵符:耗当前境品灵草 + 灵石 */
export function craftTalisman(id: string): boolean {
  const player = usePlayerStore()
  const inventory = useInventoryStore()
  const resources = useResourcesStore()
  const ui = useUiStore()
  const def = talismanDef(id)
  if (!def) return false
  const grade = herbGradeOfMajor(player.major)
  if (!resources.hasHerb(grade, def.herb)) {
    ui.toast(`${HERB_GRADE_SHORT[grade]}灵草尚差 ${def.herb - resources.herbOf(grade)}`, 'warn')
    return false
  }
  const stone = stoneByTier(maxTierForMajor(player.major), def.stoneAmt)
  if (!resources.hasStone(stone)) {
    ui.toast('灵石不足', 'warn')
    return false
  }
  resources.spendHerb(grade, def.herb)
  resources.spendStone(stone)
  inventory.addTalisman(id, 1)
  playSfx('success')
  ui.toast(`制成${def.name}`, 'success')
  return true
}

/** 真战斗扣灵符库存:只扣实际燃掉的,模拟/预览不走这里 */
export function consumeTalismans(ids: readonly string[] | undefined): void {
  if (!ids || ids.length === 0) return
  const inventory = useInventoryStore()
  for (const id of ids) inventory.spendTalisman(id, 1)
}

/**
 * 第五批周期结算:分身代修 + 灵药园生长。
 * 在线 engine.advance 与离线 settleOffline 同调此口(离线传 effSec,同 dongfu.produce)。
 */
export function tickBatch5(dtSec: number): void {
  if (!Number.isFinite(dtSec) || dtSec <= 0) return
  const player = usePlayerStore()
  const dongfu = useDongfuStore()
  if (player.avatar && player.avatar.level > 0 && !player.dead) {
    const rate = avatarCultRate(player.avatar.level)
    player.gainExp(mulN(gn(player.cultPerSec * rate), dtSec))
    let { level, progressSec } = player.avatar
    progressSec += dtSec
    const cap = avatarLevelCap(player.major)
    while (level < cap && progressSec >= avatarProgressNeed(level)) {
      progressSec -= avatarProgressNeed(level)
      level += 1
    }
    if (level >= cap) progressSec = Math.min(progressSec, avatarProgressNeed(level))
    player.avatar = { level, progressSec }
  }
  const { owned, equipped } = qingciState()
  const speed = gardenSpeedMult(owned, equipped)
  if (dongfu.garden.some(g => g.grade > 0 && g.growthSec < GARDEN_GROW_SEC)) {
    dongfu.garden = dongfu.garden.map(g =>
      g.grade > 0 ? { ...g, growthSec: Math.min(GARDEN_GROW_SEC, g.growthSec + dtSec * speed) } : g
    )
  }
}

// ===== 第六批服务:宗门/拍卖/寿元/猎妖/传送阵/虫群/血脉/洞府扩建/势力 =====
function state(): Batch6State {
  return useDongfuStore().batch6
}
function set(patch: Partial<Batch6State>): void {
  const dongfu = useDongfuStore()
  dongfu.batch6 = { ...dongfu.batch6, ...patch }
}
function tierStone(amt: number) {
  return stoneByTier(maxTierForMajor(usePlayerStore().major), amt)
}
function toast(msg: string, kind: 'success' | 'warn' | 'info' = 'success'): void {
  useUiStore().toast(msg, kind)
}

// ============ 宗门 ============

export function joinSect(id: string): boolean {
  const def = sectDef(id)
  const player = usePlayerStore()
  if (!def || state().sectId) return false
  if (player.major < def.minMajor) {
    toast('境界未至', 'warn')
    return false
  }
  set({ sectId: id })
  toast(`入门${def.name}`)
  return true
}


/** 师门任务:耗灵草/玄铁交付,得贡献;与师尊沈孤鸿所在宗门文案接通 */
export function doSectTask(now = Date.now()): boolean {
  const s = state()
  if (!s.sectId) return false
  if (now < s.sectTaskReadyAt) {
    toast('师门任务冷却中', 'warn')
    return false
  }
  const resources = useResourcesStore()
  const grade = herbGradeOfMajor(usePlayerStore().major)
  if (!resources.spendHerb(grade, 10) && !resources.spendSmall('ore', 10)) {
    toast('灵草/玄铁不足', 'warn')
    return false
  }
  const gain = 15 + sectRank(s.sectTasksDone) * 5
  set({
    contribution: s.contribution + gain,
    sectTasksDone: s.sectTasksDone + 1,
    sectTaskReadyAt: now + SECT_TASK_COOLDOWN_MS
  })
  toast(`师门任务毕 · 贡献 +${gain}`)
  return true
}

export function sectExchange(id: string): boolean {
  const item = SECT_EXCHANGE.find(x => x.id === id)
  const s = state()
  if (!item || !s.sectId) return false
  if (s.contribution < item.cost) {
    toast(`贡献尚差 ${item.cost - s.contribution}`, 'warn')
    return false
  }
  const resources = useResourcesStore()
  if (item.kind === 'herb') resources.addHerb(herbGradeOfMajor(usePlayerStore().major), item.amount)
  else if (item.kind === 'pill') useInventoryStore().addPill('p_ningyuan', item.amount)
  else resources.addSmall(item.kind, item.amount)
  set({ contribution: s.contribution - item.cost })
  toast(`兑换${item.name}`)
  return true
}

/** 宗门大比:周期活动,胜率随位阶与境界,胜得贡献与灵石 */
export function sectContest(now = Date.now(), roll = Math.random()): boolean {
  const s = state()
  if (!s.sectId) return false
  if (now < s.sectContestAt + SECT_CONTEST_COOLDOWN_MS && s.sectContestAt > 0) {
    toast('大比未至', 'warn')
    return false
  }
  const winRate = Math.min(0.9, 0.45 + sectRank(s.sectTasksDone) * 0.1 + usePlayerStore().major * 0.02)
  const win = roll < winRate
  set({
    sectContestAt: now,
    sectContestWins: s.sectContestWins + (win ? 1 : 0),
    contribution: s.contribution + (win ? 80 : 15)
  })
  if (win) useResourcesStore().addStone(tierStone(120))
  toast(win ? '大比夺魁 · 贡献 +80' : '大比惜败 · 贡献 +15', win ? 'success' : 'info')
  return win
}

// ============ 拍卖会 ============

export function auctionReady(now = Date.now()): boolean {
  return now >= state().auctionAt + AUCTION_COOLDOWN_MS || state().auctionAt === 0
}

/** 出价倍率档位:1.2 / 1.8 / 2.5 / 3.2 倍起拍;高过 NPC 最高出价才拍下,低则流拍不扣费 */
export const BID_MULTS = [1.2, 1.8, 2.5, 3.2] as const

export function bidAuction(lotIdx: number, bidMult: number, now = Date.now()): boolean {
  const s = state()
  const lot = auctionLotsOf(s.auctionRound)[lotIdx]
  if (!lot) return false
  if (s.auctionBought.includes(lotIdx)) {
    toast('已拍下', 'warn')
    return false
  }
  const price = mulN(tierStone(lot.baseAmt), bidMult)
  const resources = useResourcesStore()
  if (!resources.hasStone(price)) {
    toast('灵石不足', 'warn')
    return false
  }
  if (bidMult <= npcBidMult(s.auctionRound, lotIdx)) {
    toast('被他人加价压过', 'info')
    return false
  }
  // 神兽契:已与这只结缘则不拍(不扣费);已有他兽则拍下换缘,旧缘散去
  if (lot.reward.kind === 'pet' && lot.reward.petId && usePlayerStore().petId === lot.reward.petId) {
    toast('已与它结缘', 'warn')
    return false
  }
  resources.spendStone(price)
  const r = lot.reward
  if (r.kind === 'herb') resources.addHerb(herbGradeOfMajor(usePlayerStore().major), r.amount)
  else if (r.kind === 'pill') useInventoryStore().addPill(r.pillId!, r.amount)
  else if (r.kind === 'pet' && r.petId) {
    usePlayerStore().setPet(r.petId)
    toast(`与${petDef(r.petId)?.name ?? '神兽'}结缘`, 'success')
  } else if (r.kind === 'equip') {
    // 神兵利器:当场按当前境界层级验货,品质下限神品(rank 8)
    const inst = generateEquipment(maxTierForMajor(usePlayerStore().major), rng, { minQualityRank: 8 })
    useInventoryStore().addEquipment(inst)
  } else if (r.kind === 'artifact' && r.artifactId) {
    // 灵宝已在囊中则折器灵尘,不让天价拍空
    if (!useInventoryStore().addArtifact(r.artifactId)) resources.addSmall('dust', 120)
  } else if (r.kind === 'chaos') {
    // 混沌残件化开:器灵尘 + 悟道 + 真灵精血(混沌整件不进拍卖,见 data/batch6)
    resources.addSmall('dust', 240)
    resources.addSmall('wudao', 120)
    const form = BLOOD_FORMS[s.auctionRound % BLOOD_FORMS.length]!
    set({ bloodEssence: { ...state().bloodEssence, [form.id]: (state().bloodEssence[form.id] ?? 0) + 1 } })
  } else if (r.kind === 'essence') {
    const form = BLOOD_FORMS[s.auctionRound % BLOOD_FORMS.length]!
    set({ bloodEssence: { ...state().bloodEssence, [form.id]: (state().bloodEssence[form.id] ?? 0) + r.amount } })
  } else if (r.kind === 'ore' || r.kind === 'dust' || r.kind === 'wudao') resources.addSmall(r.kind, r.amount)
  const bought = [...state().auctionBought, lotIdx]
  // 高价拍下稀有物易被盯上:被追杀层数 +1(苟道联动,传送/改头换面可消)
  const hunted = bidMult >= 2.5 ? Math.min(9, state().hunted + 1) : state().hunted
  set({ auctionBought: bought, hunted })
  toast(`拍下${lot.name} · 灵石 ${formatGN(price)}`)
  void now
  return true
}

/** 手动刷新拍品:不等冷却,立即下一场(系统冷却保留,自此重算) */
export function refreshAuction(now = Date.now()): boolean {
  set({ auctionRound: state().auctionRound + 1, auctionBought: [], auctionAt: now })
  toast('拍卖开场')
  return true
}

/** 下一场拍卖(冷却后刷新拍品轮换) */
export function nextAuction(now = Date.now()): boolean {
  if (!auctionReady(now)) {
    toast('拍卖未开场', 'warn')
    return false
  }
  set({ auctionRound: state().auctionRound + 1, auctionBought: [], auctionAt: now })
  toast('拍卖开场')
  return true
}

// ============ 寿元 ============

/** 延寿丹:耗灵草与灵石炼服,+20 载,封顶 10 枚;寿元将尽只提示不惩罚 */
export function takeLongevityPill(): boolean {
  const s = state()
  if (s.longevityPills >= LONGEVITY_PILL_MAX) {
    toast('延寿已至上限', 'warn')
    return false
  }
  const resources = useResourcesStore()
  const grade = herbGradeOfMajor(usePlayerStore().major)
  const price = tierStone(80)
  if (!resources.hasHerb(grade, 20) || !resources.hasStone(price)) {
    toast('灵草/灵石不足', 'warn')
    return false
  }
  resources.spendHerb(grade, 20)
  resources.spendStone(price)
  const player = usePlayerStore()
  player.lifespanBonusYears += LONGEVITY_PILL_YEARS
  set({ longevityPills: s.longevityPills + 1 })
  toast(`延寿 ${LONGEVITY_PILL_YEARS} 载`)
  return true
}

export function lifespanStatus(): { age: number; max: number; warn: boolean } {
  const player = usePlayerStore()
  return { age: Math.floor(player.age), max: player.lifespanMax, warn: lifespanWarn(player.age, player.lifespanMax) }
}

// ============ 海域猎妖 ============

export function seaHunt(zoneId: string, now = Date.now(), roll = Math.random()): boolean {
  const zone = SEA_ZONES.find(z => z.id === zoneId)
  const s = state()
  const player = usePlayerStore()
  if (!zone) return false
  if (player.major < zone.minMajor) {
    toast('境界未至', 'warn')
    return false
  }
  if (now < s.seaReadyAt) {
    toast('猎妖冷却中', 'warn')
    return false
  }
  const win = roll < seaWinRate(zone, player.major)
  set({
    seaReadyAt: now + SEA_COOLDOWN_MS,
    seaWins: s.seaWins + (win ? 1 : 0),
    demonCores: s.demonCores + (win ? zone.cores : 0)
  })
  if (win) {
    useResourcesStore().addStone(tierStone(30 * zone.cores))
    toast(`猎妖得胜 · 妖丹 +${zone.cores}`)
  } else toast('海妖遁走', 'info')
  return win
}

export function demonCoreCraft(recipeId: string): boolean {
  const recipe = DEMON_CORE_RECIPES.find(r => r.id === recipeId)
  const s = state()
  if (!recipe) return false
  if (s.demonCores < recipe.cores) {
    toast(`妖丹尚差 ${recipe.cores - s.demonCores}`, 'warn')
    return false
  }
  set({ demonCores: s.demonCores - recipe.cores })
  useInventoryStore().addPill(recipe.pillId, recipe.amount)
  toast(recipe.name)
  return true
}

// ============ 古传送阵 ============

export function repairPortal(): boolean {
  const s = state()
  if (s.portalStage >= 3) {
    toast('古阵已全开', 'warn')
    return false
  }
  const cost = PORTAL_REPAIR_COST[s.portalStage]!
  const resources = useResourcesStore()
  if (!resources.hasSmall('ore', cost.ore) || !resources.hasSmall('dust', cost.dust)) {
    toast('玄铁/器灵尘不足', 'warn')
    return false
  }
  resources.spendSmall('ore', cost.ore)
  resources.spendSmall('dust', cost.dust)
  set({ portalStage: s.portalStage + 1 })
  toast('传送阵修复一阶')
  return true
}

/** 传送:跨界寻宝得灵石,消解全部被追杀层数(跑路) */
export function usePortal(): boolean {
  const s = state()
  if (s.portalStage <= 0) {
    toast('传送阵未修复', 'warn')
    return false
  }
  useResourcesStore().addStone(tierStone(portalRewardAmt(s.portalStage)))
  set({ portalUses: s.portalUses + 1, hunted: 0 })
  toast('传送遁走 · 追兵甩脱')
  return true
}

// ============ 虫群培养 ============

export function feedWorms(): boolean {
  const s = state()
  const resources = useResourcesStore()
  const grade = herbGradeOfMajor(usePlayerStore().major)
  if (!resources.spendHerb(grade, WORM_FEED_HERB)) {
    toast('灵草不足', 'warn')
    return false
  }
  const feed = s.wormFeed + 1
  set({
    wormFeed: feed,
    wormCount: Math.min(WORM_MAX, s.wormCount + 2),
    wormKing: wormKingOf(feed)
  })
  toast(`虫群 ${Math.min(WORM_MAX, s.wormCount + 2)} 只`)
  return true
}

// ============ 真灵血脉 ============

/** 精血获取:海域猎妖胜场兑换 / 拍卖;此处为妖丹换精血 */
export function exchangeEssence(formId: string): boolean {
  const form = bloodFormDef(formId)
  const s = state()
  if (!form) return false
  if (s.demonCores < 3) {
    toast(`妖丹尚差 ${3 - s.demonCores}`, 'warn')
    return false
  }
  set({
    demonCores: s.demonCores - 3,
    bloodEssence: { ...s.bloodEssence, [formId]: (s.bloodEssence[formId] ?? 0) + 1 }
  })
  toast(`${form.name}精血 +1`)
  return true
}

export function activateBloodForm(formId: string | null): boolean {
  const s = state()
  if (formId === null) {
    set({ bloodForm: null })
    return true
  }
  if (!bloodFormDef(formId) || (s.bloodEssence[formId] ?? 0) < BLOOD_FORM_NEED) {
    toast(`精血未足 ${BLOOD_FORM_NEED} 滴`, 'warn')
    return false
  }
  set({ bloodForm: formId })
  toast(`惊蛰变 · ${bloodFormDef(formId)!.name}`)
  return true
}

// ============ 洞府扩建 ============

export function caveUpgradeCost(lv: number): { ore: number; stoneAmt: number } {
  return { ore: 30 * (lv + 1), stoneAmt: 50 * (lv + 1) }
}

export function upgradeCave(id: (typeof CAVE_UPGRADES)[number]['id']): boolean {
  const s = state()
  const lv = s.cave[id]
  if (lv >= CAVE_MAX_LV) {
    toast('已满级', 'warn')
    return false
  }
  const cost = caveUpgradeCost(lv)
  const resources = useResourcesStore()
  const price = tierStone(cost.stoneAmt)
  if (!resources.hasSmall('ore', cost.ore) || !resources.hasStone(price)) {
    toast('玄铁/灵石不足', 'warn')
    return false
  }
  resources.spendSmall('ore', cost.ore)
  resources.spendStone(price)
  set({ cave: { ...s.cave, [id]: lv + 1 } })
  toast('洞府扩建一阶')
  return true
}

// ============ 开宗立派 ============

export function foundFaction(): boolean {
  const s = state()
  if (s.factionLv > 0) return false
  if (usePlayerStore().major < FACTION_MIN_MAJOR) {
    toast('需化神境', 'warn')
    return false
  }
  const price = tierStone(500)
  const resources = useResourcesStore()
  if (!resources.spendStone(price)) {
    toast('灵石不足', 'warn')
    return false
  }
  set({ factionLv: 1, factionClaimAt: Date.now() })
  toast('山门草创')
  return true
}

export function recruitDisciple(): boolean {
  const s = state()
  if (s.factionLv <= 0) return false
  if (s.factionDisciples >= factionDiscipleCap(s.factionLv)) {
    toast('弟子已满', 'warn')
    return false
  }
  const price = tierStone(60)
  if (!useResourcesStore().spendStone(price)) {
    toast('灵石不足', 'warn')
    return false
  }
  set({ factionDisciples: s.factionDisciples + 1 })
  toast(`弟子 ${s.factionDisciples + 1} 人`)
  return true
}

export function upgradeFaction(): boolean {
  const s = state()
  if (s.factionLv <= 0 || s.factionLv >= FACTION_MAX_LV) return false
  const price = tierStone(400 * s.factionLv)
  if (!useResourcesStore().spendStone(price)) {
    toast('灵石不足', 'warn')
    return false
  }
  set({ factionLv: s.factionLv + 1 })
  toast('势力壮大')
  return true
}

/** 领取弟子供奉:按小时结算,封顶 24 小时(与离线口径一致) */
export function claimFactionIncome(now = Date.now()): boolean {
  const s = state()
  if (s.factionLv <= 0) return false
  const hours = Math.min(24, Math.floor((now - s.factionClaimAt) / 3600000))
  if (hours <= 0) {
    toast('供奉未至', 'info')
    return false
  }
  useResourcesStore().addStone(tierStone(factionIncomeAmt(s.factionLv, s.factionDisciples) * hours))
  set({ factionClaimAt: now })
  toast(`弟子供奉 ${hours} 时辰`)
  return true
}
