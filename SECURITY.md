# Security Policy

## Supported versions

The project is pre-release. There is no released version yet: the scripts and the site are
deployed from `main`, and fixes land there. Once a tagged version exists this table gets filled in.

## Reporting a vulnerability

**Do not open a public issue.** Report it privately, either on GitHub (the Security tab, then
[Report a vulnerability](https://github.com/SovereignTechnology/nutflix-nsite/security/advisories/new))
or by email to <git@sovtech.pro>, with:

- a description of the issue and its impact
- steps to reproduce, or a proof of concept
- affected commit or version
- any suggested remediation

You should get an acknowledgement within 7 days. Please allow a reasonable window for a fix before disclosing
publicly. Reporters are credited in the release notes unless they ask not to be.

## Scope

In scope: the publisher (`src/publish.mjs`, `publish.sh`) and its key handling — bunker/NIP-46 and
saved-signer sessions, the pinned publisher key; nsite site construction (`src/site.mjs`,
`src/csp.mjs`, `src/events.mjs`, manifest/hash generation); Blossom uploads, relay publishing and
gateway verification (`src/blossom.mjs`, `src/verify.mjs`, `verify.sh`, `gateways-status.md`).

Out of scope: the Blossom servers, relays and gateways themselves (report those to their operators),
the hosting infrastructure, and issues that require an already-compromised machine or physical access.

## CI

`.github/workflows/security.yml` runs `node --test`, shellcheck on the shell scripts, gitleaks,
CodeQL (javascript-typescript) and zizmor on every push and pull request.
