import type { SpacerAlign } from "@/shared/lib/parseSpacer";
import type { ChannelDetails, ChannelSettings, ChannelType } from "@/features/session";
import type { ChannelRights } from "@/features/room/channelEdit/channelRights";
import { freeSpacerName, splitSpacerName } from "@/features/room/channelEdit/spacerName";

/** `rename` is the editor cut down to the name. */
export type ChannelDialogMode = "create" | "edit" | "rename";

export interface ChannelForm {
  kind: "channel" | "spacer";
  name: string;
  align: SpacerAlign;
  spacerText: string;
  type: ChannelType;
  makeDefault: boolean;
  codec: number;
  codecQuality: number;
  passwordOn: boolean;
  /** Empty on a channel that has one keeps it. */
  password: string;
  limited: boolean;
  // A number input hands over the text while it is no number.
  maxClients: number | string;
  neededTalkPower: number | string;
  neededJoinPower: number | string;
  /** A new channel goes ahead of its siblings instead of behind them. */
  atTop: boolean;
}

/** What the form is about. */
export interface FormSubject {
  mode: ChannelDialogMode;
  /** The name of the channel being edited, empty for a new one. */
  name: string;
  /** What the server holds for it. Null for a new channel and for a rename, which needs none of it. */
  details: ChannelDetails | null;
  /** The names next to it, its own left out. The server refuses a name twice below one parent. */
  siblingNames: ReadonlySet<string>;
  /** Whether it sits at the top level, the only place for a spacer. */
  topLevel: boolean;
}

export type FormField = "name" | "password" | "maxClients" | "neededTalkPower" | "neededJoinPower";
export type FormErrors = Partial<
  Record<
    FormField,
    "channelNameRequired" | "channelNameTaken" | "spacerPatternRequired" | "channelPasswordRequired" | "channelNumberInvalid"
  >
>;

const DEFAULT_QUALITY = 5;
const DEFAULT_LIMIT = 10;
const MAX_I32 = 2 ** 31 - 1;

const isCount = (value: number | string): value is number =>
  typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= MAX_I32;

const TYPE_ORDER: readonly ChannelType[] = ["permanent", "semiPermanent", "temporary"];

/**
 * The lifetimes to choose from. An existing channel keeps its own as a choice and is never offered to turn temporary,
 * which would delete it on the spot while it is empty.
 */
export function typeChoices(subject: FormSubject, rights: ChannelRights): ChannelType[] {
  if (subject.mode === "create") return TYPE_ORDER.filter((type) => rights.createTypes.includes(type));
  const current = subject.details?.type;
  return TYPE_ORDER.filter((type) => type === current || (type !== "temporary" && rights.modify.types.includes(type)));
}

/**
 * What the short form's Permanent switch stands for while it is off, undefined where there is nothing to switch between.
 * Temporary first, like the switch of the TeamSpeak client.
 */
export function briefType(choices: readonly ChannelType[]): ChannelType | undefined {
  if (!choices.includes("permanent")) return undefined;
  return choices.includes("temporary") ? "temporary" : choices.find((type) => type !== "permanent");
}

/** Which controls the form shows: what the session may set, and for a spacer nothing about audio. */
export function visibleControls(subject: FormSubject, rights: ChannelRights, kind: ChannelForm["kind"]) {
  const creating = subject.mode === "create";
  const full = subject.mode !== "rename";
  const may = (create: boolean, modify: boolean) => full && (creating ? create : modify);
  const name = creating || rights.modify.name;
  const audio = kind === "channel";
  return {
    name,
    kind: name && subject.topLevel,
    type: full && typeChoices(subject, rights).length > 1,
    makeDefault: audio && may(rights.createWith.makeDefault, rights.modify.makeDefault),
    codec: audio && rights.codecs.length > 1 && may(true, rights.modify.codec),
    quality: audio && rights.maxQuality > 0 && may(true, rights.modify.quality),
    password: may(rights.createWith.password, rights.modify.password),
    limit: may(rights.createWith.maxClients, rights.modify.maxClients),
    talkPower: may(rights.createWith.talkPower, rights.modify.talkPower),
    // A permission of the channel, so there is none to set before the channel exists.
    joinPower: subject.mode === "edit" && typeof subject.details?.neededJoinPower === "number",
    // An existing channel has the move dialog for that.
    place: creating && rights.createWith.order,
  };
}

