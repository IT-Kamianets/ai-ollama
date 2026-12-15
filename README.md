# ai-ollama

Local models through [Ollama](https://ollama.com) for the
[IT Kamianets AI Framework](https://ai.itkamianets.com) (AI ITKP): detect, install, recommend,
download, update, remove and run models. Layer **Providers**.

> Status: **0.1.1**, on npm as `@wawjs/ai-ollama`. The provider (streaming chat with tool calls), detection, model recommendations,
> download with progress, removal, installation and first-run setup work and are tested against a fake
> Ollama server. Not yet tried against a real Ollama install.

Ollama runs open models on the user's own computer, so an agent works offline and the user's data stays
there. No SDK: the package talks to the Ollama REST API with the built-in `fetch`.

## Install


```bash
npm install @wawjs/ai-ollama
```

Requires Node.js 24, [`@wawjs/ai-core`](https://github.com/IT-Kamianets/ai-core), and Ollama on the agent host
(the setup can install it when the user agrees).

## Use it

```ts
import { createAgent } from '@wawjs/ai-core';
import { ollama } from '@wawjs/ai-ollama';

const provider = ollama({ model: 'auto' });
const agent = createAgent({ name: 'my-agent', provider });

await provider.setup?.({
	confirm: async (question) => askTheUser(question), // never install or download without a yes
	info: console.log,
	progress: (label, percent) => console.log(`${label}: ${percent}%`),
});
await agent.chat();
```

With `model: 'auto'` (the default) the provider uses the best downloaded model that fits this computer;
`setup` finds or installs Ollama, starts it, and downloads a recommended model, asking before each step.

## API

| API | What it does |
|---|---|
| `ollama(options)` | The provider for `createAgent`. Options: `model` (a name or `'auto'`), `purpose` (`'general'` or `'code'`, for `'auto'`), `host`, `options` (such as `temperature`, `num_ctx`), `keepAlive`, `think`. |
| `provider.setup(io)` | First run: install, start, download, each after `io.confirm`. |
| `detectOllama()` | `{ installed, running, version, host }`. |
| `installOllama()` / `installPlan()` | Installs Ollama: `winget` on Windows, Homebrew on macOS, the official script on Linux. Only after the user agrees. |
| `startOllama()` | Starts `ollama serve` in the background and waits until it answers. |
| `recommendModels(system, { purpose })` | Models from `MODEL_CATALOG` that fit, best first, with where they run (GPU, unified memory, CPU) and why. Takes `detectSystem()` from `ai-core`. |
| `listModels()` | The downloaded models. |
| `pullModel(name, onProgress)` | Downloads or updates a model; progress is `{ status, percent, completedBytes, totalBytes }` over all layers. |
| `removeModel(name)` | Removes a downloaded model. |

The server address is the `host` option, then `OLLAMA_HOST`, then `http://127.0.0.1:11434`.

## How models are recommended

A model fits when its size plus 20% fits in 90% of the video memory (NVIDIA through `nvidia-smi`), in 60%
of the RAM on Apple silicon (unified memory), or, slower, in half of the RAM on the CPU; and the disk has
room for it. Models that run on the GPU come first, then by quality. `MODEL_CATALOG` lists open models
with tool calling (Qwen 3, Llama 3.2, gpt-oss, Qwen 3 Coder) and their rough sizes; update it as better
models appear.

## Development

```bash
npm install
npm test   # builds and runs node --test against a fake Ollama server (test/fake-ollama.js)
```

## Contributing

Every change ships through a pull request with a changeset. Merging the "chore(release): publish" pull
request that Changesets opens publishes to npm with provenance. See [CONTRIBUTING.md](CONTRIBUTING.md). For
coding agents, see [AI.md](AI.md); breaking changes are in [BREAKING.md](BREAKING.md).

## License

MIT
