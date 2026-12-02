---
"searchsuite": minor
---

Add an optional SearchRouter for typed primary and backup search routes with bounded sequential failover by default on rate limits, retryable unavailable errors, timeouts, and quota exhaustion. Routed searches strictly preserve request capabilities and expose attempt traces and actual fetch counts on responses and delegated SDK errors. Execution options control the attempt limit, per-attempt timeout cap, and quota failover. Both core search APIs also accept a per-call timeout override, which sets the total deadline for routed searches.
