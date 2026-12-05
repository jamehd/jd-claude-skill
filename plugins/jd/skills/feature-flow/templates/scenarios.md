# Scenario catalogue

Every acceptance scenario in the project. `active` scenarios stay in the regression suite forever:
suite `gate` runs in every build, suite `nightly` runs nightly and in builds of its own feature,
suite `owner` is checked by the owner at Gate B in the acceptance environment (no automated test).
States: `proposed` (brief awaiting approval), `approved` (brief approved, feature not yet
accepted), `active` (feature accepted), `changed` (replaced with owner approval; points to the new
ID), `retired` (removed with owner approval).

Quality budget rows (`<ID>-Q<n>`) live here too; their summary states the budget and the action.

`Modules` lists, comma-separated, the repository paths or globs of the code a scenario exercises.
`tools/impact` maps a task's changed files to scenarios through it (and through `impact.shared_paths`
and `impact.always_full` in `project.yaml`), so a task reruns the scenarios of other features it
may break. A scenario with an empty `Modules` is selected only when the whole gate suite is.

| Scenario | Feature | Summary | State | Suite | Modules | Automated test |
|---|---|---|---|---|---|---|
