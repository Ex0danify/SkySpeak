<template>
  <div
    :class="[
      'mt-4.5 min-h-0 flex-1 overflow-y-auto pr-0.75 max-compact:mt-3 max-compact:flex-auto max-compact:[scrollbar-gutter:stable] max-compact:pr-0.5 max-compact:pb-1 compact:max-medium:mt-2.5',
      draggedChannel && 'cursor-grabbing select-none',
    ]"
  >
    <template v-for="item in layout" :key="item.key">
      <div
        v-if="item.spacer"
        :class="['group/spacer relative not-first:mt-2', draggedChannel?.id === item.channel.id && 'opacity-50']"
        :data-channel-drop-id="item.channel.id"
        @contextmenu.prevent="openContextMenu('channel', { channel: item.channel }, $event)"
        @pointerdown="onChannelPointerDown(item.channel, $event)"
      >
        <DropLine :zone="dropZoneOf(item.channel.id)" />
        <SpacerRow :spacer="item.spacer" :depth="item.depth" />
        <!-- A spacer takes no focus, so this is the way to its menu without a pointer. It stays out of sight until then. -->
        <Button
          v-if="manageable"
          variant="soft"
          size="xs"
          icon-only
          class="absolute top-1/2 right-0 -translate-y-1/2 opacity-0 group-hover/spacer:opacity-100 focus-visible:opacity-100 max-compact:opacity-100 pointer-coarse:opacity-100"
          :aria-label="t('channelOptions', { channel: item.spacer.text || item.channel.name })"
          @click="openContextMenu('channel', { channel: item.channel }, $event.currentTarget as HTMLElement)"
          ><Icon name="more" :size="14"
        /></Button>
      </div>
      <div
        v-else
        :class="[
          'border-b border-line not-first:mt-2',
          isBareChannel(item.channels) ? 'py-1' : 'pt-2 pb-2 max-compact:pt-1.75 max-compact:pb-1.5',
        ]"
      >
        <template v-for="channelItem in item.channels" :key="channelItem.id">
          <section
            :class="[
              'relative',
              dragOverChannelId === channelItem.id && 'rounded-lg border border-dashed border-accent bg-accent/7 p-1.5 pb-3',
            ]"
            :data-member-channel-id="channelItem.id"
            :style="{ paddingLeft: `calc(var(--spacing-tree-step) * ${channelItem.depth})` }"
            @dragover="$emit('channel-drag-over', channelItem, $event)"
            @dragleave="$emit('channel-drag-leave', channelItem, $event)"
            @drop="$emit('channel-drop', channelItem, $event)"
            @pointermove="$emit('member-pointer-move', $event)"
            @pointerup="$emit('member-pointer-up', $event)"
            @pointercancel="$emit('member-pointer-cancel', $event)"
          >
            <ChannelRails :lines="rails.get(channelItem.id)?.through ?? []" />
            <ChannelRow
              :channel="channelItem"
              :active="currentChannelId === channelItem.id"
              :drag-over="dragOverChannelId === channelItem.id"
              :elbow="rails.get(channelItem.id)?.elbow"
              :show-options="manageable && isMobileViewport"
              :drop-zone="dropZoneOf(channelItem.id)"
              :class="draggedChannel?.id === channelItem.id && 'opacity-50'"
              :data-channel-drop-id="channelItem.id"
              @click="$emit('select-channel', channelItem)"
              @pointerdown="onChannelPointerDown(channelItem, $event)"
            />
            <div :class="['relative', (channelItem.members.length || rails.get(channelItem.id)?.descent) && 'pb-1.5']">
              <ChannelRails v-if="rails.get(channelItem.id)?.descent" :lines="[{ column: 1, tone: rails.get(channelItem.id)!.descent! }]" />
              <div v-if="channelItem.members.length" class="mt-1.5 mr-1 ml-3.5 flex flex-col gap-2">
                <MemberRow
                  v-for="member in channelItem.members"
                  :key="`${channelItem.id}-${member.id}`"
                  :member="member"
                  :speaking="isSpeaking(member, speakingIds)"
                  :talk-blocked="member.isSelf && !canSpeak"
                  :muted-locally="Boolean(mutedMembers[member.id])"
                  :is-mobile-viewport="isMobileViewport"
                  :stream="streamForMember(member)"
                  :watching="viewingStreamId !== '' && streamForMember(member)?.streamId === viewingStreamId"
                  :indicator-bars="indicatorBars"
                  :groups="groupsFor(member)"
                  :class="{ dragging: draggedMemberId === member.id }"
                  draggable="true"
                  @dragstart="$emit('member-drag-start', member, $event)"
                  @dragend="$emit('member-drag-end')"
                  @pointerdown="$emit('member-pointer-down', member, $event)"
                  @pointermove="$emit('member-pointer-move', $event)"
                  @pointerup="$emit('member-pointer-up', $event)"
                  @pointercancel="$emit('member-pointer-cancel', $event)"
                  @toggle-screen-share="$emit('toggle-screen-share', member)"
                />
              </div>
              <span v-else class="sr-only">{{ t("noMembersInChannel") }}</span>
            </div>
          </section>
        </template>
      </div>
    </template>
  </div>
