/** 强化连升 · 批量账:计划只算不扣;连升扣款/记账与计划一致;0 级计划不扣 */
import { beforeEach, describe, expect, it } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import type { EquipmentInstance, GNum } from '@/types'
import { useInventoryStore } from '@/stores/inventory'
import { useResourcesStore } from '@/stores/resources'
import { useQuestsStore } from '@/stores/quests'
import { useUiStore } from '@/stores/ui'
import { ACHIEVEMENTS } from '@/data/achievements'
import { MAIN_QUESTS } from '@/data/quests'
import { add, gn, sub, toNum } from '@/utils/gnum'
import { upgradeCost } from './formulas'
import {
  artifactCraftCost,
  benmingPromoteInfo,
  bindBenming,
  craftArtifact,
  equipLevelCap,
  equipUpgradeCost,
  gradeUpBenming,
  promoteBenming,
  upgradeBatchPlan,
  upgradeEquipment,
  upgradeEquipmentBatch,
  upgradeShortfall
} from './forge'
import { ARTIFACTS, artifactDef, artifactValue } from '@/data/artifacts'
import { BENMING_MAX_WARMTH, benmingAmplify, benmingMods, benmingWarmthLayer, swordArrayCount } from '@/data/benming'
import { usePlayerStore } from '@/stores/player'

/** 夹具:凡品 rank 0,upgradeCost 只吃 level/tier,折扣恒 0 */
function mk(uid: string, level: number): EquipmentInstance {
  return { uid, templateId: 'b_qingyun', quality: 'mortal', tier: 3, level, affixes: [] }
}

function seat(item: EquipmentInstance): void {
  useInventoryStore().items = [item]
}

function rich(): void {
  const r = useResourcesStore()
  r.dust = 1_000_000_000
  r.spiritStone = gn(1e30)
}

function costOf(lv: number): { dust: number; stone: GNum } {
  return upgradeCost(lv, 3, 0, 0)
}

/** 0..n-1 级成本累计 */
function sumUpTo(n: number): { dust: number; stone: GNum } {
  let dust = 0
  let stone = gn(0)
  for (let i = 0; i < n; i += 1) {
    dust += costOf(i).dust
    stone = add(stone, costOf(i).stone)
  }
  return { dust, stone }
}

