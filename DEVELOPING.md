# How this works

There are 2 main parts of the app:

1. renderer: this is the HTML/Javascript-based UI rendered within the Electron container. This runs Vue.js, a React-like Javascript framework for rendering front-end.
2. main: includes the main app (written in Electron). Handles keyboard shortcuts, brings up the UI and overlays.

Note that these 2 both depend on each other, and one cannot run without the other.

# How to develop

The most up-to-date instructions can always be derived from CI:

[.github/workflows/main.yml](./.github/workflows/main.yml)

In short:

```shell
cd renderer
npm install
npm run dev

# In a second shell
cd main
npm install
npm run dev
```

## Formatting

```shell
cd renderer
npm run format
```

# How to build

```shell
cd renderer
npm install
npm run build

cd ../main
npm install
npm run build
# We want to sign with a distribution certificate to ensure other users can
# install without errors
CSC_NAME="Certificate name in Keychain" npm run package
```

# How to release a build

Releases come from the `master` branch of this repository. The app downloads updates from the newest published release, so a draft reaches nobody.

1. Commit all changes
2. Bump version in `main/package.json`, `README.md`, `docs/.vitepress/config.js` and `.github/ISSUE_TEMPLATE/bug-report.yml`, then run `python versionCheck.py`
3. `npm i` in renderer & main (update `package-lock.json` with new version)
4. `npm run build` in renderer & main
5. Stage & commit bumped version
6. `git push`
7. `git tag vX.X.X`
8. `git push origin vX.X.X`
9. Run `npm run package` in main
10. Create a release for the tag and upload the installer, its `.blockmap` and `latest.yml` from `main/dist`. The installer name must match the name in `latest.yml`, with dashes instead of spaces

# How to build yourself

```shell
sh testUpdate.sh
```

Read the contents of `testUpdate.sh` to understand what it does. Running random scripts from the internet is not recommended so you really should read the code before running it.
