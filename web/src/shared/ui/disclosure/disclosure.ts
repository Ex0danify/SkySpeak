export type DisclosureVariant = "boxed" | "plain";

// `plain` is a text link that opens inline, for content that belongs to the form around it. On compact screens the trigger
// grows its hit area with padding and cancels it with a negative margin, so the layout stays the same. The body carries the
// spacing and the border, because closed content that stays mounted keeps the margin and border of its own element.
export const disclosureStyles = {
  boxed: {
    root: "rounded-md border border-line",
    trigger: "w-full gap-1.5 rounded-md px-2.5 py-1.5 font-semibold",
    body: "border-t border-line px-2.5 py-2",
    iconSize: 14,
  },
  plain: {
    root: "text-caption text-fg-muted",
    trigger: "w-fit gap-1 text-accent max-compact:-my-3.75 max-compact:py-3.75",
    body: "mt-2.5 max-compact:mt-6.25",
    iconSize: 12,
  },
} as const satisfies Record<DisclosureVariant, { root: string; trigger: string; body: string; iconSize: number }>;