describe('强化连升 · 批量账', () => {
  beforeEach(() => setActivePinia(createPinia()))

  it('计划只算不动手:到顶时 levels=上限、花费=各级成本之和、资源分文未动', () => {
    seat(mk('a', 0))
    rich()
    const beforeDust = useResourcesStore().dust
    const beforeStone = useResourcesStore().spiritStone
    const plan = upgradeBatchPlan('a')
    const expectTotal = sumUpTo(equipLevelCap())
    expect(plan.levels).toBe(equipLevelCap())
    expect(plan.dust).toBe(expectTotal.dust)
    expect(plan.stone).toEqual(expectTotal.stone)
    expect(plan.atCap).toBe(true)
    expect(useResourcesStore().dust).toBe(beforeDust)
    expect(useResourcesStore().spiritStone).toEqual(beforeStone)
  })

  it('余额恰够两级:levels=2、总花费=前两级之和、atCap=false', () => {
    seat(mk('b', 0))
    const r = useResourcesStore()
    r.dust = costOf(0).dust + costOf(1).dust
    r.spiritStone = gn(1e30)
    const plan = upgradeBatchPlan('b')
    expect(plan.levels).toBe(2)
    expect(plan.dust).toBe(costOf(0).dust + costOf(1).dust)
    expect(plan.stone).toEqual(add(costOf(0).stone, costOf(1).stone))
    expect(plan.atCap).toBe(false)
  })

  it('连一级都不够:levels=0、不标 atCap、零花费', () => {
    seat(mk('c', 0))
    const plan = upgradeBatchPlan('c') // 尘 0
    expect(plan.levels).toBe(0)
    expect(plan.atCap).toBe(false)
    expect(plan.dust).toBe(0)
    expect(plan.stone).toEqual(gn(0))
  })

  /*
   * uid 不在行囊里 —— 界面上的行可能来自过期快照(另一页把装备卖了 / 分解了)。
   * 变异扫描报 `if (!inst) return {...}` 改坏不红:去掉它下一句 `inst.level`
   * 会直接抛 TypeError。同型的判据在 bounty / market 那两路都已经有了。
   */
  it('计划:uid 不在行囊里则给中性计划,不抛也不报「已至上限」', () => {
    seat(mk('only', 0))
    expect(() => upgradeBatchPlan('ghost'), '过期快照算计划不该抛').not.toThrow()
    const plan = upgradeBatchPlan('ghost')
    expect(plan.levels).toBe(0)
    expect(plan.atCap, '不在行囊不是「已至上限」').toBe(false)
    expect(plan.dust).toBe(0)
    expect(plan.stone).toEqual(gn(0))
  })

  it('已至上限:levels=0 且 atCap=true(不是钱不够)', () => {
    seat(mk('d', equipLevelCap()))
    rich()
    const plan = upgradeBatchPlan('d')
    expect(plan.levels).toBe(0)
    expect(plan.atCap).toBe(true)
  })

  it('品质越高每级越贵:同阶同级不同品质,品质线的差价体现在计划里', () => {
    const mortal = mk('m1', 0)
    const excellent: EquipmentInstance = { ...mortal, uid: 'e1', quality: 'excellent' }
    seat(mortal)
    useInventoryStore().items = [mortal, excellent]
    rich()
    const pm = upgradeBatchPlan('m1')
    const pe = upgradeBatchPlan('e1')
    expect(pe.dust).toBeGreaterThan(pm.dust)
  })

  it('批量执行:一次升到位,扣款/记账与计划一致,返回升级数', () => {
    seat(mk('e', 0))
    const r = useResourcesStore()
    r.dust = costOf(0).dust + costOf(1).dust
    r.spiritStone = gn(1e30)
    const n = upgradeEquipmentBatch('e')
    expect(n).toBe(2)
    const inst = useInventoryStore().findItem('e')!
    expect(inst.level).toBe(2)
    expect(inst.invested!.dust).toBe(costOf(0).dust + costOf(1).dust)
    expect(r.dust).toBe(0)
  })

  it('批量执行:升不动时不扣一分、level 不动、返回 0', () => {
    seat(mk('f', 0))
    const r = useResourcesStore()
    r.dust = 0
    r.spiritStone = gn(0)
    expect(upgradeEquipmentBatch('f')).toBe(0)
    expect(useInventoryStore().findItem('f')!.level).toBe(0)
    expect(r.dust).toBe(0)
  })

  it('缺料写实际差额:只差一点时不是报总价', () => {
    seat(mk('g', 0))
    const r = useResourcesStore()
    const cost = costOf(0)
    r.dust = Math.max(0, cost.dust - 2)
    r.spiritStone = sub(cost.stone, gn(7))
    const gap = upgradeShortfall(cost)
    expect(gap.dust).toBe(2)
    expect(toNum(gap.stone)).toBeCloseTo(7, 6)
  })
})

