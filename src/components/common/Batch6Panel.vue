<template>
  <!-- 二创第六批面板:洞府(宗门/扩建/传送阵/势力)/ 坊市(拍卖/延寿)/ 历练(猎妖/虫群/血脉)/ 人物(寿元/苟道) -->
  <div v-if="variant === 'dongfu'" class="space-y-4">
    <div>
      <SectionTitle title="宗门" :hint="sect ? `${sect.name} · ${SECT_RANKS[rank]} · 贡献 ${b6.contribution}` : '未入门'" />
      <div class="card-ink mt-2 space-y-2 px-4 py-3">
        <template v-if="!sect">
          <div v-for="s in SECTS" :key="s.id" class="flex items-center gap-2">
            <div class="min-w-0 flex-1">
              <p class="font-kai text-[13px] text-ink">{{ s.name }}</p>
              <p class="truncate text-[10px] text-ink-faint">{{ s.desc }} · {{ s.effectText }}</p>
            </div>
            <button class="btn-seal shrink-0 !px-2.5 !py-1.5 !text-[11px]" :disabled="player.major < s.minMajor" @click="joinSect(s.id)">
              {{ player.major < s.minMajor ? `需${REALMS[s.minMajor]?.name}境` : '入门' }}
            </button>
          </div>
        </template>
        <template v-else>
          <p class="text-[11px] text-ink-faint">师门任务 {{ b6.sectTasksDone }} 次 · 大比胜场 {{ b6.sectContestWins }} · {{ sect.effectText }}</p>
          <div class="flex gap-2">
            <button class="btn-seal flex-1 !py-1.5 !text-[12px]" @click="doSectTask()">师门任务</button>
            <button class="btn-seal flex-1 !py-1.5 !text-[12px]" @click="sectContest()">宗门大比</button>
          </div>
          <div v-for="x in SECT_EXCHANGE" :key="x.id" class="flex items-center gap-2">
            <p class="flex-1 text-[12px] text-ink">{{ x.name }}</p>
            <button class="btn-seal shrink-0 !px-2.5 !py-1.5 !text-[11px]" :disabled="b6.contribution < x.cost" @click="sectExchange(x.id)">
              {{ b6.contribution >= x.cost ? `贡献 ${x.cost}` : `贡献不足 ${x.cost}` }}
            </button>
          </div>
        </template>
      </div>
    </div>

    <div>
      <SectionTitle title="洞府扩建" hint="灵脉洞天 · 静室 · 兽栏 · 丹房" />
      <div class="card-ink mt-2 space-y-2 px-4 py-3">
        <div v-for="c in CAVE_UPGRADES" :key="c.id" class="flex items-center gap-2">
          <div class="min-w-0 flex-1">
            <p class="font-kai text-[13px] text-ink">{{ c.name }} <span class="text-[11px] text-ink-faint tabular">{{ b6.cave[c.id] }}/{{ CAVE_MAX_LV }} 级</span></p>
            <p class="truncate text-[10px] text-ink-faint">{{ c.desc }} · {{ c.effectText }}</p>
          </div>
          <button class="btn-seal shrink-0 !px-2.5 !py-1.5 !text-[11px]" :disabled="b6.cave[c.id] >= CAVE_MAX_LV" @click="upgradeCave(c.id)">
            {{ b6.cave[c.id] >= CAVE_MAX_LV ? '已满级' : `扩建(玄铁 ${caveUpgradeCost(b6.cave[c.id]).ore})` }}
          </button>
        </div>
      </div>
    </div>

    <div>
      <SectionTitle title="古传送阵" :hint="`${PORTAL_STAGES[b6.portalStage]} · 传送 ${b6.portalUses} 次`" />
      <div class="card-ink mt-2 space-y-2 px-4 py-3">
        <p class="text-[11px] text-ink-faint">修复后可跨界传送寻宝,并甩脱追兵<span v-if="b6.hunted > 0" class="text-cinnabar"> · 被追杀 {{ b6.hunted }} 层</span></p>
        <div class="flex gap-2">
          <button v-if="b6.portalStage < 3" class="btn-seal flex-1 !py-1.5 !text-[12px]" @click="repairPortal()">
            修复(玄铁 {{ PORTAL_REPAIR_COST[b6.portalStage]?.ore }} · 尘 {{ PORTAL_REPAIR_COST[b6.portalStage]?.dust }})
          </button>
          <button class="btn-seal flex-1 !py-1.5 !text-[12px]" :disabled="b6.portalStage <= 0" @click="usePortal()">{{ dongfu.batch6.portalStage >= 3 ? '传送遁走' : '阵未修复' }}</button>
        </div>
      </div>
    </div>

    <div>
      <SectionTitle title="开宗立派" :hint="b6.factionLv > 0 ? `${FACTION_NAMES[b6.factionLv]} · 弟子 ${b6.factionDisciples}` : '未建势力'" />
      <div class="card-ink mt-2 space-y-2 px-4 py-3">
        <template v-if="b6.factionLv <= 0">
          <p class="text-[11px] text-ink-faint">化神境可草创山门,收弟子纳供奉(与道童培养不同:势力走供奉与声望)</p>
          <button class="btn-seal w-full !py-1.5 !text-[12px]" :disabled="player.major < FACTION_MIN_MAJOR" @click="foundFaction()">
            {{ player.major < FACTION_MIN_MAJOR ? '需化神境' : '草创山门' }}
          </button>
        </template>
        <template v-else>
          <div class="flex gap-2">
            <button class="btn-seal flex-1 !py-1.5 !text-[12px]" @click="recruitDisciple()">收弟子</button>
            <button class="btn-seal flex-1 !py-1.5 !text-[12px]" @click="claimFactionIncome()">领供奉</button>
            <button v-if="b6.factionLv < FACTION_MAX_LV" class="btn-seal flex-1 !py-1.5 !text-[12px]" @click="upgradeFaction()">壮大势力</button>
          </div>
        </template>
      </div>
    </div>
  </div>

  <div v-else-if="variant === 'auction'" class="space-y-4">
    <div>
      <SectionTitle title="坊市拍卖会" :hint="`第 ${b6.auctionRound + 1} 场 · 常席 / 珍席 / 压轴`" />
      <div class="card-ink mt-2 space-y-2 px-4 py-3">
        <div v-for="(lot, i) in lots" :key="lot.id" class="space-y-1">
          <p class="font-kai text-[13px] text-ink">
            <span v-if="lot.seat !== 'common'" class="chip-ink mr-1 border-cinnabar/50 text-[9px] text-cinnabar">{{ lot.seat === 'ultra' ? '压轴' : '珍席' }}</span>{{ lot.name }}
            <span v-if="b6.auctionBought.includes(i)" class="chip-ink ml-1 border-cinnabar/50 text-[9px] text-cinnabar">已拍下</span>
          </p>
          <p class="truncate text-[10px] text-ink-faint">{{ lot.desc }} · 起拍灵石 {{ formatGN(lotPrice(lot.baseAmt, 1)) }}</p>
          <div v-if="!b6.auctionBought.includes(i)" class="flex gap-1.5">
            <button v-for="m in BID_MULTS" :key="m" class="btn-seal flex-1 !px-1 !py-1.5 !text-[11px]" @click="bidAuction(i, m)">
              {{ m }}倍
            </button>
          </div>
        </div>
        <button class="btn-seal w-full !py-1.5 !text-[12px]" @click="nextAuction()">下一场拍卖</button>
        <button class="btn-ghost w-full !py-1.5 !text-[12px]" @click="refreshAuction()">刷新拍品</button>
        <p class="text-[10px] text-ink-faint">出价须压过场中他人;高价拍稀有物易被盯上。神兽拍下即结缘,已有灵兽则换缘。</p>
      </div>
    </div>
  </div>

  <div v-else-if="variant === 'market'" class="space-y-4">
    <div>
      <SectionTitle title="延寿丹" :hint="`已服 ${b6.longevityPills}/${LONGEVITY_PILL_MAX} 枚`" />
      <div class="card-ink mt-2 px-4 py-3">
        <p class="text-[11px] text-ink-faint">每枚延寿 {{ LONGEVITY_PILL_YEARS }} 载 · 寿元 {{ lifespan.age }}/{{ lifespan.max }} 载<span v-if="lifespan.warn" class="text-cinnabar"> · 寿元将尽</span></p>
        <button class="btn-seal mt-2 w-full !py-1.5 !text-[12px]" :disabled="b6.longevityPills >= LONGEVITY_PILL_MAX" @click="takeLongevityPill()">
          {{ b6.longevityPills >= LONGEVITY_PILL_MAX ? '已达延寿上限' : '炼服延寿丹' }}
        </button>
      </div>
    </div>
  </div>

  <div v-else-if="variant === 'adventure'" class="space-y-4">
    <div>
      <SectionTitle title="海域猎妖" :hint="`胜场 ${b6.seaWins} · 妖丹 ${b6.demonCores}`" />
      <div class="card-ink mt-2 space-y-2 px-4 py-3">
        <div v-for="z in SEA_ZONES" :key="z.id" class="flex items-center gap-2">
          <div class="min-w-0 flex-1">
            <p class="font-kai text-[13px] text-ink">{{ z.name }}</p>
            <p class="truncate text-[10px] text-ink-faint">{{ z.desc }} · 胜得妖丹 {{ z.cores }}</p>
          </div>
          <button class="btn-seal shrink-0 !px-2.5 !py-1.5 !text-[11px]" :disabled="player.major < z.minMajor" @click="seaHunt(z.id)">
            {{ player.major < z.minMajor ? `需${REALMS[z.minMajor]?.name}境` : '出海猎妖' }}
          </button>
        </div>
        <div v-for="r in DEMON_CORE_RECIPES" :key="r.id" class="flex items-center gap-2">
          <p class="flex-1 text-[12px] text-ink">{{ r.name }}</p>
          <button class="btn-seal shrink-0 !px-2.5 !py-1.5 !text-[11px]" :disabled="b6.demonCores < r.cores" @click="demonCoreCraft(r.id)">
            {{ b6.demonCores >= r.cores ? `妖丹 ${r.cores}` : `妖丹不足 ${r.cores}` }}
          </button>
        </div>
      </div>
    </div>

    <div>
      <SectionTitle title="虫群培养" :hint="`噬金灵虫 ${b6.wormCount} 只 · 虫王 ${b6.wormKing} 阶`" />
      <div class="card-ink mt-2 px-4 py-3">
        <p class="text-[11px] text-ink-faint">喂养灵草壮大虫群,出战噬金灵虫群词条随虫数与虫王放大</p>
        <button class="btn-seal mt-2 w-full !py-1.5 !text-[12px]" @click="feedWorms()">喂养(灵草 {{ WORM_FEED_HERB }})</button>
      </div>
    </div>

    <div>
      <SectionTitle title="真灵血脉" :hint="b6.bloodForm ? `惊蛰变 · ${bloodFormDef(b6.bloodForm)?.name}` : '未变身'" />
      <div class="card-ink mt-2 space-y-2 px-4 py-3">
        <div v-for="f in BLOOD_FORMS" :key="f.id" class="flex items-center gap-2">
          <div class="min-w-0 flex-1">
            <p class="font-kai text-[13px] text-ink">{{ f.name }} <span class="text-[11px] text-ink-faint tabular">精血 {{ b6.bloodEssence[f.id] ?? 0 }}/{{ BLOOD_FORM_NEED }}</span></p>
            <p class="truncate text-[10px] text-ink-faint">{{ f.desc }} · {{ f.effectText }}</p>
          </div>
          <button class="btn-seal shrink-0 !px-2 !py-1.5 !text-[11px]" @click="exchangeEssence(f.id)">妖丹换血</button>
          <button
            class="btn-seal shrink-0 !px-2 !py-1.5 !text-[11px]"
            :disabled="(b6.bloodEssence[f.id] ?? 0) < BLOOD_FORM_NEED"
            @click="activateBloodForm(b6.bloodForm === f.id ? null : f.id)"
          >
            {{ b6.bloodForm === f.id ? '收变' : '变身' }}
          </button>
        </div>
      </div>
    </div>
  </div>

  <div v-else class="card-ink px-4 py-3">
    <div class="flex items-baseline gap-2">
      <span class="brush-bar h-3 w-0.75 rounded bg-cinnabar/80" />
      <h2 class="font-kai text-[15px] tracking-[0.25em] text-ink">寿元与苟道</h2>
      <span class="text-[11px] text-ink-faint tabular">{{ lifespan.age }}/{{ lifespan.max }} 载</span>
    </div>
    <p class="mt-2 text-[11px] text-ink-faint">
      延寿丹已服 {{ b6.longevityPills }}/{{ LONGEVITY_PILL_MAX }} 枚
      <span v-if="lifespan.warn" class="text-cinnabar">· 寿元将尽</span>
      <span v-if="b6.hunted > 0" class="text-cinnabar">· 被追杀 {{ b6.hunted }} 层</span>
      <span v-else>· 无人追杀</span>
    </p>
    <p class="mt-1 text-[10px] text-ink-faint">年龄随游戏时间推进(在线离线同口径);寿元将尽只提示,大限走轮回</p>
  </div>
