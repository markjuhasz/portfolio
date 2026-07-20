<script setup lang="ts">
import InnerSiteHeader from './layout/SiteHeader.vue';
</script>

<template>
  <InnerSiteHeader>
    <template #segment>
      <slot name="segment" />
    </template>
  </InnerSiteHeader>
</template>

