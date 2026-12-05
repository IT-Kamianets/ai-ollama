import { decodeToolName, defineProvider, detectSystem, encodeToolName, newId, type Message, type Provider, type SetupIO, type SystemInfo } from '@wawjs/ai-core';
import { client, type ClientOptions } from './client.js';
import { listModels, pullModel, recommendModels, type LocalModel } from './models.js';
import { detectOllama, installOllama, installPlan, startOllama } from './setup.js';

export interface OllamaOptions extends ClientOptions {
	/** A model name such as `qwen3:8b`, or `'auto'` to pick one that fits this computer. Default `'auto'`. */
	model?: string;
	/** For `'auto'`: the kind of work the agent does. Default `'general'`. */
	purpose?: 'general' | 'code';
	/** Model parameters such as `temperature` or `num_ctx`. */
	options?: Record<string, unknown>;
	/** How long the model stays loaded after a request, such as `'10m'`. */
	keepAlive?: string;
	/** For thinking models: whether the model thinks before answering. Thinking text is not shown. */
	think?: boolean | 'low' | 'medium' | 'high';
	/** Inject a system description (tests). Default: `detectSystem()` from ai-core. */
	system?: () => Promise<SystemInfo>;
}

type OllamaMessage = {
	role: 'system' | 'user' | 'assistant' | 'tool';
	content: string;
	tool_calls?: Array<{ function: { name: string; arguments: Record<string, unknown> } }>;
	tool_name?: string;
};

/** Turns ai-api-schema messages into Ollama chat messages. */
export function toOllamaMessages(system: string, messages: Message[]): OllamaMessage[] {
	const out: OllamaMessage[] = [];
	if (system) out.push({ role: 'system', content: system });
	for (const message of messages) {
		const text = message.content.flatMap((p) => (p.type === 'text' ? [p.text] : [])).join('\n');
		if (message.role === 'user') out.push({ role: 'user', content: text });
		else if (message.role === 'assistant') {
			const calls = message.content.flatMap((p) => (p.type === 'tool_call' ? [{ function: { name: encodeToolName(p.tool), arguments: p.input } }] : []));
			out.push({ role: 'assistant', content: text, ...(calls.length ? { tool_calls: calls } : {}) });
		} else {
			for (const part of message.content) {
				if (part.type === 'tool_result') {
					out.push({ role: 'tool', tool_name: encodeToolName(part.tool), content: part.isError ? `Error: ${part.output}` : part.output });
				}
			}
		}
	}
	return out;
}

const GB = 1024 ** 3;

/** The provider to pass to createAgent: local models through Ollama. */
export function ollama(options: OllamaOptions = {}): Provider {
	const requested = options.model ?? 'auto';
	const c = client(options);
	const getSystem = options.system ?? (() => detectSystem());
	let resolved: string | undefined = requested === 'auto' ? undefined : requested;

	/** For 'auto': the best recommended model that is already downloaded. */
	async function pickInstalled(): Promise<string | undefined> {
		const installed: LocalModel[] = await listModels(options);
		const names = new Set(installed.map((m) => m.name));
		const fits = recommendModels(await getSystem(), { purpose: options.purpose });
		return fits.find((m) => names.has(m.name))?.name;
	}

	return defineProvider({
		name: 'ollama',
		model: requested,

		/** The models downloaded on the Ollama server. */
		async models() {
			return (await listModels(options)).map((m) => ({ id: m.name, sizeBytes: m.sizeBytes }));
		},

		async *chat({ system, messages, tools, model, signal }) {
			let name = model && model !== 'auto' ? model : resolved;
			if (!name) {
				name = await pickInstalled();
				if (!name) throw new Error('No suitable Ollama model is downloaded. Run the agent setup to download one, or pass a model name.');
				resolved = name;
			}
			const response = await c.request('/api/chat', {
				signal,
				body: {
					model: name,
					messages: toOllamaMessages(system, messages),
					tools: tools.map((t) => ({ type: 'function', function: { name: encodeToolName(t.name), description: t.description, parameters: t.input } })),
					stream: true,
					...(options.options ? { options: options.options } : {}),
					...(options.keepAlive ? { keep_alive: options.keepAlive } : {}),
					...(options.think !== undefined ? { think: options.think } : {}),
				},
			});
			for await (const line of c.stream<{
				message?: { content?: string; tool_calls?: Array<{ id?: string; function: { name: string; arguments: unknown } }> };
				done?: boolean;
				prompt_eval_count?: number;
				eval_count?: number;
			}>(response)) {
				if (line.message?.content) yield { type: 'text', delta: line.message.content };
				for (const call of line.message?.tool_calls ?? []) {
					let input = call.function.arguments;
					if (typeof input === 'string') {
						try {
							input = JSON.parse(input);
						} catch {
							input = {};
						}
					}
					yield { type: 'tool_call', callId: call.id || newId('c'), tool: decodeToolName(call.function.name), input };
				}
				if (line.done && (line.prompt_eval_count !== undefined || line.eval_count !== undefined)) {
					yield { type: 'usage', inputTokens: line.prompt_eval_count ?? 0, outputTokens: line.eval_count ?? 0 };
				}
			}
		},

		/** First run: find or install Ollama, start it, and download a model that fits, asking before each step. */
		async setup(io: SetupIO) {
			let status = await detectOllama(options);
			if (!status.installed) {
				const plan = installPlan();
				if (!(await io.confirm(`Ollama runs the AI model on this computer and is not installed. Install it now with "${plan.display}"?`))) {
					throw new Error('Ollama is needed. Install it from https://ollama.com/download and start the agent again.');
				}
				await installOllama();
				status = await detectOllama(options);
			}
			if (!status.running) {
				io.info('Starting Ollama...');
				await startOllama(options);
			}

			const installed = await listModels(options);
			if (resolved) {
				if (installed.some((m) => m.name === resolved || m.name === `${resolved}:latest`)) return;
				if (!(await io.confirm(`The model ${resolved} is not downloaded. Download it now?`))) {
					throw new Error(`The model ${resolved} is needed. Download it with "ollama pull ${resolved}".`);
				}
				await pullModel(resolved, (p) => io.progress?.(`Downloading ${resolved}`, p.percent), options);
				return;
			}

			const already = await pickInstalled();
			if (already) {
				resolved = already;
				return;
			}
			const [best] = recommendModels(await getSystem(), { purpose: options.purpose });
			if (!best) throw new Error('No model in the catalog fits this computer (memory or disk). Pass a smaller model name.');
			const question = `Download the model ${best.name} (${(best.sizeBytes / GB).toFixed(1)} GB; ${best.reason})?`;
			if (!(await io.confirm(question))) throw new Error(`A model is needed. Download one with "ollama pull ${best.name}".`);
			await pullModel(best.name, (p) => io.progress?.(`Downloading ${best.name}`, p.percent), options);
			resolved = best.name;
		},
	});
}