</template>

<script setup lang="ts">
  import { computed } from 'vue'
  import SectionTitle from '@/components/common/SectionTitle.vue'
  import { usePlayerStore } from '@/stores/player'
  import { useDongfuStore } from '@/stores/dongfu'
  import { REALMS } from '@/data/realms'
  import { maxTierForMajor } from '@/data/regions'
  import { stoneByTier } from '@/core/formulas'
  import { mulN } from '@/utils/gnum'
  import { formatGN } from '@/utils/format'
  import {
    BLOOD_FORMS,
    BLOOD_FORM_NEED,
    CAVE_MAX_LV,
    CAVE_UPGRADES,
    DEMON_CORE_RECIPES,
    FACTION_MAX_LV,
    FACTION_MIN_MAJOR,
    FACTION_NAMES,
    LONGEVITY_PILL_MAX,
    LONGEVITY_PILL_YEARS,
    PORTAL_REPAIR_COST,
    PORTAL_STAGES,
    SEA_ZONES,
    SECTS,
    SECT_EXCHANGE,
    SECT_RANKS,
    WORM_FEED_HERB,
    auctionLotsOf,
    bloodFormDef,
    sectDef,
    sectRank
  } from '@/data/batch6'
  import {
    BID_MULTS,
    activateBloodForm,
    bidAuction,
    caveUpgradeCost,
    claimFactionIncome,
    demonCoreCraft,
    doSectTask,
    exchangeEssence,
    feedWorms,
    foundFaction,
    joinSect,
    lifespanStatus,
    nextAuction,
    refreshAuction,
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

  defineProps<{ variant: 'dongfu' | 'market' | 'auction' | 'adventure' | 'character' }>()

  const player = usePlayerStore()
  const dongfu = useDongfuStore()
  const b6 = computed(() => dongfu.batch6)
  const sect = computed(() => sectDef(b6.value.sectId))
  const rank = computed(() => sectRank(b6.value.sectTasksDone))
  const lots = computed(() => auctionLotsOf(b6.value.auctionRound))
  const lifespan = computed(() => lifespanStatus())

  function lotPrice(baseAmt: number, mult: number) {
    return mulN(stoneByTier(maxTierForMajor(player.major), baseAmt), mult)
  }
</script>
