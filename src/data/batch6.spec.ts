/** 二创第六批专项:十样真机制真生效(加成进属性、扣费、sanitize 老档、轮回清除) */
import { beforeEach, describe, expect, it } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { gn } from '@/utils/gnum'
import { usePlayerStore } from '@/stores/player'
import { useResourcesStore } from '@/stores/resources'
import { useDongfuStore } from '@/stores/dongfu'
import { useInventoryStore } from '@/stores/inventory'
import { EVENTS } from '@/data/events'
import {
  BLOOD_FORMS,
  SEA_ZONES,
  SECTS,
  AUCTION_RARE_LOTS,
  AUCTION_ULTRA_LOTS,
  auctionLotsOf,
  batch6Mods,
  defaultBatch6,
  lifespanWarn,
  npcBidMult,
  sanitizeBatch6,
  seaWinRate,
  sectRank,
  wormKingOf,
  wormMult
} from '@/data/batch6'
import {
  activateBloodForm,
  bidAuction,
  claimFactionIncome,
  demonCoreCraft,
  doSectTask,
  exchangeEssence,
  feedWorms,
  foundFaction,
  joinSect,
  nextAuction,
  recruitDisciple,
  repairPortal,
  seaHunt,
  sectContest,
  sectExchange,
  takeLongevityPill,
  upgradeCave,
  upgradeFaction,
  usePortal
} from '@/core/forge'

beforeEach(() => {
  setActivePinia(createPinia())
})

function rich(major = 4): void {
  usePlayerStore().major = major
  const r = useResourcesStore()
  r.addStone(gn(1_000_000_000_000))
  r.addSmall('ore', 100000)
  r.addSmall('dust', 100000)
  r.addSmall('wudao', 100000)
  for (const g of [1, 2, 3, 4, 5] as const) r.addHerb(g, 100000)
}

describe('第六批 · 宗门', () => {
  it('入门/师门任务/贡献兑换/大比/位阶加成进 finalStats', () => {
    rich(2)
    const dongfu = useDongfuStore()
    expect(joinSect('sect_canglan')).toBe(true)
    expect(joinSect('sect_qingnang')).toBe(false)
    const atk0 = usePlayerStore().finalStats.mods.attackPct ?? 0
    expect(doSectTask(1_000_000)).toBe(true)
    expect(dongfu.batch6.contribution).toBeGreaterThan(0)
    expect(doSectTask(1_000_001)).toBe(false)
    dongfu.batch6 = { ...dongfu.batch6, sectTasksDone: 30, contribution: 500 }
    expect(sectRank(30)).toBe(3)
    expect(usePlayerStore().finalStats.mods.attackPct ?? 0).toBeGreaterThan(atk0)
    expect(sectExchange('ex_ore')).toBe(true)
    expect(sectContest(2_000_000, 0)).toBe(true)
    expect(dongfu.batch6.sectContestWins).toBe(1)
    expect(SECTS.length).toBe(3)
  })
})

describe('第六批 · 拍卖会', () => {
  it('三席轮换:常席材料 / 珍席稀有 / 压轴神兽混沌,价格量级递增', () => {
    for (let round = 0; round < 12; round++) {
      const lots = auctionLotsOf(round)
      expect(lots.map(l => l.seat)).toEqual(['common', 'rare', 'ultra'])
      expect(lots[1]!.baseAmt).toBeGreaterThan(lots[0]!.baseAmt * 2)
      expect(lots[2]!.baseAmt).toBeGreaterThan(lots[1]!.baseAmt * 2)
    }
    // 珍席/压轴必含神兽、神兵、灵宝、混沌残件四类稀有物
    const kinds = new Set([...AUCTION_RARE_LOTS, ...AUCTION_ULTRA_LOTS].map(l => l.reward.kind))
    expect(kinds).toContain('pet')
    expect(kinds).toContain('equip')
    expect(kinds).toContain('artifact')
    expect(kinds).toContain('chaos')
    // 压轴 NPC 暗价封顶不超最高出价档,3.2 倍恒可拍下
    for (const l of AUCTION_ULTRA_LOTS) expect(l.npcCapMult).toBeLessThan(3.2)
  })
  it('出价压过 NPC 才拍下并落账,低价流拍不扣费,高价被盯上', () => {
    rich(3)
    const dongfu = useDongfuStore()
    const lots = auctionLotsOf(0)
    expect(lots.length).toBe(3)
    const stone0 = useResourcesStore().spiritStone
    expect(bidAuction(0, 1.2)).toBe(npcBidMult(0, 0) < 1.2)
    if (!dongfu.batch6.auctionBought.includes(0)) {
      expect(useResourcesStore().spiritStone).toEqual(stone0)
    }
    expect(bidAuction(1, 3.2)).toBe(true)
    expect(dongfu.batch6.auctionBought).toContain(1)
    expect(dongfu.batch6.hunted).toBe(1)
    expect(bidAuction(1, 3.2)).toBe(false)
    expect(nextAuction(Date.now() + 7 * 3600 * 1000)).toBe(true)
    expect(dongfu.batch6.auctionBought).toEqual([])
  })
})

