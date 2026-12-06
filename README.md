# MeroSplit mobile design audit, PR #283

Before capture: shipped main d724c03cf89722d48bc8d5843f0cb16c54e04010. Android baselines use the main-tab design approved on PR A, with the same visible tab layout.

After capture: 2ea06db0f9324e7aa86548ce1b69aba45829bcce. Native screenshots use signed QA copies and synthetic groups, bills and accounts. Browser screenshots use the local Expo web export at a 390px viewport.

The iOS gallery runs actual production components inside a synthetic screen harness. Its QA header and controls are excluded from the layout audit. The full web export exercises Groups actions, tab changes, and Add bill through the app's normal routing.

TypeScript passed. 1,368 of 1,373 mobile tests passed with two workers. The five failures are the known widget failures.

| Platform | Runtime fingerprint |
| --- | --- |
| iOS | 53f4844881aeae14824b5a1985bac83d0ee41d43 |
| Android | c3801120508658c0fd9bac8219ec3c000e0b0ff2 |

The iOS dialog proof includes the final nested assistant-disconnect, saved-change, previous-balance, and legacy-recovery confirmations. It also shows Add person, the UPI chooser, Google Pay help, Chat settings, and the Groups actions in both appearances.
