import {
  channelAddPermission,
  channelCreate,
  channelDelete,
  channelEdit,
  channelInfo,
  channelMove,
  channelPermissionList,
  VoiceCodec,
  type ChannelSettings,
  type ChannelType,
} from "../../lib/teamspeak/index.js";
import { isRecord } from "../../shared/typeGuards.js";
import type { TeamSpeakBackend } from "./teamSpeakBackend.js";
import type { TSRawNotification } from "./teamSpeakMessages.js";

export type TSChannelSettings = ChannelSettings;
export type TSChannelType = ChannelType;

/** A channel's settings as the server holds them now, for an editor to start from. */
export interface TSChannelDetails {
  type: TSChannelType;
  isDefault: boolean;
  hasPassword: boolean;
  codec: number;
  codecQuality: number;
  /** null for no limit. */
  maxClients: number | null;
  neededTalkPower: number;
  /** null when the session may not read the channel's permissions. */
  neededJoinPower: number | null;
}

const JOIN_POWER = "i_channel_needed_join_power";

const isSet = (value: string | undefined): boolean => value === "1";

function integer(value: string | undefined, fallback: number): number {
  const parsed = Number(value);
  return value !== undefined && value !== "" && Number.isInteger(parsed) ? parsed : fallback;
}

function typeOf(row: Record<string, string>): TSChannelType {
  if (isSet(row.channel_flag_permanent)) return "permanent";
  return isSet(row.channel_flag_semi_permanent) ? "semiPermanent" : "temporary";
}

/** What someone with the rights does to the channel tree. The server decides whether the session may, a refusal rejects. */
export class TeamSpeakChannels {
  constructor(private readonly backend: TeamSpeakBackend) {}

  /** The server moves us into a temporary channel we create. */
  async create(settings: TSChannelSettings & { name: string }, parentId = 0n): Promise<void> {
    await this.backend.command(channelCreate(settings, parentId));
  }

  async edit(id: bigint, settings: TSChannelSettings): Promise<void> {
    await this.backend.command(channelEdit(id, settings));
  }

  /** To another parent, 0n for the top level, below the sibling `order` or first. */
  async move(id: bigint, parentId: bigint, order = 0n): Promise<void> {
    await this.backend.command(channelMove(id, parentId, order));
  }

  /** Among its own siblings, which `channelmove` refuses. */
  async reorder(id: bigint, order: bigint): Promise<void> {
    await this.backend.command(channelEdit(id, { order }));
  }

  /** Without `force` the server deletes only the empty part of an occupied tree and reports success. */
  async delete(id: bigint, force: boolean): Promise<void> {
    await this.backend.command(channelDelete(id, force));
  }

  async setJoinPower(id: bigint, power: number): Promise<void> {
    await this.backend.command(channelAddPermission(id, JOIN_POWER, power));
  }

  /** Asked from the server each time: what it announced of a channel made after we connected has gaps. */
  async details(id: bigint): Promise<TSChannelDetails | undefined> {
    const [row] = await this.backend.command(channelInfo(id));
    if (!row) return undefined;
    return {
      type: typeOf(row),
      isDefault: isSet(row.channel_flag_default),
      hasPassword: isSet(row.channel_flag_password),
      codec: integer(row.channel_codec, VoiceCodec.opusVoice),
      codecQuality: integer(row.channel_codec_quality, 5),
      maxClients: isSet(row.channel_flag_maxclients_unlimited) ? null : Math.max(0, integer(row.channel_maxclients, 0)),
      neededTalkPower: integer(row.channel_needed_talk_power, 0),
      neededJoinPower: await this.joinPower(id),
    };
  }

  // The list comes as notifications ahead of the command's answer. A channel that never got the permission needs 0.
  private async joinPower(id: bigint): Promise<number | null> {
    let power = 0;
    const collect = ({ name, params }: TSRawNotification) => {
      if (name !== "notifychannelpermlist" || params.permsid !== JOIN_POWER) return;
      if (params.cid === undefined || params.cid === String(id)) power = integer(params.permvalue, 0);
    };
    this.backend.on("rawNotification", collect);
    try {
      await this.backend.command(channelPermissionList(id));
      return power;
    } catch (error: unknown) {
      // Reading a channel's permissions is a right of its own, without it the value stays unknown.
      if (isRecord(error) && typeof error.id === "number") return null;
      throw error;
    } finally {
      this.backend.off("rawNotification", collect);
    }
  }
}
