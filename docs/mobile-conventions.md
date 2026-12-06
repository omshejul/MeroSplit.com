# Mobile conventions

These rules keep `apps/mobile` consistent and easy to change. Follow them for every new screen, component and fix.

## Files

- Aim for at most 250 lines per `.ts`/`.tsx` file, and under 150 for components. 300 lines is the hard cap, enforced by a test. The test has a short allowlist for pure data or generated tables only, and each entry gives a one-line reason.
- Keep lines at 160 characters or fewer. Don't cram code to meet the line count.
- One component per file, plus its small private helpers.
- Screens compose components and hooks. API, storage, sync and draft logic live in hooks or modules, not in screen files.
- When a file nears the limit, split it before you add more to it.

## Shared components

- Build UI from the shared components: `TextField`, `AmountField`, `Button`, `IconButton`, `Chip`, `Card`, `ListRow`, `PickerRow`, `SectionHeading`, `ScreenHeader`, `KeyboardDialog`/`FieldDialog` and `BottomSheet`.
- Screens must not import `TextInput` or `Pressable` directly. If no component fits, extend a shared component or add a new one, and don't style a one-off copy.
- Look for an existing component before you create a new one. Consolidate duplicates rather than adding parallel versions.

## Look and tokens

- The reference is the quick-split Add bill page: filled, borderless, rounded controls in a friendly style.
- Use the `radii` tokens in `ui.tsx` and never write raw radius numbers:
  - single-line fields, buttons and chips: pill;
  - multiline fields: 20;
  - cards: 20;
  - dialogs and sheet tops: 24;
  - icon badges: 12.
- Fields use the `palette.soft` fill with no visible border. Focus and error show as a 2pt ring that is always present, so the size never changes.
- Button kinds are `primary`, `tonal`, `text` and `destructive`. Sizes are 52, 44 and 32. Every button is a pill.
- Colours come from `palette` only.

## Interaction

- A user action must never move content the user is looking at. The only exception is an explicit expand or collapse of that same region, and it animates with `animateLayout` and respects Reduce Motion.
- Transient UI, such as toasts and floating actions, overlays the content. Reserve space only for a line that will actually appear, such as one error line. Never reserve blank space.
- Dialogs size to their content and use the shared dialog. They must stay visible even if an animation is dropped.

## Changes and release

- Every bill entry point (group, person, quick split, edit) uses the same form layout.
- Put new user-facing copy through the shared components, so labels stay consistent. Call it "bill", never "expense".
- Before merging: run `npx tsc --noEmit` and the mobile tests with 2 workers, check that the fingerprint is unchanged, and capture simulator screenshots from the final commit for any visual change.
- For OTA and store rules, see [deployment.md](deployment.md) and the root `AGENTS.md`.
