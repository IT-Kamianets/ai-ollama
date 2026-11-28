/** A small client for the Ollama REST API, on the built-in fetch. */

export const DEFAULT_HOST = 'http://127.0.0.1:11434';

/** The Ollama server address: the option, then OLLAMA_HOST, then the default. */
export function resolveHost(host?: string): string {
	let value = host ?? process.env.OLLAMA_HOST ?? DEFAULT_HOST;
	if (!/^https?:\/\//.test(value)) value = `http://${value}`;
	value = value.replace('://0.0.0.0', '://127.0.0.1');
	return value.replace(/\/+$/, '');
}

export class OllamaError extends Error {
	constructor(
		message: string,
		readonly status?: number,
	) {
		super(message);
		this.name = 'OllamaError';
	}
}

export interface ClientOptions {
	host?: string;
	fetch?: typeof fetch;
}

export function client(options: ClientOptions = {}) {
	const host = resolveHost(options.host);
	const doFetch = options.fetch ?? fetch;

	async function request(path: string, init: { method?: string; body?: unknown; signal?: AbortSignal; timeoutMs?: number } = {}) {
		const signals = [init.signal, init.timeoutMs ? AbortSignal.timeout(init.timeoutMs) : undefined].filter(Boolean) as AbortSignal[];
		let response: Response;
		try {
			response = await doFetch(`${host}${path}`, {
				method: init.method ?? (init.body === undefined ? 'GET' : 'POST'),
				headers: init.body === undefined ? undefined : { 'content-type': 'application/json' },
				body: init.body === undefined ? undefined : JSON.stringify(init.body),
				signal: signals.length ? AbortSignal.any(signals) : undefined,
			});
		} catch (error) {
			if ((error as Error).name === 'AbortError' && init.signal?.aborted) throw error;
			throw new OllamaError(`Ollama is not reachable at ${host}. Is it running?`);
		}
		if (!response.ok) {
			let message = `${response.status} ${response.statusText}`;
			try {
				const body = (await response.json()) as { error?: string };
				if (body.error) message = body.error;
			} catch {
				// Not JSON; keep the status line.
			}
			throw new OllamaError(`Ollama: ${message}`, response.status);
		}
		return response;
	}

	/** Reads a newline-delimited JSON stream; throws on an `error` line. */
	async function* stream<T>(response: Response): AsyncGenerator<T> {
		if (!response.body) return;
		const decoder = new TextDecoder();
		let buffer = '';
		for await (const bytes of response.body as unknown as AsyncIterable<Uint8Array>) {
			buffer += decoder.decode(bytes, { stream: true });
			let newline: number;
			while ((newline = buffer.indexOf('\n')) >= 0) {
				const line = buffer.slice(0, newline).trim();
				buffer = buffer.slice(newline + 1);
				if (line) yield parseLine<T>(line);
			}
		}
		const rest = (buffer + decoder.decode()).trim();
		if (rest) yield parseLine<T>(rest);
	}

	function parseLine<T>(line: string): T {
		const value = JSON.parse(line) as T & { error?: string };
		if (value.error) throw new OllamaError(`Ollama: ${value.error}`);
		return value;
	}

	return { host, request, stream };
}

export type Client = ReturnType<typeof client>;
