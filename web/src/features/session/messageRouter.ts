import { useSessionStore } from "@/features/session/sessionStore";
import { privateConversationKey } from "@/features/session/format";
import { randomHex } from "@/shared/lib/randomId";
import {
  MAX_CHAT_MESSAGES,
  MAX_CHAT_TEXT_LENGTH,
  MAX_RECEIVED_NAME_LENGTH,
  MAX_POKE_NOTIFICATIONS,
  MAX_POKE_TEXT_LENGTH,
  MAX_SERVER_EVENTS,
  clampText,
  pushBounded,
  readAvatar,
} from "@/features/session/sessionLimits";
import type { FrameOf, ServerFrame, ServerFrameType } from "@protocol";
import type { ServerGroup } from "@/features/session/sessionTypes";

const GROUP_NOTICE_MS = 10_000;
const MAX_GROUP_NOTICES = 16;

/** Group lists replace the one before. The names come from TeamSpeak and are clamped like member names. */
const readGroups = (groups: ServerGroup[]): ServerGroup[] =>
  groups.map((group) => ({ ...group, name: clampText(group.name, MAX_RECEIVED_NAME_LENGTH) }));

/** Gateway control frame handlers, keyed by `type`; each one receives the matching `ServerFrame` variant.
 *  The JSON is not validated at runtime: gateway and web ship together, so the type is the contract. Handlers only clamp
 *  what started at TeamSpeak. */
export type MessageHandlers = {
  [K in ServerFrameType]?: (msg: FrameOf<K>) => void;
};

type KeysOf<T> = T extends unknown ? keyof T : never;
type Unhandled<M extends readonly MessageHandlers[]> = Exclude<ServerFrameType, KeysOf<M[number]>>;

/** Roster, chat, server event and poke frames. They only write the session store, so they belong to no
 *  audio or transport module. */
export function createRosterHandlers(deps: { syncKnownMemberVolumes: () => void }) {
  const store = useSessionStore();
  const { state, members, channels, chatMessages, serverEvents, pokeNotifications, groupNotices } = store;
  const { syncKnownMemberVolumes } = deps;

  return {
    memberEnter: (msg) => {
      if (!members.some((member) => member.id === msg.id)) {
        members.push({
          id: msg.id,
          nickname: msg.nickname,
          uid: msg.uid,
          avatar: readAvatar(msg.avatar),
          isSelf: Boolean(msg.isSelf),
        });
        syncKnownMemberVolumes();
      }
    },
    channelList: (msg) => {
      channels.length = 0;
      for (const channel of msg.channels) channels.push(channel);
      syncKnownMemberVolumes();
    },
    serverGroups: (msg) => {
      store.serverGroups = readGroups(msg.groups);
    },
    groupChange: (msg) => {
      const now = Date.now();
      // One that no change claimed, like the channel group of a join, lapses.
      groupNotices.splice(0, groupNotices.length, ...groupNotices.filter((notice) => now - notice.at < GROUP_NOTICE_MS));
      pushBounded(groupNotices, MAX_GROUP_NOTICES, {
        kind: msg.kind,
        groupId: msg.groupId,
        assigned: msg.assigned,
        invokerId: msg.invokerId,
        invokerName: clampText(msg.invokerName, MAX_RECEIVED_NAME_LENGTH),
        at: now,
      });
    },
    channelGroups: (msg) => {
      store.channelGroups = readGroups(msg.groups);
    },
    serverGroupIcon: (msg) => {
      const icon = readAvatar(msg.icon);
      if (icon) store.groupIcons = { ...store.groupIcons, [msg.iconId]: icon };
    },
    memberUpdate: (msg) => {
      const nickname = clampText(msg.nickname, MAX_RECEIVED_NAME_LENGTH);
      const { uid } = msg;
      const apply = (member: { id: number; uid?: string; nickname: string; unnamed?: boolean }) => {
        if (member.id !== msg.id || (uid && member.uid && member.uid !== uid)) return;
        member.nickname = nickname;
        member.unnamed = msg.unnamed === true ? true : undefined;
      };
      members.forEach(apply);
      for (const channel of channels) channel.members?.forEach(apply);
    },
    memberAvatar: (msg) => {
      const { id: clientId, uid } = msg;
      const avatar = readAvatar(msg.avatar) ?? "";
      const member = members.find((candidate) => candidate.id === clientId && (!uid || candidate.uid === uid));
      if (member) member.avatar = avatar || undefined;
      for (const channel of channels) {
        const channelMember = channel.members?.find((candidate) => candidate.id === clientId && (!uid || candidate.uid === uid));
        if (channelMember) channelMember.avatar = avatar || undefined;
      }
    },
    chatMessage: (msg) => {
      if (msg.invokerId === state.tsClientId) return;
      pushBounded(chatMessages, MAX_CHAT_MESSAGES, {
        id: `remote-${Date.now()}-${randomHex()}`,
        scope: msg.scope,
        ...(msg.targetId ? { targetId: msg.targetId } : {}),
        ...(msg.scope === "private" ? { conversationId: privateConversationKey(msg.senderUid, msg.invokerId) } : {}),
        senderId: msg.invokerId || undefined,
        senderUid: msg.senderUid,
        invokerName: clampText(msg.invokerName || "Unknown", MAX_RECEIVED_NAME_LENGTH),
        message: clampText(msg.message, MAX_CHAT_TEXT_LENGTH),
        timestamp: msg.timestamp,
      });
    },
    serverEvent: (msg) => {
      pushBounded(serverEvents, MAX_SERVER_EVENTS, msg.event);
    },
    pokeReceived: (msg) => {
      pushBounded(pokeNotifications, MAX_POKE_NOTIFICATIONS, {
        id: `poke-${Date.now()}-${randomHex()}`,
        invokerId: msg.invokerId,
        invokerUid: msg.invokerUid,
        invokerName: clampText(msg.invokerName || "Unknown", MAX_RECEIVED_NAME_LENGTH),
        message: clampText(msg.message, MAX_POKE_TEXT_LENGTH),
        timestamp: msg.timestamp,
      });
    },
  } satisfies MessageHandlers;
}

/** Merges the per-module handler maps into one dispatcher. Together they must handle every frame type, or the call does not
 *  compile, so each map keeps its own keys (`satisfies MessageHandlers`, not a `MessageHandlers` annotation). An unknown,
 *  missing or non-string `type` is ignored (a Map cannot be fooled by "constructor" or an array-valued type). A type claimed by
 *  two maps is a wiring bug and throws at construction. */
export function createMessageRouter<const M extends readonly MessageHandlers[]>(
  ...maps: M & ([Unhandled<M>] extends [never] ? unknown : { unhandled: Unhandled<M> })
): (msg: unknown) => void {
  // `msg` is the raw parsed frame (it may even be null), so the entry point takes `unknown` and the table below is typed.
  const table = new Map<string, (msg: ServerFrame) => void>();
  for (const map of maps) {
    for (const [type, handler] of Object.entries(map) as [string, (msg: ServerFrame) => void][]) {
      if (table.has(type)) throw new Error(`duplicate message handler: ${type}`);
      table.set(type, handler);
    }
  }
  return (msg) => {
    const type = (msg as ServerFrame).type;
    if (typeof type !== "string") return;
    table.get(type)?.(msg as ServerFrame);
  };
}
