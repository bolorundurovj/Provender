# Security

Gitleaks scans test files too. For a verified synthetic fixture in history, record only the exact commit, path, rule and line fingerprint in `.gitleaksignore` with a reason. New commits remain subject to scanning.

- Never commit API keys, tokens, passwords, signing keys, keystores, `.env` files or household data. `.gitignore` covers the common files; gitleaks runs in CI.
- Use `.env.example` style templates for configuration; real values stay local or in CI secrets.
- API keys are stored only through the credential store adapter (Android Keystore-backed storage), one key per device, and are never logged or shown in error messages.
- Validate all API responses before use; treat product names and other server data as untrusted when rendering.
- Request only the Android permissions a feature needs.
- Dependencies: exact versions, committed lockfile, `npm audit` in CI, weekly Dependabot updates reviewed like any other change. Investigate vulnerabilities rather than suppressing them. Check the licence of every new dependency.
- Install scripts run only for packages listed in `allowScripts`.

Credential storage, backup exclusion and redaction: see [credential storage](architecture/credential-storage.md).
