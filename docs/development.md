# Development

This guide describes the commands and checks implemented in the current
repository. SeekAgent targets Node.js 24 or newer, is ESM-only, and uses the
package manager pinned in `package.json`: pnpm 10.32.1.

## Set up the repository

```sh
git clone https://github.com/yugasun/SearchSuite.git
cd SearchSuite
corepack enable
corepack prepare pnpm@10.32.1 --activate
pnpm install --frozen-lockfile
```

Use Node.js 24 for local release checks even if a newer Node.js version is also
available.

## Workspace layout

The root is a private workspace. `packages/sdk` publishes `@seekagent/sdk` and
owns the SDK source, tests, build configuration and historical changelog.
`packages/cli` publishes `@seekagent/cli` and owns the executable, its tests
and build configuration. `examples` is a private consumer of the workspace SDK.
Each publishable package has its own development-tool dependencies; the root
owns shared TypeScript settings, linting and Changesets.

## Repository scripts

The scripts below are defined in [`package.json`](../package.json):

| Command | What it does |
| --- | --- |
| `pnpm build` | Builds the SDK, then the CLI; outputs go to `packages/sdk/dist/` and `packages/cli/dist/`. |
| `pnpm typecheck` | Runs strict TypeScript checking without emitting files for source, tests, and type-consumer fixtures. |
| `pnpm lint` | Runs Oxlint across the repository. |
| `pnpm lint:fix` | Applies Oxlint's safe automatic fixes. |
| `pnpm test` | Runs SDK unit and contract tests, then CLI unit tests; it is the offline default. |
| `pnpm test:live` | Runs credential-gated integration tests and can access provider APIs or consume credits. |
| `pnpm test:watch` | Starts Vitest watch mode for matching tests; live tests remain credential-gated. |
| `pnpm test:pack` | Tests both packed packages in clean consumers (build first). |
| `pnpm pack:check` | Builds both packages, runs publint on each, then runs `pnpm test:pack`. |
| `pnpm check` | Runs the complete offline release validation sequence for both packages. |
| `pnpm --filter @seekagent/cli check` | Typechecks, tests, builds and publints the CLI package, then installs the packed SDK, CLI and Commander tarballs offline and exercises the `seekagent` executable. |
| `pnpm changeset` | Creates release metadata for a user-visible package change. |

The default test command must remain offline. Mocked tests inject `fetch`; they
must never use a real endpoint or credential. CLI tests likewise inject the
environment, fetch implementation, streams, and cancellation signal to check
argument parsing, provider selection, routing, output redaction, and exit codes.

## Test a change

Run the offline quality checks:

```sh
pnpm typecheck
pnpm lint
pnpm test
pnpm build
pnpm --filter @seekagent/sdk exec publint
pnpm --filter @seekagent/cli exec publint
```

Provider adapters require mocked request mapping, response mapping,
cancellation, and HTTP/error mapping coverage. Every built-in provider also
passes the shared contract suite in
[`packages/sdk/test/contract/provider-contract.test.ts`](../packages/sdk/test/contract/provider-contract.test.ts).
Keep regression payloads under `packages/sdk/test/fixtures/`, remove credentials and
authorization data, and add a fixture before fixing a provider compatibility
regression.

Provider or `providerOptions` changes require type-inference coverage under
`packages/sdk/test/typecheck/` or the focused type unit tests. The standalone examples have
their own `examples/tsconfig.json` and should be checked from that directory.

## Run live tests explicitly

Live tests are optional and separate from `pnpm test`. They are skipped when the
matching credential is absent and use real provider APIs when it is present.
They can consume credits.

Create an ignored `.env` file at the workspace root, then run one provider deliberately:

```sh
cd packages/sdk
node --env-file=../../.env node_modules/vitest/vitest.mjs run \
  test/integration/exa.live.test.ts
```

Use the corresponding `baidu`, `doubao`, `tavily`, or `serper` filename to test
another adapter. Run every configured live test only when intended:

```sh
node --env-file=../../.env node_modules/vitest/vitest.mjs run test/integration
```

SeekAgent reads environment variables but does not load `.env` itself. Never
commit the file or print credentials in test output.

## Build output

The SDK build cleans and creates `packages/sdk/dist/` with:

- ESM JavaScript ending in `.js`;
- TypeScript declarations ending in `.d.ts`;
- source maps;
- dynamically imported provider chunks;
- the data-only `packages/sdk/dist/catalog.js` entry for the `@seekagent/sdk/catalog` subpath.

The CLI lives in `packages/cli` as the separate `@seekagent/cli` package. Its
build writes only the executable `packages/cli/dist/cli.js`, with
`#!/usr/bin/env node`, its own package version injected at build time, and
`@seekagent/sdk` and `commander` kept as external runtime dependencies. CLI code may
import only `@seekagent/sdk` and `@seekagent/sdk/catalog`, never SDK source internals;
its tests resolve those specifiers to the SDK sources so no prior build is
needed.

