# Releasing Provender

Web and Android share a Semantic Version. Development builds of `master` produce CI artifacts. Use `vX.Y.Z-alpha.n` for household alpha builds, `vX.Y.Z-beta.n` for opt-in testers, and `vX.Y.Z` for stable releases. Release candidates use `vX.Y.Z-rc.n`.

Generate Markdown release notes with `npm run --silent changelog -- v0.1.0..HEAD`, substituting the previous release tag. For the first release, omit the range to include all history reachable from HEAD. The command prints a preview grouped by commit type, with task keys from Git's `Refs` trailers. It does not create tags or publish artifacts.

Before merging the release PR into `master`, review the notes, milestone scope, quality gates, workflow interaction counts, device and accessibility evidence, security findings and design deviations with the owner. Record explicit approval in the release task before publishing or deploying.

Publish the matching web image and signed Android APK for the approved version. For a web upgrade, pin the new image tag in Compose, pull it and redeploy. To roll back, repeat with the previous tag. On Android, install the signed APK over the existing installation. Retain previous APKs on GitHub Releases and state in each release whether rollback requires uninstalling first due to the version code.

## Release Please

Pushes to `master` run Release Please. It maintains a release PR from Conventional Commits, updates the npm version and lockfile, writes `CHANGELOG.md` and records the version in `.release-please-manifest.json`. The workflow formats the generated changelog and version manifest on the bot branch before review. The empty manifest starts the first release at 0.1.0. Review the proposed changes and merge the release PR with its generated title and labels intact. Keep the release branch up to date with master before merging.

The merge creates a draft GitHub Release. Its tag name, target commit and version must agree with the checked-out revision, manifest and package. That same workflow runs CI, builds both packages and requests approval. After signing and scanning, it publishes the image, attaches the APK, checksums, certificate fingerprint and task-key notes to the draft and publishes it. Release Please supplies the release notes. GitHub creates the tag when publishing the draft. No manual tag push is needed.

## GitHub Actions

Run **Release** manually on the intended revision first. Leave `resume_tag` empty for a dry run that stops before publication. Download the unsigned optimized APK (`unsigned-apk`), the installable test APK (`android-debug-apk`), the two-architecture OCI archive (`web-oci`) and the generated notes (`release-notes`) from Actions. Artifact retention follows the repository setting. Keep published APKs in GitHub Releases.

The shared version comes from `package.json`. Run `node scripts/release-version.mjs v0.1.0` to validate a tag. Each numeric component is 0 to 99. Android reserves 100 codes each for alpha, beta and rc, followed by stable. The code is `(major * 10000 + minor * 100 + patch) * 1000 + rank + 1`. Stable rank is 300. Version 0.1.0 has code 100301.

## Update checks

The web build writes `version.json` from `package.json`. Open web tabs compare their running bundle version with the server-deployed manifest when the app opens and every few hours while open, and offer **Reload to update** only when the server is already serving the newer version. Release notes come from the matching GitHub release by tag when available.

Android checks GitHub releases for `bolorundurovj/Provender`: stable releases by default, or prereleases when the user enables them in Settings. **Download** opens the signed `Provender-<version>.apk` release asset. Installations from Google Play or F-Droid are updated by those stores instead. Automatic-check, prerelease and banner-dismissal choices are stored on the device.

### One-time owner setup

1. Configure a repository secret `RELEASE_PLEASE_TOKEN` for a dedicated bot with repository contents, issues and pull requests write access so required PR checks run. The built-in token fallback requires GitHub Actions PR creation permission and may leave required checks waiting. Protect release tags and the GitHub environment named `release`. Limit it to the protected `master` branch and require a reviewer. Allow GitHub Actions to publish packages and releases. If the GHCR package already exists, grant this repository write access.
2. Use the existing release signer for upgrades. For a first release only, create a dedicated signing key on a trusted machine using Android Studio's Generate Signed APK wizard. Keep the keystore outside the checkout. Store encrypted backups separately from the passwords and test restoration against the recorded public certificate fingerprint. Losing this key can prevent in-place upgrades.
3. Configure environment secrets `ANDROID_KEYSTORE_BASE64` (single-line base64 keystore), `ANDROID_STORE_PASSWORD`, `ANDROID_KEY_ALIAS` and `ANDROID_KEY_PASSWORD`. Configure environment variable `ANDROID_CERT_SHA256` with the trusted certificate SHA-256 fingerprint, 64 hex digits without separators. The workflow uses GitHub's temporary token for GHCR and Releases.
4. Record release approval on the release task, set the environment variable `APPROVED_TAG` to the exact approved tag, and merge the reviewed release PR. Clear the variable after publication. Before approving the environment, verify the run's commit, release notes, scan results and device checks.

### Artifacts and recovery

If the release build failed because CI or the Docker context needed a fix, retrying the old run still uses the old workflow. After merging the repair, run **Release** on **master** with `resume_tag` set to the existing draft tag (for example, `v0.1.0`). Check that the draft targets the original release commit. The workflow requires one matching draft and refuses application or package changes since that commit. It builds the original source with the repaired Docker allowlist, reruns CI and requires the same approval, signature and scan gates. If there is no draft, inspect the Release Please job and the release PR labels before taking further action.

Merging a release PR finalises that version. Subsequent Conventional Commits drive the next PR. After 0.1.0, a fix normally proposes 0.1.1 and a feature proposes 0.2.0. CI-only commits need not trigger a new version.

`npm run android:build:release` creates `android/app/build/outputs/apk/release/app-release-unsigned.apk` without private material. Only the protected publication job signs it. Verify the published download using `sha256sum -c SHA256SUMS` and `apksigner verify --verbose --print-certs Provender-0.1.0.apk`. Compare the signer with the trusted fingerprint. A debug installation normally needs a one-time uninstall before switching to a release signer. Back up local settings first.

The workflow publishes the scanned AMD64 and ARM64 image under the version without the v prefix. It pulls both architectures back by digest and includes the digest in the notes. Stable releases also update `latest`. Prereleases use the GitHub prerelease flag. See [deployment](deployment.md) for Compose and rollback. If publication fails partway through, check the registry digest and GitHub release before retrying the failed jobs on the original run. Preserve the draft and any successful workflow outputs. Do not reuse a tag for a different commit.

F-Droid submission remains separate. Use the same approved stable source tag, check licence and reproducibility requirements, and track the upstream build independently. Switching between different signers requires reinstalling. Do not claim F-Droid availability until the upstream package has been verified.
