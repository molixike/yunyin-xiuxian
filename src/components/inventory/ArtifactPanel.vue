<template>
  <div class="mt-3 flex items-center gap-2 px-1">
    <span class="shrink-0 text-[11px] text-ink-soft">随身</span>
    <template v-for="(row, k) in artifactSlotRows" :key="k">
      <div class="grid h-10 w-10 shrink-0 place-items-center rounded-md border border-dashed border-ink/20 bg-paper-deep/50">
        <GameIcon v-if="row" :name="row.def.icon" :size="20" :style="{ color: qualityDef(inventory.effectiveQualityOf(row.def.id)).color }" />
        <span v-else class="font-kai text-[11px] text-ink-faint">空</span>
      </div>
    </template>
    <span v-if="artifactSlots < ARTIFACT_MAX_SLOTS" class="text-[10px] text-ink-faint">
      · {{ artifactUnlockRealm }}境开第{{ cnNumber(ARTIFACT_MAX_SLOTS) }}位
    </span>
  </div>
  <!--
    数值取常数,不在界面另写。
    「通常」不可删:神鞭/无相念珠的主体、神魔镜的回补零重即封顶,逐件由「下一重」照实报。
  -->
  <p class="mt-1 px-1 text-[10px] text-ink-faint">
    祭炼一重,被动与神通通常各强 {{ formatPercent(ARTIFACT_LEVEL_BONUS) }} · 至多 {{ cnNumber(ARTIFACT_MAX_LEVEL) }}重
  </p>
  <!-- 本命法宝(二创):金丹认主,随身温养,祭炼升阶;剑类另有剑阵 -->
  <div class="mt-2 rounded-md border border-gold-ink/30 bg-gold-ink/5 px-3 py-2">
    <div class="flex items-center gap-2">
      <span class="font-kai text-[12px] text-gold-ink">本命</span>
      <span v-if="benmingDef" class="text-[12px]">{{ benmingDef.name }}</span>
      <span v-else class="text-[11px] text-ink-faint">{{ player.major >= BENMING_UNLOCK_MAJOR ? '未认主' : '金丹境认主' }}</span>
      <span v-if="benmingDef" class="ml-auto text-[10px] text-ink-faint tabular">
        温养 {{ benmingLayer }}/{{ BENMING_MAX_WARMTH_LAYER }} 层 · {{ BENMING_GRADE_NAMES[inventory.benmingGrade] }}
        <template v-if="swordCount"> · 剑阵 {{ swordCount }} 口</template>
      </span>
    </div>
    <div v-if="benmingDef" class="mt-1.5 flex items-center gap-2">
      <div class="h-1.5 grow rounded-full bg-ink/6">
        <div class="h-full rounded-full bg-gold-ink/80" :style="{ width: `${(inventory.benmingWarmth / BENMING_MAX_WARMTH) * 100}%` }" />
      </div>
      <button
        class="btn-ghost shrink-0 !px-2.5 !py-1 !text-[11px] tabular"
        :disabled="!gradeCost"
        @click="gradeUpBenming()"
      >
        <template v-if="gradeCost">祭炼升阶(玄铁 {{ gradeCost.ore }} · 尘 {{ gradeCost.dust }} · 灵石 {{ formatGN(gradeCost.stone) }})</template>
        <template v-else>祭炼已满</template>
      </button>
    </div>
    <!-- 本命升品(二创第三批):品阶一档一档升至神品;祭炼圆满+境界+温养三门槛 -->
    <div v-if="benmingDef" class="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1">
      <span
        class="text-[11px] tabular"
        :style="{ color: qualityColorByRank(inventory.effectiveRankOf(benmingDef.id)) }"
      >
        {{ qualityNameByRank(inventory.effectiveRankOf(benmingDef.id)) }}
        <template v-if="promoteInfo">→ {{ qualityNameByRank(promoteInfo.req.rank) }}</template>
      </span>
      <template v-if="promoteInfo">
        <span class="text-[10px] text-ink-faint tabular">
          需{{ REALMS[promoteInfo.req.major]?.name }}境 · 温养 {{ promoteInfo.req.warmthLayer }} 层 · 祭炼圆满
        </span>
        <button
          class="btn-ghost ml-auto shrink-0 !px-2.5 !py-1 !text-[11px] tabular"
          :disabled="promoteInfo.missing.length > 0"
          @click="promoteBenming()"
        >
          升品(玄铁 {{ promoteInfo.cost.ore }} · 尘 {{ promoteInfo.cost.dust }} · 灵石
          {{ formatGN(promoteInfo.cost.stone) }})
        </button>
        <span v-if="promoteInfo.missing.length" class="w-full text-right text-[10px] text-cinnabar tabular">
          {{ promoteInfo.missing.join(' · ') }}
        </span>
      </template>
      <span v-else class="text-[10px] text-ink-faint">已至混沌灵宝</span>
    </div>
  </div>
  <div v-if="artifactRows.length" class="mt-2 space-y-2.5">
    <!-- 底色固定 6%,不随档加深:密卡深底会压低正文对比度;档位线索交给边框与角章 -->
    <div
      v-for="row in artifactRows"
      :key="row.def.id"
      class="card-ink relative px-4 py-3"
      :style="{
        borderColor: tint(qualityColorByRank(row.rank), qualityTierStyle(row.quality).border),
        background: tint(qualityColorByRank(row.rank), 0.06)
      }"
    >
      <QualityAura :quality="row.quality" />
      <!-- 最上档质感:四角御纹 + 流光 -->
      <span v-if="lusterOf(row.quality)" class="luster-cornice" aria-hidden="true" />
      <span v-if="lusterOf(row.quality)" class="luster-sheen" aria-hidden="true" />
      <!-- 满重:与品阶光环分开的一套形状(顶边横杠),见 ui/masteryMark -->
      <span v-if="row.mastery" class="mastery-bar" :title="row.mastery.label" />
      <span v-if="row.rare" class="absolute right-2 top-2 leading-none">
        <QualitySeal :quality="row.quality" :size="16" />
      </span>
      <!-- pr-3:给右上 16px 角章让位,否则与重数叠字 -->
      <div class="flex items-center gap-2" :class="{ 'pr-3': row.rare }">
        <GameIcon :name="row.def.icon" :size="18" :style="{ color: qualityDef(row.quality).color }" />
        <span
          class="font-kai text-[14px]"
          :class="{ 'q-plaque': row.plaque }"
          :style="{ color: row.rank >= 9 ? qualityColorByRank(row.rank) : qualityTextColor(row.quality) }"
          >{{ row.def.name }}</span
        >
        <span
          v-if="row.rank >= 9"
          class="shrink-0 rounded border px-1.5 py-0.5 text-[10px] leading-none"
          :style="{ color: qualityColorByRank(row.rank), borderColor: qualityColorByRank(row.rank) }"
          >混沌灵宝</span
        >
        <QualityTag v-else :quality="row.quality" />
        <!-- 法宝等级称「重」不称「阶」:阶指地界与装备层级 -->
        <span class="ml-auto tabular text-[11px] text-gold-ink">{{ artifactLevelLabel(row.owned.level) }}</span>
      </div>
      <div class="mt-1.5 flex items-center gap-1.5">
        <span class="shrink-0 text-[10px] text-ink-faint">祭炼</span>
        <span
          v-for="n in ARTIFACT_MAX_LEVEL"
          :key="n"
          class="h-1.5 grow rounded-full transition-colors"
          :class="n <= row.owned.level ? (row.owned.level >= ARTIFACT_MAX_LEVEL ? 'bg-gold-ink' : 'bg-cinnabar/80') : 'bg-ink/6 border border-ink/15'"
        />
      </div>
      <p class="mt-1.5 text-[11px] leading-relaxed text-ink-faint">{{ row.def.desc }}</p>
      <p class="mt-1 flex items-baseline gap-1.5 text-[11px]">
        <span class="shrink-0 rounded border border-azure/40 bg-azure/10 px-1.5 py-0.5 text-[10px] leading-relaxed text-ink">被动</span>
        <span class="text-azure">{{ passiveLines(row.def.id, row.owned.level).join(' · ') }}</span>
      </p>
      <!-- 神通说明按祭炼现算,与战斗同读 artifactActiveText -->
      <p class="mt-1 flex items-baseline gap-1.5 text-[11px]">
        <span class="shrink-0 rounded border border-violet-ink/40 bg-violet-ink/10 px-1.5 py-0.5 text-[10px] leading-relaxed text-ink">神通</span>
        <!--
          性质与纹:八种神通此前只写成一句文案,性质一律看不出来(见 ui/artifactShape)。
          攻 / 护 / 削 / 净四类,纹样八种各一 —— 纹是主判据,色只作辅助。
        -->
        <span
          v-if="row.shape"
          class="artifact-shape shrink-0"
          :class="`artifact-shape--${row.shape.disposition}`"
          :title="row.shape.label"
          role="img"
          :aria-label="row.shape.label"
        >
          <span class="artifact-shape__crest" :class="`artifact-shape__crest--${row.shape.crest}`" aria-hidden="true" />
          <span class="artifact-shape__name">{{ row.shape.dispositionName }}</span>
        </span>
        <span class="text-violet-ink">「{{ row.def.active.name }}」:{{ artifactActiveText(row.def, row.owned.level, row.rank) }}</span>
      </p>
      <!--
        神通节奏:每隔几回合出手一次,是法宝之间最实质的差别之一
        —— 同样一句「造成伤害」,三回合一次与五回合一次是两种分量(见 ui/artifactCadence)。
      -->
      <p class="mt-0.5 flex items-center gap-1.5 text-[10px] text-ink-faint">
        <span class="shrink-0">节奏</span>
        <span
          v-if="row.cadence.cadence === 'everyN'"
          class="artifact-cadence-pips shrink-0"
          role="img"
          :aria-label="row.cadence.label"
          :title="row.cadence.label"
        >
          <i v-for="(on, i) in cadencePips(row.cadence)" :key="i" :class="{ on }" />
        </span>
        <span :class="row.cadence.cadence === 'always' ? 'text-gold-ink' : ''">{{ row.cadence.label }}</span>
      </p>
      <p v-if="nextGainText(row.def.id, row.owned.level)" class="mt-1 text-[10px] leading-relaxed text-ink-faint tabular">
        下一重:{{ nextGainText(row.def.id, row.owned.level) }}
      </p>
      <div class="mt-2.5 grid grid-cols-2 gap-2">
        <button
          class="btn-seal w-full !py-1.5 !text-[12px]"
          :class="{ '!bg-ink-faint': row.equipped }"
          @click="toggleArtifact(row.def.id)"
        >
          <!-- 槽满时按钮列出全部让位件(超编时不止一件,见 artifactEvictedBy) -->
          {{ row.equipped ? '收回法宝' : row.evicts.length ? `替下${row.evicts.join('、')}` : '随身携带' }}
        </button>
        <!--
          满重不再让按钮消失:它与「随身携带」并排各占一半,一消失整行布局就变,
          玩家还看不出是「满了」还是「坏了」。改成禁用并写原因(AGENTS.md「禁用即给原因」)。
        -->
        <button
          class="btn-ghost w-full !py-1.5 !text-[12px] tabular"
          :disabled="!row.upCost || row.short?.short != null"
          :title="row.upCost ? undefined : artifactCapToast()"
          @click="upgradeArtifact(row.def.id)"
        >
          <!-- 两种代价都须写出:炼化扣悟道点与灵石(见 forge.artifactUpCost) -->
          <template v-if="row.upCost">炼化(悟道 {{ row.upCost.wudao }} · 灵石 {{ formatGN(row.upCost.stone) }})</template>
          <template v-else>已至上限</template>
        </button>
      </div>
      <button
        v-if="inventory.benmingId !== row.def.id"
        class="btn-ghost mt-2 w-full !py-1 !text-[11px]"
        :disabled="player.major < BENMING_UNLOCK_MAJOR"
        @click="bindBenming(row.def.id)"
      >
        {{ player.major < BENMING_UNLOCK_MAJOR ? '金丹境认主' : inventory.benmingId ? '换为本命' : '认主本命' }}
      </button>
      <p v-else class="mt-2 text-center text-[11px] text-gold-ink">本命法宝</p>
      <!-- 缺料就地报缺口,不靠 hover -->
      <p v-if="row.upCost && row.short?.short" class="mt-1 text-right text-[10px] leading-relaxed text-cinnabar tabular">
        {{ artifactShortText(row.short) }}
      </p>
      <!--
        连炼:二步确认与强化连升同一套。
        flex-wrap + 文本保底宽不可去:否则 320 下说明被 shrink-0 钮压成 0 宽竖排。
      -->
      <div v-if="row.artPlan.levels >= 2" class="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1.5 rounded-md border border-ink/10 bg-paper-deep/50 px-2.5 py-2">
        <template v-if="batchArtConfirm !== row.def.id">
          <p class="min-w-[5rem] flex-1 text-[10px] leading-snug text-ink-soft">
            连炼至 <span class="font-kai text-[11px] text-cinnabar">第 {{ row.owned.level + row.artPlan.levels }} 重</span>
            <span class="mt-0.5 block text-[9px] text-ink-faint tabular">共耗 悟道×{{ row.artPlan.wudao }} · 灵石 {{ formatGN(row.artPlan.stone) }}</span>
          </p>
          <button class="btn-ghost shrink-0 !px-3 !py-2 !text-[11px]" @click="batchArtConfirm = row.def.id">连 炼</button>
        </template>
        <template v-else>
          <p class="min-w-[5rem] flex-1 text-[10px] leading-snug text-ink-soft">
            连炼 {{ row.artPlan.levels }} 重 · 悟道×{{ row.artPlan.wudao }} · 灵石 {{ formatGN(row.artPlan.stone) }}
          </p>
          <button class="btn-ghost shrink-0 !px-2.5 !py-2 !text-[11px]" @click="batchArtConfirm = null">再想想</button>
          <button class="btn-seal shrink-0 !px-2.5 !py-2 !text-[11px]" @click="runArtifactBatch(row.def.id)">连 炼</button>
        </template>
      </div>
    </div>
  </div>
  <!-- 未得的可锻造法宝(二创):炼器台确定获取线 -->
  <div v-if="craftableRows.length" class="mt-3 space-y-2">
    <p class="px-1 text-[11px] text-ink-soft">炼器锻造</p>
    <div
      v-for="row in craftableRows"
      :key="row.def.id"
      class="flex items-center gap-2 rounded-md border border-ink/10 px-3 py-2"
    >
      <GameIcon :name="row.def.icon" :size="16" :style="{ color: qualityDef(row.def.quality).color }" />
      <span class="shrink-0 whitespace-nowrap font-kai text-[13px]">{{ row.def.name }}</span>
      <QualityTag :quality="row.def.quality" />
      <button class="btn-ghost ml-auto min-w-0 !px-2.5 !py-1 !text-[11px] tabular" @click="craftArtifact(row.def.id)">
        锻造(玄铁 {{ row.cost.ore }} · 尘 {{ row.cost.dust }} · 灵石 {{ formatGN(row.cost.stone) }})
      </button>
    </div>
  </div>
  <!-- 空态与名号/灵兽册同一套:哑印 + 楷体标签 -->
  <p v-else class="mt-12 text-center">
    <span class="empty-seal" aria-hidden="true">宝</span>
    <span class="mt-2.5 block font-kai text-[12px] tracking-[0.2em] text-ink-soft">暂无法宝</span>
  </p>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { useInventoryStore } from '@/stores/inventory'
