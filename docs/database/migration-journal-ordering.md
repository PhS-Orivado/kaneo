# Migration Journal Timestamp Ordering

## Background

Drizzle records each applied migration in the `drizzle.__drizzle_migrations`
table and stores the journal entry's `when` value as `created_at`. On startup,
the migrator only applies journal entries whose `when` timestamp is newer than
the newest `created_at` already recorded in the database.

This means journal entries must be strictly monotonically increasing in
`when`, in journal order. An entry with a `when` value that is older than an
entry a database has already applied is silently skipped on every startup.

## Incident

Migrations `0073_sprint_planning`, `0074_sprint_carry_over` and
`0075_multi_repo_integrations` were added to the journal with hand-picked
`when` values (`1791800000000`, `1791800000001`, `1791817861615`) that were
lower than `0072_instance_webhooks` (`1793132486358`).

Any database that had already applied migration `0072` therefore never applied
`0073`-`0075`. The runtime schema (Drizzle `schema.ts`) expects the columns
introduced by those migrations, which produced errors such as:

```
error: column externalLinkTable_integration.repository_key does not exist
```

The failing cron jobs were `deferred-issue-edits` and `deferred-label-fields`,
both of which join the `integration` table and select the multi-repository
columns introduced by `0075_multi_repo_integrations`.

## Fix

The `when` values of journal entries 73-75 were raised above the highest
previously recorded value and ordered monotonically:

| idx | tag | old `when` | new `when` |
| --- | --- | --- | --- |
| 73 | `0073_sprint_planning` | `1791800000000` | `1793132500000` |
| 74 | `0074_sprint_carry_over` | `1791800000001` | `1793132600000` |
| 75 | `0075_multi_repo_integrations` | `1791817861615` | `1793132700000` |

With timestamps above the recorded `created_at`, the migrator picks the
entries up again on the next API startup and applies them.

`0073_sprint_planning` and `0074_sprint_carry_over` were also rewritten to be
idempotent (`CREATE TABLE IF NOT EXISTS`, `ADD COLUMN IF NOT EXISTS`, guarded
constraints, `CREATE INDEX IF NOT EXISTS`), matching the style already used by
`0075_multi_repo_integrations`. This keeps the replay safe even for databases
that were partially repaired by hand.

## Known Remaining Anomalies

Journal entries 25 (`0025_early_owl`, `when` 1775156843372) and 26
(`0026_encrypt_notification_preference_secrets`, `when` 1775102400000) also
have `when` values lower than entry 24. Databases that were upgraded live
through migration 0024 may have skipped them as well. They were deliberately
left untouched here: `0026` rewrites secret material and replaying it is not
provably safe. If an older instance shows symptoms related to those schemas,
inspect `drizzle.__drizzle_migrations` for the affected database before
acting.

## Operator Notes

- No manual SQL is required. Restarting the kaneo-api container applies the
  previously skipped migrations automatically.
- When adding migrations by hand, either let `drizzle-kit generate` set the
  timestamp or make sure the `when` value in `apps/api/drizzle/meta/_journal.json`
  is higher than the previous entry's.
- If a database still reports `repository_key does not exist` after a restart,
  verify that the `drizzle.__drizzle_migrations` table's newest `created_at`
  is lower than `1793132700000` and inspect the startup logs for migration
  errors.

## Upstream Sync Renumbering (2026-11-09)

Upstream `usekaneo/kaneo` added migration `0073_thick_talisman` (`ALTER TABLE
"project" ADD COLUMN "include_subtasks" boolean DEFAULT true NOT NULL;`) at
journal index 73. This fork already owns migrations `0073_sprint_planning`
through `0075_multi_repo_integrations`, so during the upstream sync the
upstream migration was renumbered rather than overwriting the fork's entries:

