import { computed, reactive } from "vue";
import { toast } from "@/shared/composables/useToast";
import { useI18n } from "@/shared/i18n/useI18n";
import { parseSpacer } from "@/shared/lib/parseSpacer";
import { notifyEvent } from "@/features/room/shell/roomNotify";
import { channelNameText, type ChannelDetails, type ChannelInfo, type ChannelSettings } from "@/features/session";
import type { ChannelEditApi } from "@/features/room/channelEditApi";
import type { RoomSession } from "@/features/room/roomTypes";
import type { ChannelDialogMode, FormSubject } from "@/features/room/channelEdit/channelForm";
import { canEditChannel, useChannelRights } from "@/features/room/channelEdit/channelRights";

export interface UseChannelEditorOptions {
  actions: Pick<RoomSession["actions"], "createChannel" | "editChannel" | "getChannelDetails">;
  roster: Pick<RoomSession["roster"], "channels">;
}

interface DialogState {
  open: boolean;
  mode: ChannelDialogMode;
  /** The channel being edited or renamed. */
  channelId: string;
  /** Where a new channel goes, "0" for the top level. */
  parentId: string;
  details: ChannelDetails | null;
  loading: boolean;
  submitting: boolean;
  error: unknown;
}

/** A spacer is named by what it shows, not by the bracket code in front. */
function shownName(name: string): string {
  const spacer = parseSpacer(name);
  return spacer ? spacer.text || name : name;
}

/**
 * The channel dialog and what opens it: adding a channel or a subchannel, editing one, renaming one. What the session may do
 * comes from the rights the server reported, and a refusal the server still gives stays in the dialog to be corrected.
 */
export function useChannelEditor({ actions, roster }: UseChannelEditorOptions) {
  const { t } = useI18n();
  const rights = useChannelRights();

  const dialog = reactive<DialogState>({
    open: false,
    mode: "create",
    channelId: "",
    parentId: "0",
    details: null,
    loading: false,
    submitting: false,
    error: null,
  });

  const find = (id: string): ChannelInfo | undefined => roster.channels.find((candidate) => candidate.id === id);
  const channel = computed(() => (dialog.mode === "create" ? undefined : find(dialog.channelId)));
  const parentId = computed(() => channel.value?.parentID ?? dialog.parentId);
  const siblings = computed(() => roster.channels.filter((candidate) => candidate.parentID === parentId.value));

  const subject = computed<FormSubject>(() => ({
    mode: dialog.mode,
    name: channel.value?.name ?? "",
    details: dialog.details,
    siblingNames: new Set(siblings.value.filter((sibling) => sibling.id !== dialog.channelId).map((sibling) => sibling.name)),
    topLevel: parentId.value === "0",
  }));

  const title = computed(() => {
    const named = (info: ChannelInfo | undefined) => (info ? shownName(channelNameText(info, t)) : "");
    if (dialog.mode === "edit") return t("channelEditTitle", { channel: named(channel.value) });
    if (dialog.mode === "rename") return t("channelRenameTitle", { channel: named(channel.value) });
    const parent = find(dialog.parentId);
    return parent ? t("channelAddSubTitle", { channel: named(parent) }) : t("channelAddTitle");
  });

  function show(state: Partial<DialogState>): void {
    Object.assign(
      dialog,
      { open: true, channelId: "", parentId: "0", details: null, loading: false, submitting: false, error: null },
      state,
    );
  }

  function addChannel(parent?: ChannelInfo): void {
    show({ mode: "create", parentId: parent?.id ?? "0" });
  }

  function renameChannel(target: ChannelInfo): void {
    show({ mode: "rename", channelId: target.id });
  }

  // The list of channels carries the name and little else, so the rest is asked for when the editor opens.
  async function editChannel(target: ChannelInfo): Promise<void> {
    show({ mode: "edit", channelId: target.id, loading: true });
    const stillWanted = () => dialog.open && dialog.mode === "edit" && dialog.channelId === target.id;
    try {
      const details = await actions.getChannelDetails(target.id);
      if (stillWanted()) Object.assign(dialog, { details, loading: false });
    } catch (error: unknown) {
      if (!stillWanted()) return;
      dialog.open = false;
      notifyEvent(t("failChannelLoad"), { error, variant: "danger" });
    }
  }

  /** A new channel goes below the last of its siblings, where the server allows naming a place, and first otherwise. */
  function placeOfNew(): { parentId?: string; order?: string } {
    const last = siblings.value.find((sibling) => !siblings.value.some((other) => other.order === sibling.id));
    return {
      ...(dialog.parentId === "0" ? {} : { parentId: dialog.parentId }),
      ...(rights.value.createWith.order && last ? { order: last.id } : {}),
    };
  }

  async function submit(settings: ChannelSettings): Promise<void> {
    // Saved without a change.
    if (Object.keys(settings).length === 0) {
      dialog.open = false;
      return;
    }
    const creating = dialog.mode === "create";
    const name = shownName(settings.name ?? channel.value?.name ?? "");
    dialog.submitting = true;
    dialog.error = null;
    try {
      if (creating) await actions.createChannel({ ...settings, name: settings.name ?? "" }, placeOfNew());
      else await actions.editChannel(dialog.channelId, settings);
      dialog.open = false;
      toast({ title: creating ? t("toastChannelCreated") : t("toastChannelSaved"), description: name, variant: "success" });
    } catch (error: unknown) {
      dialog.error = error;
    } finally {
      dialog.submitting = false;
    }
  }

  const can = computed(() => {
    const create = rights.value.createTypes.length > 0;
    return {
      create,
      createChild: create && rights.value.createChild,
      edit: canEditChannel(rights.value),
      rename: rights.value.modify.name,
    };
  });

  const api: ChannelEditApi = { can, addChannel, editChannel, renameChannel };
  return { api, dialog, subject, title, rights, submit };
}
