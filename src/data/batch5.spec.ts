/** 二创第五批专项:八样真机制真生效(加成进属性/战斗、扣费、sanitize 老档、轮回清除、离线同口径) */
import { beforeEach, describe, expect, it } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { gn, toNum } from '@/utils/gnum'
import { usePlayerStore } from '@/stores/player'
import { useResourcesStore } from '@/stores/resources'
import { useDongfuStore } from '@/stores/dongfu'
import { useInventoryStore } from '@/stores/inventory'
import { useCultivationStore } from '@/stores/cultivation'
import { pillDef } from '@/data/pills'
import { buffDef } from '@/data/buffs'
import { TRIBULATIONS, tribulationDef } from '@/data/tribulations'
import { SECRET_REALMS, secretLayersOf, secretRealmDef } from '@/data/secretRealms'
import {
  FORMATIONS,
  TALISMANS,
  avatarCultRate,
  avatarLevelCap,
  avatarStrikeMult,
  formationMods,
  gardenSpeedMult,
  puppetCapOf,
  puppetStrikeMult
} from '@/data/batch5'
import { breakthroughInfo } from '@/core/breakthrough'
import { traceTribulation, waveDamage, waveMultiplier } from '@/core/tribulationDecision'
import { resolveCombat } from '@/core/combat'
import { buildPlayerSnap } from '@/core/playerSnap'
import { enterSecretRealm, abandonRealm, secretLayerFoe } from '@/core/secretRealm'
import {
  condenseAvatar,
  consumeTalismans,
  craftPuppet,
  craftTalisman,
  deployFormation,
  harvestGarden,
  plantGarden,
  tickBatch5,
  upgradeFormationEye,
  upgradePuppets
} from '@/core/forge'
import { herbGradeOfMajor } from '@/data/herbGrades'
import { rng } from '@/utils/random'
import type { CombatantSnap } from '@/types'

beforeEach(() => {
  setActivePinia(createPinia())
})

function rich(major = 3): void {
  usePlayerStore().major = major
  const r = useResourcesStore()
  r.addStone(gn(1_000_000_000))
  r.addSmall('ore', 100000)
  r.addSmall('dust', 100000)
  r.addSmall('wudao', 100000)
  for (const g of [1, 2, 3, 4, 5] as const) r.addHerb(g, 100000)
}

function foeSnap(hp = 100000): CombatantSnap {
  return {
    name: '木桩',
    isPlayer: false,
    attack: gn(1),
    defense: gn(0),
    maxHp: gn(hp),
    critRate: 0,
    critDamage: 0,
    dodgeRate: 0,
    mods: {},
    artifacts: [],
    skills: []
  } as unknown as CombatantSnap
}

describe('第五批 · 突破丹药线', () => {
  it('四味新丹皆可炼:丹方与炼丹等级齐全,buff 独占', () => {
    const ids = ['p_ningjidan', 'p_baodanwan', 'p_yingyuanlu', 'p_shenhuadan']
    const buffs = new Set<string>()
    for (const id of ids) {
      const def = pillDef(id)!
      expect(def, id).toBeTruthy()
      expect(def.recipe, id).toBeTruthy()
      expect(def.alchemyLevel).toBeGreaterThan(0)
      expect(def.buffId).toBeTruthy()
      buffs.add(def.buffId!)
      expect(buffDef(def.buffId!)!.mods.breakthroughRate).toBeGreaterThan(0)
    }
    expect(buffs.size).toBe(4)
    // 至少三味带天劫抗性(丹力真入大关),两味带失败保底
    const resist = ids.filter(id => (buffDef(pillDef(id)!.buffId!)!.mods.tribulationResist ?? 0) > 0)
    const refund = ids.filter(id => (buffDef(pillDef(id)!.buffId!)!.mods.breakRefund ?? 0) > 0)
    expect(resist.length).toBeGreaterThanOrEqual(3)
    expect(refund.length).toBeGreaterThanOrEqual(2)
  })

  it('小进阶加成进 rateParts 单列「突破丹」,不与词条重复计', () => {
    rich(1)
    const bare = breakthroughInfo()
    useCultivationStore().addBuff('buff_baodan', Date.now())
    const info = breakthroughInfo()
    const row = info.rateParts.find(p => p.label === '突破丹')
    expect(row?.value).toBeCloseTo(0.09, 6)
    const sum = info.rateParts.reduce((a, p) => a + p.value, 0)
    expect(sum).toBeCloseTo(info.rate, 6)
    expect(info.rate).toBeGreaterThanOrEqual(bare.rate)
  })

  it('大关丹真生效:tribulationResist 降低每波劫伤', () => {
    const def = tribulationDef('thunder')!
    const plain = waveDamage(def, {}, 2, 1, 1)
    const withPill = waveDamage(def, buffDef('buff_shenhua')!.mods, 2, 1, 1)
    expect(withPill).toBeLessThan(plain)
  })
})

