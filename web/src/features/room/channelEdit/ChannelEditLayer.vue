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
</template>

<script setup lang="ts">
import ChannelDialog from "@/features/room/channelEdit/ChannelDialog.vue";
import type { useChannelEditor } from "@/features/room/channelEdit/useChannelEditor";

// The dialogs of the channel editor, driven by the one `useChannelEditor()` the room view holds.
const props = defineProps<{ editor: ReturnType<typeof useChannelEditor> }>();
const { dialog, subject, title, rights, submit } = props.editor;
</script>