export function initialForm(subject: FormSubject, rights: ChannelRights): ChannelForm {
  const spacer = splitSpacerName(subject.name);
  const { details } = subject;
  return {
    kind: spacer ? "spacer" : "channel",
    name: spacer ? "" : subject.name,
    align: spacer?.align ?? "center",
    spacerText: spacer?.text ?? "",
    type: details?.type ?? rights.createTypes[0] ?? "temporary",
    makeDefault: details?.isDefault ?? false,
    codec: details?.codec ?? rights.codecs[0] ?? 4,
    codecQuality: details?.codecQuality ?? Math.min(DEFAULT_QUALITY, rights.maxQuality || DEFAULT_QUALITY),
    passwordOn: details?.hasPassword ?? false,
    password: "",
    limited: details ? details.maxClients !== null : false,
    maxClients: details?.maxClients ?? DEFAULT_LIMIT,
    neededTalkPower: details?.neededTalkPower ?? 0,
    neededJoinPower: details?.neededJoinPower ?? 0,
    atTop: false,
  };
}

/** The name the form stands for. A spacer keeps its number while that is free and gets the lowest free one otherwise. */
export function channelName(form: ChannelForm, subject: FormSubject): string {
  if (form.kind === "channel") return form.name.trim();
  const text = form.align === "repeat" ? form.spacerText : form.spacerText.trim();
  return freeSpacerName({ align: form.align, number: splitSpacerName(subject.name)?.number ?? "", text }, subject.siblingNames);
}

function nameError(form: ChannelForm, subject: FormSubject): FormErrors["name"] {
  if (form.kind === "spacer") return form.align === "repeat" && !form.spacerText ? "spacerPatternRequired" : undefined;
  const name = form.name.trim();
  if (!name) return "channelNameRequired";
  return subject.siblingNames.has(name) ? "channelNameTaken" : undefined;
}

export function formErrors(form: ChannelForm, subject: FormSubject): FormErrors {
  const errors: FormErrors = {};
  const name = nameError(form, subject);
  if (name) errors.name = name;
  if (subject.mode === "rename") return errors;
  if (form.passwordOn && !form.password && !subject.details?.hasPassword) errors.password = "channelPasswordRequired";
  if (form.limited && !isCount(form.maxClients)) errors.maxClients = "channelNumberInvalid";
  if (!isCount(form.neededTalkPower)) errors.neededTalkPower = "channelNumberInvalid";
  if (!isCount(form.neededJoinPower)) errors.neededJoinPower = "channelNumberInvalid";
  return errors;
}

function passwordChange(form: ChannelForm, initial: ChannelForm): Pick<ChannelSettings, "password"> {
  if (!form.passwordOn) return initial.passwordOn ? { password: "" } : {};
  return form.password ? { password: form.password } : {};
}

/**
 * What to send for a form without errors: everything a new channel differs in from the server's defaults, and for an
 * existing one only what was changed, so a setting the session may not touch is never part of the request.
 */
export function formSettings(form: ChannelForm, initial: ChannelForm, subject: FormSubject): ChannelSettings {
  const creating = subject.mode === "create";
  const name = channelName(form, subject);
  const renamed: ChannelSettings = creating || name !== subject.name ? { name } : {};
  if (subject.mode === "rename") return renamed;
  const limit = form.limited ? Number(form.maxClients) : null;
  const limitBefore = initial.limited ? Number(initial.maxClients) : null;
  return {
    ...renamed,
    ...(creating || form.type !== initial.type ? { channelType: form.type } : {}),
    ...(form.makeDefault && !initial.makeDefault ? { makeDefault: true } : {}),
    ...(form.codec !== initial.codec ? { codec: form.codec } : {}),
    ...(form.codecQuality !== initial.codecQuality ? { codecQuality: form.codecQuality } : {}),
    ...passwordChange(form, initial),
    ...(limit !== limitBefore ? { maxClients: limit } : {}),
    ...(form.neededTalkPower !== initial.neededTalkPower ? { neededTalkPower: Number(form.neededTalkPower) } : {}),
    ...(form.neededJoinPower !== initial.neededJoinPower ? { neededJoinPower: Number(form.neededJoinPower) } : {}),
  };
}
