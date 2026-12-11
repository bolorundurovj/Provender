# Releasing Provender

Web and Android share a Semantic Version. Development builds of `master` produce CI artifacts. Use `vX.Y.Z-alpha.n` for household alpha builds, `vX.Y.Z-beta.n` for opt-in testers, and `vX.Y.Z` for stable releases. Release candidates use `vX.Y.Z-rc.n`.

Generate Markdown release notes with `npm run --silent changelog -- v0.1.0..HEAD`, substituting the previous release tag. For the first release, omit the range to include all history reachable from HEAD. The command prints a preview grouped by commit type, with task keys from Git's `Refs` trailers. It does not create tags or publish artifacts.

Before tagging the approved commit on `master`, review the notes, milestone scope, quality gates, workflow interaction counts, device and accessibility evidence, security findings and design deviations with the owner. Record explicit approval in the release task before publishing or deploying.

Publish the matching web image and signed Android APK for the approved version. For a web upgrade, pin the new image tag in Compose, pull it and redeploy. To roll back, repeat with the previous tag. On Android, install the signed APK over the existing installation. Retain previous APKs on GitHub Releases and state in each release whether rollback requires uninstalling first due to the version code.
