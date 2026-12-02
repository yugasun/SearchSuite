# SearchSuite documentation

SearchSuite is a framework-independent, ESM-only TypeScript SDK (`searchsuite`)
and CLI (`@searchsuite/cli`) for
unified search across eleven providers and page content fetching across five.

## Use SearchSuite

- [CLI](cli.md) — search, configure explicit ordered backups, fetch a page,
  and consume normalized JSON or text without writing SDK code.
- [Getting started](getting-started.md) — install the package, configure
  credentials, run a first search, and troubleshoot common usage errors.
- [Providers](providers.md) — choose a Provider and understand credentials,
  provider options, limits, and the capability matrix.
- [API reference](api-reference.md) — use the public request, response, warning,
  error, timeout, and cancellation contracts.
- [Reliable search](routing.md) — configure ordered primary and backup engines,
  timeout budgets, and read failover diagnostics.

## Contribute and maintain

- [Development](development.md) — install dependencies, run offline and live
  tests, validate the build, and check a packed artifact.
- [Architecture](architecture.md) — understand the client, lazy registry,
  provider adapter boundary, and v0.1 non-goals.
- [Roadmap](roadmap.md) — see the planned work beyond the v0.1 compatibility
  layer.
- [Technical design](../TECHNICAL_DESIGN.md) — read the implementation baseline
  and invariants.
- [Contributing guide](../CONTRIBUTING.md) — prepare a change or add provider
  coverage.
- [Security policy](../SECURITY.md) — report a vulnerability without disclosing
  credentials or sensitive provider data.
- [Support guide](../SUPPORT.md) — choose the right channel for questions, bugs,
  feature requests, and security reports.

## Maintainer references

- [Open-source documentation practices](research/2026-08-23-open-source-documentation-practices.md)

The root [README](../README.md) is the shortest route to installation and a first
request. Local planning and design-history artifacts are not part of this public
documentation set.