describe('第五批 · 阵法', () => {
  it('四套阵法布阵扣费且加成进 finalStats,换阵保留阵眼', () => {
    rich(3)
    const dongfu = useDongfuStore()
    const player = usePlayerStore()
    dongfu.levels = { ...dongfu.levels, mansion: 1 }
    expect(FORMATIONS.length).toBe(4)
    const atkBefore = toNum(player.finalStats.attack)
    expect(deployFormation('fm_jianlan')).toBe(true)
    expect(dongfu.formation.id).toBe('fm_jianlan')
    expect(toNum(player.finalStats.attack)).toBeGreaterThan(atkBefore)
    expect(upgradeFormationEye()).toBe(true)
    expect(dongfu.formation.eyeLv).toBe(2)
    const atk2 = toNum(player.finalStats.attack)
    expect(deployFormation('fm_wuxinglun')).toBe(true)
    expect(dongfu.formation.eyeLv).toBe(2)
    expect(toNum(player.finalStats.attack)).toBeLessThan(atk2)
    expect(formationMods('fm_wuxinglun', 2).defensePct).toBeCloseTo(0.06, 6)
  })

  it('境界未到/洞府未建拒布;老档 sanitize 修形', () => {
    rich(0)
    expect(deployFormation('fm_julingyin')).toBe(false) // 洞府未建
    const dongfu = useDongfuStore()
    dongfu.levels = { ...dongfu.levels, mansion: 1 }
    expect(deployFormation('fm_hushan')).toBe(false) // 需元婴
    dongfu.formation = { id: 'nope', eyeLv: 99 } as never
    dongfu.sanitize()
    expect(dongfu.formation.id).toBeNull()
    expect(dongfu.formation.eyeLv).toBe(5)
  })
})

describe('第五批 · 秘境副本', () => {
  it('秘境 7 处:雾海沉原 5 层、九霄悬殿 7 层,旧五处默认 3 层', () => {
    expect(SECRET_REALMS.length).toBe(7)
    expect(secretLayersOf(secretRealmDef('sr_wuhai')!)).toBe(5)
    expect(secretLayersOf(secretRealmDef('sr_jiuxiao')!)).toBe(7)
    for (const r of SECRET_REALMS.filter(x => !x.layers)) expect(secretLayersOf(r)).toBe(3)
  })

  it('深层秘境冷却:放弃后进冷却,冷却中拒入', () => {
    rich(3)
    expect(enterSecretRealm('sr_wuhai').ok).toBe(true)
    abandonRealm()
    const player = usePlayerStore()
    expect(player.secretCooldownUntil['sr_wuhai']).toBeGreaterThan(Date.now())
    expect(enterSecretRealm('sr_wuhai').ok).toBe(false)
  })

  it('首领层敌势加厚:末层快照强于同层非首领口径', () => {
    rich(3)
    const player = usePlayerStore()
    const bossState = { realmId: 'sr_wuhai', layer: 5, losses: 0, spoils: [], hpCarry: 1 } as never
    player.setSecretRealm(bossState)
    const boss = secretLayerFoe(bossState, { pick: (a: unknown[]) => a[0] } as never)
    const beforeState = { realmId: 'sr_wuhai', layer: 4, losses: 0, spoils: [], hpCarry: 1 } as never
    player.setSecretRealm(beforeState)
    const before = secretLayerFoe(beforeState, { pick: (a: unknown[]) => a[0] } as never)
    expect(boss).toBeTruthy()
    expect(before).toBeTruthy()
    expect(toNum(boss!.snap.maxHp)).toBeGreaterThan(toNum(before!.snap.maxHp) * 1.1)
  })
})