import { usePlayerStore } from '@/stores/player'
import { useUiStore } from '@/stores/ui'
import { qualityColorByRank, qualityDef, qualityNameByRank, qualityTextColor } from '@/data/qualities'
import { shortageText } from '@/ui/resourceShortText'
import { REALMS } from '@/data/realms'
import {
  artifactActiveText,
  artifactDef,
  artifactEvictedBy,
  artifactLevelLabel,
  artifactNextLevelGain,
  artifactSlotViews,
  artifactValue,
  ARTIFACT_LEVEL_BONUS,
  ARTIFACT_MAX_LEVEL,
  ARTIFACT_MAX_SLOTS,
  ARTIFACT_SLOT_UNLOCK_MAJOR,
  artifactSlotsFor
} from '@/data/artifacts'
import {
  artifactBatchPlan,
  benmingGradeCostNow,
  bindBenming,
  artifactCraftCost,
  artifactShortfall,
  benmingPromoteInfo,
  promoteBenming,
  artifactUpCost,
  craftArtifact,
  gradeUpBenming,
  upgradeArtifact,
  upgradeArtifactBatch
} from '@/core/forge'
import {
  BENMING_GRADE_NAMES,
  BENMING_MAX_WARMTH,
  BENMING_MAX_WARMTH_LAYER,
  BENMING_UNLOCK_MAJOR,
  benmingWarmthLayer,
  swordArrayCount
} from '@/data/benming'
import { ARTIFACTS } from '@/data/artifacts'
import { STAT_NAMES, statCaveat, statModPhrase } from '@/data/statNames'
import { artifactSlotReplacedToast, artifactToggleToast } from '@/ui/inventoryText'
import { artifactCapToast } from '@/ui/forgeText'
import { cnNumber, formatGN, formatGap, formatPercent } from '@/utils/format'
import { tint } from '@/utils/colorToken'
import { isRareQuality, qualityTierStyle } from '@/ui/qualityTier'
import { qualityAura } from '@/ui/qualityAura'
import { artifactMastery } from '@/ui/masteryMark'
import GameIcon from '@/components/common/GameIcon.vue'
import QualityTag from '@/components/common/QualityTag.vue'
import QualitySeal from '@/components/common/QualitySeal.vue'
import QualityAura from '@/components/common/QualityAura.vue'
import { lusterOf } from '@/ui/luster'
import { cadenceMark, cadencePips } from '@/ui/artifactCadence'
import { artifactActiveNoun, artifactShapeMark } from '@/ui/artifactShape'

