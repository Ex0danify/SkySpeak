<template>
  <Dialog v-model="open" size="sm" :title="t('identityLevelTitle')" :description="lead" :close-label="t('close')">
    <div class="flex flex-col gap-3">
      <p class="m-0 text-sm text-fg-muted">{{ t("identityLevelSlowHint") }}</p>
      <p v-if="hint" aria-live="polite" class="m-0 text-2xs text-fg-muted">{{ hint }}</p>
      <Banner v-if="failure" variant="danger">{{ failure }}</Banner>
    </div>
    <template #footer>
      <Button variant="ghost" @click="open = false">{{ t("identityCancel") }}</Button>
      <Button :loading="running" :disabled="running" @click="raise">
        {{ hasSelected ? t("identityLevelUpgrade", { level }) : t("identityLevelCreate") }}
      </Button>
    </template>
  </Dialog>
</template>

<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { Banner } from "@/shared/ui/banner";
import { Button } from "@/shared/ui/button";
import { Dialog } from "@/shared/ui/dialog";
import { useFormat } from "@/shared/i18n/useFormat.js";
import { useI18n } from "@/shared/i18n/useI18n.js";
import type { useIdentityManager } from "@/features/identity/useIdentityManager.js";
import type { MessageKey } from "@/shared/i18n/messageKeys.js";

// Offered when a server refuses the identity as too weak. Closing it aborts a running search, the owner rejoins on `raised`.
const props = defineProps<{ manager: ReturnType<typeof useIdentityManager>; level: number }>();
const emit = defineEmits<{ raised: [] }>();
const open = defineModel<boolean>({ required: true });

const { t } = useI18n();
const format = useFormat();
// `mintState` is shared with the identity manager, so only the outcome of this dialog's own attempt is shown.
const running = ref(false);
const attempted = ref(false);
let controller: AbortController | null = null;

const hasSelected = computed(() => props.manager.identities.value.some((entry) => entry.id === props.manager.selectedId.value));
const lead = computed(() =>
  hasSelected.value ? t("identityLevelLeadUpgrade", { level: props.level }) : t("identityLevelLeadCreate", { level: props.level }),
);
const state = computed(() => props.manager.mintState.value);
const settledError = computed(() => (attempted.value && !running.value && state.value.phase === "error" ? state.value : null));

const hint = computed(() => {
  if (!running.value) return "";
  const { phase, ahead, seconds } = state.value;
  if (phase === "searching") {
    if (seconds === undefined) return t("identityLevelProgress");
    return t("identityLevelEstimate", { duration: format.duration(Math.max(1, seconds), { style: "long", maxParts: 1 }) });
  }
  if (phase === "minting") return t("identityMintProgress");
  return ahead ? t("identityMintAhead", { count: ahead }) : t("identityMintQueued");
});

const ERROR_KEYS: Record<string, MessageKey> = {
  MINT_BUSY: "identityErrorBusy",
  NOT_INITIALIZED: "identityErrorNotReady",
  SAVE_FAILED: "identityErrorSave",
};

const failure = computed(() => {
  const error = settledError.value;
  if (!error) return "";
  return t(ERROR_KEYS[error.code ?? ""] ?? "identityErrorFailed");
});

async function raise(): Promise<void> {
  const own = new AbortController();
  controller = own;
  attempted.value = true;
  running.value = true;
  const result = await props.manager.raiseLevel(props.level, { signal: own.signal });
  // Closed (and so aborted) meanwhile, the dialog has moved on.
  if (controller !== own) return;
  controller = null;
  running.value = false;
  if (!result.ok) return;
  open.value = false;
  emit("raised");
}

watch(open, (isOpen) => {
  controller?.abort();
  controller = null;
  running.value = false;
  if (isOpen) attempted.value = false;
});
</script>
