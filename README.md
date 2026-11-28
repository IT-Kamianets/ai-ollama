# ai-ollama

Local models through Ollama: detect, install, configure, recommend, download, update, remove and run models.

Part of the [IT Kamianets AI Framework](https://ai.itkamianets.com) (AI ITKP), layer **Providers**.
Package page: https://ai.itkamianets.com/packages/ai-ollama

> Status: **initialized**. The repository, build, tests and CI are set up; the API below is planned
> and not written yet. Names and APIs may still change. Not published to npm yet.

Ollama runs open models on the user's own computer, so an agent works offline and the user's data stays there. `ai-ollama` finds Ollama or installs it when the user agrees, recommends a model that fits the CPU, GPU, RAM and disk that `ai-core` detects, downloads and updates it, and implements the `ai-core` provider interface for inference.

## Planned API

| API | What it does |
|---|---|
| `ollama(options)` | The provider to pass to `createAgent`: model name or `'auto'`, host and options. |
| `detectOllama()` | Whether Ollama is installed and running, and its version. |
| `installOllama()` | Installs Ollama for this OS. Call it only after the user agrees. |
| `recommendModels(system)` | Models that fit this computer, best first. |
| `pullModel(name, onProgress) / removeModel(name)` | Downloads or updates a model with progress, or removes it. |

## Depends on / used by

- Depends on: `ai-core`
- Used by: `ai-constructor-cli`

## Development

Node.js 24 LTS, TypeScript, ESM only.

```bash
npm install
npm test      # builds to dist/ and runs node --test
```

To work on it next to an agent, clone it, `npm link` it and link it in the agent
(see [Build an agent](https://ai.itkamianets.com/docs/build-an-agent)).

## License

MIT
