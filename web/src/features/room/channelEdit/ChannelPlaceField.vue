<template>
  <div class="grid gap-1.5">
    <span class="text-ui leading-5 font-medium text-fg">{{ t("channelPlaceLabel") }}</span>
    <Segmented v-model="place" fill :aria-label="t('channelPlaceLabel')">
      <Segment value="top">{{ t("channelPlaceTop") }}</Segment>
      <Segment value="bottom">{{ t("channelPlaceBottom") }}</Segment>
    </Segmented>
  </div>
</template>

<script setup lang="ts">
import { computed } from "vue";
import { Segment, Segmented } from "@/shared/ui/tabs";
import { useI18n } from "@/shared/i18n/useI18n";

// Whether a new channel goes ahead of its siblings or behind them.
const atTop = defineModel<boolean>({ default: false });
const { t } = useI18n();

const place = computed({ get: () => (atTop.value ? "top" : "bottom"), set: (value) => void (atTop.value = value === "top") });
</script>
