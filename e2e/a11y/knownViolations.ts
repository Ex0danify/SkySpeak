// The axe violations the product has today, each tied to its source. The scan fails on an unlisted violation and on a listed
// one that no longer happens, so fixing one means deleting its rows in the same commit. Light and dark behave the same, so a
// row covers both.

export interface KnownViolation {
  /** The axe rule id. */
  rule: string;
  source: string;
  reason: string;
  /** The states (see `axe.spec.ts`) where the rule fires, per project. */
  at: { desktop?: string[]; mobile?: string[] };
}

export const knownViolations: KnownViolation[] = [
  {
    rule: "region",
    source: "reka-ui menu portal",
    reason:
      "The popup of the member, channel and About menus is a reka-ui portal that renders outside the app-shell's landmarks; kept as library markup. The join page's header and footer are fixed.",
    at: { desktop: ["room-member-menu", "room-member-menu-groups", "room-channel-menu", "join-about-menu"] },
  },
];

/** The rows that apply to one state on one project, by rule. */
export function knownFor(state: string, project: string): Map<string, KnownViolation> {
  const rows = new Map<string, KnownViolation>();
  for (const row of knownViolations) {
    if (row.at[project as "desktop" | "mobile"]?.includes(state)) rows.set(row.rule, row);
  }
  return rows;
}
