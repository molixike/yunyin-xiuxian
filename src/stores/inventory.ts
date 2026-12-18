/** 背包与装备状态 */
import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import type { ArtifactOwned, EquipmentInstance, EquipSlot, GNum, StatMods } from '@/types'
import { add, cmp, gn, gnZero } from '@/utils/gnum'
import { persistConfig } from '@/utils/storage'
import { resolveEquipStats } from '@/core/equipGen'
import { mergeMods } from '@/core/statsCalc'
import { useLoreStore } from '@/stores/lore'
import { ARTIFACT_MAX_LEVEL, ARTIFACT_MAX_SLOTS, artifactDef, artifactValue } from '@/data/artifacts'
import {
  BENMING_MAX_GRADE,
  BENMING_MAX_WARMTH,
  BENMING_PROMOTE_WARMTH_KEEP,
  BENMING_SWAP_COOLDOWN_MS,
  BENMING_SWAP_WARMTH_KEEP,
  benmingMods,
  effectiveArtifactQuality,
  effectiveArtifactRank
} from '@/data/benming'
import type { QualityId } from '@/types'
import { BAG_CAPACITY, EQUIP_AFFIX_HARD_CAP } from '@/data/constants'
import { EQUIP_LEVEL_SANITIZE_CAP } from '@/data/buildings'
import { EQUIP_COUNTER_MAX } from '@/data/constants'

/**
 * 单件装备「累计投入器灵尘」的读档上界。
 *
 * 这个字段会被 `enhanceInvested` **原样退还给玩家**(分解/回收时),
 * 坏档写 `1e300` 就等于让玩家白得 1e300 器灵尘。
 * 上界按真实最大投入算:满强化(15 级、最高层级、最高品质)累计实测 8743,
 * 取两万留余量 —— 正常到不了,越过的必定是坏档。
 */
const INVESTED_DUST_MAX = 20_000
/** 累计投入灵石的读档上界:满强化实测 5.32e11,取约 2.3 倍余量(同 dust 的比例) */
const INVESTED_STONE_MAX = gn(1.2e12)
import { EQUIP_SLOTS, MAX_EQUIP_TIER, equipmentTemplate } from '@/data/equipment'
import { QINGYUN_SWORD_ID } from '@/data/qingyunSet'
import { qingyunCount, qingyunSetMods } from '@/core/equipSet'
import { gongfaDef } from '@/data/gongfa'
import { pillDef } from '@/data/pills'
import { CHAOS_RANK, QUALITIES } from '@/data/qualities'
import { affixDef } from '@/data/affixes'
import { asArray, asBoundedGNum, asFiniteNumber, asNumberRecord, asRecord, asStringArray, truncateCodePoints } from '@/utils/saveShape'
import { PUPPET_COUNT_HARD_CAP, PUPPET_MAX_GRADE, talismanDef } from '@/data/batch5'

