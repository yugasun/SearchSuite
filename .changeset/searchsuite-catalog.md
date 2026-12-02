---
"searchsuite": minor
---

Add the data-only `searchsuite/catalog` subpath. `providerCatalog` lists the built-in providers in catalog order with their engine IDs, default engine, fetch support, credential environment variables, endpoint requirement and anonymous search support; `parseSearchEngine` validates engine IDs and `readProviderApiKey` resolves a provider credential from an environment record. Provider adapters now share one credential alias table without changing configuration precedence. The SDK keeps zero runtime dependencies.