const inventory = useInventoryStore()
const player = usePlayerStore()
const ui = useUiStore()

const artifactSlots = computed(() => artifactSlotsFor(player.major))
const benmingDef = computed(() => (inventory.benmingId ? artifactDef(inventory.benmingId) : undefined))
const benmingLayer = computed(() => benmingWarmthLayer(inventory.benmingWarmth))
const swordCount = computed(() =>
  benmingDef.value
    ? swordArrayCount(benmingDef.value, player.major, inventory.benmingWarmth, inventory.effectiveRankOf(benmingDef.value.id))
    : 0
)
const gradeCost = computed(() => benmingGradeCostNow())
const promoteInfo = computed(() => benmingPromoteInfo())
const craftableRows = computed(() =>
  ARTIFACTS.filter(d => d.craftable && !inventory.artifacts.some(a => a.defId === d.id)).map(def => ({
    def,
    cost: artifactCraftCost(def.id)!
  }))
)
/** 逐槽视图按佩带顺序,不按品质:第一格最先让位,须与替下判据(store 的 slice(1))同序 */
const artifactSlotRows = computed(() =>
  artifactSlotViews(inventory.equippedArtifacts, inventory.artifacts, artifactSlots.value)
)
/** 开第二法宝位之境名,随门槛常数走 */
const artifactUnlockRealm = computed(() => REALMS[ARTIFACT_SLOT_UNLOCK_MAJOR]?.name ?? '')