describe('炼器 · 单步强化(upgradeEquipment)边界', () => {
  beforeEach(() => setActivePinia(createPinia()))

  it('成功:升一级、精确扣 dust+stone、invested 累计(分解八成返还的账本)', () => {
    seat(mk('a', 0))
    // 预先结清成就/主线:首次强化成就赏 24 石会混进差额
    useQuestsStore().$patch({ achieved: ACHIEVEMENTS.map(a => a.id), mainIdx: MAIN_QUESTS.length - 1 })
    // 灵石用 1e6:1e30 下 65 石成本被浮点精度吞掉
    const r = useResourcesStore()
    r.dust = 1_000_000
    r.spiritStone = gn(1_000_000)
    const d0 = r.dust
    const s0 = { ...r.spiritStone }
    // 预期取 equipUpgradeCost(含当前 forgeDiscount),不手写 discount=0
    const cost = equipUpgradeCost('a')!
    expect(upgradeEquipment('a')).toBe(true)
    const item = useInventoryStore().findItem('a')!
    expect(item.level).toBe(1)
    expect(r.dust).toBe(d0 - cost.dust)
    expect(toNum(sub(s0, r.spiritStone))).toBeCloseTo(toNum(cost.stone), 6)
    expect(item.invested?.dust).toBe(cost.dust)
    expect(toNum(item.invested?.stone ?? gn(0))).toBeCloseTo(toNum(cost.stone), 6)
  })

  it('到顶:返回 false、level 不动、分文不扣', () => {
    seat(mk('a', equipLevelCap()))
    rich()
    const r = useResourcesStore()
    const d0 = r.dust
    const s0 = { ...r.spiritStone }
    expect(upgradeEquipment('a')).toBe(false)
    expect(useInventoryStore().findItem('a')!.level).toBe(equipLevelCap())
    expect(r.dust).toBe(d0)
    expect(r.spiritStone).toEqual(s0)
  })

  it('未知 uid:返回 false、无副作用', () => {
    rich()
    const r = useResourcesStore()
    const d0 = r.dust
    expect(upgradeEquipment('ghost')).toBe(false)
    expect(r.dust).toBe(d0)
  })

  it('器灵尘不足:不扣、level 不动', () => {
    seat(mk('a', 0))
    const cost = costOf(0)
    const r = useResourcesStore()
    r.dust = cost.dust - 1 // 差 1 尘
    r.spiritStone = gn(1e30)
    const d0 = r.dust
    expect(upgradeEquipment('a')).toBe(false)
    expect(useInventoryStore().findItem('a')!.level).toBe(0)
    expect(r.dust).toBe(d0)
    expect(useUiStore().toasts.at(-1)?.text).toContain('尚差 1')
  })

  it('灵石不足:不扣、level 不动', () => {
    seat(mk('a', 0))
    const cost = costOf(0)
    const r = useResourcesStore()
    r.dust = 1_000_000_000
    r.spiritStone = sub(cost.stone, gn(1)) // 差 1 灵石
    const d0 = r.dust
    const s0 = { ...r.spiritStone }
    expect(upgradeEquipment('a')).toBe(false)
    expect(useInventoryStore().findItem('a')!.level).toBe(0)
    expect(r.dust).toBe(d0)
    expect(r.spiritStone).toEqual(s0)
    expect(useUiStore().toasts.at(-1)?.text).toContain('尚差 1')
  })
})

describe('强化 · 材料差额钳制', () => {
  beforeEach(() => setActivePinia(createPinia()))

  /*
   * 差额必须钳到 0:器灵尘多过所需时,负差额会一路印成「器灵尘尚差 -900」。
   */
  it('器灵尘多于所需:差额为 0,不出负数', () => {
    const r = useResourcesStore()
    r.dust = 100
    expect(upgradeShortfall({ dust: 50, stone: { m: 1, e: 0 } }).dust, '多于所需应为 0').toBe(0)
    expect(upgradeShortfall({ dust: 500, stone: { m: 1, e: 0 } }).dust, '少于所需应为差值').toBe(400)
  })
})

