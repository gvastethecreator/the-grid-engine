# Security Policy

Report issues in the current source or a published package. Include the commit or version you tested.

## Reporting a vulnerability

Please **do not** open a public issue for security reports.

Use GitHub’s private vulnerability reporting form when available.

https://github.com/gvastethecreator/the-grid-engine/security/advisories/new

Include:

- Description of the issue
- Steps to reproduce
- Impact assessment
- Any known mitigations

We will acknowledge reports as soon as practical and coordinate disclosure.

## Scope notes

`the-grid-engine` is a client-side React layout library. Typical risks include:

- XSS if host apps inject unsanitized HTML into tile children
- Prototype pollution via untrusted layout payloads (validate external input at app boundary)

Do not put secrets in layout data, client bundles, or issue attachments.
