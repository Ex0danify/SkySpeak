<template>
  <div class="flex items-center justify-between gap-3">
    <label :for="id" class="min-w-0 cursor-pointer">
      <span class="block text-ui leading-5 font-medium text-fg">{{ label }}</span>
      <small v-if="hint" :id="hintId" class="mt-0.5 block text-xs leading-4 text-fg-muted">{{ hint }}</small>
    </label>
    <Switch :id="id" v-model="model" :disabled="disabled" :aria-describedby="hint ? hintId : undefined" />
  </div>
</template>

<script setup lang="ts">
import { computed } from "vue";
import { Switch } from "@/shared/ui/switch";

// A switch with its name and what it means beside it, for a setting that opens or closes part of a form.
const props = defineProps<{ id: string; label: string; hint?: string; disabled?: boolean }>();
const model = defineModel<boolean>({ default: false });

const hintId = computed(() => `${props.id}-hint`);
</script>