describe('本命法宝', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
  })

  it('金丹前不可认主,金丹起认主即随身', () => {
    const inv = useInventoryStore()
    const player = usePlayerStore()
    inv.addArtifact('af_qingming_jian', false)
    player.major = 1
    expect(bindBenming('af_qingming_jian')).toBe('locked')
    expect(inv.benmingId).toBeNull()
    player.major = 2
    expect(bindBenming('af_qingming_jian')).toBe('bound')
    expect(inv.benmingId).toBe('af_qingming_jian')
    expect(inv.equippedArtifacts).toContain('af_qingming_jian')
  })

  it('温养只在随身时累积,十层封顶,加成封顶', () => {
    const inv = useInventoryStore()
    const player = usePlayerStore()
    player.major = 2
    inv.addArtifact('af_qingming_jian', false)
    bindBenming('af_qingming_jian')
    inv.gainBenmingWarmth(250)
    expect(benmingWarmthLayer(inv.benmingWarmth)).toBe(2)
    inv.toggleArtifact('af_qingming_jian', 1)
    inv.gainBenmingWarmth(250)
    expect(inv.benmingWarmth).toBe(250)
    inv.toggleArtifact('af_qingming_jian', 1)
    inv.gainBenmingWarmth(100000)
    expect(inv.benmingWarmth).toBe(BENMING_MAX_WARMTH)
    expect(benmingAmplify(inv.benmingWarmth, 3)).toBeCloseTo(0.25)
  })

  it('剑阵三档:境界与温养层双门槛,非剑类不成阵', () => {
    const sword = artifactDef('af_qingming_jian')!
    const shield = artifactDef('af_xuangui_neijia')!
    expect(swordArrayCount(sword, 2, 299)).toBe(0)
    expect(swordArrayCount(sword, 2, 300)).toBe(12)
    expect(swordArrayCount(sword, 3, 600)).toBe(24)
    expect(swordArrayCount(sword, 4, 900)).toBe(36)
    expect(swordArrayCount(sword, 2, 1000)).toBe(12)
    expect(swordArrayCount(shield, 4, 1000)).toBe(0)
    // 混沌灵宝剑阵 72 口:须真仙境+温养 9 层,神品不进此档
    expect(swordArrayCount(sword, 9, 900, 9)).toBe(72)
    expect(swordArrayCount(sword, 9, 900, 8)).toBe(36)
    expect(swordArrayCount(sword, 9, 800, 9)).toBe(24)
    const mods = benmingMods(sword, 0, 900, 0, 4)
    expect(mods.attackPct ?? 0).toBeGreaterThan(0.1)
    expect(mods.critRate ?? 0).toBeGreaterThanOrEqual(0.04)
  })

  it('换本命:冷却内拒绝,冷却后温养散去大半升阶归零', () => {
    const inv = useInventoryStore()
    const player = usePlayerStore()
    player.major = 3
    inv.addArtifact('af_qingming_jian', false)
    inv.addArtifact('af_xuangui_neijia', false)
    const t0 = 1_000_000_000
    expect(bindBenming('af_qingming_jian', t0)).toBe('bound')
    inv.benmingWarmth = 800
    inv.benmingGrade = 2
    expect(bindBenming('af_xuangui_neijia', t0 + 1000)).toBe('swapped')
    expect(inv.benmingWarmth).toBe(200)
    expect(inv.benmingGrade).toBe(0)
    expect(bindBenming('af_qingming_jian', t0 + 2000)).toBe('cooldown')
    expect(inv.benmingId).toBe('af_xuangui_neijia')
  })

  it('祭炼升阶扣玄铁/器灵尘/灵石,满三阶止', () => {
    const inv = useInventoryStore()
    const player = usePlayerStore()
    const res = useResourcesStore()
    player.major = 2
    inv.addArtifact('af_qingming_jian', false)
    bindBenming('af_qingming_jian')
    expect(gradeUpBenming()).toBe(false)
    res.addSmall('ore', 1000)
    res.addSmall('dust', 1000)
    res.addStone(gn(1e12))
    expect(gradeUpBenming()).toBe(true)
    expect(inv.benmingGrade).toBe(1)
    expect(gradeUpBenming()).toBe(true)
    expect(gradeUpBenming()).toBe(true)
    expect(gradeUpBenming()).toBe(false)
    expect(inv.benmingGrade).toBe(3)
  })

  it('老档兼容:无本命字段走默认,坏值 sanitize 归零不清法宝', () => {
    const inv = useInventoryStore()
    expect(inv.benmingId).toBeNull()
    inv.addArtifact('af_qingming_jian')
    inv.benmingId = 'af_not_exist'
    inv.benmingWarmth = 1e300
    inv.benmingGrade = 99
    inv.sanitize()
    expect(inv.benmingId).toBeNull()
    expect(inv.benmingWarmth).toBe(0)
    expect(inv.benmingGrade).toBe(0)
    expect(inv.artifacts.some(a => a.defId === 'af_qingming_jian')).toBe(true)
  })

  it('轮回清除本命', () => {
    const inv = useInventoryStore()
    const player = usePlayerStore()
    player.major = 2
    inv.addArtifact('af_qingming_jian', false)
    bindBenming('af_qingming_jian')
    inv.clearBenming()
    expect(inv.benmingId).toBeNull()
    expect(inv.benmingWarmth).toBe(0)
  })

  it('二创法宝可锻造:扣料入囊,重复锻造拒绝,老法宝不可锻造', () => {
    const inv = useInventoryStore()
    const res = useResourcesStore()
    expect(artifactCraftCost('af_muyu')).toBeNull()
    expect(craftArtifact('af_qingming_jian')).toBe(false)
    res.addSmall('ore', 1000)
    res.addSmall('dust', 1000)
    res.addStone(gn(1e12))
    expect(craftArtifact('af_qingming_jian')).toBe(true)
    expect(inv.artifacts.some(a => a.defId === 'af_qingming_jian')).toBe(true)
    expect(craftArtifact('af_qingming_jian')).toBe(false)
  })

  /** 升品夹具:元婴认主青冥剑匣(良品),温养 6 层、祭炼圆满、材料管够 */
  function promoteReady() {
    const inv = useInventoryStore()
    const player = usePlayerStore()
    const res = useResourcesStore()
    player.major = 3
    inv.addArtifact('af_qingming_jian', false)
    bindBenming('af_qingming_jian')
    inv.benmingWarmth = 620
    inv.benmingGrade = 3
    res.addSmall('ore', 100000)
    res.addSmall('dust', 100000)
    res.addStone(gn(1e15))
    return { inv, player, res }
  }

  it('升品:良→精扣费,祭炼归零,温养散三成,数值按新品阶放大', () => {
    const { inv, res } = promoteReady()
    const def = artifactDef('af_qingming_jian')!
    const before = artifactValue(def, 0, inv.effectiveQualityOf(def.id)).passive.attackPct!
    const oreBefore = res.ore
    const info = benmingPromoteInfo()!
    expect(info.missing).toEqual([])
    expect(info.req.rank).toBe(2)
    expect(promoteBenming()).toBe(true)
    expect(inv.effectiveQualityOf(def.id)).toBe('excellent')
    expect(inv.benmingGrade).toBe(0)
    expect(inv.benmingWarmth).toBe(Math.floor(620 * 0.7))
    expect(res.ore).toBe(oreBefore - info.cost.ore)
    const after = artifactValue(def, 0, inv.effectiveQualityOf(def.id)).passive.attackPct!
    expect(after).toBeGreaterThan(before)
    // 属性汇总同口径:随身被动已含升品放大
    expect(inv.equipMods.attackPct ?? 0).toBeGreaterThan(after)
  })

  it('升品门槛逐项拦截:境界/温养/祭炼/材料', () => {
    const { inv, player, res } = promoteReady()
    inv.benmingGrade = 2
    expect(benmingPromoteInfo()!.missing).toContain('祭炼圆满')
    expect(promoteBenming()).toBe(false)
    inv.benmingGrade = 3
    inv.benmingWarmth = 400
    expect(benmingPromoteInfo()!.missing).toContain('温养 5 层')
    inv.benmingWarmth = 620
    player.major = 1
    expect(benmingPromoteInfo()!.missing).toContain('金丹境')
    player.major = 3
    res.ore = 0
    expect(benmingPromoteInfo()!.missing.some(m => m.startsWith('玄铁尚差'))).toBe(true)
    expect(inv.effectiveRankOf('af_qingming_jian')).toBe(1)
  })

  it('升品一路到混沌灵宝封顶:每档重祭圆满,混沌后无下一档', () => {
    const { inv, player } = promoteReady()
    player.major = 14
    for (let rank = 2; rank <= 9; rank += 1) {
      inv.benmingWarmth = 1000
      inv.benmingGrade = 3
      expect(promoteBenming(), `升至 rank ${rank}`).toBe(true)
      expect(inv.effectiveRankOf('af_qingming_jian')).toBe(rank)
    }
    // 混沌灵宝不在九档表内:组件口径回落神品,数值走 rank
    expect(inv.effectiveQualityOf('af_qingming_jian')).toBe('divine')
    const def = artifactDef('af_qingming_jian')!
    const chaos = artifactValue(def, 9, 9).passive.attackPct!
    const divine = artifactValue(def, 9, 8).passive.attackPct!
    expect(chaos).toBeGreaterThan(divine)
    inv.benmingWarmth = 1000
    inv.benmingGrade = 3
    expect(benmingPromoteInfo()).toBeNull()
    expect(promoteBenming()).toBe(false)
  })

  it('混沌灵宝门槛:神品本命须神人境+温养十层+祭炼圆满', () => {
    const { inv, player } = promoteReady()
    inv.artifactQualityRank = { af_qingming_jian: 8 }
    player.major = 9
    inv.benmingWarmth = 1000
    inv.benmingGrade = 3
    expect(benmingPromoteInfo()!.req.rank).toBe(9)
    expect(benmingPromoteInfo()!.missing).toContain('神人境')
    expect(promoteBenming()).toBe(false)
    player.major = 14
    inv.benmingWarmth = 900
    expect(benmingPromoteInfo()!.missing).toContain('温养 10 层')
    inv.benmingWarmth = 1000
    inv.benmingGrade = 2
    expect(benmingPromoteInfo()!.missing).toContain('祭炼圆满')
    inv.benmingGrade = 3
    expect(benmingPromoteInfo()!.missing).toEqual([])
    expect(promoteBenming()).toBe(true)
    expect(inv.effectiveRankOf('af_qingming_jian')).toBe(9)
    expect(inv.benmingGrade).toBe(0)
  })

  it('混沌灵宝不进掉落池:九档表不变,无法宝出生即混沌', async () => {
    const { QUALITIES } = await import('@/data/qualities')
    expect(QUALITIES.length).toBe(9)
    expect(Math.max(...QUALITIES.map(q => q.rank))).toBe(8)
    expect(ARTIFACTS.every(a => QUALITIES.some(q => q.id === a.quality))).toBe(true)
  })

  it('升品记在法宝本身:换主保留,重新认主仍在;轮回清除', () => {
    const { inv, player } = promoteReady()
    player.major = 3
    inv.addArtifact('af_xuangui_neijia', false)
    expect(promoteBenming()).toBe(true)
    const t0 = 2_000_000_000
    expect(bindBenming('af_xuangui_neijia', t0)).toBe('swapped')
    expect(inv.effectiveQualityOf('af_qingming_jian')).toBe('excellent')
    expect(bindBenming('af_qingming_jian', t0 + 4 * 24 * 3600 * 1000)).toBe('swapped')
    expect(inv.effectiveQualityOf('af_qingming_jian')).toBe('excellent')
    inv.clearBenming()
    expect(inv.artifactQualityRank).toEqual({})
    expect(inv.effectiveQualityOf('af_qingming_jian')).toBe('fine')
  })

  it('升品老档兼容与 sanitize:无字段走出生品阶,坏值夹界不清法宝', () => {
    const inv = useInventoryStore()
    inv.addArtifact('af_qingming_jian')
    expect(inv.effectiveQualityOf('af_qingming_jian')).toBe('fine')
    inv.artifactQualityRank = {
      af_qingming_jian: 99,
      af_not_exist: 8,
      af_xuangui_neijia: 5
    }
    inv.sanitize()
    // 越界夹到混沌灵宝;未知 id 与未拥有件丢弃;法宝本身不清
    expect(inv.artifactQualityRank).toEqual({ af_qingming_jian: 9 })
    expect(inv.artifacts.some(a => a.defId === 'af_qingming_jian')).toBe(true)
    inv.artifactQualityRank = { af_qingming_jian: 0 }
    inv.sanitize()
    expect(inv.artifactQualityRank).toEqual({})
    expect(inv.effectiveQualityOf('af_qingming_jian')).toBe('fine')
  })

  it('法宝扩充:76 件,二创可锻造 17 件,攻防遁困辅齐全', () => {
    expect(ARTIFACTS.length).toBe(76)
    const craftable = ARTIFACTS.filter(a => a.craftable)
    expect(craftable.length).toBe(17)
    const kinds = new Set(craftable.map(a => a.kind))
    for (const k of ['sword', 'puppet', 'array', 'talisman', 'armor', 'escape', 'spirit', 'support']) {
      expect(kinds.has(k as never)).toBe(true)
    }
  })
})
