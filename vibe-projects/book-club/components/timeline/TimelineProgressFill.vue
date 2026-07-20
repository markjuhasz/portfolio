<script setup lang="ts">
const props = defineProps<{
  progress: number;
}>();

const width = computed(() => `${Math.max(0, Math.min(1, props.progress)) * 100}%`);
</script>

<template>
  <div class="timeline-progress">
    <div class="timeline-progress__fill" :style="{ width }" />
  </div>
</template>

<style scoped>
.timeline-progress {
  width: 100%;
  height: 100%;
}

.timeline-progress__fill {
  height: 100%;
  background: var(--color-timeline-fill);
  transition: width 900ms cubic-bezier(0.2, 0.8, 0.2, 1);
}
</style>

