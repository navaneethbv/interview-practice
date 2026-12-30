# Security Policy

## Supported versions

Only the current `main` branch, which is what the live site runs, receives security fixes.

## Reporting a vulnerability

Please report vulnerabilities privately with [GitHub private vulnerability reporting](https://github.com/navaneethbv/interview-practice/security/advisories/new), not in a public issue.
Include the affected page, route or file, the steps to reproduce it and the impact you expect.

## Scope notes

- Submitted Java, C++ and Go code runs in an isolated sandbox without network access. Escapes from it, or ways around the limits on `/api/run/<lang>`, are in scope.
- Python, JavaScript and TypeScript run in the visitor's own browser. Code that only affects the person who typed it is not a vulnerability.
- Account snapshots are protected by per-user row level security; see [Accounts and progress sync](docs/ACCOUNT_SYNC.md). Reading or changing another account's data is in scope.