const artifactRows = computed(() =>
  inventory.artifacts
    .map(a => {
      const upCost = artifactUpCost(a.defId)
      const short = upCost ? artifactShortfall(upCost) : null
      const def = artifactDef(a.defId)!
      const quality = inventory.effectiveQualityOf(a.defId)
      return {
        owned: a,
        def,
        quality,
        rank: inventory.effectiveRankOf(a.defId),
        upCost,
        short,
        artPlan: artifactBatchPlan(a.defId),
        equipped: inventory.equippedArtifacts.includes(a.defId),
        rare: isRareQuality(quality),
        plaque: qualityAura(quality).plaque,
        /** 满重标记:与品阶分开的一套形制 */
        mastery: artifactMastery(a.level),
        /** 神通节奏形制:每隔几回合出手一次(见 ui/artifactCadence) */
        cadence: cadenceMark(def),
        /** 神通性质形制:攻/护/削/净(见 ui/artifactShape) */
        shape: artifactShapeMark(def),
        /** 按下会替下哪几件;判据与槽位画法同源 */
        evicts: (() => {
          const ids = artifactEvictedBy(inventory.equippedArtifacts, artifactSlots.value)
          return ids.map(id => artifactDef(id)?.name ?? id)
        })()
      }
    })
    // 与行囊同一套排法:品质降序 → 祭炼高者在前
    .sort(
      (a, b) =>
        qualityDef(b.quality).rank - qualityDef(a.quality).rank ||
        b.owned.level - a.owned.level ||
        a.def.name.localeCompare(b.def.name)
    )
)

