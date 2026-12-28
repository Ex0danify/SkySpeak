import type { ScheduledCommandOptions } from "../command/commandScheduler.js";
import type { CommandInput } from "../command/commandTracker.js";
import { avatarDownloadPath } from "../fileTransfer/avatarFiles.js";
import { readDownload, type TcpConnect } from "../fileTransfer/fileDownload.js";
import { type DownloadRequest, FileTransferTickets, type FileTransferTimers, ftInitDownload } from "../fileTransfer/fileTransferTickets.js";
import { iconDownloadPath } from "../fileTransfer/iconFiles.js";
import type { SessionClient } from "../session/clientRegistry.js";
import type { CommandRow } from "../wire/commandRows.js";

export interface DownloadFileOptions extends Pick<ScheduledCommandOptions, "priority" | "signal"> {
  /** Larger files are refused before the transfer starts. */
  maxBytes: number;
  /** Of the file server, default the connection's host. Behind a proxy, pass the server's real host. */
  host?: string;
  /** For each step: the command, the ticket, the transfer. Default 10 s. */
  timeoutMs?: number;
}

export interface ClientAvatar {
  /** `client_flag_avatar` when the download started. A new value means a new picture. */
  cacheKey: string;
  data: Buffer;
}

export interface DownloadContext {
  command(input: CommandInput, options: ScheduledCommandOptions): Promise<CommandRow[]>;
  timers: FileTransferTimers;
  /** The connection's host. */
  host: string;
  connect?: TcpConnect;
}

/** The downloads of one connection: the ticket comes over the command channel, the file over TCP. */
export class ConnectionDownloads {
  readonly #context: DownloadContext;
  readonly #transfers: FileTransferTickets;

  constructor(context: DownloadContext) {
    this.#context = context;
    this.#transfers = new FileTransferTickets(context.timers);
  }

  async file(request: DownloadRequest, options: DownloadFileOptions): Promise<Buffer> {
    const { maxBytes, signal, priority } = options;
    const timeoutMs = options.timeoutMs ?? 10_000;
    const transfer = this.#transfers.open();
    try {
      await this.#context.command(ftInitDownload(transfer.clientTransferId, request), { signal, priority, timeoutMs });
      const ticket = await transfer.ticket(timeoutMs, signal);
      const host = options.host ?? this.#context.host;
      const { timers, connect } = this.#context;
      return await readDownload({ host, ticket, maxBytes, timeoutMs, timers, signal, connect });
    } finally {
      transfer.release();
    }
  }

  /** Name and cache key come from the session, so it costs no clientinfo. */
  async avatar(client: Pick<SessionClient, "uid" | "avatar">, options: DownloadFileOptions): Promise<ClientAvatar> {
    const cacheKey = client.avatar;
    const data = await this.file({ channelId: 0n, path: avatarDownloadPath(client.uid) }, options);
    return { cacheKey, data };
  }

  icon(iconId: number, options: DownloadFileOptions): Promise<Buffer> {
    return this.file({ channelId: 0n, path: iconDownloadPath(iconId) }, options);
  }

  /** True when the notification belonged to a download. */
  receive(name: string, row: CommandRow | undefined): boolean {
    return this.#transfers.receive(name, row);
  }

  /** Fails every download still waiting, and every later one. */
  close(error: Error): void {
    this.#transfers.close(error);
  }
}
