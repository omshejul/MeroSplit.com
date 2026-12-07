# Mobile conventions

These rules keep `apps/mobile` consistent and easy to change. Follow them for every new screen, component and fix.

## Files

- Aim for at most 250 lines per `.ts`/`.tsx` file, and under 150 for components. 300 lines is the hard cap, enforced by a test. The test has a short allowlist
  for pure data or generated tables only, and each entry gives a one-line reason. Until the legacy files are split, their main-branch counts are enforced as
  individual ceilings.
- Keep lines at 160 characters or fewer. Don't cram code to meet the line count.
- One component per file, plus its small private helpers.
- Screens compose components and hooks. API, storage, sync and draft logic live in hooks or modules, not in screen files.
- When a file nears the limit, split it before you add more to it.

## Shared components

- Build UI from the shared components: `TextField`, `AmountField`, `Button`, `IconButton`, `Chip`, `Card`, `ListRow`, `PickerRow`, `SectionHeading`,
  `ScreenHeader`, `KeyboardDialog`/`FieldDialog` and `BottomSheet`.
- Screens must not import `TextInput` or `Pressable` directly. If no component fits, extend a shared component or add a new one, and don't style a one-off copy.
- Look for an existing component before you create a new one. Consolidate duplicates rather than adding parallel versions.

## Look and tokens

- The reference is the quick-split Add bill page: filled, borderless, rounded controls in a friendly style.
- Use the `radii` tokens in `ui.tsx` and never write raw radius numbers:
  - single-line fields, buttons and chips: pill;
  - multiline fields: 20;
  - cards: 20;
  - dialogs and sheet tops: 24;
  - icon badges: 12;
  - selection checkboxes: 6. The radio selection dot is 11pt.
- Fields use the `palette.soft` fill with no visible border. Focus and error show as a 2pt ring that is always present, so the size never changes.
- Button kinds are `primary`, `tonal`, `text` and `destructive`. Sizes are 52, 44 and 32. Every button is a pill. Chat uses a 52pt primary circular send button
  beside its 52pt filled field.
- The 52pt outlined Google sign-in pill is a brand exception.
- Use pills for actions. A dialog dismiss button (Cancel or Done) stays text in the right-aligned action row.
  Standalone page actions are full-width 44pt tonal pills inside the 16pt gutter, 12pt apart, under the primary action.
  Inline actions next to a value are 32pt tonal pills. Disconnect uses the destructive kind and opens ConfirmDialog.
  Disclosure links (show or hide extra detail) are low-key muted text with a chevron, with no pill.
- When a rounded element sits within 16pt of a container corner, the inset is equal on every side that touches, and the radii are concentric
  (outer = inner + inset). Elements farther than 16pt from the container's corners are exempt.
- In a 20pt card, shared rows use the 12pt `cardLayout.rowInset` on both sides for leading and trailing controls. Use the concentric 8pt
  `cardTileRadius` for 40pt leading tiles and avatars. Text-only content starts at the 16pt `cardLayout.textInset`.
- Use flat 64pt rows for Groups, People, Activity, Group balances, Members, Previous members, and the chat inbox.
  The 40pt leading element with radius 8 starts on the 16pt gutter. Text starts 12pt later and trailing controls end on the right 16pt gutter.
  Use a 1px outline divider from the text start to the right gutter, omitting it after the last row. The full pressed row uses `softPressed`.
- Keep 20pt cards for settings and switch groups, field pickers, and lists in sheets and dialogs. Use `surfaceRaised` for those lists.
  Previous members uses the flat list treatment. Settle balance actions and ErrorState keep their specified geometry.
  Standalone balance action cards are 8pt apart.
- The bill/payment timeline is a condensed flat list (date column, small icon, secondary-size subtitle).
  Show first names in the group ledger when unique in that group.
- Leave 12pt between a row’s leading element and its text using `cardLayout.rowGap`.
- In sheets, place grouped list cards on the 16pt content gutter and fill them with `palette.surfaceRaised`.
- Keep bill totals right-aligned on the title line. Let the title and subtitle truncate before their amounts.
- Section headings and section labels have 24pt above and 8pt below, from `sectionSpacing`.
- Use a 16pt page gutter. Use the shared muted `FieldLabel` for fields in screens and dialogs, including its spacing.
- Screen titles and their context chips align to the left.
- iOS 26 and later uses the system Liquid Glass tab bar through `react-native-screens` `Tabs`. Keep this bar native.
- New bill is icon-only on every platform. Keep its accessibility label and test ID. The native bar uses the separate accent-filled system button.
- On older iOS, Android, and web, New bill is a separate accent-filled circle with a 28pt on-accent icon.
  Its diameter matches the custom tab bar height. Leave the page gutter between the two controls.
  On Activity, keep its empty slot while the circle fades out over 150ms. Reduce Motion switches visibility immediately.
- Render formatted notes with shared app typography, themed fills and dividers, and rounded cards for block content.
- Colours come from `palette` only.

## Interaction

- A user action must never move content the user is looking at. The only exception is an explicit expand or collapse of that same region, and it animates with
  `animateLayout` and respects Reduce Motion.
- Transient UI, such as toasts and floating actions, overlays the content. Reserve space only for a line that will actually appear, such as one error line.
  Never reserve blank space.
- Dialogs size to their content and use the shared dialog. They must stay visible even if an animation is dropped.