| field | value |
| --- | --- |
| idx | 76 |
| tag | `0076_thick_talisman` |
| when | `1793798733016` (upstream's original timestamp) |
| SQL file | `apps/api/drizzle/0076_thick_talisman.sql` |
| snapshot | `apps/api/drizzle/meta/0076_snapshot.json`, `prevId` set to the fork's `0075` snapshot (`a80e0bca-5fca-4cb4-9f08-5e05ef365c49`) |

The `when` value `1793798733016` is upstream's unchanged timestamp; it is
higher than `0075_multi_repo_integrations` (`1793132700000`), so the journal's
monotonic ordering established by the fix above is preserved and existing
databases that applied 0075 will apply 0076 on the next API startup.

The historical `when` violations at entries 5-6 and 24-26 documented under
"Known Remaining Anomalies" are pre-existing on both sides of the sync and
were deliberately left untouched.

## Upstream Sync Renumbering (2026-11-29)

Upstream `usekaneo/kaneo` added four migrations at journal indexes 74-77
(`0074_repair_legacy_credential_accounts`, `0075_plugins`,
`0076_scheduled_job_occurrence`, `0077_durable_label_deletion_effects`). This
fork owns indexes 73-76, so the upstream migrations were renumbered rather
than overwriting the fork's entries:

| upstream tag | fork idx | fork tag | `when` (unchanged) |
| --- | --- | --- | --- |
| `0074_repair_legacy_credential_accounts` | 77 | `0077_repair_legacy_credential_accounts` | `1795806906994` |
| `0075_plugins` | 78 | `0078_plugins` | `1795859344312` |
| `0076_scheduled_job_occurrence` | 79 | `0079_scheduled_job_occurrence` | `1795859806847` |
| `0077_durable_label_deletion_effects` | 80 | `0080_durable_label_deletion_effects` | `1795863592749` |

The SQL files and `meta/` snapshots were renamed to match
(`0077`-`0080`), and the snapshot `prevId` chain was verified to link
unbroken from the fork's `0076_thick_talisman` snapshot through the four
renumbered upstream snapshots. All four `when` values are higher than
`0076_thick_talisman` (`1793798733016`), so journal monotonicity is
preserved and existing databases apply the new migrations on the next API
startup.

## Upstream Sync Renumbering (2026-11-30)

Upstream `usekaneo/kaneo` added `0078_tangled_integration` at journal index
78. This fork already owns indexes 77-80 (the renumbered upstream migrations
from 2026-11-29 plus the fork's own entries), so the new upstream migration
was renumbered rather than appended to the upstream numbering:

| upstream tag | fork idx | fork tag | `when` (unchanged) |
| --- | --- | --- | --- |
| `0078_tangled_integration` | 81 | `0081_tangled_integration` | `1795887239165` |

The SQL file and `meta/` snapshot were renamed to match
(`apps/api/drizzle/0081_tangled_integration.sql`,
`apps/api/drizzle/meta/0081_snapshot.json`), and the snapshot's `prevId`
(`2a82ac97-4053-4f14-9da8-9def1ea6dccb`) matches the fork's `0080` snapshot
`id`, keeping the chain unbroken. The `when` value is higher than
`0080_durable_label_deletion_effects` (`1795863592749`), so journal
monotonicity is preserved and existing databases apply the migration on the
next API startup.

## Upstream Sync Renumbering (2026-12-11)

Upstream `usekaneo/kaneo` added two migrations at journal indexes 79-80
(`0079_unique_workspace_roles`, `0080_reconcile_tangled_maintenance`). This
fork already owns indexes 77-81 (the renumbered upstream migrations from
2026-11-29 and 2026-11-30), so the new upstream migrations were renumbered
rather than taking the upstream numbering:

| upstream tag | fork idx | fork tag | `when` (unchanged) |
| --- | --- | --- | --- |
| `0079_unique_workspace_roles` | 82 | `0082_unique_workspace_roles` | `1796904338036` |
| `0080_reconcile_tangled_maintenance` | 83 | `0083_reconcile_tangled_maintenance` | `1796904340000` |

The SQL files and `meta/` snapshots were renamed to match
(`apps/api/drizzle/0082_unique_workspace_roles.sql`,
`apps/api/drizzle/0083_reconcile_tangled_maintenance.sql`,
`apps/api/drizzle/meta/0082_snapshot.json`,
`apps/api/drizzle/meta/0083_snapshot.json`), and the snapshot `prevId` chain
was verified to link unbroken: `0082`'s `prevId`
(`7faaa9af-6deb-4d16-88cb-d439e3423332`) matches the fork's `0081` snapshot
`id`, and `0083`'s `prevId` (`239cd84c-07a4-45d2-8792-3f5c32e0d81b`) matches
the `0082` snapshot `id`. Both `when` values are higher than
`0081_tangled_integration` (`1795887239165`), so journal monotonicity is
preserved and existing databases apply the new migrations on the next API
startup.

## Upstream Sync Renumbering (2026-12-14)

Upstream `usekaneo/kaneo` added a migration at journal index 81
(`0081_reconcile_253_maintenance`). This fork already owns indexes 77-83
(the renumbered upstream migrations from 2026-11-29, 2026-11-30 and
2026-12-11), so the new upstream migration was renumbered rather than
taking the upstream numbering:

| upstream tag | fork idx | fork tag | `when` (unchanged) |
| --- | --- | --- | --- |
| `0081_reconcile_253_maintenance` | 84 | `0084_reconcile_253_maintenance` | `1797178246224` |

The SQL file and `meta/` snapshot were renamed to match
(`apps/api/drizzle/0084_reconcile_253_maintenance.sql`,
`apps/api/drizzle/meta/0084_snapshot.json`), and the snapshot `prevId` chain
was verified to link unbroken: `0084`'s `prevId`
(`db51e741-d7a2-443f-b77f-d0c118505268`) matches the fork's `0083` snapshot
`id`. The `when` value (`1797178246224`) is higher than
`0083_reconcile_tangled_maintenance` (`1796904340000`), so journal
monotonicity is preserved and existing databases apply the migration on the
next API startup.

## Upstream Sync Renumbering (2026-12-26)

Upstream `usekaneo/kaneo` added a migration at journal index 82
(`0082_task_description_notifications`). This fork already owns indexes 77-84
(the renumbered upstream migrations from 2026-11-29, 2026-11-30, 2026-12-11
and 2026-12-14), so the new upstream migration was renumbered rather than
taking the upstream numbering:

| upstream tag | fork idx | fork tag | `when` (unchanged) |
| --- | --- | --- | --- |
| `0082_task_description_notifications` | 85 | `0085_task_description_notifications` | `1798255257174` |

The SQL file and `meta/` snapshot were renamed to match
(`apps/api/drizzle/0085_task_description_notifications.sql`,
`apps/api/drizzle/meta/0085_snapshot.json`), and the snapshot `prevId` chain
was verified to link unbroken: `0085`'s `prevId`
(`b0eba343-b781-46cb-8f00-335fead942fd`) matches the fork's `0084` snapshot
`id`. The `when` value (`1798255257174`) is higher than
`0084_reconcile_253_maintenance` (`1797178246224`), so journal monotonicity
is preserved and existing databases apply the migration on the next API
startup.

## Upstream Sync Renumbering (2026-12-27)

Upstream `usekaneo/kaneo` added a migration at journal index 83
(`0083_calendar_due_dates`). This fork already owns indexes 77-85
(the renumbered upstream migrations from 2026-11-29, 2026-11-30,
2026-12-11, 2026-12-14 and 2026-12-26), so the new upstream migration was
renumbered rather than taking the upstream numbering:

| upstream tag | fork idx | fork tag | `when` (unchanged) |
| --- | --- | --- | --- |
| `0083_calendar_due_dates` | 86 | `0086_calendar_due_dates` | `1798256298200` |

The SQL file and `meta/` snapshot were renamed to match
(`apps/api/drizzle/0086_calendar_due_dates.sql`,
`apps/api/drizzle/meta/0086_snapshot.json`), and the snapshot `prevId` chain
was verified to link unbroken: `0086`'s `prevId`
(`6e4c6458-f1c4-4dbf-a809-03d33563fbdf`) matches the fork's `0085` snapshot
`id`. The `when` value (`1798256298200`) is higher than
`0085_task_description_notifications` (`1798255257174`), so journal
monotonicity is preserved and existing databases apply the migration on the
next API startup.

## 2027-01-01 upstream sync

Upstream `usekaneo/kaneo` added two migrations at journal indexes 84 and 85
(`0084_luxuriant_deadpool` and `0085_deferred_label_fields_index`). This fork
already owns indexes 77-86 (the renumbered upstream migrations from
2026-11-29 through the `0086_calendar_due_dates` renumbering), so both new
upstream migrations were renumbered rather than taking the upstream
numbering:

| upstream tag | fork idx | fork tag | `when` (unchanged) |
| --- | --- | --- | --- |
| `0084_luxuriant_deadpool` | 87 | `0087_luxuriant_deadpool` | `1798425086518` |
| `0085_deferred_label_fields_index` | 88 | `0088_deferred_label_fields_index` | `1798719586506` |

The SQL files and `meta/` snapshots were renamed to match
(`apps/api/drizzle/0087_luxuriant_deadpool.sql`,
`apps/api/drizzle/0088_deferred_label_fields_index.sql`,
`apps/api/drizzle/meta/0087_snapshot.json`,
`apps/api/drizzle/meta/0088_snapshot.json`), and the snapshot `prevId` chain
was verified to link unbroken: `0087`'s `prevId`
(`8e27e949-012f-4a9c-bc15-4aa561321710`) matches the fork's `0086` snapshot
`id`, and `0088`'s `prevId` (`b380cd26-65d0-4bec-8d5f-ec6a8f5cd698`) matches
`0087`'s snapshot `id`. The `when` values are higher than
`0086_calendar_due_dates` (`1798256298200`), so journal monotonicity is
preserved and existing databases apply the migrations on the next API
startup.
