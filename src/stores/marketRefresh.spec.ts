/** 商店手动刷新 + 顶配商店(二创) */
import { beforeEach, describe, expect, it } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { useMarketStore } from '@/stores/market'
import { useBountyStore } from '@/stores/bounty'
import { useResourcesStore } from '@/stores/resources'
import { useInventoryStore } from '@/stores/inventory'
import { generateTopStock, topEquipPrice, marketEquipInstance } from '@/core/marketService'
import { TOP_SHOP_SLOTS } from '@/data/market'
import { EQUIP_SLOTS, MAX_EQUIP_TIER, equipmentTemplate } from '@/data/equipment'
import { gn, cmp } from '@/utils/gnum'

describe('商店手动刷新', () => {
  beforeEach(() => setActivePinia(createPinia()))

  it('坊市货架手动刷新不等系统窗口,起钟重置', () => {
    const m = useMarketStore()
    m.sync(1_000_000)
    const before = m.stock
    m.refresh(1_001_000)
    expect(m.stock).not.toBe(before)
    expect(m.stockedAt).toBe(1_001_000)
    expect(m.stock.length).toBeGreaterThan(0)
  })

  it('悬赏手动刷新立即换版', () => {
    const b = useBountyStore()
    b.sync(1_000_000)
    b.refresh(1_001_000)
    expect(b.bountyAt).toBe(1_001_000)
    expect(b.orders.length).toBeGreaterThan(0)
  })
})

describe('顶配商店', () => {
  beforeEach(() => setActivePinia(createPinia()))

  it('九格盖满九个穿戴部位,恒满阶神品,前期灵石买不起', () => {
    expect(EQUIP_SLOTS).toHaveLength(9)
    expect(TOP_SHOP_SLOTS).toBe(9)
    const gen = generateTopStock(1_000_000)
    expect(gen.goods).toHaveLength(9)
    expect(gen.goods.map(g => (g.kind === 'equipment' ? g.equipSlot : null))).toEqual(EQUIP_SLOTS)
    for (const s of gen.goods) {
      expect(s.kind).toBe('equipment')
      if (s.kind === 'equipment') {
        expect(s.tier).toBe(MAX_EQUIP_TIER)
        const inst = marketEquipInstance(s, gen.stockedAt)
        expect(inst.quality).toBe('divine')
        expect(equipmentTemplate(inst.templateId)?.slot).toBe(s.equipSlot)
      }
    }
    // 前期灵石量级(万级)远够不着
    expect(cmp(topEquipPrice(), gn(1_000_000))).toBeGreaterThan(0)
  })

  it('有钱买得下入行囊,售罄不二次成交;手动刷新换架', () => {
    const m = useMarketStore()
    const r = useResourcesStore()
    const inv = useInventoryStore()
    m.syncTop(Date.now())
    expect(m.buyTop(0)).toBe('poor')
    r.spiritStone = { m: 9, e: 99 }
    const before = inv.bagItems.length
    expect(m.buyTop(0)).toBe('ok')
    expect(inv.bagItems.length).toBe(before + 1)
    expect(inv.bagItems[inv.bagItems.length - 1]!.quality).toBe('divine')
    expect(m.buyTop(0)).toBe('sold')
    m.refreshTop(Date.now() + 1000)
    expect(m.topStock.every(s => !s.sold)).toBe(true)
  })

  it('九件全买下可逐件穿满九槽', () => {
    const m = useMarketStore()
    const r = useResourcesStore()
    const inv = useInventoryStore()
    m.syncTop(Date.now())
    r.spiritStone = { m: 9, e: 99 }
    for (let idx = 0; idx < 9; idx += 1) expect(m.buyTop(idx)).toBe('ok')
    const bought = inv.bagItems.slice(-9)
    expect(bought.map(it => equipmentTemplate(it.templateId)?.slot)).toEqual(EQUIP_SLOTS)
    for (const it of bought) inv.equip(it.uid, equipmentTemplate(it.templateId)!.slot)
    expect(EQUIP_SLOTS.every(slot => inv.equipped[slot])).toBe(true)
    expect(Object.keys(inv.equipped)).toHaveLength(9)
  })

  it('坏档顶配价现算,不被改价', () => {
    const m = useMarketStore()
    m.$patch({ topStock: [{ kind: 'equipment', idx: 0, tier: 1, minQualityRank: 0, price: { m: 1, e: 0 }, sold: false }] as never })
    m.sanitize()
    expect(m.topStock[0]!.price).toEqual(topEquipPrice())
  })
})
