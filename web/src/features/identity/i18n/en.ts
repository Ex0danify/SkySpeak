export const en = {
  identityLabel: "Device identity",
  identityEphemeral: "Temporary identity",
  identityManage: "Manage…",
  identityUnnamed: "Unnamed identity",
  identityDefault: "default",
  identityMakeDefault: "Set as default identity",
  identityMakeDefaultShort: "Set as default",
  identityIsDefault: "Default identity",
  identityConcurrentWarning: "This identity is already used by another active connection. Pick a different one.",

  identityMintQueued: "Waiting for the identity service…",
  identityMintAhead: "{{count}} ahead of you",
  identityMintProgress: "Creating identity…",

  identityManagerTitle: "Device identities",
  identityManagerDescription: "Identities are stored only on this device.",
  identityEmpty: "No saved identities yet.",
  identityAdd: "Add identity",
  identityCreatedOn: "Created {{date}}",
  identityLevelValue: "Level {{level}}",

  identityNewHeading: "Create a new identity",
  identityNameLabel: "Name",
  identityNamePlaceholder: "e.g. Gaming or Work",
  identityCreate: "Create",
  identityCreating: "Creating…",
  identityCancel: "Cancel",

  identityRename: "Rename",
  identityRenameTitle: "Rename identity",
  identityDelete: "Delete",
  identityDeleteConfirm: "Delete this identity? This cannot be undone!",
  identityExport: "Export",
  identityImport: "Import",
  identitySave: "Save",

  identityExportWarning: "This file is a private key. Keep it secret!",
  identityImportInvalid: "That file is not a valid identity.",

  identityCreatedToast: "Identity created",
  identityRenamedToast: "Identity renamed",
  identityDeletedToast: "Identity deleted",
  identityExportedToast: "Identity exported",
  identityImportedToast: "Identity imported",

  identityErrorBusy: "The identity service is busy. Try again in a moment.",
  identityErrorLevelTooHigh: "The requested security level is above the gateway limit.",
  identityErrorNotReady: "The gateway is not ready yet. Try again shortly.",
  identityErrorFailed: "The identity could not be created. Try again.",
  identityErrorSave: "The identity could not be saved on this device.",

  identityLevelTitle: "Higher security level needed",
  identityLevelLeadUpgrade:
    "This server only accepts identities with security level {{level}} or higher. Your identity can be raised to it and keeps its unique ID.",
  identityLevelLeadCreate:
    "This server only accepts identities with security level {{level}} or higher. A new identity at that level will be created and saved on this device.",
  identityLevelSlowHint:
    "Your device computes the new level. Higher levels take longer, from a few seconds up to several minutes. Keep this page open.",
  identityLevelUpgrade: "Raise to level {{level}} and join",
  identityLevelCreate: "Create identity and join",
  identityLevelProgress: "Raising security level…",
  identityLevelEstimate: "Raising security level… this usually takes about {{duration}} on this device.",
} satisfies Record<string, string>;
