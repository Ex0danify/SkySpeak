import type { AdminRefusalCode } from "../../protocol/http/index.js";

export class AdminInputError extends Error {
  constructor(
    readonly code: AdminRefusalCode,
    message: string,
  ) {
    super(message);
    this.name = "AdminInputError";
  }
}
