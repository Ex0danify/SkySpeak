<template>
  <Dialog v-model="open" :size="brief ? 'sm' : 'md'" :title="title" :close-label="t('close')">
    <div v-if="loading" class="flex justify-center py-10"><Spinner :label="t('channelLoading')" /></div>
    <form v-else id="channel-form" ref="formEl" class="grid gap-4" novalidate @submit.prevent="submit">
      <Banner v-if="failure && !failure.onName" variant="danger" :title="t('channelSaveFailed')">
        {{ failure.text }}<small v-if="failure.note" class="block text-2xs">{{ failure.note }}</small>
      </Banner>
      <template v-if="brief">
        <ChannelQuickFields
          v-model:form="form"
          :name-error="nameError"
          :type-hint="t(TYPE_HINT[form.type])"
          :other-type="briefType(typeChoices(subject, rights))"
          :with-password="show.password"
          :with-place="show.place"
        />
        <Button variant="ghost" size="sm" class="justify-self-start" @click="showAll"
          ><Icon name="settings" :size="15" />{{ t("channelMoreOptions") }}</Button
        >
      </template>
      <Segmented v-if="!brief && show.kind" v-model="kind" fill :aria-label="t('channelKindLabel')">
        <Segment value="channel">{{ t("channelKindChannel") }}</Segment>
        <Segment value="spacer">{{ t("channelKindSpacer") }}</Segment>
      </Segmented>
      <template v-if="!brief && show.name">
        <Field v-if="form.kind === 'channel'" :label="t('channelNameLabel')" :error="nameError">
          <Input v-model="form.name" :maxlength="MAX_CHANNEL_NAME_LENGTH" autocomplete="off" autofocus />
        </Field>
        <template v-else>
          <Field :label="t('spacerAlignLabel')"><ListSelect v-model="align" :items="alignItems" /></Field>
          <Field
            :label="repeat ? t('spacerPatternLabel') : t('spacerTextLabel')"
            :hint="repeat ? t('spacerPatternHint') : t('spacerTextHint')"
            :error="nameError"
          >
            <Input v-model="form.spacerText" :maxlength="spacerTextLimit(form.align)" autocomplete="off" />
          </Field>
          <!-- Shows again what the two controls above already say. -->
          <div aria-hidden="true" class="grid gap-1.5">
            <span class="text-ui leading-5 font-medium text-fg">{{ t("spacerPreview") }}</span>
            <div class="rounded-lg border border-line bg-surface-0 px-3 py-2"><SpacerRow :spacer="preview" :depth="0" /></div>
          </div>
        </template>
      </template>
      <template v-if="!brief && subject.mode !== 'rename'">
        <Field v-if="show.type" :label="t('channelTypeLabel')" :hint="t(TYPE_HINT[form.type])">
          <ListSelect v-model="type" :items="typeItems" />
        </Field>
        <ChannelPlaceField v-if="show.place" v-model="form.atTop" />
        <ToggleRow
          v-if="show.makeDefault"
          id="channel-default"
          v-model="form.makeDefault"
          :label="t('channelDefaultLabel')"
          :hint="initial.makeDefault ? t('channelDefaultLocked') : t('channelDefaultHint')"
          :disabled="initial.makeDefault || form.type !== 'permanent' || form.passwordOn"
        />
        <fieldset v-if="show.codec || show.quality" :class="sectionClass">
          <legend :class="legendClass">{{ t("channelSectionAudio") }}</legend>
          <Field v-if="show.codec" :label="t('channelCodecLabel')"><ListSelect v-model="codec" :items="codecItems" /></Field>
          <div v-if="show.quality" class="grid gap-1.5">
            <div class="flex items-center justify-between gap-3">
              <Label for="channel-quality">{{ t("channelQualityLabel") }}</Label>
              <strong class="text-ui text-accent">{{ form.codecQuality }}</strong>
            </div>
            <Slider
              id="channel-quality"
              v-model="form.codecQuality"
              :min="0"
              :max="Math.max(rights.maxQuality, initial.codecQuality)"
              :value-text="t('channelQualityValue', { value: form.codecQuality })"
            />
          </div>
        </fieldset>
        <fieldset v-if="show.password || show.limit || show.talkPower || show.joinPower" :class="sectionClass">
          <legend :class="legendClass">{{ t("channelSectionAccess") }}</legend>
          <template v-if="show.password">
            <ToggleRow
              id="channel-password-on"
              v-model="form.passwordOn"
              :label="t('channelPasswordLabel')"
              :hint="t('channelPasswordHint')"
              :disabled="form.makeDefault"
            />
            <Field
              v-if="form.passwordOn"
              :label="t('channelPasswordInput')"
              :hint="subject.details?.hasPassword ? t('channelPasswordKeep') : undefined"
              :error="errorText('password')"
            >
              <Input v-model="form.password" type="password" :maxlength="MAX_CHANNEL_PASSWORD_LENGTH" autocomplete="new-password" />
            </Field>
          </template>
          <template v-if="show.limit">
            <ToggleRow id="channel-limit-on" v-model="form.limited" :label="t('channelLimitLabel')" :hint="t('channelLimitHint')" />
            <Field v-if="form.limited" :label="t('channelLimitInput')" :error="errorText('maxClients')">
              <Input v-model.number="form.maxClients" type="number" min="0" inputmode="numeric" />
            </Field>
          </template>
          <div v-if="show.talkPower || show.joinPower" class="grid grid-cols-2 gap-2.5 max-narrow:grid-cols-1">
            <Field
              v-if="show.talkPower"
              :label="t('channelTalkPowerLabel')"
              :hint="t('channelTalkPowerHint')"
              :error="errorText('neededTalkPower')"
            >
              <Input v-model.number="form.neededTalkPower" type="number" min="0" inputmode="numeric" />
            </Field>
            <Field
              v-if="show.joinPower"
              :label="t('channelJoinPowerLabel')"
              :hint="t('channelJoinPowerHint')"
              :error="errorText('neededJoinPower')"
            >
              <Input v-model.number="form.neededJoinPower" type="number" min="0" inputmode="numeric" />
            </Field>
          </div>
        </fieldset>
      </template>
    </form>
    <template #footer>
      <Button variant="ghost" @click="open = false">{{ t("cancel") }}</Button>
      <Button type="submit" form="channel-form" variant="primary" :disabled="loading" :loading="submitting">{{
        subject.mode === "create" ? t("channelCreateConfirm") : t("channelSaveConfirm")
      }}</Button>
    </template>
  </Dialog>
