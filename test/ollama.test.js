import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { createAgent, defineTool } from '@wawjs/ai-core';
import {
	ollama,
	toOllamaMessages,
	listModels,
	pullModel,
	removeModel,
	detectOllama,
	recommendModels,
	installPlan,
	installOllama,
	resolveHost,
	packageName,
} from '../dist/index.js';
import { fakeOllama, machine } from './fake-ollama.js';

const line = (content, extra = {}) => ({ model: 'qwen3:8b', message: { role: 'assistant', content, ...extra }, done: false });
const done = { model: 'qwen3:8b', message: { role: 'assistant', content: '' }, done: true, done_reason: 'stop', prompt_eval_count: 120, eval_count: 9 };

test('the entry point exports the package name', () => assert.equal(packageName, '@wawjs/ai-ollama'));

test('resolveHost: option, OLLAMA_HOST, default', () => {
	assert.equal(resolveHost('http://box:11434/'), 'http://box:11434');
	assert.equal(resolveHost('0.0.0.0:11434'), 'http://127.0.0.1:11434');
	const saved = process.env.OLLAMA_HOST;
	delete process.env.OLLAMA_HOST;
	assert.equal(resolveHost(), 'http://127.0.0.1:11434');
	if (saved !== undefined) process.env.OLLAMA_HOST = saved;
});

test('an agent chats and calls tools through the Ollama provider', async () => {
	const server = await fakeOllama({
		models: ['qwen3:8b'],
		chatAnswers: [
			[line('Let me read it. '), line('', { tool_calls: [{ function: { name: 'notes__read', arguments: { id: '7' } } }] }), done],
			[line('It says '), line('buy milk.'), done],
		],
	});
	try {
		const readNote = defineTool({
			name: 'notes.read',
			description: 'Reads a note.',
			input: { type: 'object', properties: { id: { type: 'string' } }, required: ['id'] },
			access: ['read'],
			run: ({ id }) => `note ${id}: buy milk`,
		});
		const agent = createAgent({ name: 'notes', provider: ollama({ host: server.host, model: 'qwen3:8b', options: { temperature: 0 }, keepAlive: '10m' }), tools: [readNote] });
		const result = await agent.run('What is in note 7?');
		assert.equal(result.text, 'It says buy milk.');
		assert.deepEqual(result.events.at(-1).usage, { inputTokens: 240, outputTokens: 18 });

		const chats = server.requests.filter((r) => r.url === '/api/chat').map((r) => r.body);
		assert.equal(chats.length, 2);
		assert.equal(chats[0].model, 'qwen3:8b');
		assert.equal(chats[0].stream, true);
		assert.deepEqual(chats[0].options, { temperature: 0 });
		assert.equal(chats[0].keep_alive, '10m');
		assert.equal(chats[0].tools[0].function.name, 'notes__read');
		assert.equal(chats[0].messages[0].role, 'system');
		const second = chats[1].messages;
		assert.deepEqual(second.at(-2).tool_calls, [{ function: { name: 'notes__read', arguments: { id: '7' } } }]);
		assert.deepEqual(second.at(-1), { role: 'tool', tool_name: 'notes__read', content: 'note 7: buy milk' });
	} finally {
		await server.close();
	}
});

test('a missing model is reported to the agent as a provider error', async () => {
	const server = await fakeOllama({ models: [] });
	try {
		const agent = createAgent({ name: 'a', provider: ollama({ host: server.host, model: 'qwen3:8b' }) });
		const result = await agent.run('hi');
		assert.equal(result.stopReason, 'error');
		assert.match(result.events.find((e) => e.type === 'error').message, /not found, try pulling it first/);
	} finally {
		await server.close();
	}
});

test('an unreachable server gives a clear error', async () => {
	const agent = createAgent({ name: 'a', provider: ollama({ host: 'http://127.0.0.1:9', model: 'x' }) });
	const result = await agent.run('hi');
	assert.match(result.events.find((e) => e.type === 'error').message, /not reachable at http:\/\/127\.0\.0\.1:9/);
});

test("model 'auto' uses the best downloaded model that fits", async () => {
	const server = await fakeOllama({ models: ['qwen3:4b', 'qwen3:8b', 'gpt-oss:120b'], chatAnswers: [[line('ok'), done]] });
	try {
		const provider = ollama({ host: server.host, system: async () => machine({ ram: 32, vram: 12 }) });
		assert.equal(provider.model, 'auto');
		await createAgent({ name: 'a', provider }).run('hi');
		assert.equal(server.requests.find((r) => r.url === '/api/chat').body.model, 'qwen3:8b');
	} finally {
		await server.close();
	}
});

test('toOllamaMessages maps roles, tool calls and errors', () => {
	const t = '2026-11-29T00:00:00.000Z';
	const out = toOllamaMessages('sys', [
		{ id: 'm1', role: 'user', content: [{ type: 'text', text: 'hi' }], createdAt: t },
		{ id: 'm2', role: 'assistant', content: [{ type: 'tool_call', callId: 'c1', tool: 'files.read', input: { path: 'a' } }], createdAt: t },
		{ id: 'm3', role: 'tool', content: [{ type: 'tool_result', callId: 'c1', tool: 'files.read', output: 'missing', isError: true }], createdAt: t },
	]);
	assert.deepEqual(out, [
		{ role: 'system', content: 'sys' },
		{ role: 'user', content: 'hi' },
		{ role: 'assistant', content: '', tool_calls: [{ function: { name: 'files__read', arguments: { path: 'a' } } }] },
		{ role: 'tool', tool_name: 'files__read', content: 'Error: missing' },
	]);
});

