import { Resolver } from "node:dns/promises";
import { isIP } from "node:net";
import { abortReason } from "../errors/abortReason.js";
import { type HostAndPort, parseTsdnsAnswer, queryTsdns, TSDNS_PORT, type TsdnsQuery } from "./tsdns.js";

export const DEFAULT_SERVER_PORT = 9987;

export type AddressSource = "direct" | "srv" | "tsdnsSrv" | "tsdns" | "plain";

/** Host names stay names. Resolving them and checking the result is the caller's job. */
export interface ResolvedAddress extends HostAndPort {
  source: AddressSource;
}

export interface SrvRecord {
  name: string;
  port: number;
  priority: number;
  weight: number;
}

export interface SrvLookup {
  resolveSrv(name: string, signal: AbortSignal): Promise<SrvRecord[]>;
}

/** What a lookup needs from a clock. A transport clock fits. */
export interface LookupTimers {
  setTimer(callback: () => void, delayMs: number): unknown;
  clearTimer(handle: unknown): void;
}

const systemTimers: LookupTimers = {
  setTimer: (callback, delayMs) => setTimeout(callback, delayMs),
  clearTimer: (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>),
};

export interface ResolveAddressOptions {
  /** Used when no SRV or TSDNS record names one. Default 9987. */
  port?: number;
  /** Default true. Off skips both TSDNS steps. */
  tsdns?: boolean;
  /** Each lookup step gives up after this. Default 2 s. */
  stepTimeoutMs?: number;
  /** Runs the step timeouts. Default the system timers. */
  timers?: LookupTimers;
  signal?: AbortSignal;
  srvLookup?: SrvLookup;
  tsdnsQuery?: TsdnsQuery;
  tsdnsPort?: number;
}

const systemSrvLookup: SrvLookup = {
  async resolveSrv(name, signal) {
    const resolver = new Resolver({ tries: 1 });
    const onAbort = () => resolver.cancel();
    signal.addEventListener("abort", onAbort, { once: true });
    try {
      return await resolver.resolveSrv(name);
    } finally {
      signal.removeEventListener("abort", onAbort);
    }
  },
};

/** Suffixes with at least two labels, most specific first, at most three. */
function tsdnsDomains(host: string): string[] {
  const labels = host.split(".");
  const domains: string[] = [];
  for (let i = 0; i < labels.length - 1 && domains.length < 3; i++) domains.push(labels.slice(i).join("."));
  return domains;
}

type Step = <T>(run: (stepSignal: AbortSignal) => Promise<T | undefined>) => Promise<T | undefined>;

// Every step ends on its own timeout or with the caller's abort, whichever comes first.
function stepRunner(options: ResolveAddressOptions): Step {
  const { signal, stepTimeoutMs = 2_000, timers = systemTimers } = options;
  return async <T>(run: (stepSignal: AbortSignal) => Promise<T | undefined>): Promise<T | undefined> => {
    const timeout = new AbortController();
    const timer = timers.setTimer(() => timeout.abort(), stepTimeoutMs);
    const stepSignal = AbortSignal.any([timeout.signal, ...(signal ? [signal] : [])]);
    try {
      const result = await Promise.race([
        run(stepSignal).catch(() => undefined),
        new Promise<undefined>((resolve) => stepSignal.addEventListener("abort", () => resolve(undefined), { once: true })),
      ]);
      if (signal?.aborted) throw abortReason(signal);
      return result;
    } finally {
      timers.clearTimer(timer);
    }
  };
}

function bySrvPreference(a: SrvRecord, b: SrvRecord): number {
  return a.priority - b.priority || b.weight - a.weight;
}

function withoutTrailingDot(name: string): string {
  return name.replace(/\.$/, "");
}

function normalizeHost(host: string): string {
  const name = withoutTrailingDot(host.trim().replace(/^\[(.*)\]$/, "$1")).toLowerCase();
  if (!name) throw new TypeError("TeamSpeak host is empty");
  return name;
}

function checkedPort(port: number): number {
  if (!Number.isInteger(port) || port < 1 || port > 0xffff) throw new RangeError(`Invalid TeamSpeak port: ${port}`);
  return port;
}

