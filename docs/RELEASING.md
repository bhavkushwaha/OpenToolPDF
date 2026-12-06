# Releasing a new version

OpenToolPDF follows [semantic versioning](https://semver.org): `0.1.1` for fixes,
`0.2.0` for new features, `1.0.0` for the first stable release.

## Workflow

1. **Ticket**: every fix and feature has its own GitHub issue.
2. **Branch**: work happens on a branch named after the version, e.g. `v0.2.1`.
3. **Version**: bump `version` in `package.json` on that branch (`npm version 0.2.1 --no-git-tag-version`).
4. **Pull request**: open a PR from the version branch into `main` listing every fix and feature, linking the tickets (`Fixes #3`). CI builds it.
5. **Merge** the PR into `main`.
6. **Tag** the merge commit with the plain version number and push the tag:

   ```bash
   git checkout main && git pull
   git tag 0.2.1
   git push origin 0.2.1
   ```

   Tags are plain numbers (`0.2.1`, not `v0.2.1`) so they never clash with the version branches.

7. The **Release** workflow builds the Windows installer and publishes it, with `latest.yml` and the blockmap, as a single GitHub Release.

## How installed apps update

The installer is set up with `electron-updater`. Every installed copy checks the
latest GitHub Release when it starts and every six hours. A newer version is
downloaded in the background, and a card offers **Restart now**. If the user
picks Later, the update installs the next time they close the app. People never
need to uninstall or download a new installer by hand. "Check for updates" in
the ⋯ menu checks right away.

## Building locally

```bash
npm run dist      # release/<version>/OpenToolPDF-Setup-<version>.exe, not published
```

The installer is not code signed yet, so Windows SmartScreen shows
"Windows protected your PC" the first time. Choose **More info → Run anyway**.
