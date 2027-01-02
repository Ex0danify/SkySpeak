/**
 * Server error ids we react to. Every other id stays numeric.
 * 0x0410 is left out on purpose, because servers give it different meanings.
 */
export const TSErrorId = {
  ok: 0x0000,
  clientInvalidId: 0x0200,
  clientNicknameInUse: 0x0201,
  clientProtocolLimitReached: 0x0203,
  clientCouldNotValidateIdentity: 0x0207,
  clientInvalidPassword: 0x0208,
  clientTooManyClonesConnected: 0x0209,
  clientVersionOutdated: 0x020a,
  clientIsFlooding: 0x020c,
  channelInvalidId: 0x0300,
  channelNameInUse: 0x0303,
  channelDefaultRequiresPermanent: 0x0306,
  channelInvalidFlags: 0x0307,
  channelParentNotPermanent: 0x0308,
  channelInvalidPassword: 0x030d,
  serverIsShuttingDown: 0x0402,
  serverMaxClientsReached: 0x0403,
  serverInvalidPassword: 0x0404,
  parameterQuote: 0x0600,
  parameterInvalidCount: 0x0601,
  parameterInvalid: 0x0602,
  parameterNotFound: 0x0603,
  parameterConvert: 0x0604,
  parameterInvalidSize: 0x0605,
  parameterMissing: 0x0606,
  parameterChecksum: 0x0607,
  failedConnectionInitialisation: 0x0705,
  couldNotResolveHostname: 0x0706,
  connectionIpProtocolMissing: 0x070d,
  handshakeFailed: 0x070e,
  permissionsClientInsufficient: 0x0a08,
  accountingVirtualServerLimitReached: 0x0b00,
  accountingSlotLimitReached: 0x0b01,
  connectFailedBanned: 0x0d01,
  renameFailedBanned: 0x0d02,
  banFlooding: 0x0d03,
} as const;

export type TSErrorIdName = keyof typeof TSErrorId;

const namesById = new Map<number, TSErrorIdName>(Object.entries(TSErrorId).map(([name, id]) => [id, name as TSErrorIdName]));

export function tsErrorIdName(id: number): TSErrorIdName | undefined {
  return namesById.get(id);
}
