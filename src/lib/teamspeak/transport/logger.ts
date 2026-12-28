/** Pino compatible. */
export interface TransportLogger {
  debug(fields: object, message: string): void;
}