</template>

<script setup lang="ts">
import { computed } from "vue";
import { Button } from "@/shared/ui/button";
import { Icon } from "@/shared/ui/icon";
import ChannelRails from "@/features/room/members/ChannelRails.vue";
import ChannelRow from "@/features/room/members/ChannelRow.vue";
import { computeChannelRails } from "@/features/room/members/channelRails.js";
import DropLine from "@/features/room/members/DropLine.vue";
import MemberRow from "@/features/room/members/MemberRow.vue";
import { useChannelDrag } from "@/features/room/members/useChannelDrag.js";
import { useMemberGroups } from "@/features/room/members/useMemberGroups.js";
import { SpacerRow } from "@/shared/ui/spacer";
import { useI18n } from "@/shared/i18n/useI18n.js";
import { useChannelEdit } from "@/features/room/channelEditApi.js";
import { useContextMenuOpener } from "@/features/room/contextMenuApi.js";
import { isSpeaking } from "@/features/session";
import type { TreeChannel } from "@/features/room/roomTypes.js";
import type { ChannelMember } from "@/features/session";
import type { ScreenShareStream } from "@/features/screenShare";

const props = defineProps<{
  channels: TreeChannel[];
  currentChannelId: string | undefined;
  dragOverChannelId: string;
  draggedMemberId: number | undefined;
  speakingIds: Set<number>;
  canSpeak: boolean;
  mutedMembers: Record<number, boolean>;
  isMobileViewport: boolean;
  streamForMember: (member: ChannelMember) => ScreenShareStream | null;
  viewingStreamId: string;
  indicatorBars: number[];
}>();

defineEmits<{
  (e: "toggle-screen-share", member: ChannelMember): void;
  (e: "select-channel", channel: TreeChannel): void;
  (e: "channel-drag-over", channel: TreeChannel, event: DragEvent): void;
  (e: "channel-drag-leave", channel: TreeChannel, event: DragEvent): void;
  (e: "channel-drop", channel: TreeChannel, event: DragEvent): void;
  (e: "member-drag-start", member: ChannelMember, event: DragEvent): void;
  (e: "member-drag-end"): void;
  (e: "member-pointer-down", member: ChannelMember, event: PointerEvent): void;
  (e: "member-pointer-move", event: PointerEvent): void;
  (e: "member-pointer-up", event: PointerEvent): void;
  (e: "member-pointer-cancel", event: PointerEvent): void;
}>();

const { t } = useI18n();
const { groupsFor } = useMemberGroups();
const openContextMenu = useContextMenuOpener();

// Whoever may change channels gets a button to the channel menu where a right click or Shift+F10 is not to be had.
const channelEdit = useChannelEdit();
const manageable = computed(() => Object.values(channelEdit?.can.value ?? {}).some(Boolean));

const { dragged: draggedChannel, onChannelPointerDown, dropZoneOf } = useChannelDrag(() => props.channels);

type LayoutItem =
  | { key: string; spacer: NonNullable<TreeChannel["spacer"]>; depth: number; channel: TreeChannel; channels?: undefined }
  | { key: string; spacer?: undefined; depth?: undefined; channel?: undefined; channels: TreeChannel[] };

const rails = computed(() => computeChannelRails(props.channels, props.currentChannelId));

/** A lone channel with nobody in it: its block needs no breathing room. */
const isBareChannel = (channels: TreeChannel[]) => channels.length === 1 && channels[0]!.members.length === 0;

// A root and its subtree share one block with a single closing hairline; spacers stay between blocks.
const layout = computed(() => {
  const items: LayoutItem[] = [];
  for (const channel of props.channels) {
    if (channel.spacer) {
      items.push({ key: channel.id, spacer: channel.spacer, depth: channel.depth, channel });
      continue;
    }
    const last = items.at(-1);
    if (last?.channels && last.key === channel.rootId) last.channels.push(channel);
    else items.push({ key: channel.rootId, channels: [channel] });
  }
  return items;
});
</script>
