<template>
  <!--
    修炼页人物立绘(左)与道环(右)并排:立绘底图为静态 webp,
    动态全靠分层 CSS(transform/opacity),不放视频、不加定时器。
    减少动效由 style.css 全局块统一停动画,此处不另写一份。
  -->
  <div class="portrait" role="img" :aria-label="gender === 'female' ? '女修立绘' : '修行者立绘'">
    <img class="portrait-img" :src="portraitUrl" alt="" draggable="false" />
    <div class="portrait-glow" aria-hidden="true" />
    <svg class="portrait-bolt portrait-bolt--a" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
      <polyline points="30,0 22,28 34,30 18,62" fill="none" stroke="rgb(190 235 255)" stroke-width="1.6" />
    </svg>
    <svg class="portrait-bolt portrait-bolt--b" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
      <polyline points="74,0 82,24 70,27 86,55" fill="none" stroke="rgb(255 240 190)" stroke-width="1.4" />
    </svg>
    <div class="portrait-cloud" aria-hidden="true" />
    <span
      v-for="i in 10"
      :key="i"
      class="portrait-particle"
      :style="{ '--px': `${8 + i * 9}%`, '--pd': `${(i % 5) * 1.7}s`, '--ps': `${2 + (i % 3)}px` }"
      aria-hidden="true"
    />
  </div>
</template>

<script setup lang="ts">
  import { computed } from 'vue'
  import maleUrl from '@/assets/cultivation-portrait.webp'
  import femaleUrl from '@/assets/cultivation-portrait-female.webp'
  import { usePlayerStore } from '@/stores/player'

  const player = usePlayerStore()
  const gender = computed(() => player.gender)
  const portraitUrl = computed(() => (gender.value === 'female' ? femaleUrl : maleUrl))
</script>

<style scoped>
  .portrait {
    position: relative;
    overflow: hidden;
    border-radius: 10px;
    height: 100%;
    min-height: 240px;
    background: rgb(var(--color-paper-deep-rgb, 232 224 204));
  }
  .portrait-img {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    object-fit: cover;
    object-position: 50% 18%;
    animation: portrait-breathe 7s ease-in-out infinite;
    will-change: transform;
    user-select: none;
  }
  /* 剑阵青光:conic 光晕缓慢旋转 + 呼吸明暗 */
  .portrait-glow {
    position: absolute;
    inset: -35%;
    background: conic-gradient(
      from 0deg,
      transparent 0deg,
      rgb(94 234 212 / 0.16) 40deg,
      transparent 90deg,
      rgb(94 234 212 / 0.12) 170deg,
      transparent 230deg,
      rgb(250 204 21 / 0.1) 300deg,
      transparent 360deg
    );
    animation:
      portrait-spin 26s linear infinite,
      portrait-glow-pulse 5s ease-in-out infinite;
    will-change: transform, opacity;
    pointer-events: none;
  }
  .portrait-bolt {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 55%;
    opacity: 0;
    pointer-events: none;
    filter: drop-shadow(0 0 4px rgb(150 220 255 / 0.9));
  }
  .portrait-bolt--a {
    animation: portrait-flicker 4.3s linear infinite;
  }
  .portrait-bolt--b {
    animation: portrait-flicker 5.9s linear infinite 2.1s;
  }
  /* 脚下云雾横向漂移 */
  .portrait-cloud {
    position: absolute;
    left: -30%;
    right: -30%;
    bottom: -6%;
    height: 26%;
    background:
      radial-gradient(ellipse 45% 70% at 25% 70%, rgb(255 252 240 / 0.5), transparent 70%),
      radial-gradient(ellipse 50% 75% at 65% 75%, rgb(240 250 248 / 0.45), transparent 70%),
      radial-gradient(ellipse 40% 65% at 88% 68%, rgb(255 248 225 / 0.4), transparent 70%);
    animation: portrait-drift 11s ease-in-out infinite alternate;
    will-change: transform;
    pointer-events: none;
  }
  .portrait-particle {
    position: absolute;
    left: var(--px);
    bottom: 4%;
    width: var(--ps);
    height: var(--ps);
    border-radius: 9999px;
    background: rgb(253 224 130);
    box-shadow: 0 0 6px rgb(250 204 21 / 0.85);
    opacity: 0;
    animation: portrait-rise 6.5s linear infinite;
    animation-delay: var(--pd);
    will-change: transform, opacity;
    pointer-events: none;
  }
  @keyframes portrait-breathe {
    0%,
    100% {
      transform: scale(1.04) translateY(0);
    }
    50% {
      transform: scale(1.07) translateY(-1.2%);
    }
  }
  @keyframes portrait-spin {
    to {
      transform: rotate(360deg);
    }
  }
  @keyframes portrait-glow-pulse {
    0%,
    100% {
      opacity: 0.55;
    }
    50% {
      opacity: 1;
    }
  }
  @keyframes portrait-flicker {
    0%,
    88%,
    100% {
      opacity: 0;
    }
    90% {
      opacity: 0.95;
    }
    92% {
      opacity: 0.15;
    }
    94% {
      opacity: 0.8;
    }
    96% {
      opacity: 0;
    }
  }
  @keyframes portrait-drift {
    from {
      transform: translateX(-4%);
    }
    to {
      transform: translateX(4%);
    }
  }
  @keyframes portrait-rise {
    0% {
      transform: translateY(0);
      opacity: 0;
    }
    12% {
      opacity: 0.95;
    }
    85% {
      opacity: 0.6;
    }
    100% {
      transform: translateY(-190px);
      opacity: 0;
    }
  }
</style>
