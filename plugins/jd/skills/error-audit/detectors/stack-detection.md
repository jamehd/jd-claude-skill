# Stack Detection Rules

The skill detects which stacks are present in the target project. Detection determines which `patterns/<stack>/` folders run.

## Rules (evaluated in order)

### Node.js
- File exists: `package.json`
- -> Mark stack `nodejs` present

#### Node.js framework sub-detection (from `package.json` `dependencies` + `devDependencies`)
- `@nestjs/*` -> `nodejs/nestjs`
- `express` -> `nodejs/express`
- `fastify` -> `nodejs/fastify`
- (Multiple may apply; all matching pattern files run.)

### Go
- File exists: `go.mod`
- -> Mark stack `go` present

### Frontend
- `package.json` deps include `react` or `react-dom` -> `frontend/react`
- `package.json` deps include `vue` -> `frontend/vue`
- `package.json` deps include `next` -> `frontend/nextjs` (also implies React)
- `package.json` deps include `@vue/cli-service` or `nuxt` -> `frontend/vue` (Nuxt implies Vue)

### Flutter / Dart
- File exists: `pubspec.yaml` AND at least one `*.dart` file under `lib/` (`rg --files -t dart lib`)
- `pubspec.yaml` `dependencies` contains `flutter:` with `sdk: flutter` -> `flutter/app`
- Otherwise -> `flutter/dart` (pure Dart package, CLI or server: no widgets, no `runApp`)
- Record HTTP client sub-flags from `dependencies`: `dio` -> `flutter/dio`, `http` -> `flutter/http` (informational; `07-*` covers both)

### Monorepo / polyglot repo
A repo is a monorepo when ANY of the following holds:
- `package.json` contains `"workspaces"` field
- root `pubspec.yaml` contains a `workspace:` list (Dart pub workspaces) or `melos.yaml` exists (Melos)
- `go.work` exists
- stack manifests exist below the root, e.g. `backend/go.mod` + `mobile/customer/pubspec.yaml` + `mobile/driver/pubspec.yaml`

Find nested manifests with:
```
rg --files -g 'package.json' -g 'go.mod' -g 'pubspec.yaml' -g '!**/node_modules/**' -g '!**/.dart_tool/**' -g '!**/build/**' -g '!**/ios/.symlinks/**' -g '!**/ios/Pods/**' -g '!**/.pub-cache/**' -g '!**/vendor/**'
```
- Each directory holding a manifest is a workspace (the root counts only if it has sources of its own)
- Skip Flutter plugin `example/` apps and `packages/*/example/` unless the user includes them at the confirmation gate
- For each workspace path, run detection recursively and run its stack patterns with the workspace as the ripgrep working directory
- Report per-workspace + aggregate

## Output format

```json
{
  "stacks": [
    { "id": "nodejs", "frameworks": ["nestjs"] },
    { "id": "frontend", "frameworks": ["react"] }
  ],
  "monorepo": false,
  "workspaces": []
}
```

For monorepo:

```json
{
  "stacks": [],
  "monorepo": true,
  "workspaces": [
    { "path": "packages/api", "stacks": [{ "id": "nodejs", "frameworks": ["nestjs"] }] },
    { "path": "packages/web", "stacks": [{ "id": "frontend", "frameworks": ["react"] }] }
  ]
}
```

Polyglot repo (Go backend + two Flutter apps):

```json
{
  "stacks": [],
  "monorepo": true,
  "workspaces": [
    { "path": "backend", "stacks": [{ "id": "go", "frameworks": [] }] },
    { "path": "mobile/customer", "stacks": [{ "id": "flutter", "frameworks": ["app", "dio"] }] },
    { "path": "mobile/driver", "stacks": [{ "id": "flutter", "frameworks": ["app", "http"] }] }
  ]
}
```

## Patterns folder mapping

| Detected stack | Pattern folder run |
|----------------|--------------------|
| `nodejs` | `patterns/nodejs/01-*`, `02-*`, `03-*` (always) |
| `nodejs/express` | `patterns/nodejs/04-express.md` |
| `nodejs/nestjs` | `patterns/nodejs/05-nestjs.md` |
| `nodejs/fastify` | `patterns/nodejs/06-fastify.md` |
| `go` | `patterns/go/*` |
| `frontend/react` | `patterns/frontend/01-*`, `04-*`, `05-*` |
| `frontend/vue` | `patterns/frontend/02-*`, `04-*`, `05-*` |
| `frontend/nextjs` | `patterns/frontend/01-*`, `03-*`, `04-*`, `05-*` |
| `flutter/app` | `patterns/flutter/*` |
| `flutter/dart` | `patterns/flutter/01-*`, `02-*`, `03-*`, `06-*`, `07-*` |
| (any stack) | `patterns/_common/*` always run |

The `flutter/*` patterns use `rg -P` (PCRE2). If `rg --pcre2-version` fails, log those commands to `raw/skipped-patterns.json` and warn in the report.

## No-stack fallback

If NO supported stack is detected:
- Run `patterns/_common/*` only
- Include warning in report: "No supported stack detected (Node.js, Go, frontend, or Flutter/Dart). Stack-specific patterns skipped. Detected: <list any files seen>."
