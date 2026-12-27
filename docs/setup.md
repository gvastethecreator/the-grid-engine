# Build and verify

Use Node 26 and pnpm 12.30.1. From a clean checkout run

```sh
pnpm install --frozen-lockfile --ignore-scripts
pnpm run verify
pnpm audit
pnpm pack
pnpm dlx publint the-grid-engine-0.2.0.tgz
pnpm dlx @arethetypeswrong/cli the-grid-engine-0.2.0.tgz
```

Use the current version in the archive name. Vitest checks behavior, tsup bundles JavaScript and CSS, and TypeScript emits declarations. The build writes matching declaration graphs for import and require. The package check resolves public entries and checks the archive contents. Test the archive in a separate application with each supported React major and no GSAP before testing the optional adapters.

## Maintainer release

CI verifies changes only. Confirm the public repository URL and version, check the README and license in the archive, and review `npm publish ./the-grid-engine-0.2.0.tgz --dry-run --access public`. The dry run cannot reserve a name.

For the [first public release](https://docs.npmjs.com/creating-and-publishing-unscoped-public-packages/), a maintainer with a verified email and two-factor authentication signs in with `npm login`, confirms `npm whoami`, and runs `npm publish ./the-grid-engine-0.2.0.tgz --access public` with the reviewed archive. Complete the second factor and confirm `npm view the-grid-engine@0.2.0 version dist.integrity`. A published version cannot be replaced.

For future automation configure [trusted publishing](https://docs.npmjs.com/trusted-publishers/) for the exact repository and workflow in npm. Use a GitHub-hosted runner, a protected release environment and a separately approved publish step with OIDC. Keep pull request checks read-only.
