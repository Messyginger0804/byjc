# Self-hosted fonts

Variable woff2 files (latin subset), loaded in `src/app/layout.js` with `next/font/local` so the build needs no network.
Taken from the Fontsource variable packages (npm `@fontsource-variable/manrope` 5.3.2, `@fontsource-variable/space-grotesk` 5.3.1, `@fontsource-variable/jetbrains-mono` 5.3.1), which repackage the Google Fonts releases. Each font's SIL Open Font License 1.1 text sits beside it (`*-OFL.txt`).

The files are cut to the weight ranges the site uses (`fonttools varLib.instancer <file> wght=<low>:<high>`): Manrope 400-800, Space Grotesk 500-700, JetBrains Mono 400-500. See `docs/context/assets.md`.
