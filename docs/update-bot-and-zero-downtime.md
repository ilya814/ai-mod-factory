# Update Bot and safe platform releases

## Purpose

The Update Bot keeps AI Mod Factory's compatibility catalogue current without blindly changing production code. It monitors Minecraft Java and Bedrock release metadata and the supported loader/API ecosystems, then proposes and validates compatibility updates.

## Update sources

- Minecraft Java release metadata and version manifest.
- Minecraft Bedrock release/version metadata from official sources where available.
- Forge, NeoForge and Fabric loader/API release metadata.
- Bedrock Script API and pack-format compatibility metadata.
- Security advisories and dependency updates for the platform itself.

Every discovered version is stored as a candidate with its source URL, discovery timestamp, version identifier and checksum or source revision when available. A newly discovered version is not automatically marked as supported.

## Candidate pipeline

1. Detect a new version or relevant dependency release.
2. Create an isolated update candidate and preserve the current compatibility catalogue.
3. Update version metadata and only the code adapters that need changes.
4. Run static checks, dependency checks, unit tests and the available Java/Bedrock validation matrix.
5. Build representative sample projects for each affected loader/platform.
6. Run dedicated-server or pack-import checks when a suitable runtime exists.
7. Record unavailable gameplay checks as `not_run`; never convert them into passes.
8. Generate a report listing changed files, compatibility evidence, failures and limitations.
9. Promote only after all required gates pass. Otherwise keep the candidate pending and leave production unchanged.

## Protecting active users and their projects

- User projects and uploads live in Supabase, never on the web service's ephemeral local filesystem.
- Project writes use versions/ETags or equivalent optimistic concurrency checks. An update must not overwrite a newer user edit.
- Autosave and explicit snapshots protect in-progress editor work.
- Build jobs and update jobs are separate, persisted jobs. A platform update must not cancel or mutate a user's build.
- Database changes follow expand-migrate-contract: deploy backward-compatible schema additions first, migrate data, then remove old fields only in a later release.
- API changes remain backward compatible across the rollout window.
- Before a release, save a database migration checkpoint and the previous application artifact/commit.
- Deploy to a staging or preview environment first. Run health checks and smoke tests before promotion.
- Promote using the host's supported atomic/rolling deployment mechanism. If the host cannot guarantee a safe switch, do not claim zero downtime; schedule a maintenance window and preserve all user work.
- Monitor health, error rates and build failures after promotion. Automatically roll back the application release if critical health checks fail; do not roll back user project data.
- Keep an append-only update history with source, candidate, test report, approver/policy, deployment result and rollback details.

## Minecraft support policy

- Java support starts at 1.7.10 and extends to the newest version for which the selected loader and required APIs can actually be built and validated.
- Forge, NeoForge and Fabric compatibility is tracked independently. A new Minecraft release is not considered supported merely because its version number exists.
- The user's existing Java main mod remains a separate dependency. Its coordinates/API and compatible versions must be configured per project; the Update Bot must never recreate that mod.
- Bedrock support is tracked independently by game version, pack format and Script API capability. No Java main-mod dependency applies to Bedrock.
- If an upstream version has no compatible loader/API release yet, show it as detected or pending, not supported.

## Free-hosting constraints

Render Free web services can sleep after 15 minutes without inbound traffic and take about a minute to wake. Free Render does not offer background workers or cron jobs. Therefore the Update Bot must not depend on a continuously running Render worker. Scheduled discovery can run from GitHub Actions or another explicitly configured scheduler, while durable state remains in Supabase. Discord interactions need an always-available HTTP endpoint or a host that can meet Discord's interaction response deadline; a sleeping Render Free service alone cannot guarantee that.

## Operational defaults

- Discovery may be automatic; production promotion is gated by validation.
- Never deploy an update that has failed required checks.
- Never overwrite, delete or migrate user project files as part of a platform release.
- Retain the previous known-good release and provide one-click rollback.
- Clearly separate `detected`, `candidate`, `validated`, `supported`, `deployed` and `rolled_back` states.