# PR 283 real-app proof

PR head `5aebcf260c542869476e13c3d3aa207c61841a88`. The rebased visual baseline is `3b4d997474900ce47360654be7cb77a5c6ef2fc8`.

| Folder | Evidence |
| --- | --- |
| ios | Real MeroSplit screens from the final head on an iPhone 17 simulator, iOS 27. Light and dark captures are at 1206×2622 native pixels. |
| ios-f21 | Amounts, Percent, Shares, Adjust, the five-person long-name case, and the wrapped row at the largest Dynamic Type category. |
| before-native and ios-crops | The two native balance screens before and after this round, with raw 3× crops. Also includes close-ups of other captured controls. |
| android and android-f21 | The real app on a Pixel 7 emulator, Android 16, from the final head. The main tabs and the five-person Amounts sheet are in both appearances. |
| web-f21 | The five-person Amounts sheet at 360px and 390px, then Percent, Shares, Adjust and an unchecked field. |
| web-payment | The QR dialog, optional UPI onboarding, profile UPI setup and returned-payment confirmation at 390px. The fixture used a delayed displayed attempt for the QR. No actual UPI payment was made. |
| after-web, before-web, web-crops | Earlier real web screen sweep at `efa5fca`, plus `3b4d997` before screenshots and web before/after crops. |
| final-f917a08 | Earlier singular count verification and Splitwise review at `f917a08`. |
| final-5aebcf2 | Checks, line counts and recorded measurements for the final head. |

The native QA apps run the production screens with a synthetic account and mocked requests. The web bundle uses isolated synthetic responses and an actual JPEG for the attachment gallery. The native attachment fixture shows the real gallery's placeholder because it has no signed image URL. The files use the titles of the screens actually captured.

F14 is shown by `saved-changes`, `saved-change-discard-confirmation`, and `saved-changes-restored-after-cancel`. Pressing Cancel on iOS restored the existing list inside one DetailDialog.

TypeScript passed. The two-worker suite passed 1,369 of 1,374 tests, with the five known `mcpWidget` failures. Both fingerprints matched. Codex review completed with no findings.
