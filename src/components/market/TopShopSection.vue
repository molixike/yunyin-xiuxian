<template>
  <section>
    <div class="flex items-center justify-between">
      <SectionTitle title="顶配商店" hint="九件套 · 满阶神品" />
      <button class="btn-ghost !px-2.5 !py-1.5 !text-[11px]" @click="refresh">刷新货架</button>
    </div>
    <div class="mt-2 grid grid-cols-3 gap-2">
      <div v-for="c in cards" :key="c.idx" class="card-ink flex flex-col p-2.5" :class="c.sold ? 'opacity-50' : ''">
        <p class="truncate font-kai text-[13px]" :style="{ color: c.color }">{{ c.name }}</p>
        <p class="mt-0.5 text-[10px] text-ink-faint">{{ c.slotName }} · {{ c.qualityName }}</p>
        <div class="mt-2 flex items-center justify-between">
          <span class="flex items-center gap-0.5 tabular text-[11px] text-gold-ink">
            <GameIcon name="gem" :size="12" />{{ formatGN(c.price) }}
          </span>
          <button class="btn-ghost shrink-0 !px-2.5 !py-1.5 !text-[11px]" :disabled="c.sold" @click="buyOne(c.idx)">
            {{ c.sold ? '已售' : '买下' }}
          </button>
        </div>
      </div>
    </div>
  </section>
</template>

<script setup lang="ts">
  import { computed, onMounted } from 'vue'
  import SectionTitle from '@/components/common/SectionTitle.vue'
  import GameIcon from '@/components/common/GameIcon.vue'
  import { useMarketStore } from '@/stores/market'
  import { useUiStore } from '@/stores/ui'
  import { marketEquipInstance } from '@/core/marketService'
  import { EQUIP_SLOT_NAMES, equipmentTemplate } from '@/data/equipment'
  import { qualityDef, qualityTextColor } from '@/data/qualities'
  import { formatGN } from '@/utils/format'

  const market = useMarketStore()
  const ui = useUiStore()
  onMounted(() => market.syncTop(Date.now()))

  const cards = computed(() =>
    market.topStock
      .filter(s => s.kind === 'equipment')
      .map(s => {
        const inst = marketEquipInstance(s, market.topStockedAt)
        const q = qualityDef(inst.quality)
        return {
          idx: s.idx,
          sold: s.sold,
          price: s.price,
          tier: s.tier,
          name: equipmentTemplate(inst.templateId)?.name ?? '顶配装备',
          slotName: s.equipSlot ? EQUIP_SLOT_NAMES[s.equipSlot] : '',
          qualityName: q.name,
          color: qualityTextColor(inst.quality)
        }
      })
  )

  function refresh(): void {
    market.refreshTop(Date.now())
    ui.toast('货架已刷新')
  }

  function buyOne(idx: number): void {
    const r = market.buyTop(idx)
    if (r === 'ok') ui.toast('已买下', 'success')
    else if (r === 'poor') ui.toast('灵石不足', 'warn')
    else if (r === 'bagfull') ui.toast('行囊已满', 'warn')
    else if (r === 'expired') ui.toast('货架已刷新', 'warn')
  }
</script>
