# AI.md: @wawjs/ai-ollama

For coding agents that use or change this package. People read `README.md`.

## What it is

The Ollama provider for `@wawjs/ai-core` (AI ITKP, layer Providers): run an agent on local models. It talks to
the Ollama server over HTTP, finds or installs Ollama on request, recommends models that fit the computer, and
downloads them. ESM only, Node.js 24, one dependency: `@wawjs/ai-core`.

## Public API

- `ollama(options?)`: the provider for `createAgent({ provider })`. Options: `model` (a name or `'auto'`, the
  default), `purpose` (`'general'` or `'code'`, for `'auto'`), `host`, `options` (`temperature`, `num_ctx`, ...),
  `keepAlive`, `think`. `provider.setup(io)` runs the first-run flow (`io.confirm`, `io.info`, `io.progress`).
  The provider also lists downloaded models through `models()`.
- `detectOllama()`: `{ installed, running, version, host }`. `installOllama()` and `installPlan()`: `winget` on
  Windows, Homebrew on macOS, the official script on Linux. `startOllama()` starts `ollama serve` and waits.
- `recommendModels(system, { purpose })`, `MODEL_CATALOG`: models that fit, best first. Pass `detectSystem()` from
  `ai-core`.
- `listModels()`, `pullModel(name, onProgress)`, `removeModel(name)`.
- `resolveHost()`, `DEFAULT_HOST`, `OllamaError`, `toOllamaMessages`, and the types.
- `packageName`: `'@wawjs/ai-ollama'`.

```ts
import { createAgent } from '@wawjs/ai-core';
import { ollama } from '@wawjs/ai-ollama';

const provider = ollama({ model: 'auto', purpose: 'code' });
await provider.setup?.({ confirm: askTheUser, info: console.log, progress: (l, p) => console.log(l, p) });
const agent = createAgent({ name: 'my-agent', provider });
```

## Rules for using it

- Never install Ollama or download a model without the user's consent: route every install and pull through
  `io.confirm`.
- The server address is the `host` option, then `OLLAMA_HOST`, then `http://127.0.0.1:11434`.
- Inference goes only through the `ai-core` provider interface (`defineProvider`). Hardware detection is
  `detectSystem()` from `ai-core`; do not detect it again here.
- Tool names are encoded for Ollama (`encodeToolName`) and decoded on the way back; keep both directions.

## Traps

- `MODEL_CATALOG` lists open models with tool calling, rough download sizes and a quality rank. Keep it current.
- A model fits when size plus 20% fits in 90% of video memory (NVIDIA), 60% of RAM on Apple silicon, or half of
  RAM on the CPU (slower), and the disk has room. GPU-capable models rank first, then quality.
- Tests use a fake Ollama server (`test/fake-ollama.js`); they never use the network or a real Ollama.
- Tests import from `dist/`: run `npm test` (it builds first).
