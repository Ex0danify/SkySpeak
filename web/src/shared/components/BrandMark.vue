<template>
  <svg
    viewBox="5.25 0.25 58 58"
    :class="cn('block shrink-0', props.class)"
    :role="label ? 'img' : undefined"
    :aria-label="label"
    :aria-hidden="label ? undefined : true"
  >
    <path class="fill-accent" fill-rule="evenodd" :d="BUBBLE" />
    <circle class="fill-fg-muted" cx="59" cy="5" r="3.5" />
  </svg>
</template>

<script setup lang="ts">
import { cn } from "@/shared/lib/cn";

// The logo's speech bubble in the theme accent, with the voice bars cut out so the surface shows through. It is decorative unless
// it gets a label, which it needs where no text next to it names the product.
const props = defineProps<{ label?: string; class?: string }>();

const BUBBLE =
  "M20 6H42C49.7 6 56 12.3 56 20V32C56 39.7 49.7 46 42 46H27L13 57V45.2C8.8 43.2 6 38.9 6 34V20C6 12.3 12.3 6 20 6Z" +
  "M20 21A3 3 0 0 1 23 24V28A3 3 0 0 1 17 28V24A3 3 0 0 1 20 21Z" +
  "M31 15A3 3 0 0 1 34 18V34A3 3 0 0 1 28 34V18A3 3 0 0 1 31 15Z" +
  "M42 19A3 3 0 0 1 45 22V30A3 3 0 0 1 39 30V22A3 3 0 0 1 42 19Z";
</script>
