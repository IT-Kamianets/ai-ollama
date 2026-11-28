import { createServer } from 'node:http';

/**
 * A fake Ollama server: /api/version, /api/tags, /api/chat (scripted answers), /api/pull, /api/delete.
 * `chatAnswers` is a list of answers; each answer is a list of stream lines.
 */
export async function fakeOllama({ models = [], chatAnswers = [], pullLines, version = '0.40.15' } = {}) {
	const requests = [];
	const state = { models: [...models] };
	const server = createServer(async (req, res) => {
		let body = '';
		for await (const chunk of req) body += chunk;
		const json = body ? JSON.parse(body) : undefined;
		requests.push({ method: req.method, url: req.url, body: json });
		const send = (status, value) => {
			res.writeHead(status, { 'content-type': 'application/json' });
			res.end(JSON.stringify(value));
		};
		const stream = (lines) => {
			res.writeHead(200, { 'content-type': 'application/x-ndjson' });
			for (const line of lines) res.write(`${JSON.stringify(line)}\n`);
			res.end();
		};
		if (req.url === '/api/version') return send(200, { version });
		if (req.url === '/api/tags') {
			return send(200, { models: state.models.map((name) => ({ name, model: name, size: 5e9, details: { family: 'qwen3', parameter_size: '8B', quantization_level: 'Q4_K_M' } })) });
		}
		if (req.url === '/api/chat') {
			if (!state.models.includes(json.model)) return send(404, { error: `model "${json.model}" not found, try pulling it first` });
			return stream(chatAnswers.shift() ?? [{ message: { role: 'assistant', content: '' }, done: true }]);
		}
		if (req.url === '/api/pull') {
			state.models.push(json.model);
			return stream(
				pullLines ?? [
					{ status: 'pulling manifest' },
					{ status: 'pulling a1', digest: 'a1', total: 1000 },
					{ status: 'pulling a1', digest: 'a1', total: 1000, completed: 500 },
					{ status: 'pulling b2', digest: 'b2', total: 1000, completed: 1000 },
					{ status: 'pulling a1', digest: 'a1', total: 1000, completed: 1000 },
					{ status: 'verifying sha256 digest' },
					{ status: 'success' },
				],
			);
		}
		if (req.url === '/api/delete' && req.method === 'DELETE') {
			if (!state.models.includes(json.model)) return send(404, { error: 'model not found' });
			state.models = state.models.filter((m) => m !== json.model);
			res.writeHead(200);
			return res.end();
		}
		send(404, { error: 'not found' });
	});
	await new Promise((r) => server.listen(0, '127.0.0.1', r));
	const host = `http://127.0.0.1:${server.address().port}`;
	return { host, requests, state, close: () => new Promise((r) => server.close(r)) };
}

const GB = 1024 ** 3;

/** A described computer for recommendation tests. */
export const machine = ({ ram = 32, vram = 0, disk = 500, apple = false } = {}) => ({
	os: { platform: apple ? 'darwin' : 'win32', arch: apple ? 'arm64' : 'x64', release: '10' },
	cpu: { model: 'cpu', cores: 8 },
	memory: { totalBytes: ram * GB, freeBytes: ram * GB * 0.5 },
	disk: { path: '/', freeBytes: disk * GB, totalBytes: disk * 2 * GB },
	gpus: vram ? [{ name: 'NVIDIA GeForce RTX', vendor: 'nvidia', vramBytes: vram * GB }] : apple ? [{ name: 'Apple M3', vendor: 'apple' }] : [],
	unifiedMemory: apple,
});