</template>

<script setup lang="ts">
import { computed, nextTick, ref, shallowRef, watch } from "vue";
import { Banner } from "@/shared/ui/banner";
import { Button } from "@/shared/ui/button";
import { Dialog } from "@/shared/ui/dialog";
import { Field, Label } from "@/shared/ui/field";
import { Icon } from "@/shared/ui/icon";
import { Input } from "@/shared/ui/input";
import { ListSelect, type ListSelectItem } from "@/shared/ui/select";
import { Slider } from "@/shared/ui/slider";
import { SpacerRow } from "@/shared/ui/spacer";
import { Spinner } from "@/shared/ui/spinner";
import { Segment, Segmented } from "@/shared/ui/tabs";
import { LocalizedError, resolveText } from "@/shared/i18n/localizedText";
import { useI18n } from "@/shared/i18n/useI18n";
import type { SpacerAlign } from "@/shared/lib/parseSpacer";
import { MAX_CHANNEL_NAME_LENGTH, MAX_CHANNEL_PASSWORD_LENGTH, type ChannelSettings, type ChannelType } from "@/features/session";
import { failedPermission } from "@/features/room/shell/roomNotify";
import {
  briefType,
  formErrors,
  formSettings,
  initialForm,
  typeChoices,
  visibleControls,
  type ChannelForm,
  type FormField,
  type FormSubject,
} from "@/features/room/channelEdit/channelForm";
import type { ChannelRights } from "@/features/room/channelEdit/channelRights";
import ChannelPlaceField from "@/features/room/channelEdit/ChannelPlaceField.vue";
import ChannelQuickFields from "@/features/room/channelEdit/ChannelQuickFields.vue";
import { spacerTextLimit } from "@/features/room/channelEdit/spacerName";
import ToggleRow from "@/features/room/channelEdit/ToggleRow.vue";

// Creates a channel, edits one or only renames it. A new channel starts with a short form, the rest is one button away
// and keeps what was entered. It sends nothing itself: `submit` carries what to create or what changed, and the caller
// reports back through `submitting` and `error`, so the dialog stays open on a refusal.
const props = defineProps<{
  subject: FormSubject;
  title: string;
  rights: ChannelRights;
  /** The channel's settings are still on their way. */
  loading: boolean;
  submitting: boolean;
  /** What the last attempt was refused with. */
  error: unknown;
}>();
const emit = defineEmits<{ submit: [settings: ChannelSettings, atTop: boolean] }>();
const open = defineModel<boolean>({ default: false });

