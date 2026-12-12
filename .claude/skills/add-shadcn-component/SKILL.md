---
name: add-shadcn-component
description: Use when adding, updating, or composing shadcn/ui components in DidIApply (dashboard or extension popup). Covers the base-nova CLI, the never-hand-edit rule for components/ui, Base UI render-prop composition, and dark/light theming.
---

# Add / use shadcn/ui components (DidIApply)

Every UI element in DidIApply — dashboard **and** extension popup — is shadcn/ui. Never build a
custom unstyled component when a shadcn equivalent exists.

## This repo's setup

- **Style:** `base-nova` (Base UI under the hood — `@base-ui/react`), lucide icons. See `components.json`.
- **Location:** primitives live in `src/components/ui/**` and are **pristine — never hand-edit them**.
  Compose them in `src/features/**` or `src/components/shared/**`.
- **Theming:** `next-themes` (`attribute="class"`), tokens in `src/app/globals.css`. Both light and
  dark must be legible.

## Add a component

```bash
npx shadcn@latest add <name> [<name> ...] -y
# e.g. npx shadcn@latest add table checkbox
```

Already installed: button, card, dialog, badge, dropdown-menu, tabs, sonner, switch, input, label,
select, tooltip, separator, skeleton, calendar, popover.

> **CLI quirk (shadcn 4.24.1):** `add` wrote `import { cn } from "cn"` into the new files and added a
> bogus `cn` dependency, despite `components.json` saying `@/lib/utils`. Check the new files' imports
> and `package.json` after every `add`. It also prompts to overwrite `button.tsx`; answer **no**
> (`yes n | npx shadcn@latest add …`) so the existing primitive stays pristine.

## Composition notes (Base UI, not Radix)

- Use the **`render` prop** to merge a trigger with a custom element (Base UI's equivalent of Radix
  `asChild`). Example (see `src/components/shared/mode-toggle.tsx`):
  ```tsx
  <DropdownMenuTrigger render={<Button variant="outline" size="icon">…</Button>} />
  ```
- Toasts use **sonner** (`Toaster` in `layout.tsx`, call `toast()` from `sonner`), not a legacy toast.
- Wrap the app in `TooltipProvider` (already done in the root layout).

## After adding

- If a component carries real logic, extract that logic into a tested `features/**` module (the UI
  layer is excluded from the coverage gate — keep logic out of it).
- Run `npx eslint .` and `npm run build`. Verify the component in both themes.