export const useInventoryStore = defineStore(
  'inventory',
  () => {
    const items = ref<EquipmentInstance[]>([])
    const equipped = ref<Partial<Record<EquipSlot, string>>>({})
    const pills = ref<Record<string, number>>({})
    const artifacts = ref<ArtifactOwned[]>([])
    /** 已祭炼的法宝(元婴起可佩两件) */
    const equippedArtifacts = ref<string[]>([])
    /** 本命法宝(二创):认主的法宝 id,未认主为 null;老档无此字段走默认 */
    const benmingId = ref<string | null>(null)
    /** 本命温养点数(随身 1 分钟 1 点,十层封顶) */
    const benmingWarmth = ref(0)
    /** 本命祭炼升阶(0..3) */
    const benmingGrade = ref(0)
    /** 上次换本命时刻(冷却判据) */
    const benmingSwapAt = ref(0)
    /** 境界镜像(剑阵档位判据;由引擎/服务同步,免 inventory 与 player 成环) */
    const benmingMajor = ref(0)
    /**
     * 本命升品后的有效品阶覆盖(二创第三批):artifactId → rank。
     * 炼成的是法宝本身:换主保留、重新认主仍在;轮回随法宝库清除。
     * 老档无此字段走默认空表(出生品阶)。
     */
    const artifactQualityRank = ref<Record<string, number>>({})
    /**
     * 主修功法镜像(苍篁剑诀剑阵联动判据):由 cultivation 在 learn/equipMain/sanitize
     * 同步,免 inventory 与 cultivation 成环(同 benmingMajor 的路数)。老档无此字段走 null。
     */
    const mainGongfaMirror = ref<string | null>(null)
    /** 傀儡编队(二创第五批):数量 + 阶位(0~3);老档无此字段走默认空编队,轮回散去 */
    const puppets = ref<{ count: number; grade: number }>({ count: 0, grade: 0 })
    /** 灵符库存(二创第五批):id → 张数,仿丹匣记录式;老档走默认空,轮回散去 */
    const talismans = ref<Record<string, number>>({})

    /**
     * 存档修复:行囊/丹药/法宝坏形会让装备合计与图鉴渲染期抛错。
     * 重复 uid 只留首件:`equippedUids` 是 uid 集合,同号两件会同时算进属性。
     * tier/level/词条 roll 的 NaN 会让 `finalStats` 攻防血归零;
     * affixes 非数组会让背包/详情/重铸读 `.length` 抛错。
     */
    function sanitize(): void {
      const seenUid = new Set<string>()
      const qualityIds = new Set(QUALITIES.map(q => q.id))
      const cleanItems: EquipmentInstance[] = []
      for (const raw of asArray<unknown>(items.value)) {
        if (!raw || typeof raw !== 'object') continue
        const it = raw as Partial<EquipmentInstance>
        // 认不出的模板不丢:界面以「旧物」兜底名显示,玩家可自行处置
        if (typeof it.uid !== 'string' || !it.uid || seenUid.has(it.uid)) continue
        seenUid.add(it.uid)
        const affixes = asArray<{ id: string; roll: number }>(
          it.affixes,
          [],
          a => !!a && typeof a === 'object' && typeof (a as { id?: unknown }).id === 'string'
        )
          .filter(a => !!affixDef(a.id))
          .map(a => ({
            id: a.id,
            // 负 roll 会被 affixValue 当 0 却按满值显示,>1 则超上限
            roll: asFiniteNumber(a.roll, 0, 0, 1)
          }))
          // 条数也要设界:品质表最高 8 条、洗练只换不增,坏档却能让一件带几千条
          .slice(0, EQUIP_AFFIX_HARD_CAP)
        const rawQuality = it.quality as unknown
        cleanItems.push({
          ...it,
          uid: it.uid,
          templateId: typeof it.templateId === 'string' ? it.templateId : '',
          quality: typeof rawQuality === 'string' && qualityIds.has(rawQuality as never) ? (rawQuality as EquipmentInstance['quality']) : 'mortal',
          tier: Math.floor(asFiniteNumber(it.tier, 1, 1, MAX_EQUIP_TIER)),
          // 只夹到「基础上限 + 满建筑加成」量级;实际上限由执行侧 equipLevelCap() 把关。
          // 上界取自建筑表推导,不写死数字:炼器台上限一改,这里跟着走。
          level: Math.floor(asFiniteNumber(it.level, 0, 0, EQUIP_LEVEL_SANITIZE_CAP)),
          affixes,
          locked: it.locked === true,
          /*
           * 两个计数器只用于显示(「已重铸 N 次」),但那一处是裸插值,
           * 没有格式化兜底 —— 坏档写 1e300 会印成「已重铸 1e+300 次」。
           * 上界取一万:一次游戏里重铸几千次已极罕见,到不了的必定是坏档。
           */
          reforgeCount: Math.floor(asFiniteNumber(it.reforgeCount, 0, 0, EQUIP_COUNTER_MAX)),
          sealedAffixIds: [...new Set(asStringArray(it.sealedAffixIds))].filter(id => affixes.some(a => a.id === id)),
          transferCount: Math.floor(asFiniteNumber(it.transferCount, 0, 0, EQUIP_COUNTER_MAX)),
          note: typeof it.note === 'string' && it.note ? truncateCodePoints(it.note, 4) : undefined,
          ...(it.invested && typeof it.invested === 'object'
            ? {
                invested: {
                  /*
                   * 累计投入的器灵尘 —— 它会经 `enhanceInvested` **原样退还给玩家**
                   * (分解/回收时),坏档写 1e300 就等于让玩家白得 1e300 器灵尘。
                   *
                   * 上界按真实最大投入算:满强化(15 级、最高层级、最高品质)累计实测 8743,
                   * 取两万留余量。越界**归零**而不是夹到上界 —— 夹到两万仍是白送两万,
                   * 与「道源越界归零」同一条理:坏值本就没有可信来源,
                   * 归零的语义是「这件装备没投入过」。
                   */
                  dust: (() => {
                    const v = Math.floor(asFiniteNumber((it.invested as { dust?: unknown }).dust, 0, 0))
                    return v > INVESTED_DUST_MAX ? 0 : v
                  })(),
                  /*
                   * 灵石同理:它也经 `enhanceInvested` 原样退还,而 `asBoundedGNum`
                   * 的上界是 `SAVE_GNUM_MAX_EXP`(999)—— 坏档写 `9.99e900` 照样通过,
                   * 等于白送一笔比 `Number.MAX_VALUE` 还大的灵石。实测塞 `9.99e900` 后
                   * sanitize 不修,而同一个结构里的 `dust` 早被两万的上界挡住。
                   *
                   * 上界按真实最大投入算:满强化(15 级、最高层级、最高品质)累计
                   * `5.32e11`,与 `dust` 同一条思路取约 2.3 倍余量。越界**归零**,
                   * 理由与 `dust` 同:夹到上界仍是白送。
                   */
                  stone: (() => {
                    const st = asBoundedGNum((it.invested as { stone?: unknown }).stone)
                    return cmp(st, INVESTED_STONE_MAX) > 0 ? gnZero() : st
                  })()
                }
              }
            : {})
        })
      }
      /*
       * 超容量坏档截断。
       *
       * BAG_CAPACITY 原本只用来判 bagFull(「行囊已满」),从不用来限容;
       * 于是把 items 撑到几千件的坏档会被原样吃下,bagFull 恒为 true,
       * addItem 从此一律 return false —— 玩家再也捡不到装备,且界面要渲染几千行。
       *
       * 截断时优先保住已装备的件(equipped 的原始映射还没被校验,这里只按 uid 认),
       * 其余按读档顺序保留。容量本身就是玩家正常能持有的上限,不构成惩罚。
       */
      if (cleanItems.length > BAG_CAPACITY) {
        const rawEquippedForCap = asRecord<unknown>(equipped.value)
        const keepUid = new Set(
          Object.values(rawEquippedForCap).filter((u): u is string => typeof u === 'string' && u.length > 0)
        )
        const equippedKept = cleanItems.filter(it => keepUid.has(it.uid))
        const restKept = cleanItems.filter(it => !keepUid.has(it.uid))
        const room = Math.max(0, BAG_CAPACITY - equippedKept.length)
        // 保持读档顺序:已装备的与其余的各自有序,合并时按原下标重排
        const keepIds = new Set([...equippedKept, ...restKept.slice(0, room)].map(it => it.uid))
        items.value = cleanItems.filter(it => keepIds.has(it.uid))
      } else {
        items.value = cleanItems
      }
      // 装备栏只留「槽名合法 + 件存在 + 件属该槽 + 未被前面的槽占用」的映射
      const rawEquipped = asRecord<unknown>(equipped.value)
      const validUids = new Set(items.value.map(it => it.uid))
      const usedUids = new Set<string>()
      const fixedEquipped: Partial<Record<EquipSlot, string>> = {}
      for (const slot of EQUIP_SLOTS) {
        const uid = rawEquipped[slot]
        if (typeof uid !== 'string' || !uid || usedUids.has(uid) || !validUids.has(uid)) continue
        const inst = items.value.find(it => it.uid === uid)
        if (!inst || equipmentTemplate(inst.templateId)?.slot !== slot) continue
        fixedEquipped[slot] = uid
        usedUids.add(uid)
      }
      equipped.value = fixedEquipped
      // 丹匣只留认得且数量 > 0 的条目(同 spendPill 吃完即删):野 id 会被道童「寻药」缺口统计当成存量
      /*
       * 丹药存量须封顶。原先只滤「野 id 与 <=0」,没有上界 —— 而 `addPill` 也不设限,
       * 坏档写 `1e300` 会原样留下,而 `InventoryView` 那两处是裸插值
       * (`×{{ row.count }}`、`持有 ×{{ currentPill.count }}`),会印成「×1e+300」。
       *
       * 上界取 `EQUIP_COUNTER_MAX`(一亿):与「已重铸 / 已转移」同一把尺 ——
       * 那里写着「取值不能凭够用定」,因为 `addPill` 同样没有天然上限。
       * 一亿远低于 `1e21`(裸插值转科学计数法的门槛),又比任何真实存量都宽。
       */
      pills.value = Object.fromEntries(
        Object.entries(asNumberRecord(pills.value, 0))
          .map(([id, n]): [string, number] => [id, Math.min(EQUIP_COUNTER_MAX, Math.floor(n))])
          .filter(([id, n]) => !!pillDef(id) && n > 0)
      )
      /*
       * 法宝库:同 defId 只留一条;野 defId 清掉(法宝页 `artifactDef(a.defId)!` 取品质会抛错)。
       *
       * 去重与夹取重数的**先后**有讲究:先夹后并、并时取较大的重数。
       * 反过来(先按出现顺序去重、再夹)会把坏档里的 `level: 1e300` 夹成满重 9 ——
       * 同一件法宝若还另有一条真实记录(实测 level: 2),玩家白得七重。
       * 先夹后取较大值,坏值那条仍然停在 9 但只影响它自己,好值那条不会被它顶掉。
       *
       * `addArtifact` 已保证正常路径不产生重复,这两条只对坏档生效。
       */
      const bestLevel = new Map<string, number>()
      for (const a of asArray<ArtifactOwned>(
        artifacts.value,
        [],
        x => !!x && typeof (x as ArtifactOwned).defId === 'string' && !!artifactDef((x as ArtifactOwned).defId)
      )) {
        /*
         * 重的三分法 —— 别把两类坏值混为一谈:
         *   ① 不是有限数(`'x'` / NaN / Infinity):**归 0 并保留**该件法宝。
         *      「拥有」与「重数」是两件事,重数读不出不该连法宝一起没收
         *      (既有判据「法宝坏重数归一后,祭炼不会把悟道点写成 NaN」钉着这一条)。
         *   ② 有限但越界(`1e300` / 负数):**整条丢掉**,不参与合并。
         *      若先夹再比,`1e300` 会夹成满重 9 并顶掉同一件法宝的真实记录(例如 level: 2),
         *      玩家白得七重。
         */
        const raw = a.level
        const finite = typeof raw === 'number' && Number.isFinite(raw)
        const level = finite ? Math.floor(raw as number) : 0
        if (finite && (level < 0 || level > ARTIFACT_MAX_LEVEL)) continue
        const prev = bestLevel.get(a.defId)
        if (prev === undefined || level > prev) bestLevel.set(a.defId, level)
      }
      artifacts.value = [...bestLevel].map(([defId, level]) => ({ defId, level }))
      // 祭炼位:去重、只留在库的、裁到 ARTIFACT_MAX_SLOTS(与 toggleArtifact/applyLoadout 同尺)
      const ownedArtifactIds = new Set(artifacts.value.map(a => a.defId))
      equippedArtifacts.value = [...new Set(asStringArray(equippedArtifacts.value))]
        .filter(id => ownedArtifactIds.has(id))
        .slice(0, ARTIFACT_MAX_SLOTS)
      // 本命:认主件须在库,温养/升阶夹回界内,坏值归零不清法宝本身
      benmingId.value =
        typeof benmingId.value === 'string' && ownedArtifactIds.has(benmingId.value) ? benmingId.value : null
      benmingWarmth.value = benmingId.value
        ? asFiniteNumber(benmingWarmth.value, 0, 0, BENMING_MAX_WARMTH)
        : 0
      benmingGrade.value = benmingId.value
        ? Math.floor(asFiniteNumber(benmingGrade.value, 0, 0, BENMING_MAX_GRADE))
        : 0
      benmingSwapAt.value = asFiniteNumber(benmingSwapAt.value, 0, 0, 4102444800000)
      benmingMajor.value = Math.floor(asFiniteNumber(benmingMajor.value, 0, 0, 20))
      // 升品覆盖:未知 id 丢弃;rank 夹在 [出生品阶, 混沌灵宝],不高于出生者不存(与无覆盖同义)
      const cleanRank: Record<string, number> = {}
      for (const [id, rank] of Object.entries(asNumberRecord(artifactQualityRank.value, 0))) {
        const def = artifactDef(id)
        if (!def || !ownedArtifactIds.has(id)) continue
        const eff = effectiveArtifactRank(def, rank)
        if (eff > effectiveArtifactRank(def, undefined)) cleanRank[id] = eff
      }
      artifactQualityRank.value = cleanRank
      // 主修镜像:只认真实主修功法 id,野值清回 null(联动不生效,不崩档)
      mainGongfaMirror.value =
        typeof mainGongfaMirror.value === 'string' && gongfaDef(mainGongfaMirror.value)?.type === 'main'
          ? mainGongfaMirror.value
          : null
      // 傀儡:数量夹硬顶,阶位夹 0~3,坏值归零
      const rawPuppets = puppets.value as { count?: unknown; grade?: unknown } | null
      puppets.value = {
        count: Math.floor(asFiniteNumber(rawPuppets?.count, 0, 0, PUPPET_COUNT_HARD_CAP)),
        grade: Math.floor(asFiniteNumber(rawPuppets?.grade, 0, 0, PUPPET_MAX_GRADE))
      }
      // 灵符:只留认得且数量 > 0 的,上界同丹匣
      talismans.value = Object.fromEntries(
        Object.entries(asNumberRecord(talismans.value, 0))
          .map(([id, n]): [string, number] => [id, Math.min(EQUIP_COUNTER_MAX, Math.floor(n))])
          .filter(([id, n]) => !!talismanDef(id) && n > 0)
      )
    }

    const equippedUids = computed(() => new Set(Object.values(equipped.value).filter(Boolean) as string[]))

    /**
     * 行囊按「已装备 / 未装备」分成两摞,一趟走完。
     *
     * 原先两个 computed 各 `items.filter(...)` 一遍:满包 120 件时整表被遍历两次,
     * 而两者读的是同一个 `items` 与 `equippedUids` —— 换装时必然同时失效、同时重扫。
     * 现一次分区,两个视图各取一半。
     *
     * `bagFull` 也改读这里的计数:它只关心「满没满」,不必再等一份完整的未装备数组。
     */
    const partitionedItems = computed(() => {
      const owned = equippedUids.value
      const equipped: EquipmentInstance[] = []
      const bag: EquipmentInstance[] = []
      for (const it of items.value) (owned.has(it.uid) ? equipped : bag).push(it)
      return { equipped, bag }
    })

    const equippedItems = computed(() => partitionedItems.value.equipped)

    const bagItems = computed(() => partitionedItems.value.bag)

    const bagFull = computed(() => partitionedItems.value.bag.length >= BAG_CAPACITY)

    /**
     * 已装备件解算一次,平铺与百分比各取一半。
     *
     * 原先 `equipFlats` 与 `equipMods` 各自 `map(equippedItems, resolveEquipStats)` ——
     * 同一件装备在一次响应式失效里被完整解算两遍(含词条排序、品质查表、幂缩放)。
     * 两个 computed 又都读 `equippedItems`,换一件装备就同时失效、同时重算,两遍必挨在一起。
     *
     * 现合成一份 `equippedResolved`,两个派生各读它 —— 解算次数减半,读数逐位不变。
     */
    const equippedResolved = computed(() => equippedItems.value.map(it => resolveEquipStats(it)))

    /** 已装备件的平铺数值合计 */
    const equipFlats = computed(() => {
      const out = { attack: gnZero() as GNum, defense: gnZero() as GNum, maxHp: gnZero() as GNum }
      for (const r of equippedResolved.value) {
        out.attack = add(out.attack, r.flats.attack)
        out.defense = add(out.defense, r.flats.defense)
        out.maxHp = add(out.maxHp, r.flats.maxHp)
      }
      return out
    })

    /** 已装备件 + 法宝被动的百分比属性合计 */
    const equipMods = computed<StatMods>(() => {
      const sources: StatMods[] = equippedResolved.value.map(r => r.mods)
      for (const art of currentArtifacts.value) {
        const def = artifactDef(art.defId)
        if (!def) continue
        const quality = effectiveRankOf(art.defId)
        // 与背包卡片、图鉴、战斗同源:artifactValue(升品后按有效品阶)
        sources.push(artifactValue(def, art.level, quality).passive)
        // 本命随身才温养作数:温养/升阶放大 + 剑阵(data/benming 单源)
        if (art.defId === benmingId.value) {
          sources.push(
            benmingMods(def, art.level, benmingWarmth.value, benmingGrade.value, benmingMajor.value, quality, {
              // 苍篁联动:武器模板 id 与主修镜像以参数传入 benmingMods,不成环
              qingyunSword: equippedItems.value.some(it => it.templateId === QINGYUN_SWORD_ID),
              canghuangGongfa: mainGongfaMirror.value === 'm_canghuang'
            })
          )
        }
      }
      // 青云遗篇多档套装:计数含随身归墟宝鼎,mods 只在此唯一出口 push 一份
      const qyMods = qingyunSetMods(
        qingyunCount(
          equippedItems.value,
          currentArtifacts.value.map(a => a.defId)
        )
      )
      if (Object.keys(qyMods).length > 0) sources.push(qyMods)
      return mergeMods(sources)
    })

    /**
     * 真正生效的随身法宝(认得出、在库、不超法宝位上限);属性汇总与战斗快照从这里读。
     * 裁到 `ARTIFACT_MAX_SLOTS`(同 `sanitize`)而非境界槽位:境界那道由 `player.sanitize` 按 `artifactSlotsFor` 收紧,
     * store 之间不互相 import,免得 inventory 与 player 成环。
     */
    const currentArtifacts = computed<ArtifactOwned[]>(() => {
      const live = equippedArtifacts.value
        .map(id => artifacts.value.find(a => a.defId === id))
        .filter((a): a is ArtifactOwned => a !== undefined)
      /*
       * 超编时留**尾部**,与 `toggleArtifact` 的 `slice(-(slots - 1))` 同一侧。
       *
       * 列表可能超编(境界跌落、未经 sanitize),那时「哪几件生效」必须与
       * 「再祭一件会替下谁」互补 —— 而 `artifactEvictedBy` 判的是**最早祭炼的先让位**
       * (data/artifacts 头注释写明「最早祭炼的在前,替下判据与槽位排法同读这一份」)。
       *
       * 原先这里取 `slice(0, ARTIFACT_MAX_SLOTS)`,与让位一侧方向相反 ——
       * 实测佩 [muyu, lihuo, xuantian]、槽位 2 时,`currentArtifacts` 与
       * `artifactEvictedBy` **完全重叠**:同一件既在生效、又会在下次祭炼时让位。
       */
      return live.slice(-ARTIFACT_MAX_SLOTS)
    })

    function findItem(uid: string): EquipmentInstance | undefined {
      return items.value.find(it => it.uid === uid)
    }

    /** 加入装备;背包满则返回 false(由调用方决定折算) */
    function addEquipment(inst: EquipmentInstance): boolean {
      if (bagFull.value) return false
      items.value = [...items.value, inst]
      return true
    }

    function removeEquipment(uid: string): void {
      items.value = items.value.filter(it => it.uid !== uid)
      for (const slot in equipped.value) {
        if (equipped.value[slot as EquipSlot] === uid) {
          const next = { ...equipped.value }
          delete next[slot as EquipSlot]
          equipped.value = next
        }
      }
    }

    function replaceItem(inst: EquipmentInstance): void {
      items.value = items.value.map(it => (it.uid === inst.uid ? inst : it))
    }

    function equip(uid: string, slot: EquipSlot): void {
      equipped.value = { ...equipped.value, [slot]: uid }
      // 记「亲手用过」:图鉴收录深度的一档(见 ui/codex)
      const inst = findItem(uid)
      if (inst) useLoreStore().noteEquipUsed(inst.templateId)
    }

    function unequip(slot: EquipSlot): void {
      const next = { ...equipped.value }
      delete next[slot]
      equipped.value = next
    }

    function addPill(id: string, n: number): void {
      if (!pillDef(id)) return
      if (!Number.isFinite(n) || n <= 0) return
      const amount = Math.floor(n)
      if (amount <= 0) return
      pills.value = { ...pills.value, [id]: (pills.value[id] ?? 0) + amount }
    }

    function spendPill(id: string, n = 1): boolean {
      if (!Number.isFinite(n) || n < 0) return false
      const amount = Math.floor(n)
      const have = pills.value[id] ?? 0
      if (have < amount) return false
      const next = { ...pills.value }
      if (have - amount <= 0) delete next[id]
      else next[id] = have - amount
      pills.value = next
      return true
    }

    /**
     * 获得法宝;重复返回 false(由调用方折算)。
     * autoEquip=false 只入囊不祭(「整世不祭法宝」之题);破题只由手动祭炼触发(loot.ts 的 taboo 判定)。
     */
    function addArtifact(defId: string, autoEquip = true): boolean {
      if (!artifactDef(defId)) return false
      if (artifacts.value.some(a => a.defId === defId)) return false
      artifacts.value = [...artifacts.value, { defId, level: 0 }]
      if (autoEquip && equippedArtifacts.value.length === 0) equippedArtifacts.value = [defId]
      return true
    }

    /** 法宝升一重;野 id/未拥有/满重返回 false */
    function levelUpArtifact(defId: string): boolean {
      const owned = artifacts.value.find(a => a.defId === defId)
      if (!owned || owned.level >= ARTIFACT_MAX_LEVEL) return false
      artifacts.value = artifacts.value.map(a => (a.defId === defId ? { ...a, level: a.level + 1 } : a))
      return true
    }

    /** 祭炼/收回法宝;槽满时替换最早佩戴的一件 */
    function toggleArtifact(defId: string, maxSlots: number): 'equipped' | 'unequipped' | 'replaced' | 'rejected' {
      if (!artifactDef(defId) || !artifacts.value.some(a => a.defId === defId)) return 'rejected'
      if (equippedArtifacts.value.includes(defId)) {
        equippedArtifacts.value = equippedArtifacts.value.filter(id => id !== defId)
        return 'unequipped'
      }
      if (!Number.isFinite(maxSlots)) return 'rejected'
      const slots = Math.min(ARTIFACT_MAX_SLOTS, Math.floor(maxSlots))
      if (slots < 1) return 'rejected'
      if (equippedArtifacts.value.length < slots) {
        equippedArtifacts.value = [...equippedArtifacts.value, defId]
        return 'equipped'
      }
      /**
       * 替下顺序须与 data/artifacts.artifactEvictedBy(界面槽位画法)一致。
       * 列表可能已超编(境界跌落/内存直塞):留尾部 slots - 1 件再补新件,不能只 slice(1)。
       * slots === 1 时 `slice(-0)` 返回整条,故单独取空。
       */
      const kept = slots > 1 ? equippedArtifacts.value.slice(-(slots - 1)) : []
      equippedArtifacts.value = [...kept, defId]
      return 'replaced'
    }

    /** 认主/换本命(境界与冷却由 core/benming 服务把关);换主温养散去大半、升阶归零 */
    function bindBenming(defId: string, nowMs: number): boolean {
      if (!artifactDef(defId) || !artifacts.value.some(a => a.defId === defId)) return false
      if (benmingId.value === defId) return false
      if (benmingId.value) {
        benmingWarmth.value = Math.floor(benmingWarmth.value * BENMING_SWAP_WARMTH_KEEP)
        benmingGrade.value = 0
        benmingSwapAt.value = nowMs
      }
      benmingId.value = defId
      return true
    }

    function benmingSwapCooldownLeft(nowMs: number): number {
      if (!benmingId.value || !benmingSwapAt.value) return 0
      return Math.max(0, benmingSwapAt.value + BENMING_SWAP_COOLDOWN_MS - nowMs)
    }

    /** 温养累积:本命随身才涨(在线心跳/离线结算同调此口) */
    function gainBenmingWarmth(minutes: number): void {
      if (!benmingId.value || !Number.isFinite(minutes) || minutes <= 0) return
      if (!currentArtifacts.value.some(a => a.defId === benmingId.value)) return
      benmingWarmth.value = Math.min(BENMING_MAX_WARMTH, benmingWarmth.value + minutes)
    }

    function gradeUpBenming(): boolean {
      if (!benmingId.value || benmingGrade.value >= BENMING_MAX_GRADE) return false
      benmingGrade.value += 1
      return true
    }

    /** 某法宝的有效品阶(升品覆盖优先;野 id 回落凡品,调用方多已先认 def) */
    function effectiveQualityOf(defId: string): QualityId {
      const def = artifactDef(defId)
      if (!def) return 'mortal'
      return effectiveArtifactQuality(def, artifactQualityRank.value[defId])
    }

    function effectiveRankOf(defId: string): number {
      const def = artifactDef(defId)
      if (!def) return 0
      return effectiveArtifactRank(def, artifactQualityRank.value[defId])
    }

    /**
     * 本命升品落账(门槛与扣费由 core/forge 把关):品阶 +1 档,
     * 祭炼归零重祭,温养散去三成。升品记在法宝本身,换主保留。
     */
    function promoteBenming(): boolean {
      if (!benmingId.value) return false
      const def = artifactDef(benmingId.value)
      if (!def) return false
      const next = effectiveRankOf(benmingId.value) + 1
      if (next > CHAOS_RANK) return false // 混沌灵宝封顶
      artifactQualityRank.value = { ...artifactQualityRank.value, [benmingId.value]: next }
      benmingGrade.value = 0
      benmingWarmth.value = Math.floor(benmingWarmth.value * BENMING_PROMOTE_WARMTH_KEEP)
      return true
    }

    /** 写有效品阶覆盖(青云遗篇法宝兑换发放 rank 9;只升不降,野 id 不写) */
    function setArtifactQualityRank(defId: string, rank: number): void {
      const def = artifactDef(defId)
      if (!def || !artifacts.value.some(a => a.defId === defId)) return
      const eff = effectiveArtifactRank(def, rank)
      if (eff <= effectiveRankOf(defId)) return
      artifactQualityRank.value = { ...artifactQualityRank.value, [defId]: eff }
    }

    /** 傀儡入队一具;达上限返回 false(上限由功法联动算出,调用方传入) */
    function addPuppet(cap: number): boolean {
      if (!Number.isFinite(cap) || puppets.value.count >= Math.min(PUPPET_COUNT_HARD_CAP, Math.floor(cap))) return false
      puppets.value = { ...puppets.value, count: puppets.value.count + 1 }
      return true
    }

    /** 傀儡编队升一阶;无傀儡或满阶返回 false */
    function gradeUpPuppets(): boolean {
      if (puppets.value.count <= 0 || puppets.value.grade >= PUPPET_MAX_GRADE) return false
      puppets.value = { ...puppets.value, grade: puppets.value.grade + 1 }
      return true
    }

    function addTalisman(id: string, n: number): void {
      if (!talismanDef(id) || !Number.isFinite(n) || n <= 0) return
      const amount = Math.floor(n)
      if (amount <= 0) return
      talismans.value = { ...talismans.value, [id]: (talismans.value[id] ?? 0) + amount }
    }

    function spendTalisman(id: string, n = 1): boolean {
      if (!Number.isFinite(n) || n < 0) return false
      const amount = Math.floor(n)
      const have = talismans.value[id] ?? 0
      if (have < amount) return false
      const next = { ...talismans.value }
      if (have - amount <= 0) delete next[id]
      else next[id] = have - amount
      talismans.value = next
      return true
    }

    /** 轮回散去傀儡与灵符(见 core/reincarnation) */
    function clearBatch5(): void {
      puppets.value = { count: 0, grade: 0 }
      talismans.value = {}
    }

    /** 轮回清除本命与升品覆盖(法宝本身亦清,见 core/reincarnation) */
    function clearBenming(): void {
      benmingId.value = null
      benmingWarmth.value = 0
      benmingGrade.value = 0
      benmingSwapAt.value = 0
      artifactQualityRank.value = {}
    }

    return {
      items,
      equipped,
      pills,
      artifacts,
      equippedArtifacts,
      equippedItems,
      equippedUids,
      bagItems,
      bagFull,
      equipFlats,
      equipMods,
      currentArtifacts,
      findItem,
      addEquipment,
      removeEquipment,
      replaceItem,
      equip,
      unequip,
      addPill,
      spendPill,
      addArtifact,
      levelUpArtifact,
      toggleArtifact,
      benmingId,
      benmingWarmth,
      benmingGrade,
      benmingSwapAt,
      benmingMajor,
      artifactQualityRank,
      mainGongfaMirror,
      setArtifactQualityRank,
      effectiveQualityOf,
      effectiveRankOf,
      bindBenming,
      benmingSwapCooldownLeft,
      gainBenmingWarmth,
      gradeUpBenming,
      promoteBenming,
      clearBenming,
      puppets,
      talismans,
      addPuppet,
      gradeUpPuppets,
      addTalisman,
      spendTalisman,
      clearBatch5,
      sanitize
    }
  },
  { persist: persistConfig('inventory') }
)
