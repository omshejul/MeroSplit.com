# Concentric corners

Dimensions are in points at standard text size. The custom web tab bar uses equivalent CSS pixels. Open the affected components in the real app to review each geometry.

| Screen and nested element | Outer radius | Equal inset | Inner radius | Implementation |
| --- | ---: | ---: | ---: | --- |
| Group and person, Your balances and Settle | 32 | 10 | 22 | One 64pt inset Card per transfer, with an 8pt gap. The name starts 16pt in and the amount ends 12pt before the 44pt pill. |
| Groups and Review saved work, archive, visibility and history icon tiles | 20 | 8 | 12 | One 20pt action card with 52pt rows and shared 36pt icon badges. |
| Groups and People, group icon or photo and person avatar | 20 | 12 | 8 | The 40pt leading tile fits the corner of the 64pt row. Rows share their list card. |
| Members, active avatars | 20 | 12 | 8 | 40pt avatars in 64pt rows within one card. Member action buttons sit 20pt from the right edge. |
| Members, Simplify debts icon | 20 | 8 | 12 | 36pt icon tile in its own 52pt SwitchRow card. The native switch has 20pt clearance to the right. |
| Activity, dated activity card and category icon | 20 | 12 | 8 | Dates keep one segmented card each. The 36pt icon tile is centered in a 60pt row at standard type size. |
| Android, web and older iOS, custom navigation and selected tab | Half measured bar height | 4 | Outer − 4 | The same measured outer radius applies to the separate New bill circle. At 65pt, the bar and highlight radii are 32.5pt and 28.5pt. |
| New bill picker, suggested-group card and leading tile | 20 | 12 | 8 | The 56pt tile fits the 80pt suggestion with the same corner radius as the selection rows. |
| New bill picker, highlighted list rows and avatars | 20 | 12 | 8 | 64pt row and 40pt avatar. The right selection indicator is vertically more than 16pt from the card corners. |
| New bill picker, recent person avatar and selection mark | 18⅔ | 8⅔ | 10 | The 20pt selection mark sits inside the 56pt avatar outline. |
| Bill form and bill detail, picker card and leading icons | 20 | 12 | 8 | A shared 60pt picker row gives its 36pt leading icon a 12pt inset. |
| Bill form, attachment menu and menu rows | 20 | 4 | 16 | The filled menu and each rounded row have matching edges. The row's icon tile uses a further 8pt inset and an 8pt radius. |
| Bill attachments, large preview and photo | 20 | 8 at the nearest edge | 12 | The centered preview has matching horizontal and vertical clearance on a compact square layout. A wider dialog puts its centered image farther from the corners. |
| Bill attachments, preview and expand icon | 20 | 14 | 6 | Expand affordance has equal bottom and end placement. |
| Bill attachments, thumbnail and image | 20 | 8 | 12 | The 56pt image sits inside the 72pt thumbnail. |
| Settle, QR backing and square QR | 12 | 12 | 0 | The backing uses the shared inset Card. Renderer size and internal quiet zone are preserved. |
| Groups, invitation notice and dismiss button | 32 | 10 | 22 | The leading 36pt icon also uses a 14pt inset and a radius of 18pt. |
| Profile and group photo, compact photo and edit badge | 21⅓ | 10⅓ | 11 | The 22pt badge sits inside the 64pt preview with matching end and bottom placement. |
| App icon settings, selection frame and icon artwork | 16.7 | 5 | 11.7 | Includes the 2pt selection stroke. Art and frame use the same corner center. |
| People selection, radio and selected dot | 11.5 | 6 | 5.5 | Existing 23pt radio and 11pt dot already match. |
| Bill form, amount and attachment controls | 32 each | Gap between sibling controls | 32 each | The plus glyph lies within the attachment circle. The count and warning pill sit horizontally centered, clear of the corners. |
| Dialogs and sheets, footer actions | 24 | 20 bottom clearance for dialogs | Pill radius follows action height | Dialog actions clear the rounded bottom corners. The sheet actions sit at the square bottom edge. |
| Login and selectors, fields and chip rows | Varies | Outside corner area | Pill or field radius | Fields sit below headers and labels. Scrolling chips have their own single-line content; selector cards use 16pt page gutters. |
| Chat, message bubble and action row | 20 / 12 | Action row is outside bubble | Per action | Message bubbles contain text. Bill attachments use the shared gallery above. |
| Toasts and informational banners | Varies | No nested rounded control | N/A | The shared toast and plain notices contain text. Home invitation notice is covered separately. |
| iOS 26+, system Liquid Glass tabs | System | System | System | Out of scope. Native source, generator and icon assets are unchanged by PR B. |