function toggleArtifact(defId: string): void {
  /** 让位名单须在换件之前取:换件会改写 equippedArtifacts,事后再取会念成刚戴上的那一件 */
  const evicted = artifactEvictedBy(inventory.equippedArtifacts, artifactSlots.value).map(
    id => artifactDef(id)?.name ?? id
  )
  const result = inventory.toggleArtifact(defId, artifactSlots.value)
  const name = artifactDef(defId)?.name ?? defId
  if (result === 'replaced') {
    // 让位件全念出来,须与按钮点名一致
    ui.toast(artifactSlotReplacedToast(evicted), 'info')
  } else if (result === 'equipped' || result === 'unequipped') {
    // 正常祭炼/收回也要有回执:按钮是同一个,不回执就看不出点成没成
    ui.toast(artifactToggleToast(name, result === 'equipped'), 'info')
  }
}

/** 连炼二步确认态 */
const batchArtConfirm = ref<string | null>(null)
function runArtifactBatch(defId: string): void {
  batchArtConfirm.value = null
  upgradeArtifactBatch(defId) // toast 由服务报
}

function artifactShortText(short: NonNullable<(typeof artifactRows.value)[number]['short']>): string {
  const parts: string[] = []
  if (short.wudao > 0) parts.push(shortageText('悟道点', short.wudao))
  if (short.stone.m > 0) parts.push(shortageText('灵石', formatGap(short.stone)))
  return parts.join(' · ')
}

