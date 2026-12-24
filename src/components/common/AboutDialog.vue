<template>
  <BaseModal :open="open" title="关于我们" @close="$emit('close')">
    <div class="space-y-3 text-[12px] leading-relaxed">
      <p class="text-ink-faint">《凡尘修仙录》—— 一念修行,云深不知处;山路多添几条,大道仍是自己走。</p>
      <p class="text-ink-faint">本版在原作之上添了本命法宝与升品、青云遗篇、宗门拍卖、洞府扩建等六批内容,老档照常承接,无收费、无广告、无外联。原作《云隐修仙录》:谦君(setube),基于 v1.47.0 二次创作,CC BY-NC 4.0(署名-非商用)。</p>
      <div class="card-ink px-3 py-2">
        <p class="text-[10px] text-ink-faint">当前版本</p>
        <p class="font-kai text-[14px] text-ink tabular">v{{ version }}</p>
      </div>
      <div class="card-ink px-3 py-2">
        <p class="text-[10px] text-ink-faint">二创仓库</p>
        <!-- 补成内联块:触控高度 30px -->
        <a
          href="https://github.com/molixike/yunyin-xiuxian"
          target="_blank"
          rel="noopener noreferrer"
          class="inline-block py-1.5 text-azure underline break-all"
        >
          github.com/molixike/yunyin-xiuxian
        </a>
      </div>
      <div class="card-ink px-3 py-2">
        <p class="text-[10px] text-ink-faint">原作仓库</p>
        <a
          href="https://github.com/setube/yunyin-xiuxian"
          target="_blank"
          rel="noopener noreferrer"
          class="inline-block py-1.5 text-azure underline break-all"
        >
          github.com/setube/yunyin-xiuxian
        </a>
      </div>
    </div>
    <template #footer>
      <button class="btn-seal w-full" @click="$emit('close')">知道了</button>
    </template>
  </BaseModal>
</template>

<script setup lang="ts">
  import BaseModal from './BaseModal.vue'
  import pkg from '../../../package.json'

  defineProps<{
    open: boolean
  }>()

  defineEmits<{
    close: []
  }>()

  const version = pkg.version
</script>