test('listModels, pullModel with progress, removeModel', async () => {
	const server = await fakeOllama({ models: ['qwen3:4b'] });
	try {
		const list = await listModels({ host: server.host });
		assert.deepEqual(list.map((m) => [m.name, m.parameterSize]), [['qwen3:4b', '8B']]);
		const progress = [];
		await pullModel('qwen3:8b', (p) => progress.push(p), { host: server.host });
		assert.deepEqual(progress.map((p) => p.percent), [0, 0, 50, 75, 100, 100, 100]);
		assert.equal(progress.at(-1).status, 'success');
		assert.equal(progress.at(-2).totalBytes, 2000);
		assert.ok((await listModels({ host: server.host })).some((m) => m.name === 'qwen3:8b'));
		await removeModel('qwen3:8b', { host: server.host });
		assert.equal((await listModels({ host: server.host })).some((m) => m.name === 'qwen3:8b'), false);
		await assert.rejects(removeModel('nope', { host: server.host }), /model not found/);
	} finally {
		await server.close();
	}
});

test('pullModel fails on an error line or an unfinished stream', async () => {
	let server = await fakeOllama({ pullLines: [{ status: 'pulling manifest' }, { error: 'pull model manifest: file does not exist' }] });
	try {
		await assert.rejects(pullModel('nope', undefined, { host: server.host }), /file does not exist/);
	} finally {
		await server.close();
	}
	server = await fakeOllama({ pullLines: [{ status: 'pulling manifest' }] });
	try {
		await assert.rejects(pullModel('x', undefined, { host: server.host }), /did not finish/);
	} finally {
		await server.close();
	}
});

test('detectOllama: running, installed but stopped, missing', async () => {
	const server = await fakeOllama();
	try {
		assert.deepEqual(await detectOllama({ host: server.host, run: async () => null }), { installed: true, running: true, version: '0.40.15', host: server.host });
	} finally {
		await server.close();
	}
	const stopped = await detectOllama({ host: 'http://127.0.0.1:9', run: async () => 'ollama version is 0.40.15\n' });
	assert.deepEqual([stopped.installed, stopped.running, stopped.version], [true, false, '0.40.15']);
	const missing = await detectOllama({ host: 'http://127.0.0.1:9', run: async () => null });
	assert.deepEqual([missing.installed, missing.running], [false, false]);
});

test('recommendModels: video memory, unified memory, CPU, disk and purpose', () => {
	const gpu = recommendModels(machine({ ram: 32, vram: 12 }));
	assert.equal(gpu[0].name, 'qwen3:8b');
	assert.equal(gpu[0].runsOn, 'gpu');
	assert.ok(gpu.findIndex((m) => m.runsOn === 'cpu') > gpu.findLastIndex((m) => m.runsOn === 'gpu'), 'GPU models first');

	const mac = recommendModels(machine({ ram: 64, apple: true }));
	assert.equal(mac[0].runsOn, 'unified');
	assert.ok(mac[0].sizeBytes <= 64 * 1024 ** 3 * 0.6);

	const small = recommendModels(machine({ ram: 8 }));
	assert.ok(small.every((m) => m.runsOn === 'cpu' && m.sizeBytes * 1.2 <= 4 * 1024 ** 3));
	assert.ok(small.length > 0);

	assert.deepEqual(recommendModels(machine({ ram: 128, vram: 80, disk: 1 })), [], 'no disk space');
	assert.ok(recommendModels(machine({ ram: 64, vram: 24 }), { purpose: 'code' }).every((m) => m.purposes.includes('code')));
	assert.equal(recommendModels(machine({ ram: 64, vram: 32 }), { purpose: 'code' })[0].name, 'qwen3-coder:30b');
	assert.equal(recommendModels(machine({ ram: 64, vram: 24 }), { purpose: 'code' })[0].name, 'gpt-oss:20b', '19 GB does not fit 24 GB with headroom');
});

test('installPlan per OS, and installOllama runs it', async () => {
	assert.equal(installPlan('win32').file, 'winget');
	assert.equal(installPlan('darwin').display, 'brew install ollama');
	assert.equal(installPlan('linux').display, 'curl -fsSL https://ollama.com/install.sh | sh');
	const calls = [];
	const fakeSpawn = (file, args) => {
		calls.push([file, args]);
		const child = new EventEmitter();
		setImmediate(() => child.emit('exit', file === 'brew' ? 0 : 1));
		return child;
	};
	await installOllama({ platform: 'darwin', spawnProcess: fakeSpawn });
	await assert.rejects(installOllama({ platform: 'linux', spawnProcess: fakeSpawn }), /exited with code 1/);
	assert.deepEqual(calls[0], ['brew', ['install', 'ollama']]);
});

test('setup asks before downloading a model and stops when the user says no', async () => {
	const server = await fakeOllama({ models: [] });
	try {
		const io = (answer) => ({ asked: [], confirm(q) { this.asked.push(q); return Promise.resolve(answer); }, info() {}, progress() {} });
		const provider = ollama({ host: server.host, system: async () => machine({ ram: 32, vram: 12 }) });

		const no = io(false);
		await assert.rejects(provider.setup(no), /A model is needed/);
		assert.match(no.asked[0], /^Download the model qwen3:8b \(5\.2 GB; .*video memory/);
		assert.equal(server.requests.some((r) => r.url === '/api/pull'), false);

		const yes = io(true);
		await provider.setup(yes);
		assert.equal(server.requests.filter((r) => r.url === '/api/pull')[0].body.model, 'qwen3:8b');

		const again = io(true);
		await provider.setup(again);
		assert.deepEqual(again.asked, [], 'nothing to ask once the model is there');
	} finally {
		await server.close();
	}
});
