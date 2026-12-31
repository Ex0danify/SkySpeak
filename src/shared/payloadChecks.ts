import type { ProtocolCode } from "../protocol/index.js";

export type Payload = Record<string, unknown>;
export type ProtocolError = { code: ProtocolCode; message: string };
/** A command's payload check, undefined for a well-formed payload. */
export type Check = (payload: Payload) => ProtocolError | undefined;

export const isText = (value: unknown, maxLength: number): boolean => typeof value === "string" && value.length <= maxLength;
export const isClientId = (value: unknown): boolean => typeof value === "number" && Number.isInteger(value) && value > 0 && value <= 65535;
export const refusal = (code: ProtocolCode, message: string): ProtocolError => ({ code, message });
export const unless = (valid: boolean, error: ProtocolError): ProtocolError | undefined => (valid ? undefined : error);

export const INVALID_CLIENT_ID = refusal("INVALID_CLIENT_ID", "Member id is invalid");
