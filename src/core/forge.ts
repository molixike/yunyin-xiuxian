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
import { herbGradeOfMajor, HERB_GRADE_SHORT, type HerbGrade } from '@/data/herbGrades'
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
