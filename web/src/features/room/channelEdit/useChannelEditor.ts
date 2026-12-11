import { computed, reactive, type Ref } from "vue";
import { useDialog } from "@/shared/composables/useDialog";
import { toast } from "@/shared/composables/useToast";
import { useI18n } from "@/shared/i18n/useI18n";
import { notifyEvent } from "@/features/room/shell/roomNotify";
import { channelNameText, type ChannelDetails, type ChannelInfo, type ChannelSettings } from "@/features/session";
import type { ChannelDropZone, ChannelEditApi } from "@/features/room/channelEditApi";
import type { RoomSession, TreeChannel } from "@/features/room/roomTypes";
import type { ChannelDialogMode, FormSubject } from "@/features/room/channelEdit/channelForm";
import { dropPlace, placeOf, samePlace, siblingsOf, subtreeIds, type ChannelPlace } from "@/features/room/channelEdit/channelPlace";
import { canEditChannel, useChannelRights } from "@/features/room/channelEdit/channelRights";
import { shownName } from "@/features/room/channelEdit/spacerName";

export interface UseChannelEditorOptions {
  actions: Pick<RoomSession["actions"], "createChannel" | "editChannel" | "moveChannel" | "deleteChannel" | "getChannelDetails">;
  /** Every channel in the order shown, a parent ahead of its children. */
  tree: Readonly<Ref<readonly TreeChannel[]>>;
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

/**
 * The channel dialogs and what opens them: adding a channel or a subchannel, editing, renaming, moving and deleting one.
 * What the session may do comes from the rights the server reported. A refusal the server still gives stays in the
 * channel dialog to be corrected, and is a toast for a move or a deletion.
 */
export function useChannelEditor({ actions, tree }: UseChannelEditorOptions) {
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

  const find = (id: string): TreeChannel | undefined => tree.value.find((candidate) => candidate.id === id);
  const named = (info: ChannelInfo | undefined) => (info ? shownName(channelNameText(info, t)) : "");
  const channel = computed(() => (dialog.mode === "create" ? undefined : find(dialog.channelId)));
  const parentId = computed(() => channel.value?.parentID ?? dialog.parentId);

  const subject = computed<FormSubject>(() => ({
    mode: dialog.mode,
    name: channel.value?.name ?? "",
    details: dialog.details,
    siblingNames: new Set(siblingsOf(tree.value, parentId.value, dialog.channelId).map((sibling) => sibling.name)),
    topLevel: parentId.value === "0",
  }));

  const title = computed(() => {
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

  /** The server puts a new channel behind its siblings, so only the first place has to be asked for. */
  function placeOfNew(atTop: boolean): { parentId?: string; order?: string } {
    return {
      ...(dialog.parentId === "0" ? {} : { parentId: dialog.parentId }),
      ...(atTop && rights.value.createWith.order ? { order: "0" } : {}),
    };
  }

  async function submit(settings: ChannelSettings, atTop = false): Promise<void> {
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
      if (creating) {
        // The form offers the join power only for a channel that exists, it is a permission of the channel.
        const { neededJoinPower: _neededJoinPower, ...created } = settings;
        await actions.createChannel({ ...created, name: settings.name ?? "" }, placeOfNew(atTop));
      } else {
        await actions.editChannel(dialog.channelId, settings);
      }
      dialog.open = false;
      toast({ title: creating ? t("toastChannelCreated") : t("toastChannelSaved"), description: name, variant: "success" });
    } catch (error: unknown) {
      dialog.error = error;
    } finally {
      dialog.submitting = false;
    }
  }

  const moveDialog = reactive({ open: false, channelId: "", submitting: false });
  const moving = computed(() => find(moveDialog.channelId) ?? null);

  function moveChannel(target: ChannelInfo): void {
    Object.assign(moveDialog, { open: true, channelId: target.id, submitting: false });
  }

  /** True once the channel sits there, also when it already did. */
  async function place(target: TreeChannel, to: ChannelPlace): Promise<boolean> {
    if (samePlace(to, placeOf(tree.value, target))) return true;
    try {
      await actions.moveChannel(target.id, to.parentId, to.order);
      toast({ title: t("toastChannelMoved"), description: named(target), variant: "success" });
      return true;
    } catch (error: unknown) {
      notifyEvent(t("failChannelMove"), { error, variant: "danger" });
      return false;
    }
  }

  async function confirmMove(to: ChannelPlace): Promise<void> {
    const target = moving.value;
    if (!target) return;
    moveDialog.submitting = true;
    const done = await place(target, to);
    moveDialog.submitting = false;
    // A refusal leaves the dialog open for another place.
    if (done) moveDialog.open = false;
  }

  const canDropChannel = (dragged: TreeChannel, target: TreeChannel, zone: ChannelDropZone): boolean =>
    dropPlace(tree.value, dragged, target, zone) !== null;

  async function dropChannel(dragged: TreeChannel, target: TreeChannel, zone: ChannelDropZone): Promise<void> {
    const to = dropPlace(tree.value, dragged, target, zone);
    if (to) await place(dragged, to);
  }

  /** What is lost with the channel: its subchannels go too, and whoever is inside any of them lands in the default channel. */
  function deletionNote(target: TreeChannel): string {
    const gone = subtreeIds(tree.value, target.id);
    const subchannels = gone.size - 1;
    const people = tree.value.reduce((count, candidate) => count + (gone.has(candidate.id) ? candidate.members.length : 0), 0);
    const parts = [t("channelDeleteLead")];
    if (subchannels === 1) parts.push(t("channelDeleteSubchannel"));
    else if (subchannels > 1) parts.push(t("channelDeleteSubchannels", { count: subchannels }));
    if (people === 1) parts.push(t("channelDeletePerson"));
    else if (people > 1) parts.push(t("channelDeletePeople", { count: people }));
    return parts.join(" ");
  }

  async function deleteChannel(target: TreeChannel): Promise<void> {
    const name = named(target);
    const confirmed = await useDialog().confirm({
      title: t("channelDeleteTitle", { channel: name }),
      message: deletionNote(target),
      variant: "danger",
      confirmLabel: t("channelDeleteConfirm"),
      cancelLabel: t("cancel"),
    });
    if (!confirmed) return;
    try {
      await actions.deleteChannel(target.id);
      toast({ title: t("toastChannelDeleted"), description: name, variant: "success" });
    } catch (error: unknown) {
      notifyEvent(t("failChannelDelete"), { error, variant: "danger" });
    }
  }

  const can = computed(() => {
    const create = rights.value.createTypes.length > 0;
    return {
      create,
      createChild: create && rights.value.createChild,
      edit: canEditChannel(rights.value),
      rename: rights.value.modify.name,
      // The server keeps to itself who may change a parent, so whoever may reorder is offered both.
      move: rights.value.modify.order,
      delete: rights.value.delete,
    };
  });

  const api: ChannelEditApi = { can, addChannel, editChannel, renameChannel, moveChannel, canDropChannel, dropChannel, deleteChannel };
  return { api, dialog, subject, title, rights, submit, moveDialog, moving, confirmMove, tree };
}
