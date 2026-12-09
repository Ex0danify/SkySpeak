<template>
  <span
    v-if="zone === 'before' || zone === 'after'"
    aria-hidden="true"
    :class="['pointer-events-none absolute inset-x-0 z-10 h-0.5 rounded-full bg-accent', zone === 'before' ? '-top-px' : '-bottom-px']"
  ></span>
</template>

<script setup lang="ts">
import type { ChannelDropZone } from "@/features/room/channelEditApi";

// Where a dragged channel would land above or below a row. Its parent is positioned.
defineProps<{ zone?: ChannelDropZone }>();
</script>