## Changes and release

- Every bill entry point (group, person, quick split, edit) uses the same form layout. Focus Amount on new bills only.
- The iOS Date wheel uses the system font.
- Put new user-facing copy through the shared components, so labels stay consistent. Call it "bill", never "expense".
- Before merging: run `npx tsc --noEmit` and the mobile tests with 2 workers, check that the fingerprint is unchanged, and capture simulator screenshots from
  the final commit for any visual change.
- For OTA and store rules, see [deployment.md](deployment.md) and the root `AGENTS.md`.

## Labels and feedback

- Use **Cancel** and a specific primary action in editing dialogs. Use **Done** for information and choice dialogs.
  Show the title X only when the dialog is dismissable and has no action row. Dismiss actions have no check icon.
- Dialog actions share one right-aligned row, with the dismiss text action first, followed by tonal and primary pills.
  Keep the title, body and action row on the same 16pt inset. Text dismiss buttons keep 12pt horizontal padding. Use the same action row in sheets.
  Leave 12pt from the last content to the actions, using `dialogLayout.actionGap`. List rows have dividers only between rows.
  Use the 20pt `dialogLayout.titleIcon` for dialog and sheet titles. While more vertically scrollable content remains below the viewport,
  show a one-pixel `palette.outline` divider above the actions. Hide it at the bottom and when all content fits.
  If actions cannot fit horizontally at 360pt, stack them at full width with a 12pt gap and the primary action on top. Labels never truncate.
- On web, keyboard focus uses one shared 2pt accent outline. Picker fields, the bill sort control and the attachment tile use an inset outline.
- End busy labels with `…` and keep the button width stable.
- Use the wrapping `ErrorText` under a field or just above form actions. Animate visible changes with `animateLayout` for 150ms and leave no empty space. Page
  errors use the 32pt `ErrorState` card. Inset the error text 16pt from the top and sides. When a retry is available, leave 12pt to a full-width
  44pt tonal **Try again** pill with a 10pt inset on the sides and bottom.
- Use **bill** in UI and code. Keep persisted and API names where compatibility requires them. Use **invite** as a noun and a verb, **assistant** for the
  feature, and **Chat** for bill conversations.
- Use **Add person**, **New group**, **New bill** for the tab and picker, and **Add bill** for the form.
- Destructive actions use a destructive pill and the shared confirm dialog.
- Reuse one `PersonRow`, selection indicator, `SearchField`, `EmptyState`, `DateHeader`, `SwitchRow`, and `StatusChip`. Use the shared section heading size.
  Show statuses in chips.
- Row titles and subtitles use a single line and tail truncation. Person rows use 40pt avatars and a 64pt minimum height. Use a trailing checkbox for multiple choices and a radio for a single choice.
- Split-method and selected-person chips use `ChipRow` with single-line labels. Keep the page gutter at both ends of the row.
- Split bill rows keep a 44pt by 112pt value field between the one-line name and checkbox. Keep the field visible and empty when unchecked.
  If the measured row leaves less than 88pt for the name at its text scale, move the field below the name with an 8pt gap. Indent dividers to the name.
- Use the 64pt `AmountField` and the circular 64pt `AttachmentTile`. Pressed controls use 0.65 opacity. Use `softPressed` for pressed list rows and
  `accentTint` for tinted cards.
- Use `palette.onAccent` and the 40% black `palette.scrim`. Colour literals live in the theme, with named, documented exceptions for Google brand colours and QR
  white.
- Dialogs fit their content within the available space. Long lists may use the shared `LONG_LIST_MAX` limit.
- Sheets fit their content up to the available height. Longer lists scroll above the footer, where the **Done** button sits.
- The split count and bulk action share a row. Single-choice sheets omit the count. Keep **Done** enabled for required selections.
  Reserve the validation line while the selection is empty, and fade the error in and out. Reduce Motion shows or hides the error immediately.

## Groups actions

- Put the actions after the groups list and **New group**. Leave 24pt after **New group** if at least one action applies.
- Group applicable actions in one 20pt `Card` with a 16pt gutter. Use 64pt `SettingsRow`s with icon tiles, primary-weight left labels, chevrons, and row
  dividers.
- Use the archive icon for **Archived groups** and the hidden icon for **Removed from my list**. Keep **Review saved work** in the same card when it applies.
- Add actions below visible content without changing the list or scroll offset. Fade them in over 150ms and show them immediately with Reduce Motion.
- Keep bottom clearance equal to the tab bar height plus its bottom inset plus 16pt.

## Review loop

Use `pnpm --filter mobile qa:web` from `apps/mobile/qa` as the primary review proof.
Attach the output folder and read `measurements.json` before opening screenshots.
Pass screen IDs from `screens.json` for a focused run.

Run `pnpm --filter mobile qa:ios` from `apps/mobile/qa` for native proof.
The command reuses a compatible simulator binary with an isolated QA bundle ID
and selects scenes through the QA sandbox. Set `QA_IOS_BASE_APP` if the local
dialog-review artifact is unavailable. Use `measurements.json` for both platforms,
and check `run.json` for missing captures. Web covers the QR dialog and iOS covers
the native UPI chooser.

Run `pnpm exec node ../scripts/raw-style-ratchet.ts --update` from
`apps/mobile/qa` after removing raw style values to lower the per-file limits.