function passiveLines(defId: string, level: number): string[] {
  const def = artifactDef(defId)
  if (!def) return []
  // 与属性汇总(store/inventory)同源
  return Object.entries(artifactValue(def, level, inventory.effectiveRankOf(defId)).passive).map(([k, v]) =>
    statModPhrase(k, v as number)
  )
}

/** 下一重的账:被动逐项 + 神通主体 + 吸命回补;满重时为空 */
function nextGainText(defId: string, level: number): string {
  const def = artifactDef(defId)
  const gain = def ? artifactNextLevelGain(def, level, inventory.effectiveRankOf(defId)) : null
  if (!gain) return ''
  const parts = gain.passive.map(p => {
    const caveat = statCaveat(p.key)
    const span = `${STAT_NAMES[p.key] ?? p.key} ${formatPercent(p.from)} → ${formatPercent(p.to)}`
    return caveat ? `${span}(${caveat})` : span
  })
  if (gain.active) {
    const noun = artifactActiveNoun(def)
    /** 零重即封顶的件直接报「已至上限」与封顶值 */
    const alreadyCapped = gain.active.capped && Math.abs(gain.active.to - gain.active.from) < 1e-9
    parts.push(
      alreadyCapped
        ? `神通${noun}已至上限(${formatPercent(gain.active.to)})`
        : `神通${noun} ${formatPercent(gain.active.from)} → ${formatPercent(gain.active.to)}${gain.active.capped ? '(已至上限)' : ''}`
    )
  } else {
    parts.push('神通不变')
  }
  if (gain.heal) {
    parts.push(`回补 ${formatPercent(gain.heal.from)} → ${formatPercent(gain.heal.to)}${gain.heal.capped ? '(已至上限)' : ''}`)
  }
  return parts.join(' · ')
}
</script>
