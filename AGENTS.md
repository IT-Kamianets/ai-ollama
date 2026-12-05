# Agent Guide: ai-ollama

`ai-ollama` is the **Providers** package of the IT Kamianets AI Framework (AI ITKP):
Local models through Ollama: detect, install, configure, recommend, download, update, remove and run models.

The framework documentation is the source of truth for what this package does:

- Package page: https://ai.itkamianets.com/packages/ai-ollama
- All packages, as Markdown for agents: https://ai.itkamianets.com/packages.md
- Architecture: https://ai.itkamianets.com/docs/architecture
- Security: https://ai.itkamianets.com/docs/security

Status: 0.1.2 (on npm as `@wawjs/ai-ollama`; 0.1.2 lists the downloaded models through the provider's `models()`). Provider, detection, recommendations, pull, remove, install and setup work, tested
against a fake Ollama server (`test/fake-ollama.js`). Not yet tried against a real Ollama.

## Source map

| File | What it holds |
|---|---|
| `src/provider.ts` | `ollama()`: the provider (chat with tools over `/api/chat`), `'auto'` model choice, `setup`; `toOllamaMessages`. |
| `src/models.ts` | `listModels`, `pullModel`, `removeModel`, `MODEL_CATALOG`, `recommendModels`. |
| `src/setup.ts` | `detectOllama`, `installPlan`, `installOllama`, `startOllama`. |
| `src/client.ts` | The REST client on `fetch`: host resolution, errors, NDJSON streams. |

## Stack and commands

- Node.js 24 LTS, TypeScript 7, ESM only, as few runtime dependencies as possible.
- `npm test` builds `src/` to `dist/` and runs `node --test` on `test/**/*.test.js`. Tests import from `dist/`.
- CI (`.github/workflows/ci.yml`) runs `npm test` on every push to `master` and on pull requests.
- Published to npm as `@wawjs/ai-ollama` when the owner asks for a release; no tags or GitHub releases. `ai-core` comes from npm (`^0.3.0 || ^0.4.0`).
- Check Ollama API details in the current Ollama docs (`docs/api.md` in the Ollama repository) before changing the client.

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
- Tool names go to Ollama encoded (`encodeToolName`) and come back decoded.
- Keep `MODEL_CATALOG` current: open models with tool calling, rough download sizes, a quality rank.

## Next steps

- Try the provider and setup against a real Ollama on Windows, macOS and Linux.
- Read model capabilities from `/api/show` to warn when a chosen model has no tool support.

## Writing and commits

- Never use the em dash in any text: code, comments, docs or commit messages.
- Commit messages carry no Co-Authored-By or other AI attribution.
- When the API or status changes, update the catalog of the site repository
  (https://github.com/IT-Kamianets/ai.itkamianets.com, `src/data/catalog/packages.json` and `src/i18n/ua.json`) and the package docs
  in webart-work.
