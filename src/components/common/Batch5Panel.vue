<template>
  <!-- 二创第五批面板:洞府(阵法+灵药园)/ 背包(傀儡+灵符)/ 人物(身外化身) -->
  <div v-if="variant === 'dongfu'" class="space-y-4">
    <div>
      <SectionTitle title="阵法" :hint="`${currentFormation?.name ?? '未布阵'} · 阵眼 ${dongfu.formation.eyeLv} 级`" />
      <div class="card-ink mt-2 space-y-2 px-4 py-3">
        <div v-for="f in FORMATIONS" :key="f.id" class="flex items-center gap-2">
          <div class="min-w-0 flex-1">
            <p class="font-kai text-[13px] text-ink">
              {{ f.name }}
              <span v-if="dongfu.formation.id === f.id" class="chip-ink ml-1 border-cinnabar/50 text-[9px] text-cinnabar">已布</span>
            </p>
            <p class="truncate text-[10px] text-ink-faint">{{ f.desc }} · 每级 {{ f.effectText }}</p>
          </div>
          <button
            v-if="dongfu.formation.id !== f.id"
            class="btn-seal shrink-0 !px-2.5 !py-1.5 !text-[11px]"
            :disabled="player.major < f.minMajor || dongfu.levels.mansion < 1"
            @click="deployFormation(f.id)"
          >
            {{ dongfu.levels.mansion < 1 ? '洞府未建' : player.major < f.minMajor ? `需${REALMS[f.minMajor]?.name}境` : '布阵' }}
          </button>
        </div>
        <div class="ink-divider" />
        <button v-if="eyeCost" class="btn-seal w-full !py-1.5 !text-[12px]" @click="upgradeFormationEye">
          升阵眼 {{ dongfu.formation.eyeLv }}→{{ dongfu.formation.eyeLv + 1 }}(玄铁 {{ eyeCost.ore }} · 灵石 {{ formatGN(eyeCost.stone) }})
        </button>
        <p v-else class="text-center text-[11px] text-ink-faint">阵眼已满级</p>
        <p class="text-[10px] text-ink-faint tabular">布阵/换阵耗 玄铁 {{ deployCost.ore }} · 灵石 {{ formatGN(deployCost.stone) }} · 换阵保留阵眼</p>
      </div>
    </div>

    <div>
      <SectionTitle title="灵药园" :hint="`青瓷催熟瓶 ${qingci.equipped ? '佩带 · 生长×2 收获+2' : qingci.owned ? '持有 · 生长×1.5' : '未得'}`" />
      <div class="card-ink mt-2 px-4 py-3">
        <div class="grid grid-cols-4 gap-2">
          <div v-for="(plot, i) in dongfu.garden" :key="i" class="rounded border border-ink/10 px-1 py-2 text-center">
            <template v-if="plot.grade > 0">
              <p class="font-kai text-[12px] text-ink">{{ HERB_GRADE_SHORT[plot.grade as HerbGrade] }}灵草</p>
              <p class="text-[10px] text-ink-faint tabular">{{ Math.floor((plot.growthSec / GARDEN_GROW_SEC) * 100) }}%</p>
              <button
                class="btn-seal mt-1 w-full !px-1 !py-1 !text-[11px]"
                :disabled="plot.growthSec < GARDEN_GROW_SEC"
                @click="harvestGarden(i)"
              >
                {{ plot.growthSec >= GARDEN_GROW_SEC ? '收获' : '生长中' }}
              </button>
            </template>
            <template v-else>
              <p class="font-kai text-[12px] text-ink-faint">空圃</p>
              <p class="text-[10px] text-ink-faint">种耗灵草 {{ GARDEN_SEED_COST }}</p>
              <button class="btn-seal mt-1 w-full !px-1 !py-1 !text-[11px]" @click="plantGarden(i)">下种</button>
            </template>
          </div>
        </div>
        <p class="mt-2 text-[10px] text-ink-faint">一茬两时辰 · 收获灵草 {{ GARDEN_YIELD }} 株入囊 · 炼丹可取</p>
      </div>
    </div>
  </div>

  <div v-else-if="variant === 'inventory'" class="space-y-4">
    <div>
      <SectionTitle title="傀儡编队" :hint="`${inventory.puppets.count}/${puppetCap} 具 · ${inventory.puppets.grade} 阶`" />
      <div class="card-ink mt-2 space-y-2 px-4 py-3">
        <p class="text-[11px] text-ink-faint">
          每两回合齐射 · 现 {{ Math.round(puppetStrikeMult(inventory.puppets.count, inventory.puppets.grade) * 100) }}% 攻击
          <template v-if="!hasYukui && !hasYannian">· 习分神御傀术/分神衍念诀扩编</template>
        </p>
        <div class="flex gap-2">
          <button class="btn-seal flex-1 !py-1.5 !text-[12px]" :disabled="inventory.puppets.count >= puppetCap" @click="craftPuppet(puppetCap)">
            {{ inventory.puppets.count >= puppetCap ? '编队已满' : `制造(玄铁 ${puppetCost.ore} · 尘 ${puppetCost.dust} · 灵石 ${formatGN(puppetCost.stone)})` }}
          </button>
          <button v-if="gradeCost" class="btn-seal flex-1 !py-1.5 !text-[12px]" @click="upgradePuppets">
            升阶(玄铁 {{ gradeCost.ore }} · 尘 {{ gradeCost.dust }} · 灵石 {{ formatGN(gradeCost.stone) }})
          </button>
        </div>
      </div>
    </div>

    <div>
      <SectionTitle title="灵符" hint="战斗自动燃符 · 每种每场一张" />
      <div class="card-ink mt-2 space-y-2 px-4 py-3">
        <div v-for="t in TALISMANS" :key="t.id" class="flex items-center gap-2">
          <div class="min-w-0 flex-1">
            <p class="font-kai text-[13px] text-ink">{{ t.name }} <span class="text-[11px] text-ink-faint tabular">×{{ inventory.talismans[t.id] ?? 0 }}</span></p>
            <p class="truncate text-[10px] text-ink-faint">{{ t.desc }}</p>
          </div>
          <button class="btn-seal shrink-0 !px-2.5 !py-1.5 !text-[11px]" @click="craftTalisman(t.id)">
            制符(灵草 {{ t.herb }} · 灵石 {{ formatGN(talismanStone(t.stoneAmt)) }})
          </button>
        </div>
      </div>
    </div>
  </div>

  <div v-else class="card-ink px-4 py-3">
    <div class="flex items-baseline gap-2">
      <span class="brush-bar h-3 w-0.75 rounded bg-cinnabar/80" />
      <h2 class="font-kai text-[15px] tracking-[0.25em] text-ink">身外化身</h2>
      <span class="text-[11px] text-ink-faint">{{ player.avatar ? `${player.avatar.level} 级` : '未凝' }}</span>
    </div>
    <template v-if="player.avatar">
      <p class="mt-2 text-[11px] text-ink-faint">
        代修 {{ Math.round(avatarCultRate(player.avatar.level) * 100) }}% 主修 · 助战每三回合
        {{ Math.round(avatarStrikeMult(player.avatar.level) * 100) }}% 攻击
      </p>
      <div class="mt-2 h-1.5 overflow-hidden rounded bg-ink/10">
        <div class="h-full bg-cinnabar/70" :style="{ width: `${avatarProgressPct}%` }" />
      </div>
      <p class="mt-1 text-[10px] text-ink-faint tabular">
        {{ player.avatar.level >= avatarCap ? '已至境界上限 · 进境再升' : `升至 ${player.avatar.level + 1} 级进度 ${avatarProgressPct}%` }}
      </p>
    </template>
    <template v-else>
      <p class="mt-2 text-[11px] text-ink-faint">元婴境可凝 · 代修助战</p>
      <button
        class="btn-seal mt-2 w-full !py-1.5 !text-[12px]"
        :disabled="player.major < AVATAR_MIN_MAJOR"
        @click="condenseAvatar"
      >
        {{ player.major < AVATAR_MIN_MAJOR ? '需元婴境' : `凝练(悟道 ${avatarCost.wudao} · 灵石 ${formatGN(avatarCost.stone)})` }}
      </button>
    </template>
  </div>
