<template>
  <ChannelDialog
    v-model="dialog.open"
    :subject="subject"
    :title="title"
    :rights="rights"
    :loading="dialog.loading"
    :submitting="dialog.submitting"
    :error="dialog.error"
    @submit="submit"
  />
  <MoveChannelDialog v-model="moveDialog.open" :channel="moving" :tree="tree" :submitting="moveDialog.submitting" @move="confirmMove" />
</template>

<script setup lang="ts">
import ChannelDialog from "@/features/room/channelEdit/ChannelDialog.vue";
import MoveChannelDialog from "@/features/room/channelEdit/MoveChannelDialog.vue";
import type { useChannelEditor } from "@/features/room/channelEdit/useChannelEditor";

// The dialogs of the channel editor, driven by the one `useChannelEditor()` the room view holds.
const props = defineProps<{ editor: ReturnType<typeof useChannelEditor> }>();
const { dialog, subject, title, rights, submit, moveDialog, moving, confirmMove, tree } = props.editor;
</script>
