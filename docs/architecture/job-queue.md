# Job queue

Imports and saved profiles share a durable PostgreSQL queue. The default
single-server preset runs the worker in the API process, with one slot.
`QUEUE_CONCURRENCY=2` allows different task kinds to run together; each kind
still has one running job. The database policy is authoritative.

## Operations

| Kind | POST endpoint | Work |
| --- | --- | --- |
| wish-import | /api/v1/wish/import/jobs | Validate pulls, store history, grant private access |
| players-import | /api/v1/ranking/inspect | Authenticate/parse the file, commit player records and scores |
| build-import | /api/v1/build/import | Validate a capture, store allowed data and sign the card |
| build-profile | /api/v1/build/profiles | Verify a signed capture and save a public profile |

Acceptance persists the payload and returns a job ID. Size, input and admission
limits still apply. Admission and claiming use PostgreSQL advisory lock 734921.
One requester/IP can have one active operation across all kinds; increasing
worker concurrency allows different requesters and eligible kinds to overlap.
Claimed work also has a worker ID, lease version, expiry and heartbeat. A stale
worker cannot use an old lease to write progress.

## Checkpoints and recovery

Recoverable Players and Build jobs record a handler/catalog recovery version.
Players authenticate the entire encrypted payload before exposing plaintext,
then parse bounded records without building the full decrypted file in memory.
The public JSON adapter feeds the same path. Each player commits its source
changes, unit receipt and checkpoint atomically. Invalid records are counted;
infrastructure failures retain the accepted file for retry.

A compatible worker can reclaim expired work and skip durable completed units.
A lost acknowledgement does not imply the transaction failed: replay checks its
receipt. Incompatible handlers and repeated failures without progress can pause
retained work for operator review. They are not silently discarded after an hour.
Quarantined payloads continue to count against admission/storage limits.

The supplied stack uses inline scoring and Core reads. Optional projection-aware
configurations also have a `projecting` state: source commits are saved, but the
serving generation must catch up before `complete`. A checkpoint count is not a
promise that the ranking is already published.

When running the optional projection worker, configure a supervisor to restart
it on failure. The worker limits the client wait for a Core reply to 10 seconds.
After 180 seconds without a successful running or paused heartbeat, a player
commit or a receipt acknowledgement, it logs the stalled stage and exits.
The timer never writes a heartbeat. Pending receipts survive a restart.

## Polling and private delivery

Poll `/api/v1/queue/jobs/:id` from the requesting client. The browser retries
transient reads using the same ID. Job ownership remains scoped to the
requester's salted IP identity; the public queue board contains no private result.

Build results can have private delivery. Send `X-ToF-Delivery-Receipt: 1` with
GET `/api/v1/queue/jobs/:id/delivery`. It returns
`{protocol:"tof-queue-delivery-v1", receipt, data}`. After receiving/persisting
`data`, POST `{receipt}` to the same URL plus `/ack`. Reads remain retryable
until acknowledgement or retention expiry. Older clients without the header
retain the previous consume-on-read behavior.

An identical compatible active Build can reuse work/private delivery. This does
not permanently prevent comparing the same file again later. Daily budgets,
per-requester admission and domain-level duplicate rules still apply.

## Retention and operator actions

Ordinary finished jobs clear their queue payloads according to retention rules.
Resumable interrupted/quarantined work retains the accepted encrypted payload and
committed checkpoints. It must not be cleaned up as an ordinary finished job.
Private delivery expires independently. See `job-queue.store.ts` for the bounded
retained-job, byte and attempt budgets.

Use the installed API image for read-only recovery status:

```bash
docker compose exec -T api node dist/queue/queue-control.js status
```

After diagnosing the cause, the same tool supports `quarantine UUID`, `retry UUID`
and `replay UUID`. Retry preserves checkpoints; replay is a deliberate new pass
under the installed handler. Do not invoke these blindly to bypass a version or
lease refusal. They are operator commands, not public HTTP endpoints.

## Updating

Use `node scripts/update-service.mjs`. It builds before activation, puts the edge
in explicit API maintenance, holds the shared admission gate and refuses to stop
an installation with queued, processing or projecting work. It backs up state,
runs migrations and provisioning and waits for health. PostgreSQL and its volumes
are not replaced. See [Operations](../operations.md).

## Code map

- Contracts: `packages/contracts/src/queue.ts`.
- Queue, leases and recovery: `apps/api/src/queue/`, `database/job-unit.ts`.
- Import planning: `players/player-import-plan.ts`, `prisma-player-import.ts`.
- Authenticated records: `import/streamed-envelope.ts`, `json-record-stream.ts`.
- Public JSON adaptation: `import/json-import.ts`.
- Web polling/receipt handling: `apps/web/src/features/queue/client.ts`.
- Standalone command-line client: `scripts/import-json.mjs` (`--job` resumes polling).

## Import diagnostics and owner notifications

Source admission failures distinguish `CAPTURE_CLIENT_UNRESOLVED` from
`CAPTURE_POOL_MISMATCH` and include bounded environment, distribution and install
status fields. Admission rules remain unchanged.

Accepted encrypted documents show progress through edits to their Telegram
caption. Status waits until the document has been delivered; internal operation
numbers and history remain in storage. Repeated source admission refusals for
the same requester, reason and UTC day update one diagnostic, even when a fresh
encrypted envelope has a different hash. Notification preferences and existing
missing-message handling still apply. Captions retain file integrity provenance
and fit Telegram's caption limit.

Coverage: `inspect-import.service.test.ts`, `notification-import-files.test.ts`.
