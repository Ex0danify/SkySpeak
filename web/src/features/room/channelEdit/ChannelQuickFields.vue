<template>
  <Field :label="t('channelNameLabel')" :error="nameError">
    <Input v-model="form.name" :maxlength="MAX_CHANNEL_NAME_LENGTH" autocomplete="off" autofocus />
  </Field>
  <Field v-if="withPassword" :label="t('channelPasswordLabel')" :hint="t('channelPasswordOptional')">
    <Input v-model="password" type="password" :maxlength="MAX_CHANNEL_PASSWORD_LENGTH" autocomplete="new-password" />
  </Field>
  <ToggleRow v-if="otherType" id="channel-permanent" v-model="permanent" :label="t('channelTypePermanent')" :hint="typeHint" />
  <p v-else class="m-0 text-xs leading-4 text-fg-muted">{{ typeHint }}</p>
  <ChannelPlaceField v-if="withPlace" v-model="form.atTop" />
</template>

<script setup lang="ts">
import { computed } from "vue";
import { Field } from "@/shared/ui/field";
import { Input } from "@/shared/ui/input";
import { useI18n } from "@/shared/i18n/useI18n";
import { MAX_CHANNEL_NAME_LENGTH, MAX_CHANNEL_PASSWORD_LENGTH, type ChannelType } from "@/features/session";
import type { ChannelForm } from "@/features/room/channelEdit/channelForm";
import ChannelPlaceField from "@/features/room/channelEdit/ChannelPlaceField.vue";
import ToggleRow from "@/features/room/channelEdit/ToggleRow.vue";

// The short way to a new channel: its name, a password, whether it stays and where it goes. It writes the same form the
// full editor shows, so switching over keeps what was entered.
const props = defineProps<{
  nameError?: string;
  /** What the lifetime chosen means. */
  typeHint: string;
  /** The lifetime behind the switch while it is off. Without one there is no switch. */
  otherType?: ChannelType;
  withPassword: boolean;
  withPlace: boolean;
}>();
const form = defineModel<ChannelForm>("form", { required: true });

const { t } = useI18n();

// A password typed is a password wanted, there is no switch for it here.
const password = computed({
  get: () => form.value.password,
  set: (value: string) => {
    form.value.password = value;
    form.value.passwordOn = value !== "";
  },
});

const permanent = computed({
  get: () => form.value.type === "permanent",
  set: (on: boolean) => void (form.value.type = on || !props.otherType ? "permanent" : props.otherType),
});
</script>