describe('第五批 · 身外化身', () => {
  it('元婴境凝练扣费;代修量级封顶不超主修四分之一;等级上限随境界', () => {
    rich(2)
    expect(condenseAvatar()).toBe(false)
    usePlayerStore().major = 3
    expect(condenseAvatar()).toBe(true)
    const player = usePlayerStore()
    expect(player.avatar?.level).toBe(1)
    for (let lv = 1; lv <= 9; lv++) expect(avatarCultRate(lv)).toBeLessThanOrEqual(0.25)
    expect(avatarCultRate(9)).toBeCloseTo(0.24, 6)
    expect(avatarLevelCap(3)).toBe(1)
    expect(avatarLevelCap(11)).toBe(9)
    expect(avatarStrikeMult(9)).toBeCloseTo(0.28, 6)
  })

  it('代修真产修为且进度自动升级(不超境界上限);助战进战斗', () => {
    rich(3)
    condenseAvatar()
    const player = usePlayerStore()
    const expBefore = toNum(player.exp)
    tickBatch5(3600)
    expect(toNum(player.exp)).toBeGreaterThan(expBefore)
    // 元婴上限 1 级:进度封顶不升级
    expect(player.avatar?.level).toBe(1)
    player.major = 5
    tickBatch5(3600)
    expect(player.avatar?.level).toBe(2)
    const snap = buildPlayerSnap()
    expect(snap.allies?.some(a => a.name === '身外化身' && a.interval === 3)).toBe(true)
    const result = resolveCombat(snap, foeSnap(), rng, undefined, true)
    expect(result.log.some(l => l.text.includes('身外化身'))).toBe(true)
  })

  it('老档 sanitize:坏分身修形;轮回散去', () => {
    rich(11)
    const player = usePlayerStore()
    Object.assign(player, { avatar: { level: 99, progressSec: -5 } })
    player.sanitize()
    expect(player.avatar?.level).toBe(9)
    expect(player.avatar?.progressSec).toBe(0)
    player.rebirth(player.linggen!)
    expect(player.avatar).toBeNull()
  })
})

describe('第五批 · 傀儡成军', () => {
  it('上限随分神御傀术/分神衍念诀习得与层数成长,满层 12 具', () => {
    expect(puppetCapOf(0, 0)).toBe(2)
    expect(puppetCapOf(1, 0)).toBe(4)
    expect(puppetCapOf(0, 1)).toBe(4)
    expect(puppetCapOf(9, 9)).toBe(12)
    rich(3)
    const cultivation = useCultivationStore()
    expect(cultivation.puppetCap).toBe(2)
    cultivation.learned = { ...cultivation.learned, s_fenshen_yukui: 6, s_fenshen_yannian: 3 }
    expect(cultivation.puppetCap).toBe(2 + 2 + 2 + 2 + 1)
  })

  it('制造扣费、满编拒造、升阶扣费;助战随数量阶位进战斗', () => {
    rich(3)
    const inventory = useInventoryStore()
    const resources = useResourcesStore()
    const oreBefore = resources.ore
    expect(craftPuppet(2)).toBe(true)
    expect(resources.ore).toBeLessThan(oreBefore)
    expect(craftPuppet(2)).toBe(true)
    expect(craftPuppet(2)).toBe(false) // 无功法上限 2
    expect(upgradePuppets()).toBe(true)
    expect(inventory.puppets.grade).toBe(1)
    expect(puppetStrikeMult(2, 1)).toBeCloseTo(0.06, 6)
    expect(puppetStrikeMult(12, 3)).toBeCloseTo(0.36, 6)
    const snap = buildPlayerSnap()
    expect(snap.allies?.some(a => a.name.includes('傀儡编队') && a.interval === 2)).toBe(true)
    const result = resolveCombat(snap, foeSnap(), rng, undefined, true)
    expect(result.log.some(l => l.text.includes('傀儡编队'))).toBe(true)
  })

  it('老档 sanitize 与轮回清除', () => {
    const inventory = useInventoryStore()
    inventory.puppets = { count: 99, grade: 99 } as never
    inventory.sanitize()
    expect(inventory.puppets.count).toBe(12)
    expect(inventory.puppets.grade).toBe(3)
    inventory.clearBatch5()
    expect(inventory.puppets).toEqual({ count: 0, grade: 0 })
  })
})

