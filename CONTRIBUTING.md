# Contributing to OpenToolPDF

Thanks for helping! Small fixes and big features are both welcome.

1. Fork the repository and create a branch from `main`.
2. `npm install`, then `npm run dev` for the web app or `npm run desktop:dev` for the desktop app.
3. Keep the UI platform neutral: anything that needs Electron or Android goes in `src/platform/`.
4. Run `npm run typecheck` and `npm run build` before opening a pull request.
5. Describe what changed and, for UI changes, add a screenshot.

## Useful scripts

| Script                                 | What it does                                        |
| -------------------------------------- | --------------------------------------------------- |
| `npm run sample`                       | regenerates `public/sample.pdf`                     |
| `npx electron scripts/capture.cjs`     | regenerates `public/icon.png` from `icon.svg`       |
| `npx electron scripts/capture.cjs --shots` | rebuilds the README screenshots (run `npm run build` first) |

## Code style

- TypeScript, React function components and hooks.
- Colours, spacing and radii come from the CSS variables at the top of `src/styles.css`.
- Prefer clear names over comments; comment the "why", not the "what".

By contributing you agree that your work is released under the MIT license.
