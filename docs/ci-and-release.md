# CI and releases

## CI (`.github/workflows/ci.yml`)

Runs directly on pull requests. On every push to `master`, Release calls CI once and reuses the result for publication.

| Job           | Checks                                                                                                              |
| ------------- | ------------------------------------------------------------------------------------------------------------------- |
| quality       | `npm ci` from the lockfile, format, lint, typecheck, tooling tests, branch name and commit messages (pull requests) |
| unit          | unit and component tests with the 85% gate, changed-line coverage (pull requests), coverage report artifact         |
| e2e           | Playwright E2E, accessibility and visual tests in the Playwright image, report artifact                             |
| build-web     | production build, web artifact                                                                                      |
| build-android | debug APK, APK artifact                                                                                             |
| security      | `npm audit --audit-level=high`, gitleaks, dependency review (pull requests)                                         |

Not yet in CI, added by their tasks: contract and integration tests against the Docker test environment (PROVE-10). No job uses `continue-on-error`.

## Running CI jobs locally

The security job runs `npm run check:licenses` to inventory declared licences and fail on missing or unknown declarations. Review licence terms when adding a dependency.

Run a workflow job before pushing with [act](https://github.com/nektos/act) and Docker:

```sh
act -l                                              # list jobs
act push -j e2e --artifact-server-path ./.act-artifacts
act push -j security -e push-event.json --env GITLEAKS_ENABLE_UPLOAD_ARTIFACT=false
```

- `--artifact-server-path` lets `actions/upload-artifact` work locally; without it the upload step fails after the tests pass.
- The gitleaks action needs a push event with `repository.owner` (write a small `push-event.json` with `ref`, `before`, `after` and `repository`). Its report upload fails under act on Windows because the workspace is mounted outside the container home directory, so disable the upload locally; the scan itself still runs and fails on leaks.
- If a step fails with `archive/tar: write too long`, delete the cached action under `~/.cache/act/` and rerun.

## Branch protection for `master` (apply in repository settings)

- Require a pull request with 1 approval; dismiss stale approvals.
- Require the `Required CI gates` check. It evaluates quality, unit, e2e, build-web, build-android and security and fails if a prerequisite fails, is cancelled or is skipped.
- Require branches to be up to date; require linear history.
- Block force pushes and deletion.

## Versioning and releases

See the [release procedure](release.md) for changelog generation, publishing, upgrades and rollback.

Semantic Versioning; web image and Android APK share one version. Tags `vX.Y.Z` (pre-releases `-alpha.n`, `-beta.n`, `-rc.n`) on `master`. Release Please generates the changelog and release notes from Conventional Commits. The attached notes.md lists task keys. No release is published or deployed without owner approval recorded on the release task. Rollback: redeploy the previous web image tag; previous APKs stay on GitHub Releases.

## Release workflow

`.github/workflows/release.yml` reuses CI, builds an optimized unsigned APK and exports an OCI archive for AMD64 and ARM64. Manual dispatch defaults to a dry run. An explicit `resume_tag` resumes a matching draft on master. Release Please opens version PRs from master. Merging a release PR creates a draft and enables the protected signing and publishing job after all checks pass. Configure the release environment and approval variable as described in [the release procedure](release.md).

## Project website (`.github/workflows/pages.yml`)

The static landing page lives in `site/` (plain HTML, CSS and assets, no build step). Pushes to `master` that touch `site/` or `.github/workflows/pages.yml`, or a manual `workflow_dispatch` run, deploy `site/` to GitHub Pages.

One-time repository setting: in GitHub under **Settings → Pages → Build and deployment**, set **Source** to **GitHub Actions**.
