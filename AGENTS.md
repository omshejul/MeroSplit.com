# MeroSplit

- For release, OTA, signing or Sentry delivery changes, read [docs/deployment.md](docs/deployment.md).
- When a change alters a documented release process, credential location or verification step, update that document in the same change.

- Before adding or changing mobile UI or code, read [docs/mobile-conventions.md](docs/mobile-conventions.md).
  - Build screens from the shared components.
  - Keep files under 250 lines; the hard cap is 300.
  - Use the rounded `radii` tokens.
  - Never let an action shift content the user is looking at.
- Update that document whenever a convention changes.

- Public App Store What's New and Google Play release notes must say exactly `Fix minor bugs`.

- Preserve OTA compatibility by default. Get the user's explicit approval before changing app versions, iOS build numbers, Android versionCode, runtime policy, OTA project/channel, or native fingerprint inputs such as Expo/React Native versions, native dependencies, plugins, configuration, capabilities or bundled native assets. A routine feature, fix or OTA request does not authorize these changes.
- Before publishing an OTA, compare its exact runtime, project and channel against the actual packaged metadata of the public and latest submitted store builds. Report which builds can receive it; version numbers and a successful upload alone do not prove compatibility.
- If work would break existing OTA compatibility, explain the affected builds and obtain approval first. Never override or falsify a runtime/fingerprint to force delivery, or silently create a replacement native release.

- Simulator occupancy 2026-11-02: codex-macmini thread 01a19ce8-874e-7c70-8d69-fe3f10f5462e finished Android AVD Codex_Stagger_QA expanded category picker checks. Emulator stopped, display settings restored and ownership released.

- Simulator occupancy 2026-11-03: codex-macmini thread 01a19ce8-874e-7c70-8d69-fe3f10f5462e finished Android AVD Codex_Stagger_QA grouped category picker checks. Emulator stopped, display settings restored and ownership released.

- Simulator occupancy 2026-11-03: codex-macmini thread 01a19ce8-874e-7c70-8d69-fe3f10f5462e finished Android history, insertion, tab positions and Activity return checks. Emulator stopped, settings restored and ownership released.

- Simulator occupancy 2026-11-03: codex-macmini thread 01a19ce8-874e-7c70-8d69-fe3f10f5462e finished attachment gallery, shared BottomSheet, PDF selection, upload recovery and large text checks. Emulator stopped, settings restored and ownership released.
