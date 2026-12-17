/** 装备共鸣:同组已装备件数达到该套 required 即触发机制效果(非数值堆叠) */
import type { EquipmentInstance, StatMods } from '@/types'
import { equipmentTemplate } from '@/data/equipment'
import { QINGYUN_ARTIFACT_ID, QINGYUN_SET_ID } from '@/data/qingyunSet'
import { formatPercent } from '@/utils/format'

export interface EquipSetDef {
  id: string
  name: string
  /** 触发所需件数 */
  required: number
  /** 机制效果文案 */
  effectDesc: string
  /** 机制钩子 Id(战斗引擎可识别);qingyun 为多档数值套装,mods 经 inventory.equipMods 出口 */
  hook: 'ironwall' | 'astral' | 'peishi' | 'qingyun'
  /** 多档套装(青云遗篇):件数达档累进叠加;单门槛共鸣不写此项 */
  tiers?: { count: number; mods: StatMods; desc: string }[]
}

/** astral 共鸣:开战护盾 = 最大生命 × 该比例(并入快照盾 mod,三层共用) */
export const ASTRAL_SET_SHIELD = 0.05
/** 饰品共鸣:造成伤害按该比例转化为生命(并入快照 lifesteal mod) */
export const ACCESSORY_SET_LIFESTEAL = 0.08

/** 三套 astral 共用;数取自常量,不手抄 */
function astralShieldDesc(): string {
  return `开战护盾+${formatPercent(ASTRAL_SET_SHIELD)}`
}

function peishiDesc(): string {
  return `造成伤害的 ${formatPercent(ACCESSORY_SET_LIFESTEAL)} 转化为生命`
}

const IRONWALL_DESC = '首次致命伤保留 1 点气血'

const SET_DEFS: Map<string, EquipSetDef> = new Map([
  ['s_tiebi', { id: 's_tiebi', name: '铁壁共鸣', required: 2, effectDesc: IRONWALL_DESC, hook: 'ironwall' }],
  ['s_xingdou', { id: 's_xingdou', name: '星斗共鸣', required: 2, effectDesc: astralShieldDesc(), hook: 'astral' }],
  // 高界套件沿用既有机制钩子
  ['s_xianjia', { id: 's_xianjia', name: '仙甲共鸣', required: 2, effectDesc: astralShieldDesc(), hook: 'astral' }],
  ['s_shenjia', { id: 's_shenjia', name: '神铠共鸣', required: 2, effectDesc: IRONWALL_DESC, hook: 'ironwall' }],
  ['s_hundunjia', { id: 's_hundunjia', name: '混沌共鸣', required: 2, effectDesc: astralShieldDesc(), hook: 'astral' }],
  // 饰品三件套:项链+戒指+灵符,独立钩子,不占攻防套位
  ['s_yaoting', { id: 's_yaoting', name: '妖庭共鸣', required: 3, effectDesc: peishiDesc(), hook: 'peishi' }],
  /*
   * 青云遗篇(二创第四批):终局十件套,定位与单门槛机制共鸣不同 ——
   * 三档累进(3/6/10),计数含随身法宝归墟宝鼎,mods 在 inventory.equipMods
   * 唯一出口 push 一份(进面板与战斗),不在 playerSnap 重复物化。
   * required=10 为满套件数(展示 N/10),首档 3 件即生效。
   */
  [
    QINGYUN_SET_ID,
    {
      id: QINGYUN_SET_ID,
      name: '青云遗篇',
      required: 10,
      effectDesc: '3件攻+6%暴+3% · 6件减伤+6%闪避+4%修炼+10% · 10件攻+10%暴伤+15%突破+3%',
      hook: 'qingyun',
      tiers: [
        { count: 3, mods: { attackPct: 0.06, critRate: 0.03 }, desc: '攻+6% 暴+3%' },
        { count: 6, mods: { damageReduction: 0.06, dodgeRate: 0.04, cultivationSpeed: 0.1 }, desc: '减伤+6% 闪避+4% 修炼+10%' },
        { count: 10, mods: { attackPct: 0.1, critDamage: 0.15, breakthroughRate: 0.03 }, desc: '攻+10% 暴伤+15% 突破+3%' }
      ]
    }
  ]
])

export function equipSetDef(setId: string): EquipSetDef | undefined {
  return SET_DEFS.get(setId)
}

/** 全部共鸣定义,按登记次序。展示层要「逐套列形制」时读它,不另抄一份 id 清单 */
export function allEquipSets(): EquipSetDef[] {
  return [...SET_DEFS.values()]
}

/** 已装备件中,同 set 的件数统计 */
export function setCounts(equipped: EquipmentInstance[]): Map<string, number> {
  const counts = new Map<string, number>()
  for (const it of equipped) {
    const tpl = equipmentTemplate(it.templateId)
    if (tpl?.set) counts.set(tpl.set, (counts.get(tpl.set) ?? 0) + 1)
  }
  return counts
}

/** 当前激活的共鸣(件数达标)列表 */
export function activeSets(equipped: EquipmentInstance[]): EquipSetDef[] {
  const counts = setCounts(equipped)
  const out: EquipSetDef[] = []
  for (const [setId, n] of counts) {
    const def = SET_DEFS.get(setId)
    // 多档套装首档即激活(required 为满套件数,只作展示分母)
    if (def && n >= (def.tiers?.[0]?.count ?? def.required)) out.push(def)
  }
  return out
}

/** 是否已激活指定机制(供战斗引擎查) */
export function hasActiveSet(equipped: EquipmentInstance[], hook: EquipSetDef['hook']): boolean {
  return activeSets(equipped).some(s => s.hook === hook)
}

/** 青云遗篇计数:已装备九件中的青云件 + 随身法宝归墟宝鼎(法宝位计一件) */
export function qingyunCount(equipped: EquipmentInstance[], equippedArtifactIds: readonly string[]): number {
  const equipPart = setCounts(equipped).get(QINGYUN_SET_ID) ?? 0
  return equipPart + (equippedArtifactIds.includes(QINGYUN_ARTIFACT_ID) ? 1 : 0)
}

/** 青云遗篇当前档位 mods(累进叠加);未达首档为空 */
export function qingyunSetMods(count: number): StatMods {
  const def = SET_DEFS.get(QINGYUN_SET_ID)
  const out: StatMods = {}
  for (const tier of def?.tiers ?? []) {
    if (count < tier.count) continue
    for (const k in tier.mods) {
      const key = k as keyof StatMods
      out[key] = (out[key] ?? 0) + (tier.mods[key] ?? 0)
    }
  }
  return out
}

/** 青云遗篇下一档件数;已满套返回 null(展示「下一档」用) */
export function qingyunNextTier(count: number): number | null {
  const def = SET_DEFS.get(QINGYUN_SET_ID)
  for (const tier of def?.tiers ?? []) if (count < tier.count) return tier.count
  return null
}
