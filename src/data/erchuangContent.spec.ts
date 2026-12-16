/**
 * 二创内容包验收:新增条目接通玩法、支线不挡主链、老档解锁闭包补齐。
 * 数值平衡由既有审计守(petLadder/gongfaLadder/artifactLadder/pillValue/bossAudit),
 * 本文件只钉「新内容在不在、通不通、老档开不开」。
 */
import { describe, expect, it } from 'vitest'
import { REGIONS, regionDef, unlockClosure } from '@/data/regions'
import { enemyDef } from '@/data/enemies'
import { EVENTS, eventDef } from '@/data/events'
import { GONGFA, gongfaDef } from '@/data/gongfa'
import { branchesFor } from '@/data/gongfaBranches'
import { pillDef } from '@/data/pills'
import { artifactDef } from '@/data/artifacts'
import { petDef } from '@/data/pets'
import { talentDef } from '@/data/talents'
import { daoluDef } from '@/data/daolu'
import { mentorDef } from '@/data/mentors'

const NEW_REGIONS = ['chenzhongze', 'huilanxingting']
const NEW_EVENTS = [
  'ev_shimen_kaohe',
  'ev_shixiong_qiuyuan',
  'ev_fangshi_jianlou',
  'ev_mijing_shilian',
  'ev_duoshe_weiji',
  'ev_biguan_darao'
]

describe('二创区域 · 支线并行,不挡原解锁链', () => {
  it('两处新区域各有至少三名敌人与一名带阶段的首领', () => {
    for (const id of NEW_REGIONS) {
      const region = regionDef(id)
      expect(region, `新区域 ${id} 不存在`).toBeDefined()
      expect(region!.enemies.length).toBeGreaterThanOrEqual(3)
      for (const enemyId of region!.enemies) {
        const enemy = enemyDef(enemyId)
        expect(enemy, `${id} 的敌人 ${enemyId} 不存在`).toBeDefined()
        expect(enemy!.tier).toBe(region!.tier)
        expect(enemy!.isBoss).not.toBe(true)
      }
      const boss = enemyDef(region!.boss)
      expect(boss?.isBoss).toBe(true)
      expect(boss!.tier).toBe(region!.tier)
      expect(boss!.archetype).toBeDefined()
      expect(boss!.phases?.length ?? 0).toBeGreaterThanOrEqual(1)
    }
  })

  it('没有任何区域以新区域为前置 —— 不打支线也能走完原主链', () => {
    for (const region of REGIONS) {
      expect(NEW_REGIONS).not.toContain(region.requireCleared)
    }
  })

  it('老档兼容:前置已靖则支线自动开放,未靖则不开', () => {
    // 老档已靖幽冥海/不朽金渊(支线加入前打完的),读档闭包须把支线补开
    const opened = unlockClosure(['qingyun'], ['youminghai', 'jinyuan'])
    expect(opened).toContain('chenzhongze')
    expect(opened).toContain('huilanxingting')
    const fresh = unlockClosure(['qingyun'], [])
    expect(fresh).not.toContain('chenzhongze')
    expect(fresh).not.toContain('huilanxingting')
  })
})

describe('二创师门事件 · 有选择、有后果、引用接通', () => {
  it('六条事件都在池中,各有默认选项与至少两个选择', () => {
    for (const id of NEW_EVENTS) {
      const event = eventDef(id)
      expect(event, `新事件 ${id} 不存在`).toBeDefined()
      expect(EVENTS).toContain(event)
      expect(event!.choices.length).toBeGreaterThanOrEqual(2)
      expect(event!.choices.some(c => c.isDefault), `${id} 没有默认选项`).toBe(true)
    }
  })

  it('事件里点名的灵兽/法宝/功法都真实存在', () => {
    const refs: { kind: string; id: string }[] = []
    for (const id of NEW_EVENTS) {
      for (const choice of eventDef(id)!.choices) {
        for (const outcome of choice.outcomes) {
          for (const effect of outcome.effects) {
            if ((effect.type === 'pet' || effect.type === 'artifact' || effect.type === 'gongfa') && effect.id) {
              refs.push({ kind: effect.type, id: effect.id })
            }
          }
        }
      }
    }
    expect(refs.length).toBeGreaterThanOrEqual(4)
    for (const ref of refs) {
      const found =
        ref.kind === 'pet' ? petDef(ref.id) : ref.kind === 'artifact' ? artifactDef(ref.id) : gongfaDef(ref.id)
      expect(found, `事件引用的 ${ref.kind} ${ref.id} 不存在`).toBeDefined()
    }
  })
})

describe('二创功法丹药法宝 · 入口接通', () => {
  it('四部新功法覆盖主修/辅修/秘术,且每部至少两条悟道分支', () => {
    const ids = ['m_cangzhong', 's_fenshen_yukui', 's_yaolu_tuna', 'x_cangfeng_lianxi']
    const types = new Set(ids.map(id => gongfaDef(id)?.type))
    expect(types).toEqual(new Set(['main', 'sub', 'secret']))
    for (const id of ids) expect(branchesFor(id).length).toBeGreaterThanOrEqual(2)
    expect(GONGFA.filter(g => ids.includes(g.id)).length).toBe(4)
  })

  it('四味新丹都有丹方,三件新法宝都在法宝池', () => {
    for (const id of ['p_ningyuan', 'p_huiyuan', 'p_wenxin', 'p_xuming']) {
      expect(pillDef(id)?.recipe, `${id} 没有丹方`).toBeDefined()
    }
    for (const id of ['af_zimu_feizhen', 'af_xuanwen_xiaodun', 'af_qingci_cuishu']) {
      expect(artifactDef(id), `法宝 ${id} 不存在`).toBeDefined()
    }
  })
})

describe('二创灵兽天赋道侣师尊', () => {
  it('两只新灵兽有出战词条与性子', () => {
    for (const id of ['pet_huimao', 'pet_ze_diao']) {
      const pet = petDef(id)
      expect(pet).toBeDefined()
      expect(Object.keys(pet!.mods).length).toBeGreaterThanOrEqual(2)
      expect(pet!.personality).toBeTruthy()
    }
  })

  it('至少三个凡人式天赋在转世池中', () => {
    for (const id of ['t_weiling', 't_jinshen', 't_shenshi', 't_duochuan']) {
      expect(talentDef(id), `天赋 ${id} 不存在`).toBeDefined()
    }
  })

  it('新道侣有目标/性子/底线且不带效率词条,新师尊有理念词条与叙事', () => {
    const daolu = daoluDef('dl_guchangning')
    expect(daolu).toBeDefined()
    expect(daolu!.pursuit).toBeTruthy()
    expect(daolu!.taboo).toBeTruthy()
    expect(daolu!.temper).toBeTruthy()
    expect('mods' in daolu!).toBe(false)
    const mentor = mentorDef('survivor')
    expect(mentor).toBeDefined()
    expect(Object.keys(mentor!.mods).length).toBeGreaterThanOrEqual(1)
    expect(mentor!.narrative.aligned).toBeTruthy()
    expect(mentor!.narrative.unaligned).toBeTruthy()
  })
})