describe('第六批 · 寿元', () => {
  it('延寿丹 +20 载封顶,将尽只提示', () => {
    rich(2)
    const player = usePlayerStore()
    const max0 = player.lifespanMax
    expect(takeLongevityPill()).toBe(true)
    expect(player.lifespanMax).toBe(max0 + 20)
    expect(lifespanWarn(90, 100)).toBe(true)
    expect(lifespanWarn(50, 100)).toBe(false)
    useDongfuStore().batch6 = { ...useDongfuStore().batch6, longevityPills: 10 }
    expect(takeLongevityPill()).toBe(false)
  })
})

describe('第六批 · 海域猎妖与妖丹炼丹', () => {
  it('猎妖胜得妖丹,妖丹炼丹入囊,胜率随境界', () => {
    rich(4)
    expect(seaWinRate(SEA_ZONES[0]!, 4)).toBeGreaterThan(seaWinRate(SEA_ZONES[0]!, 1))
    expect(seaHunt('sea_qian', 1_000_000, 0)).toBe(true)
    expect(useDongfuStore().batch6.demonCores).toBe(1)
    useDongfuStore().batch6 = { ...useDongfuStore().batch6, demonCores: 6, seaReadyAt: 0 }
    expect(demonCoreCraft('core_baodan')).toBe(true)
    expect(useInventoryStore().pills['p_baodanwan'] ?? 0).toBeGreaterThan(0)
  })
})

describe('第六批 · 古传送阵', () => {
  it('修复耗材,传送得灵石并消解追杀', () => {
    rich(3)
    const dongfu = useDongfuStore()
    expect(usePortal()).toBe(false)
    expect(repairPortal()).toBe(true)
    dongfu.batch6 = { ...dongfu.batch6, hunted: 3 }
    expect(usePortal()).toBe(true)
    expect(dongfu.batch6.hunted).toBe(0)
    expect(dongfu.batch6.portalUses).toBe(1)
  })
})

describe('第六批 · 虫群与真灵血脉', () => {
  it('喂养壮虫群虫王进阶,精血集齐变身加成进属性', () => {
    rich(4)
    const dongfu = useDongfuStore()
    for (let i = 0; i < 10; i++) expect(feedWorms()).toBe(true)
    expect(dongfu.batch6.wormCount).toBe(20)
    expect(wormKingOf(10)).toBe(1)
    expect(wormMult(dongfu.batch6)).toBeGreaterThan(1)
    dongfu.batch6 = { ...dongfu.batch6, demonCores: 9 }
    for (let i = 0; i < 3; i++) expect(exchangeEssence('blood_qinglong')).toBe(true)
    const atk0 = usePlayerStore().finalStats.mods.attackPct ?? 0
    expect(activateBloodForm('blood_qinglong')).toBe(true)
    expect(usePlayerStore().finalStats.mods.attackPct ?? 0).toBeCloseTo(atk0 + 0.08, 6)
    expect(BLOOD_FORMS.length).toBeGreaterThanOrEqual(3)
  })
})

describe('第六批 · 洞府扩建与开宗立派', () => {
  it('扩建加成进属性,势力收弟子领供奉', () => {
    rich(4)
    const dongfu = useDongfuStore()
    const cult0 = usePlayerStore().finalStats.mods.cultivationSpeed ?? 0
    expect(upgradeCave('vein')).toBe(true)
    expect(usePlayerStore().finalStats.mods.cultivationSpeed ?? 0).toBeCloseTo(cult0 + 0.03, 6)
    expect(foundFaction()).toBe(true)
    expect(recruitDisciple()).toBe(true)
    expect(upgradeFaction()).toBe(true)
    dongfu.batch6 = { ...dongfu.batch6, factionClaimAt: Date.now() - 5 * 3600 * 1000 }
    expect(claimFactionIncome()).toBe(true)
    expect(batch6Mods(dongfu.batch6).spiritStoneGain).toBeGreaterThan(0)
  })
})

describe('第六批 · 苟道事件与存档', () => {
  it('苟道事件六个带选择入事件库', () => {
    const gou = EVENTS.filter(e => e.id.startsWith('ev_gou_'))
    expect(gou.length).toBe(6)
    for (const e of gou) expect(e.choices.length).toBeGreaterThanOrEqual(2)
  })

  it('sanitize 老档默认/坏档夹逼,轮回散去', () => {
    expect(sanitizeBatch6(undefined)).toEqual(defaultBatch6())
    const bad = sanitizeBatch6({ sectId: 'nope', contribution: -5, portalStage: 99, cave: { vein: 99 }, bloodForm: 'blood_qinglong' })
    expect(bad.sectId).toBeNull()
    expect(bad.contribution).toBe(0)
    expect(bad.portalStage).toBe(3)
    expect(bad.cave.vein).toBe(5)
    expect(bad.bloodForm).toBeNull()
    rich(4)
    joinSect('sect_canglan')
    useDongfuStore().resetForRebirth()
    expect(useDongfuStore().batch6).toEqual(defaultBatch6())
  })
})
