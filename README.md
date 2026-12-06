# PR 283 real-app proof

Candidate efa5fca609b589ce35a30259c57e37ab5b2b8ec9. Baseline 3b4d997474900ce47360654be7cb77a5c6ef2fc8, the rebased PR before this round.

- after-web has 71 screenshots of the real app at 390 CSS pixels. The only test substitutions are synthetic account and API responses.
- before-web has matching Groups, group and person balances, and Add bill in both appearances.
- web-crops has 3× Web enlargements of the four before and four after balance rows. These crops are not iOS device captures.
- android has Groups, People and Activity in both appearances from the installed app.
- The app renders a 64px card, 44px action, 32px and 22px radii, and 10px top, right and bottom insets for both balance screens in both appearances.
- Real Groups measures a 24px gap after New group and before the actions card. The actions card is 20px round and has 52px rows.
- The T3 iOS Device panel timed out twice. The iOS proof and native discard-dialog check remain pending. The iOS build is staged locally. The prepared web payment opened the payment review screen before the QR dialog could be captured.
- TypeScript passed. The two-worker suite passed 1,370 of 1,375 tests with the five known mcpWidget failures.
- iOS fingerprint 53f4844881aeae14824b5a1985bac83d0ee41d43 and Android fingerprint c3801120508658c0fd9bac8219ec3c000e0b0ff2 match the existing runtimes.

## Final copy check

The final PR head `f917a0887dec8714f961fc5c2819456319cb8c7d` updates singular count copy. The `final-f917a08` folder contains fresh 390px Splitwise review captures in both appearances, final-head line counts, and check results. Earlier captures retain their original commit labels.
