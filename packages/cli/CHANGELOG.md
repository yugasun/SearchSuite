# @seekagent/cli

The CLI continues the `@searchsuite/cli` history under `@seekagent/cli`, starting at 0.1.0 with the `seekagent` executable and `SEEKAGENT_` configuration prefix. Historical entries below are unchanged.

## 0.1.0

### Minor Changes

- 53a44bd: Release the SearchSuite CLI as the separate `@searchsuite/cli` package (command: `searchsuite`), built on Commander so the `searchsuite` SDK keeps zero runtime dependencies. Search, explicitly ordered backup routes and single-page content fetch; select providers by command arguments, environment defaults, or the first eligible configured provider in catalog order, with optional `--api-key` for the selected primary provider. Output is normalized JSON or text with strict capability validation, redacted diagnostics and predictable exit statuses. `providers` lists providers and local configuration, `auth <provider> --open` shows official API key setup pages, and recognized settings are read from the current directory's `.env`. No credential persistence and no implicit failover.

### Patch Changes

- Updated dependencies [53a44bd]
  - searchsuite@0.6.0