</template>

<script setup lang="ts">
  import { computed } from 'vue'
  import SectionTitle from '@/components/common/SectionTitle.vue'
  import { usePlayerStore } from '@/stores/player'
  import { useDongfuStore } from '@/stores/dongfu'
  import { useInventoryStore } from '@/stores/inventory'
  import { useCultivationStore } from '@/stores/cultivation'
  import { REALMS } from '@/data/realms'
  import { HERB_GRADE_SHORT, type HerbGrade } from '@/data/herbGrades'
  import { maxTierForMajor } from '@/data/regions'
  import { stoneByTier } from '@/core/formulas'
  import { formatGN } from '@/utils/format'
  import {
    AVATAR_MIN_MAJOR,
    FORMATIONS,
    GARDEN_GROW_SEC,
    GARDEN_SEED_COST,
    GARDEN_YIELD,
    TALISMANS,
    avatarCultRate,
    avatarLevelCap,
    avatarProgressNeed,
    avatarStrikeMult,
    formationDef,
    puppetStrikeMult
  } from '@/data/batch5'
  import {
    avatarCondenseCost,
    condenseAvatar,
    craftPuppet,
    craftTalisman,
    deployFormation,
    formationDeployCost,
    formationEyeCost,
    harvestGarden,
    plantGarden,
    puppetCraftCost,
    puppetGradeCost,
    qingciState,
    upgradeFormationEye,
    upgradePuppets
  } from '@/core/forge'

  defineProps<{ variant: 'dongfu' | 'inventory' | 'character' }>()

  const player = usePlayerStore()
  const dongfu = useDongfuStore()
  const inventory = useInventoryStore()
  const cultivation = useCultivationStore()

  const currentFormation = computed(() => formationDef(dongfu.formation.id))
  const deployCost = computed(() => formationDeployCost())
  const eyeCost = computed(() => formationEyeCost())
  const qingci = computed(() => qingciState())
  const puppetCap = computed(() => cultivation.puppetCap)
  const puppetCost = computed(() => puppetCraftCost())
  const gradeCost = computed(() => puppetGradeCost())
  const avatarCost = computed(() => avatarCondenseCost())
  const avatarCap = computed(() => avatarLevelCap(player.major))
  const avatarProgressPct = computed(() => {
    if (!player.avatar) return 0
    return Math.min(100, Math.floor((player.avatar.progressSec / avatarProgressNeed(player.avatar.level)) * 100))
  })
  const hasYukui = computed(() => (cultivation.learned['s_fenshen_yukui'] ?? 0) > 0)
  const hasYannian = computed(() => (cultivation.learned['s_fenshen_yannian'] ?? 0) > 0)

  function talismanStone(amt: number) {
    return stoneByTier(maxTierForMajor(player.major), amt)
  }
</script>
