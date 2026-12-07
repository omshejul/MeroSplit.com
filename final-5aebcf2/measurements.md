# Final-head layout measurements

Head `5aebcf260c542869476e13c3d3aa207c61841a88`.

| Check | Observed |
| --- | --- |
| Web Amounts at 360 CSS px | Five rows, each 328×64px. Fields are 112×44px and inset 10px vertically. The long name gets 117px and truncates at the tail. |
| Web Amounts at 390 CSS px | Five rows, each 358×64px. Fields are 112×44px and inset 10px vertically. |
| Web unchecked row | The field becomes empty and read-only at 0.4 opacity. Its position and size stay fixed. |
| Web field ring | The resting field reserves its 2px transparent border. The shared field controls focus styling. |
| iOS largest Dynamic Type | The real app was launched with the largest category. The screen heading grew from 30.33pt to 107.33pt. On Saswat's row, the first line starts at y=348.67pt and is 82.33pt tall. The field starts at y=439pt, 8pt after that line, and aligns with the name. |
| Android Amounts | The real app shows five people on one line each at the default text size. |
| iOS discard saved change | The confirmation replaced the content of the same DetailDialog. Cancel returned to the original saved-change list. |
| Web payment QR | The rendered native-web SVG is 200px inside a 224px white Card with 12px outer clearance. The fixture used a simulated delayed attempt in the displayed group snapshot. |

The baseline native Settle actions ended at x=370pt with a width of about 99.67pt. Both final-head actions end at x=376pt and are 80×44pt, giving a 10pt right inset in the 370pt-wide cards. The group fixture grew from four to five people for F21, so its illustrative amount differs between captures.
