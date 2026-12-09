<template>
  <MenuItem v-if="!channel.spacer" :disabled="channel.id === currentChannelId" @select="switchChannel(channel)"
    ><Icon name="volume" :size="15" />{{ t("switchChannel") }}</MenuItem
  >
  <MenuItem @select="copyChannelName(channel)"><Icon name="copy" :size="15" />{{ t("copyChannelName") }}</MenuItem>
  <template v-if="edit && (can.edit || can.rename || can.move || addSub || deletable)">
    <MenuSeparator />
    <MenuItem v-if="can.edit" @select="edit.editChannel(channel)"><Icon name="settings" :size="15" />{{ t("channelEdit") }}</MenuItem>
    <MenuItem v-if="can.rename" @select="edit.renameChannel(channel)"><Icon name="pencil" :size="15" />{{ t("channelRename") }}</MenuItem>
    <MenuItem v-if="can.move" @select="edit.moveChannel(channel)"><Icon name="grip" :size="15" />{{ t("channelMove") }}</MenuItem>
    <MenuItem v-if="addSub" @select="edit.addChannel(channel)"><Icon name="plus" :size="15" />{{ t("channelAddSub") }}</MenuItem>
    <MenuItem v-if="deletable" tone="danger" @select="edit.deleteChannel(channel)"
      ><Icon name="trash" :size="15" />{{ t("channelDelete") }}</MenuItem
    >
  </template>
</template>

<script setup lang="ts">
import { computed } from "vue";
import { Icon } from "@/shared/ui/icon";
import { MenuItem, MenuSeparator } from "@/shared/ui/menu";
import { useI18n } from "@/shared/i18n/useI18n.js";
import { useChannelEdit } from "@/features/room/channelEditApi.js";
import { useContextActions } from "@/features/room/contextMenuApi.js";
import type { TreeChannel } from "@/features/room/roomTypes.js";

const props = defineProps<{ channel: TreeChannel }>();

const { t } = useI18n();
const { currentChannelId, switchChannel, copyChannelName } = useContextActions();

// The editing entries are there for whoever the server gave the right, a spacer has no subchannels to add.
const edit = useChannelEdit();
const can = computed(
  () => edit?.can.value ?? { create: false, createChild: false, edit: false, rename: false, move: false, delete: false },
);
const addSub = computed(() => can.value.createChild && !props.channel.spacer);
// The server keeps its default channel.
const deletable = computed(() => can.value.delete && !props.channel.isDefault);
</script>
