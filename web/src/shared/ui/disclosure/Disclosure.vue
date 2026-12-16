<script setup lang="ts">
import { CollapsibleContent, CollapsibleRoot, CollapsibleTrigger } from "reka-ui";
import { computed } from "vue";
import { cn } from "@/shared/lib/cn";
import { disclosureStyles, type DisclosureVariant } from "@/shared/ui/disclosure/disclosure";
import { Icon } from "@/shared/ui/icon";

// A titled block that opens and closes. The title is the button, the default slot is the content. `class` styles the wrapper.
// `plain` drops the box for a text link. `keepMounted` keeps the content in the DOM, hidden, while it is closed, for content
// that has to stay alive, such as a form field that loads data.
const props = withDefaults(defineProps<{ title: string; variant?: DisclosureVariant; keepMounted?: boolean; class?: string }>(), {
  variant: "boxed",
  keepMounted: false,
});
const open = defineModel<boolean>("open", { default: false });
const styles = computed(() => disclosureStyles[props.variant]);
</script>

<template>
  <CollapsibleRoot v-model:open="open" :unmount-on-hide="!keepMounted" :class="cn(styles.root, props.class)">
    <CollapsibleTrigger
      :class="
        cn(
          'group flex cursor-pointer items-center text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent',
          styles.trigger,
        )
      "
    >
      <Icon
        name="chevron-right"
        :size="styles.iconSize"
        class="shrink-0 transition-transform group-data-[state=open]:rotate-90 motion-reduce:transition-none"
      />
      <span class="min-w-0">{{ title }}</span>
    </CollapsibleTrigger>
    <CollapsibleContent
      ><div :class="styles.body"><slot /></div
    ></CollapsibleContent>
  </CollapsibleRoot>
</template>
