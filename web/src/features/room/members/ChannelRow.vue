<template>
  <div class="relative flex items-center gap-1">
    <DropLine :zone="dropZone" />
    <template v-if="elbow">
      <span
        aria-hidden="true"
        :class="['pointer-events-none absolute top-0 h-1/2 w-px', toneClass(elbow.vertical)]"
        :style="{ left: 'calc(var(--spacing-tree-step) / -2)' }"
      ></span>
      <span
        aria-hidden="true"
        :class="['pointer-events-none absolute top-1/2 right-full h-px', toneClass(elbow.stub)]"
        :style="{ width: 'calc(var(--spacing-tree-step) / 2)' }"
      ></span>
    </template>
    <Button
      variant="soft"
      size="row"
      :class="buttonClass"
      :data-channel-id="channel.id"
      :aria-current="active ? 'true' : undefined"
      :title="t('switchChannel')"
      @contextmenu.prevent="openContextMenu('channel', { channel }, $event)"
    >
      <Icon name="volume" :size="sub ? 14 : 16" />
      <span :class="['min-w-0 flex-1 truncate', sub ? ['text-ui', occupied ? 'font-bold' : 'font-medium'] : 'text-md font-bold']">{{
        channelNameText(channel, t)
      }}</span>
      <span v-if="channel.hasPassword" class="inline-flex" :title="t('channelProtected')">
        <Icon name="lock" :size="sub ? 13 : 14" />
        <span class="sr-only">{{ t("channelProtected") }}</span>
      </span>
      <small v-if="channel.members.length" class="text-ui">{{ channel.members.length }}</small>
    </Button>
    <Button
      v-if="showOptions"
      variant="soft"
      icon-only
      class="flex-none"
      :aria-label="t('channelOptions', { channel: channelNameText(channel, t) })"
      @click.stop="openContextMenu('channel', { channel }, $event.currentTarget as HTMLElement)"
      ><Icon name="more" :size="18"
    /></Button>
  </div>
</template>

<script setup lang="ts">
import { computed } from "vue";
import { Button } from "@/shared/ui/button";
import { Icon } from "@/shared/ui/icon";
import type { ChannelDropZone } from "@/features/room/channelEditApi.js";
import { useContextMenuOpener } from "@/features/room/contextMenuApi.js";
import { useI18n } from "@/shared/i18n/useI18n.js";
import { channelNameText } from "@/features/session";
import type { TreeChannel } from "@/features/room/roomTypes.js";
import type { ChannelRailState, RailTone } from "@/features/room/members/channelRails.js";
import DropLine from "@/features/room/members/DropLine.vue";

const props = defineProps<{
  channel: TreeChannel;
  /** The channel you are in. */
  active: boolean;
  /** A member is being dragged over this row. */
  dragOver: boolean;
  /** The upper half of this row's rail and the stub into its name; absent for roots. */
  elbow?: NonNullable<ChannelRailState["elbow"]>;
  /** A button to the channel's menu, for a phone, where there is no right click. */
  showOptions?: boolean;
  /** Where a dragged channel would land on this row. */
  dropZone?: ChannelDropZone;
}>();

const { t } = useI18n();
const openContextMenu = useContextMenuOpener();

// Who is in the channel sets how prominent its name is: full text colour and weight when occupied, the muted colour when empty.
const occupied = computed(() => props.channel.members.length > 0);
const sub = computed(() => props.channel.rootId !== props.channel.id);
const buttonClass = computed(() =>
  props.dragOver || props.dropZone === "into"
    ? "min-w-0 border-dashed border-accent bg-accent/7 text-accent aria-[current=true]:shadow-bar-accent"
    : ["min-w-0 aria-[current=true]:shadow-bar-accent", occupied.value && "text-fg"].filter(Boolean).join(" "),
);
const toneClass = (tone: RailTone) => (tone === "accent" ? "bg-accent" : "bg-line");
</script>
