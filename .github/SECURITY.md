# Reporting a security issue in OpenTriage

[Report privately to the maintainers](https://github.com/CosmicMagnetar/openTriage/security/advisories/new).

Choose this channel for account isolation, unintended repository access, credentials, billing, or local Workshop behavior. Public issues, pull requests and screenshots can expose details before a fix is available.

## What to include

- The affected release or commit, workspace role and browser or Node version.
- What you expected, what you observed and which data or permissions were affected.
- A minimal reproduction using accounts, projects and disposable data you control. Redact request headers, OAuth redirects, pairing codes, logs and private repository names.

If you see another user's data, stop and report the observation without collecting additional data. If you accidentally published a credential, revoke it at its issuer immediately, check recent activity and tell the maintainers the affected path and revision. Never send the secret itself.

## Scope and review

The active applications are frontend_new, its downloadable Workshop helper and backend-ts. Identify legacy components explicitly when reporting an older deployment. Include the deployed revision when it differs from the default branch.

Maintainers should confirm receipt privately, assess affected versions and coordinate disclosure with the reporter. Verify the fix with a regression test, review whether credential or session revocation is necessary, and document the released revision before marking an advisory resolved.

## Safe contribution checklist

Use a disposable checkout and fixture data. A pull request must build and test without production credentials. Verify access decisions on the server and check the same operation with a second account. Avoid shipping provider keys, local databases or raw test output. Keep cloud inference opt-in and review the exact local project and command before approving a Workshop task.