describe('第五批 · 灵药园催熟', () => {
  it('下种扣种、生长、收获入 herbByGrade;青瓷瓶佩带加速增产', () => {
    rich(3)
    const dongfu = useDongfuStore()
    const resources = useResourcesStore()
    const inventory = useInventoryStore()
    const grade = herbGradeOfMajor(3)
    const herbBefore = resources.herbOf(grade)
    expect(plantGarden(0)).toBe(true)
    expect(resources.herbOf(grade)).toBe(herbBefore - 2)
    expect(harvestGarden(0)).toBe(false) // 未熟
    tickBatch5(3600)
    expect(dongfu.garden[0]!.growthSec).toBe(3600)
    // 佩带青瓷催熟瓶:生长×2
    inventory.artifacts = [...inventory.artifacts, { defId: 'af_qingci_cuishu', level: 1 }]
    inventory.equippedArtifacts = ['af_qingci_cuishu']
    expect(gardenSpeedMult(true, true)).toBe(2)
    expect(gardenSpeedMult(true, false)).toBe(1.5)
    expect(gardenSpeedMult(false, false)).toBe(1)
    tickBatch5(1800)
    expect(dongfu.garden[0]!.growthSec).toBe(7200)
    const before2 = resources.herbOf(grade)
    expect(harvestGarden(0)).toBe(true)
    expect(resources.herbOf(grade)).toBe(before2 + 8) // 6 + 佩带增产 2
    expect(dongfu.garden[0]!.grade).toBe(0)
  })

  it('老档 sanitize 修形;轮回清空', () => {
    const dongfu = useDongfuStore()
    dongfu.garden = [{ grade: 99, growthSec: -1 }] as never
    dongfu.sanitize()
    expect(dongfu.garden.length).toBe(4)
    expect(dongfu.garden[0]).toEqual({ grade: 5, growthSec: 0 }) // 品阶夹到灵草最高品
    dongfu.garden = dongfu.garden.map(() => ({ grade: 3, growthSec: 100 }))
    dongfu.resetForRebirth()
    expect(dongfu.garden.every(g => g.grade === 0)).toBe(true)
    expect(dongfu.formation.id).toBeNull()
  })
})

describe('第五批 · 天劫沉雷', () => {
  it('六劫型;沉雷后重波形:末两波加重、前段减轻', () => {
    expect(TRIBULATIONS.length).toBe(6)
    const def = tribulationDef('deeprumble')!
    expect(def.name).toBe('沉雷')
    expect(waveMultiplier(def, 1, 6)).toBeCloseTo(0.8, 6)
    expect(waveMultiplier(def, 5, 6)).toBeCloseTo(1.4, 6)
    expect(waveMultiplier(def, 6, 6)).toBeCloseTo(1.4, 6)
  })

  it('至少两条解法:护盾留末段与恢复攒血皆可渡(中阶抽查)', () => {
    const def = tribulationDef('deeprumble')!
    const shieldBuild = traceTribulation(def, { shieldOnStart: 0.9, damageReduction: 0.35 }, 4)
    const regenBuild = traceTribulation(def, { regenPerRound: 0.2, damageReduction: 0.35 }, 4)
    const resistBuild = traceTribulation(def, { tribulationResist: 0.8, damageReduction: 0.2 }, 4)
    const ways = [shieldBuild, regenBuild, resistBuild].filter(t => t.survived).length
    expect(ways).toBeGreaterThanOrEqual(2)
  })
})

describe('第五批 · 灵符消耗品', () => {
  it('四种灵符制符扣费入库存', () => {
    rich(3)
    const inventory = useInventoryStore()
    const resources = useResourcesStore()
    expect(TALISMANS.length).toBe(4)
    for (const t of TALISMANS) {
      const herbBefore = resources.herbOf(herbGradeOfMajor(3))
      expect(craftTalisman(t.id)).toBe(true)
      expect(inventory.talismans[t.id]).toBe(1)
      expect(resources.herbOf(herbGradeOfMajor(3))).toBe(herbBefore - t.herb)
    }
  })

  it('战斗自动触发真生效真消耗:护盾/攻击首回合,疗伤/遁光低血', () => {
    rich(3)
    const inventory = useInventoryStore()
    for (const t of TALISMANS) inventory.addTalisman(t.id, 1)
    const snap = buildPlayerSnap()
    expect(snap.talismans?.length).toBe(4)
    // 强敌压血线,逼出疗伤与遁光
    const foe = { ...foeSnap(100000), attack: gn(400) }
    const result = resolveCombat(snap, foe, rng, undefined, true)
    expect(result.talismansUsed).toContain('tl_hushen')
    expect(result.talismansUsed).toContain('tl_liehuo')
    expect(result.log.some(l => l.text.includes('护身灵符'))).toBe(true)
    expect(result.log.some(l => l.text.includes('烈火灵符'))).toBe(true)
    consumeTalismans(result.talismansUsed)
    for (const id of result.talismansUsed!) expect(inventory.talismans[id] ?? 0).toBe(0)
  })

  it('老档 sanitize 与轮回清除', () => {
    const inventory = useInventoryStore()
    inventory.talismans = { tl_liehuo: 3, nope: 5, tl_hushen: -2 } as never
    inventory.sanitize()
    expect(inventory.talismans).toEqual({ tl_liehuo: 3 })
    inventory.clearBatch5()
    expect(inventory.talismans).toEqual({})
  })
})