The published file allowlist includes only `dist/**/*.js` and `dist/**/*.d.ts`;
source maps remain available in the local build but are excluded from the npm
tarball.

The published package must retain `"type": "module"`, an import-only export,
Node.js `>=24`, and zero runtime dependencies. `pnpm --filter @seekagent/sdk exec publint` validates SDK metadata against the built artifact. The separate CLI package has its own publint check and its `seekagent` bin resolves to `./dist/cli.js`.

## Packed artifact checks

Run `pnpm pack:check` on Node.js 24 to build, validate package metadata, and
exercise the actual npm tarball in a clean consumer. To recheck an existing
build, run `pnpm test:pack`. The offline packed-artifact suites validate:

- the SDK tarball: zero runtime dependencies, no `bin`, ESM imports of `.` and
  `./catalog`, and packed TypeScript declarations with NodeNext resolution;
- the CLI tarball installed together with the packed SDK and Commander: the
  `seekagent` executable, help and version, and `npm exec`;
- search, ordered failover, fetch, `--api-key` and `.env` with mocked provider
  responses;
- exit behavior on SIGINT and SIGTERM.

These checks must not contact providers or consume credits. If inspecting a
release tarball manually, use `pnpm --filter @seekagent/sdk pack` or `pnpm --filter @seekagent/cli pack` and confirm it contains only the
intended `dist`, README files, license, and package metadata, with no source
credentials or `.env` file.

## Current CI

The GitHub Actions workflow runs on a matrix of Node.js 24.x and the current
Node.js release. For each runtime it installs dependencies using
`pnpm install --frozen-lockfile` and runs `pnpm check`, covering strict type
checking, lint, offline tests, build, publint, and packed-artifact checks.
It does not run live tests or publish packages.

## Automated release

SeekAgent uses Changesets and the release workflow in
[`.github/workflows/release.yml`](../.github/workflows/release.yml):

1. A pull request includes a `.changeset/*.md` file for its user-visible
   package changes.
2. After the pull request merges into `main`, the workflow creates or updates
   a `Version Packages` pull request.
3. When that version pull request merges, the workflow validates with `pnpm check`
   and packs the changed packages. The publish job runs only when the repository
   Actions variable `SEEKAGENT_RELEASE_ENABLED` is set to the exact string `true`
   (`vars.SEEKAGENT_RELEASE_ENABLED == 'true'`). By default the variable is absent,
   so validation and packing remain available but publication is disabled.

### Initial SeekAgent release

The new npm identities are `@seekagent/sdk` 0.6.0 and `@seekagent/cli` 0.1.0.
The existing `searchsuite` npm package is separate and must remain untouched.
After the brand migration merges into `main`, a maintainer with npm scope access
must bootstrap the two new packages before enabling automated publication:

1. Keep `SEEKAGENT_RELEASE_ENABLED` unset. Obtain the verified SDK and CLI
   tarballs from the successful `main` release workflow's pack job, confirming
   the commit, package names, versions, and validation results.
2. Publish those exact CI-verified tarballs to npm with public access: SDK first,
   then CLI. Confirm `@seekagent/sdk` 0.6.0 is available before publishing
   `@seekagent/cli` 0.1.0, whose dependency references the new SDK package.
3. Configure npm Trusted Publisher separately for each of `@seekagent/sdk` and
   `@seekagent/cli`, using the actual GitHub repository `yugasun/SearchSuite` and
   workflow filename `release.yml` (`.github/workflows/release.yml`). Once configured,
   the publish job uses GitHub's OIDC token without an npm token secret.
4. Only after both packages are available and both Trusted Publisher configurations
   are ready, set the repository Actions variable `SEEKAGENT_RELEASE_ENABLED` to
   `true` to enable future automated releases.

## Keep documentation aligned

| Change | Required follow-up |
| --- | --- |
| Provider request/response behavior | Update mocked tests, fixtures, and [Providers](providers.md). |
| Provider capability flag | Update contract coverage and the capability matrix in [Providers](providers.md). |
| Provider or `providerOptions` type | Add type-inference coverage and update [Providers](providers.md), [API reference](api-reference.md), and [technical design](../TECHNICAL_DESIGN.md). |
| Public request, response, error, default, or cancellation behavior | Update tests, [API reference](api-reference.md), and technical design. |
| CLI options, selection, output, or exit statuses | Update offline CLI and packed-artifact tests as applicable, [CLI guide](cli.md), and technical design. |
| Build, test, or release workflow | Update this guide when user-visible. |

Keep local planning and design-history notes outside the published documentation
set. Public behavior and its rationale belong in `TECHNICAL_DESIGN.md` and the
corresponding public guide.