/** The answers of one step, most specific first. The first one found wins. */
function firstAnswer(answers: (HostAndPort | undefined)[], source: AddressSource): ResolvedAddress[] | undefined {
  const found = answers.find((answer) => answer !== undefined);
  return found ? [{ ...found, source }] : undefined;
}

/** The lookup steps for one name. Each answers with addresses, or undefined to move on. */
class AddressLookup {
  readonly #name: string;
  readonly #port: number;
  readonly #domains: string[];
  readonly #step: Step;
  readonly #srvLookup: SrvLookup;
  readonly #tsdnsQuery: TsdnsQuery;
  readonly #tsdnsPort: number;

  constructor(name: string, port: number, options: ResolveAddressOptions) {
    this.#name = name;
    this.#port = port;
    this.#domains = tsdnsDomains(name);
    this.#step = stepRunner(options);
    this.#srvLookup = options.srvLookup ?? systemSrvLookup;
    this.#tsdnsQuery = options.tsdnsQuery ?? queryTsdns;
    this.#tsdnsPort = options.tsdnsPort ?? TSDNS_PORT;
  }

  async srv(): Promise<ResolvedAddress[] | undefined> {
    const records = (await this.#srv(`_ts3._udp.${this.#name}`))?.filter((record) => record.port > 0 && record.name);
    if (!records?.length) return undefined;
    records.sort(bySrvPreference);
    return records.map((record) => ({ host: withoutTrailingDot(record.name), port: record.port, source: "srv" }));
  }

  // Domains are asked side by side, the most specific answer wins.
  async tsdnsViaSrv(): Promise<ResolvedAddress[] | undefined> {
    return firstAnswer(await Promise.all(this.#domains.map((domain) => this.#askSrvTsdns(domain))), "tsdnsSrv");
  }

  async tsdnsDirect(): Promise<ResolvedAddress[] | undefined> {
    const answers = this.#domains.map((domain) => this.#step((signal) => this.#ask({ host: domain, port: this.#tsdnsPort }, signal)));
    return firstAnswer(await Promise.all(answers), "tsdns");
  }

  async #askSrvTsdns(domain: string): Promise<HostAndPort | undefined> {
    const servers = (await this.#srv(`_tsdns._tcp.${domain}`)) ?? [];
    for (const server of servers.sort(bySrvPreference)) {
      const found = await this.#step((signal) => this.#ask({ host: withoutTrailingDot(server.name), port: server.port }, signal));
      if (found) return found;
    }
    return undefined;
  }

  #srv(record: string): Promise<SrvRecord[] | undefined> {
    return this.#step((signal) => this.#srvLookup.resolveSrv(record, signal));
  }

  #ask(server: HostAndPort, signal: AbortSignal): Promise<HostAndPort | undefined> {
    return this.#tsdnsQuery(server, this.#name, signal).then((answer) => parseTsdnsAnswer(answer, this.#port));
  }
}

/**
 * The lookup chain: SRV `_ts3._udp`, then TSDNS found through SRV `_tsdns._tcp`, then
 * TSDNS on port 41144 of the name and its parent domains, then the name itself. A failed or slow
 * step counts as no answer. Only an abort rejects. Names without a dot and `localhost` are taken
 * as they are, and there is no nickname service lookup.
 */
export async function resolveAddress(host: string, options: ResolveAddressOptions = {}): Promise<ResolvedAddress[]> {
  const name = normalizeHost(host);
  const port = checkedPort(options.port ?? DEFAULT_SERVER_PORT);
  if (options.signal?.aborted) throw abortReason(options.signal);
  if (isIP(name)) return [{ host: name, port, source: "direct" }];
  const plain: ResolvedAddress[] = [{ host: name, port, source: "plain" }];
  if (!name.includes(".") || name === "localhost") return plain;

  const lookup = new AddressLookup(name, port, options);
  const fromSrv = await lookup.srv();
  if (fromSrv) return fromSrv;
  if (options.tsdns === false) return plain;
  return (await lookup.tsdnsViaSrv()) ?? (await lookup.tsdnsDirect()) ?? plain;
}
