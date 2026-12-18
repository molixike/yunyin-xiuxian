/**
 * 青云遗篇(二创第四批)专项:十件套多档真进 equipMods、兑换防重复扣费、
 * 不入掉落/坊市/锻造池、苍篁剑阵联动、新功法可学分支、新灵兽出战与化形、
 * 老档 sanitize、原创专名零命中。
 */
import { beforeEach, describe, expect, it } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { usePlayerStore } from '@/stores/player'
import { useInventoryStore } from '@/stores/inventory'
import { useEndgameStore } from '@/stores/endgame'
import { useCultivationStore } from '@/stores/cultivation'
import { EQUIPMENT_TEMPLATES, equipmentTemplate } from '@/data/equipment'
import { ARTIFACTS, artifactDef } from '@/data/artifacts'
import { QINGYUN_ARTIFACT, QINGYUN_PIECES, QINGYUN_TEMPLATES } from '@/data/qingyunSet'
import { equipTemplatePool, resolveEquipStats } from './equipGen'
import { qingyunCount, qingyunSetMods } from './equipSet'
import { exchangeQingyunPiece, qingyunOwned } from './endgameService'
import { benmingMods, CANGHUANG_LINK_MODS } from '@/data/benming'
import { gongfaDef } from '@/data/gongfa'
import { branchesFor } from '@/data/gongfaBranches'
import { petDef } from '@/data/pets'
import { toNum } from '@/utils/gnum'

function givePiece(id: string): void {
  const inventory = useInventoryStore()
  const tpl = equipmentTemplate(id)!
  const uid = `uid-${id}`
  inventory.items = [
    ...inventory.items,
    { uid, templateId: id, quality: 'divine', tier: 32, level: 0, affixes: [] }
  ]
  inventory.equip(uid, tpl.slot)
}

describe('青云遗篇 · 数据与池子隔离', () => {
  beforeEach(() => setActivePinia(createPinia()))

  it('十件齐全:九装备一法宝,名字与定稿一致', () => {
    expect(QINGYUN_TEMPLATES.map(t => t.name)).toEqual([
      '苍篁听潮剑',
      '时轮宝鉴冠',
      '五岳镇山袍',
      '养剑葫芦腕',
      '流沙时漏绦',
      '雷鹏双翼履',
      '净时玉瓶坠',
      '东青神木戒',
      '断流火符'
    ])
    expect(QINGYUN_ARTIFACT.name).toBe('归墟宝鼎')
    expect(QINGYUN_PIECES).toHaveLength(10)
    for (const t of QINGYUN_TEMPLATES) {
      expect(equipmentTemplate(t.id)).toBe(t)
      expect(t.chaos).toBe(true)
      expect(t.tier).toBe(32)
    }
    expect(artifactDef(QINGYUN_ARTIFACT.id)).toBe(QINGYUN_ARTIFACT)
  })

  it('不进掉落池/坊市生成池/法宝掉落池/锻造清单', () => {
    const qyIds = new Set(QINGYUN_PIECES.map(p => p.id))
    expect(EQUIPMENT_TEMPLATES.some(t => qyIds.has(t.id))).toBe(false)
    expect(ARTIFACTS.some(a => qyIds.has(a.id))).toBe(false)
    for (let tier = 1; tier <= 32; tier += 1) {
      expect(equipTemplatePool(tier).some(t => qyIds.has(t.id)), `${tier} 阶掉落池混入青云件`).toBe(false)
    }
    // 坊市货架与随机法宝都按本体数组取池;锻造清单按 ARTIFACTS.craftable 取
    expect(ARTIFACTS.filter(a => a.craftable).some(a => qyIds.has(a.id))).toBe(false)
    expect(QINGYUN_ARTIFACT.craftable).toBeUndefined()
  })

  it('混沌平铺倍率高于同基数神品件', () => {
    const chaos = resolveEquipStats({
      uid: 'a',
      templateId: 'qy_canghuang_sword',
      quality: 'divine',
      tier: 32,
      level: 0,
      affixes: []
    })
    const divine = resolveEquipStats({
      uid: 'b',
      templateId: 'w_benyuan',
      quality: 'divine',
      tier: 32,
      level: 0,
      affixes: []
    })
    expect(toNum(chaos.flats.attack)).toBeGreaterThan(toNum(divine.flats.attack) * 1.5)
  })
})

