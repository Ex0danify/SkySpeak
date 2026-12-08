<template>
  <Dialog v-model="open" size="sm" :title="title" :description="t('channelMoveLead')" :close-label="t('close')">
    <form id="channel-move-form" class="grid gap-3" @submit.prevent="submit">
      <Field v-if="channel && !channel.spacer" :label="t('channelMoveParentLabel')">
        <ListSelect v-model="parentId" :items="parentItems">
          <template #item="{ item }"
            ><span class="block truncate" :style="{ paddingLeft: `calc(var(--spacing-tree-step) * ${item.depth})` }">{{
              item.label
            }}</span></template
          >
        </ListSelect>
      </Field>
      <Field :label="t('channelMovePositionLabel')">
        <ListSelect v-model="order" :items="positionItems" />
      </Field>
    </form>
    <template #footer>
      <Button variant="ghost" @click="open = false">{{ t("cancel") }}</Button>
      <Button type="submit" form="channel-move-form" variant="primary" :loading="submitting">{{ t("channelMoveConfirm") }}</Button>
    </template>
  </Dialog>
</template>

<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { Button } from "@/shared/ui/button";
import { Dialog } from "@/shared/ui/dialog";
import { Field } from "@/shared/ui/field";
import { ListSelect, type ListSelectItem } from "@/shared/ui/select";
import { useI18n } from "@/shared/i18n/useI18n";
import { channelNameText } from "@/features/session";
import type { TreeChannel } from "@/features/room/roomTypes";
import { lastPlace, parentChoices, placeOf, siblingsOf, type ChannelPlace } from "@/features/room/channelEdit/channelPlace";
import { shownName } from "@/features/room/channelEdit/spacerName";

// Asks where a channel goes: below which channel and after which sibling. The way to move one without dragging, and the
// only one for a keyboard or a phone. It sends nothing, `move` carries the place.
const props = defineProps<{ channel: TreeChannel | null; tree: readonly TreeChannel[]; submitting: boolean }>();
const emit = defineEmits<{ move: [place: ChannelPlace] }>();
const open = defineModel<boolean>({ default: false });

const { t } = useI18n();

const parentId = ref("0");
const order = ref("0");

const named = (channel: TreeChannel) => shownName(channelNameText(channel, t));
const title = computed(() => (props.channel ? t("channelMoveTitle", { channel: named(props.channel) }) : ""));

// Every opening starts from where the channel is.
watch(open, (isOpen) => {
  if (!isOpen || !props.channel) return;
  ({ parentId: parentId.value, order: order.value } = placeOf(props.tree, props.channel));
});

// Another parent starts at its end, going back to the own parent at the place the channel has.
watch(parentId, (next) => {
  const { channel, tree } = props;
  if (!channel) return;
  order.value = (next === channel.parentID ? placeOf(tree, channel) : lastPlace(tree, next, channel.id)).order;
});

const parentItems = computed<(ListSelectItem & { depth: number })[]>(() => [
  { value: "0", label: t("channelMoveTopLevel"), depth: 0 },
  ...(props.channel ? parentChoices(props.tree, props.channel) : []).map((candidate) => ({
    value: candidate.id,
    label: named(candidate),
    depth: candidate.depth + 1,
  })),
]);

const positionItems = computed<ListSelectItem[]>(() => [
  { value: "0", label: t("channelMoveFirst") },
  ...siblingsOf(props.tree, parentId.value, props.channel?.id).map((sibling) => ({
    value: sibling.id,
    label: t("channelMoveAfter", { channel: named(sibling) }),
  })),
]);

function submit(): void {
  emit("move", { parentId: parentId.value, order: order.value });
}
</script>
