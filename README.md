# MeroSplit native tab hotfix

- Baseline iOS build: e3dfe81, using the real app with a synthetic account.
- Candidate: 98abcb5f818b540e74e9ade3b215f7221a0a12da.
- iOS 27 screenshot sets show Groups, People and Activity in both appearances. The candidate uses the native glass bar and removes the separate New bill button on Activity.
- The Android captures use the real app with the same synthetic account. Browser captures use the real local Expo export at 360px and 390px.
- Web geometry measurements show a 65px bar and circle, a 16px gap and a 28px icon. The bar stays in the same position on all three tabs at each width.
- The installed device runs iOS 27. The iOS 26.0, 26.1, and older fallback paths were verified in source tests.
- TypeScript passed. The mobile suite passed 1,362 of 1,367 tests with the five known widget failures.
- Runtime fingerprints match: iOS `53f4844881aeae14824b5a1985bac83d0ee41d43` and Android `c3801120508658c0fd9bac8219ec3c000e0b0ff2`.