describe('青云遗篇 · 多档套装真进 equipMods', () => {
  beforeEach(() => setActivePinia(createPinia()))

  it('3/6/10 档累进叠加,计数含随身归墟宝鼎', () => {
    const inventory = useInventoryStore()
    const ids = QINGYUN_TEMPLATES.map(t => t.id)
    givePiece(ids[0]!)
    givePiece(ids[1]!)
    expect(inventory.equipMods.attackPct ?? 0).toBe(0)
    givePiece(ids[2]!)
    expect(qingyunCount(inventory.equippedItems, [])).toBe(3)
    expect(inventory.equipMods.attackPct).toBeCloseTo(0.06, 5)
    // critRate 多来源递减:剑上 0.04 全额 + 套装 0.03 按 75% 计
    expect(inventory.equipMods.critRate).toBeCloseTo(0.04 + 0.03 * 0.75, 5)
    for (const id of ids.slice(3, 6)) givePiece(id)
    expect(inventory.equipMods.damageReduction).toBeCloseTo(0.1 + 0.06, 5)
    expect(inventory.equipMods.cultivationSpeed).toBeCloseTo(0.12 + 0.1, 5)
    for (const id of ids.slice(6)) givePiece(id)
    // 九件装备齐仍差法宝位一件,未满十档
    expect(qingyunSetMods(9).critDamage).toBeUndefined()
    inventory.addArtifact(QINGYUN_ARTIFACT.id)
    inventory.setArtifactQualityRank(QINGYUN_ARTIFACT.id, 9)
    inventory.equippedArtifacts = [QINGYUN_ARTIFACT.id]
    expect(qingyunCount(inventory.equippedItems, [QINGYUN_ARTIFACT.id])).toBe(10)
    expect(inventory.equipMods.attackPct).toBeCloseTo(0.06 + 0.1 + 0.06 * Math.sqrt(13.5), 4)
    expect(inventory.equipMods.critDamage).toBeCloseTo(0.25 + 0.15 * 0.75, 5)
    expect(inventory.equipMods.breakthroughRate).toBeCloseTo(0.03 + 0.03, 5)
  })
})

describe('青云遗篇 · 道源兑换', () => {
  beforeEach(() => setActivePinia(createPinia()))

  it('扣费发放装备件,已拥有拒兑且不再扣费', () => {
    const player = usePlayerStore()
    player.major = 9
    const endgame = useEndgameStore()
    endgame.addDaoSource(500)
    expect(exchangeQingyunPiece('qy_canghuang_sword')).toBe(true)
    expect(endgame.daoSource).toBe(400)
    expect(qingyunOwned('qy_canghuang_sword')).toBe(true)
    expect(exchangeQingyunPiece('qy_canghuang_sword')).toBe(false)
    expect(endgame.daoSource).toBe(400)
  })

  it('法宝件发放写 rank 9 混沌覆盖,道源不足拒兑', () => {
    const player = usePlayerStore()
    player.major = 9
    const endgame = useEndgameStore()
    const inventory = useInventoryStore()
    endgame.addDaoSource(50)
    expect(exchangeQingyunPiece(QINGYUN_ARTIFACT.id)).toBe(false)
    expect(endgame.daoSource).toBe(50)
    endgame.addDaoSource(100)
    expect(exchangeQingyunPiece(QINGYUN_ARTIFACT.id)).toBe(true)
    expect(endgame.daoSource).toBe(50)
    expect(inventory.effectiveRankOf(QINGYUN_ARTIFACT.id)).toBe(9)
    expect(exchangeQingyunPiece(QINGYUN_ARTIFACT.id)).toBe(false)
    expect(endgame.daoSource).toBe(50)
  })

  it('未至真仙不得兑换', () => {
    const endgame = useEndgameStore()
    endgame.addDaoSource(500)
    expect(exchangeQingyunPiece('qy_canghuang_sword')).toBe(false)
    expect(endgame.daoSource).toBe(500)
  })
})

describe('苍篁联动 · 剑阵加成', () => {
  beforeEach(() => setActivePinia(createPinia()))

  it('benmingMods:听潮剑与苍篁剑诀各一份,可叠加,未成阵不生效', () => {
    const def = artifactDef('af_qingming_jian')!
    const base = benmingMods(def, 0, 900, 0, 4, def.quality)
    const sword = benmingMods(def, 0, 900, 0, 4, def.quality, { qingyunSword: true })
    const both = benmingMods(def, 0, 900, 0, 4, def.quality, { qingyunSword: true, canghuangGongfa: true })
    expect((sword.attackPct ?? 0) - (base.attackPct ?? 0)).toBeCloseTo(CANGHUANG_LINK_MODS.attackPct!, 5)
    expect((both.attackPct ?? 0) - (base.attackPct ?? 0)).toBeCloseTo(CANGHUANG_LINK_MODS.attackPct! * 2, 5)
    const noArray = benmingMods(def, 0, 0, 0, 4, def.quality, { qingyunSword: true, canghuangGongfa: true })
    expect(noArray.attackPct ?? 0).toBe(0)
  })

  it('inventory 出口:装备听潮剑且主修苍篁剑诀时联动真进 equipMods', () => {
    const inventory = useInventoryStore()
    const cultivation = useCultivationStore()
    inventory.addArtifact('af_qingming_jian')
    inventory.equippedArtifacts = ['af_qingming_jian']
    inventory.bindBenming('af_qingming_jian', Date.now())
    inventory.benmingWarmth = 900
    inventory.benmingMajor = 4
    const before = inventory.equipMods.attackPct ?? 0
    givePiece('qy_canghuang_sword')
    const withSword = inventory.equipMods.attackPct ?? 0
    expect(withSword - before).toBeCloseTo(CANGHUANG_LINK_MODS.attackPct!, 5)
    cultivation.learn('m_canghuang')
    cultivation.equipMain('m_canghuang')
    expect(inventory.mainGongfaMirror).toBe('m_canghuang')
    expect((inventory.equipMods.attackPct ?? 0) - withSword).toBeCloseTo(CANGHUANG_LINK_MODS.attackPct!, 5)
  })
})

