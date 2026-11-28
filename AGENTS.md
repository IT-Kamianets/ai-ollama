# Agent Guide: ai-ollama

`ai-ollama` is the **Providers** package of the IT Kamianets AI Framework (AI ITKP):
Local models through Ollama: detect, install, configure, recommend, download, update, remove and run models.

The framework documentation is the source of truth for what this package does:

- Package page: https://ai.itkamianets.com/packages/ai-ollama
- All packages, as Markdown for agents: https://ai.itkamianets.com/packages.md
- Architecture: https://ai.itkamianets.com/docs/architecture
- Security: https://ai.itkamianets.com/docs/security

Status: initialized. `src/index.ts` only exports `packageName`; the planned API is in `README.md`.

## Stack and commands

- Node.js 24 LTS, TypeScript 7, ESM only, as few runtime dependencies as possible.
- `npm test` builds `src/` to `dist/` and runs `node --test` on `test/**/*.test.js`. Tests import from `dist/`.
- CI (`.github/workflows/ci.yml`) runs `npm test` on every push to `master` and on pull requests.
- Release: set `version` in `package.json`, push an annotated tag `vX.Y.Z`, create a GitHub release with
  notes. `.github/workflows/publish.yml` publishes to npm with provenance when the `NPM_TOKEN` secret exists.

## Framework rules

- Layers, from generic to specific: schemas (`ai-*-schema`), core (`ai-core`), providers (`ai-<provider>`),
  integrations (`ai-<service>`), constructors (`ai-constructor-*`), agent packages (`<agent>-*`).
  Each layer uses only the layers above it.
- Depends on: `ai-core`. Add a framework dependency only when code first uses it.
- Every tool declares what it touches; the user approves privileged actions.
- Secrets stay on the agent host and never reach the model or apps.

## Rules for this package

- Never install Ollama or download a model without the user's consent.
- Implement inference only through the `ai-core` provider interface (`defineProvider`).
- Use `detectSystem()` from `ai-core` for hardware info instead of detecting it again.

## Next steps

- Provider for chat and tool calls against a running Ollama.
- Detection and status (`detectOllama`).
- Model recommendations by RAM, video memory, free disk and tool support.
- Download, update and remove with progress; installation on Windows, macOS and Linux.

## Writing and commits

- Never use the em dash in any text: code, comments, docs or commit messages.
- Commit messages carry no Co-Authored-By or other AI attribution.
- When the API or status changes, update the catalog of the site repository
  (https://github.com/IT-Kamianets/ai.itkamianets.com, `src/data/catalog/packages.json` and `src/i18n/ua.json`) and the package docs
  in webart-work.