const { t } = useI18n();

const sectionClass = "m-0 grid min-w-0 content-start gap-3 rounded-lg border border-line p-3";
const legendClass = "px-1 text-caption font-bold";

const TYPE_LABEL = {
  permanent: "channelTypePermanent",
  semiPermanent: "channelTypeSemiPermanent",
  temporary: "channelTypeTemporary",
} as const;
const TYPE_HINT = {
  permanent: "channelTypePermanentHint",
  semiPermanent: "channelTypeSemiPermanentHint",
  temporary: "channelTypeTemporaryHint",
} as const;
const ALIGN_LABEL = {
  left: "spacerAlignLeft",
  center: "spacerAlignCenter",
  right: "spacerAlignRight",
  repeat: "spacerAlignRepeat",
} as const;

const initial = shallowRef<ChannelForm>(initialForm(props.subject, props.rights));
const form = ref<ChannelForm>({ ...initial.value });
const attempted = ref(false);
const formEl = ref<HTMLFormElement | null>(null);
const brief = ref(props.subject.mode === "create");

// Every opening starts from the channel as it is, once its settings have arrived.
watch(
  () => [open.value, props.loading] as const,
  ([isOpen, loading]) => {
    if (!isOpen || loading) return;
    initial.value = initialForm(props.subject, props.rights);
    form.value = { ...initial.value };
    attempted.value = false;
    brief.value = props.subject.mode === "create";
  },
);

async function showAll(): Promise<void> {
  brief.value = false;
  // The button that had the focus is gone.
  await nextTick();
  formEl.value?.querySelector<HTMLElement>("input")?.focus();
}

// The pickers speak strings.
const kind = computed({ get: () => form.value.kind as string, set: (value) => void (form.value.kind = value as ChannelForm["kind"]) });
const align = computed({ get: () => form.value.align as string, set: (value) => void (form.value.align = value as SpacerAlign) });
const type = computed({ get: () => form.value.type as string, set: (value) => void (form.value.type = value as ChannelType) });
const codec = computed({ get: () => String(form.value.codec), set: (value) => void (form.value.codec = Number(value)) });

const show = computed(() => visibleControls(props.subject, props.rights, form.value.kind));
const repeat = computed(() => form.value.align === "repeat");
const preview = computed(() => ({ align: form.value.align, text: repeat.value ? form.value.spacerText : form.value.spacerText.trim() }));

const alignItems = computed<ListSelectItem[]>(() =>
  (Object.keys(ALIGN_LABEL) as SpacerAlign[]).map((value) => ({ value, label: t(ALIGN_LABEL[value]) })),
);
// The default channel has to be permanent, so the other lifetimes wait until the default is somewhere else.
const typeItems = computed<ListSelectItem[]>(() =>
  typeChoices(props.subject, props.rights).map((value) => ({
    value,
    label: t(TYPE_LABEL[value]),
    disabled: form.value.makeDefault && value !== "permanent",
  })),
);
const codecItems = computed<ListSelectItem[]>(() =>
  [...new Set([...props.rights.codecs, initial.value.codec])]
    .sort((a, b) => a - b)
    .map((value) => ({ value: String(value), label: value === 5 ? t("channelCodecMusic") : t("channelCodecVoice") })),
);

// Shown from the first attempt on, so an empty form does not open full of complaints.
const errors = computed(() => (attempted.value ? formErrors(form.value, props.subject) : {}));
function errorText(field: FormField): string | undefined {
  const key = errors.value[field];
  return key ? t(key) : undefined;
}

const NAME_CODES = new Set(["CHANNEL_NAME_IN_USE", "CHANNEL_NAME_TOO_LONG"]);
const failure = computed(() => {
  const { error } = props;
  if (!error) return null;
  const localized = error instanceof LocalizedError ? error : null;
  return {
    onName: Boolean(localized && NAME_CODES.has(localized.code)),
    text: localized ? resolveText(localized.text) : "",
    note: failedPermission(error),
  };
});
const nameError = computed(() => errorText("name") ?? (failure.value?.onName ? failure.value.text : undefined));

async function submit(): Promise<void> {
  attempted.value = true;
  if (Object.keys(formErrors(form.value, props.subject)).length > 0) {
    await nextTick();
    formEl.value?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
    return;
  }
  emit("submit", formSettings(form.value, initial.value, props.subject), form.value.atTop);
}
</script>
