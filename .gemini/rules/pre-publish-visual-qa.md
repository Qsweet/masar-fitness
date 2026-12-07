# Pre-Publish Visual & RTL QA Gate (Mandatory — Masar & Yalla Start)

Every UI, CSS, or copy change MUST pass this gate **before** declaring completion to the user:

1. **Zero Element/Text Overlap:**
   - Never float `position: absolute` text badges (`figcaption`, floating pills) inside containers that also hold bottom-aligned content unless explicitly separated in the layout flow.
   - Verify CSS rule order: base rules must NEVER appear *after* `@media` overrides for the same selector.
2. **Arabic RTL Typography Safety:**
   - Arabic display headings (`h1`, `h2`, `h3`) MUST use `line-height >= 1.38` so Arabic diacritics (`الشدّة`, `التنوين`) never collide across wrapped lines.
   - Arabic text MUST have `letter-spacing: 0`.
3. **Zero Cropping & Zero Overflow:**
   - Full-body anatomical renders and hero subjects must never be sliced by hard vertical seams or narrow columns.
   - Check both Desktop (`1440×900`) and Mobile (`390×844`) for `scrollWidth <= innerWidth`.
4. **Live Visual Verification:**
   - For any landing/hero/HUD layout change, run the `visual-rtl-qa-gatekeeper` static CSS/JSX audit AND verify the deployed preview visually via the `browser` subagent with a screenshot inspection before final sign-off.
