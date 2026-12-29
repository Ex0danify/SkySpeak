import { tsErrorIdName } from "./errorIds.js";

export class TSError extends Error {
  constructor(message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = "TSError";
  }
}

export interface TSServerErrorFields {
  id: number;
  serverMessage: string;
  extraMessage?: string;
  failedPermissionId?: number;
  returnCode?: string;
}

/**
 * An `error id=… msg=…` answer with a non-zero id. The server text lives in `serverMessage`
 * because `message` is the composed text every Error has.
 */
export class TSServerError extends TSError {
  readonly id: number;
  readonly serverMessage: string;
  readonly extraMessage: string | undefined;
  readonly failedPermissionId: number | undefined;
  readonly returnCode: string | undefined;

  constructor(fields: TSServerErrorFields) {
    const extra = fields.extraMessage ? `, ${fields.extraMessage}` : "";
    super(`TeamSpeak server error: ${fields.serverMessage}${extra} (id=${fields.id})`);
    this.name = "TSServerError";
    this.id = fields.id;
    this.serverMessage = fields.serverMessage;
    this.extraMessage = fields.extraMessage;
    this.failedPermissionId = fields.failedPermissionId;
    this.returnCode = fields.returnCode;
  }

  /** The camelCase name from errorIds.ts, undefined for ids we do not name. */
  get idName(): string | undefined {
    return tsErrorIdName(this.id);
  }
}

/** `closed` is a close we asked for, with commands still waiting for their answer. */
export type TSTransportErrorCode = "timeout" | "ackTimeout" | "socketError" | "closedByServer" | "closed" | "malformedData";

export class TSTransportError extends TSError {
  readonly code: TSTransportErrorCode;

  constructor(code: TSTransportErrorCode, message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = "TSTransportError";
    this.code = code;
  }
}

export class CommandTimeoutError extends TSError {
  readonly command: string;
  readonly timeoutMs: number;

  constructor(command: string, timeoutMs: number) {
    super(`TeamSpeak command ${command} got no answer within ${timeoutMs} ms`);
    this.name = "CommandTimeoutError";
    this.command = command;
    this.timeoutMs = timeoutMs;
  }
}

/**
 * A download that failed outside the command channel. A refusal by the server comes as a
 * TSServerError with the transfer status as id instead.
 */
export type FileTransferErrorCode = "tooLarge" | "sizeMismatch" | "malformedTicket" | "socketError" | "timeout";

export class FileTransferError extends TSError {
  readonly code: FileTransferErrorCode;

  constructor(code: FileTransferErrorCode, message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = "FileTransferError";
    this.code = code;
  }
}

/** An identity string that does not hold a usable P-256 key and offset. */
export class InvalidIdentityError extends TSError {
  constructor(reason: string, options?: ErrorOptions) {
    super(`Invalid TeamSpeak identity: ${reason}`, options);
    this.name = "InvalidIdentityError";
  }
}

/** A failed connection setup. A refusal by the server keeps the TSServerError as `cause`. */
export class HandshakeError extends TSError {
  readonly step: string;

  constructor(step: string, message: string, options?: ErrorOptions) {
    super(`TeamSpeak handshake failed at ${step}: ${message}`, options);
    this.name = "HandshakeError";
    this.step = step;
  }
}
