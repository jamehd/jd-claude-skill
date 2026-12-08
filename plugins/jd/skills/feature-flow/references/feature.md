# /jd:feature <ID or free text>

1. Read `paths.status`, every `feature.md`, `paths.scenarios`, `paths.owner_actions`.
2. Identify the feature:
   - An existing ID or alias → that feature.
   - Free text → create the next `NEW-NNN` feature from `templates/feature.md` with status `idea`,
     the request quoted verbatim in `brief.md`, and `order` after the last queued feature unless the
     owner named a position.
   - Unclear → ask one question and stop.
3. Check `needs`. Each ID is looked up among features and owner actions; an **unknown** ID →
   report it and stop. A need that is not done → report what is missing, propose an order, stop.
   Exception: a feature need in `building` or `acceptance` allows drafting (never building).
4. Write `pluginVersion` in `feature.md` at draft from `<plugin>/.claude-plugin/plugin.json` (`<plugin>` is two folders above
   this skill). Draft `brief.md` and `acceptance.md` from the templates. If a `brief.md` already exists,
   keep its content (goal, checks, "Delivers", needs) and merge it into the template structure
   instead of overwriting it.
   - Use the owner's words, the design docs in `paths.design_docs`, and existing scenarios.
   - Scenarios must be observable in `acceptance.environment`, with timing where it matters.
   - Find features that touch the same behaviour; add intersection scenarios; list them under
     Overlaps.
   - Fill "Quality budgets" (see `quality.md`): numeric budgets for latency, resources and
     stability on every user-facing path, long-running process and money path, each with its
     condition and the action that measures it; otherwise "none" with the reason. Add one
     `<ID>-Q<n>` row per budget to `acceptance.md`. A budget whose earlier measurement is above
     `quality.headroom_pct` of its limit goes under Open questions (`quality.md`).
   - Long soak gate: `release` unless the owner asks for `merge`. With
     `quality.heavy_measurements: release`, every budget row measured by `test_load` or `test_soak`
     is marked as measured at release and the gate is always `release`. When the feature touches money,
     shared or legacy data, name the feature flag or switch that keeps it off in production until
     its release gate passes, or write that the project has none.
   - Set the risk tier and its reason, and the suite (`gate`, `nightly` or `owner`) of every scenario
     and budget (`tiers.md`). Fill `Modules` for every new scenario: the repository paths or globs of
     the code it exercises (handlers, services, screens, and the shared helpers it relies on), so
     `tools/impact` reruns it when a later task changes them. A scenario that must observe a long real-time wait gets a scaled `gate`
     version and the real-time check in `nightly`. A scenario that needs the acceptance
     environment's real data is in suite `owner` (Automated test: `owner check`); cover the same
     behaviour on test data with a `gate` or `nightly` scenario where possible.
   - Fill "Existing systems and design options" when the feature reads from, writes to, runs
     beside or changes the behaviour of a system that is already in use (a legacy service, its
     database, an installed client, a third-party integration). For the integration point, give
     two or three real options (for example: read its database, receive events from it, change it
     to call the new system), each with what changes in the existing system, the load it adds,
     what breaks if the new system is down, and how it is rolled back. Recommend one. An option
     that puts the new system in the path of something that works today must say so plainly.
     Write "none" only when no existing system is involved.
   - Write the try-it guide in `acceptance.md`, in `language.owner`, for `acceptance.environment` and the owner's own
     accounts there, `owner` scenarios first. Name the scenarios one owner account cannot cover
     there (for example a second role or a state the real data lacks) and say that the automated
     suite covers them instead.
   - Size check: more than `limits.feature_new_scenarios` new scenarios → split into features that
     can each be accepted alone, and offer the split under Open questions.
   - List every owner step (accounts, credentials, devices, real sites) under "Owner steps" with
     the step it blocks, so the owner can prepare them at approval.
   - Every decision the docs do not settle goes under Open questions with a recommendation.
   - Use superpowers:brainstorming as self Q&A only; do not run its interactive questions.
5. Add the scenario IDs to `paths.scenarios` with state `proposed`.
6. Set `brief-review` in `feature.md` and the status file, and append the `brief` `wait` flow
   event (Gate A). The `brief` `start` event is appended when drafting begins (`events.md`).
7. Reply in `language.owner`: goal, risk tier, the recommended design option for any existing
   system and what it changes there, scenarios in plain words, owner steps, open questions; ask
   for an explicit approval or corrections.

Every owner correction before approval adds a row to `## Brief revisions` in `feature.md`
(round 1, 2, … per owner correction round, date, the correction, a slug from `references/reasons.md`).

On explicit approval (words, or the owner typing `/jd:build <ID>`): write
`Approved by owner: <date>` in the brief and `approvedAt` in `feature.md`, set this feature's
scenarios to `approved`, append the `brief` `resume` flow event, and continue with `build.md` if asked.