describe('二创第四批 · 功法与灵兽', () => {
  beforeEach(() => setActivePinia(createPinia()))

  it('六部新功法可学,各有两条分支', () => {
    const cultivation = useCultivationStore()
    for (const id of ['m_canghuang', 's_fenshen_yannian', 's_jinshen', 'x_chunlei', 's_lianshen', 'm_wuxing']) {
      expect(gongfaDef(id), id).toBeDefined()
      expect(branchesFor(id)).toHaveLength(2)
      expect(cultivation.learn(id)).toBe(true)
    }
    expect(gongfaDef('m_wuxing')?.minRealm).toBe(20)
    expect(gongfaDef('m_wuxing')?.element).toBe('chaos')
  })

  it('六只新灵兽出战生效,雪团儿神人境化形放大', () => {
    const player = usePlayerStore()
    for (const id of [
      'pet_molin_jiao',
      'pet_liuyi_shuangwu',
      'pet_shijin_chongqun',
      'pet_minghun_yuan',
      'pet_xuetuan',
      'pet_laoxie'
    ]) {
      const def = petDef(id)!
      expect(def, id).toBeDefined()
      const mods = player.petModsFor(def)
      expect(Object.keys(mods).length).toBeGreaterThanOrEqual(2)
      expect(Object.values(mods).every(v => (v ?? 0) > 0)).toBe(true)
    }
    const xuetuan = petDef('pet_xuetuan')!
    player.major = 13
    const before = player.petModsFor(xuetuan).dodgeRate!
    player.major = 14
    const after = player.petModsFor(xuetuan).dodgeRate!
    expect(after / before).toBeCloseTo(1.3, 5)
  })

  it('老档兼容:青云件与镜像字段 sanitize 不丢不崩', () => {
    const inventory = useInventoryStore()
    givePiece('qy_canghuang_sword')
    inventory.addArtifact(QINGYUN_ARTIFACT.id)
    inventory.setArtifactQualityRank(QINGYUN_ARTIFACT.id, 9)
    inventory.mainGongfaMirror = 'm_canghuang'
    inventory.sanitize()
    expect(inventory.items.some(it => it.templateId === 'qy_canghuang_sword')).toBe(true)
    expect(inventory.effectiveRankOf(QINGYUN_ARTIFACT.id)).toBe(9)
    expect(inventory.mainGongfaMirror).toBe('m_canghuang')
    inventory.mainGongfaMirror = 'ghost' as never
    inventory.sanitize()
    expect(inventory.mainGongfaMirror).toBeNull()
  })
})

describe('二创第四批 · 原创专名零命中', () => {
  it('新增代码文案不含原著专名', () => {
    const banned = [
      '韩立',
      '青竹蜂云剑',
      '掌天瓶',
      '虚天鼎',
      '风雷翅',
      '元合五极山',
      '玄天',
      '真言宝轮',
      '噬金虫',
      // 「啼魂灵猿」「惊蛰变」为仓主定稿名(2026-12-18 明确不改名),不在零命中名单
      '银月',
      '青元剑诀',
      '大衍诀',
      '明王诀',
      '惊蛰决',
      '炼神术',
      '大五行幻世诀'
    ]
    const files = [
      'src/data/qingyunSet.ts',
      'src/data/gongfa.ts',
      'src/data/gongfaBranches.ts',
      'src/data/pets.ts',
      'src/data/events.ts'
    ]
    // 只查第四批新增段落:以批次标记切分,标记之前为既有内容
    for (const file of files) {
      const src = readFileSync(resolve(__dirname, '../..', file), 'utf8')
      const idx = src.lastIndexOf('二创第四批')
      const added = file.endsWith('qingyunSet.ts') ? src : src.slice(idx)
      for (const word of banned) {
        expect(added.includes(word), `${file} 新增段含专名「${word}」`).toBe(false)
      }
    }
  })
})
