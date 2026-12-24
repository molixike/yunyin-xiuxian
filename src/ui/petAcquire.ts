import { EVENTS } from '@/data/events'
import { petDef } from '@/data/pets'
import { realmDef } from '@/data/realms'

/**
 * 未结缘灵兽的获取途径一句:从事件表反查,不手写第二份名单。
 * 指名事件发的那几只报事件名与境界门槛;其余走泛型际遇池(仙品以下)。
 */
export function petAcquireHint(petId: string): string {
  const def = petDef(petId)
  if (!def) return ''
  for (const ev of EVENTS) {
    const named = ev.choices.some(c =>
      c.outcomes.some(o => o.effects.some(e => e.type === 'pet' && 'id' in e && e.id === petId))
    )
    if (named) {
      const gate = ev.minRealm !== undefined ? `${realmDef(ev.minRealm).name}境起 · ` : ''
      return `${gate}历练际遇「${ev.title}」`
    }
  }
  return '历练际遇随机结缘'
}
