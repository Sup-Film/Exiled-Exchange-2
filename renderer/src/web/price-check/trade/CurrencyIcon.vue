<template>
  <img
    v-if="ICONS[currency]"
    :src="ICONS[currency]"
    alt=""
    class="inline-block h-[1.25em] w-[1.25em] max-w-none object-contain align-[-0.25em]"
  />
</template>

<script setup lang="ts">
defineProps<{ currency: string }>();

const ICONS: Record<string, string | undefined> = {
  exalted: "/images/exa.png",
  divine: "/images/divine.png",
  chaos: "/images/chaos.png",
};
</script>
