import { describe, expect, it } from 'vitest'
import { PETS } from '@/data/pets'
import { petAcquireHint } from './petAcquire'

describe('灵兽获取途径', () => {
  it('每只灵兽都有途径一句,不留空', () => {
    for (const p of PETS) expect(petAcquireHint(p.id), p.name).not.toBe('')
  })

  it('雪团儿报指名事件与金仙门槛,老蟹报神帝门槛', () => {
    expect(petAcquireHint('pet_xuetuan')).toContain('器灵白狐')
    expect(petAcquireHint('pet_xuetuan')).toContain('金仙')
    expect(petAcquireHint('pet_laoxie')).toContain('蟹形傀儡')
    expect(petAcquireHint('pet_laoxie')).toContain('神帝')
  })

  it('泛型池四只报随机结缘', () => {
    for (const id of ['pet_molin_jiao', 'pet_liuyi_shuangwu', 'pet_shijin_chongqun', 'pet_minghun_yuan']) {
      expect(petAcquireHint(id), id).toBe('历练际遇随机结缘')
    }
  })
})
