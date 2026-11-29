import type { SystemInfo } from '@wawjs/ai-core';
import { client, type ClientOptions } from './client.js';

export interface LocalModel {
	name: string;
	sizeBytes: number;
	family?: string;
	parameterSize?: string;
	quantization?: string;
	modifiedAt?: string;
}

/** The models downloaded on this Ollama server. */
export async function listModels(options: ClientOptions = {}): Promise<LocalModel[]> {
	const c = client(options);
	const body = (await (await c.request('/api/tags', { timeoutMs: 10_000 })).json()) as {
		models?: Array<{ name: string; size: number; modified_at?: string; details?: { family?: string; parameter_size?: string; quantization_level?: string } }>;
	};
	return (body.models ?? []).map((m) => ({
		name: m.name,
		sizeBytes: m.size,
		family: m.details?.family,
		parameterSize: m.details?.parameter_size,
		quantization: m.details?.quantization_level,
		modifiedAt: m.modified_at,
	}));
}

export interface PullProgress {
	status: string;
	/** 0 to 100 over all layers, once sizes are known. */
	percent: number;
	completedBytes: number;
	totalBytes: number;
}

/** Downloads or updates a model, reporting progress. Ask the user before calling it: models are large. */
export async function pullModel(
	name: string,
	onProgress?: (progress: PullProgress) => void,
	options: ClientOptions & { signal?: AbortSignal } = {},
): Promise<void> {
	const c = client(options);
	const response = await c.request('/api/pull', { body: { model: name, stream: true }, signal: options.signal });
	const layers = new Map<string, { total: number; completed: number }>();
	let last = '';
	for await (const line of c.stream<{ status: string; digest?: string; total?: number; completed?: number }>(response)) {
		last = line.status;
		if (line.digest && line.total) layers.set(line.digest, { total: line.total, completed: line.completed ?? 0 });
		let totalBytes = 0;
		let completedBytes = 0;
		for (const layer of layers.values()) {
			totalBytes += layer.total;
			completedBytes += layer.completed;
		}
		const percent = line.status === 'success' ? 100 : totalBytes ? Math.floor((completedBytes / totalBytes) * 1000) / 10 : 0;
		onProgress?.({ status: line.status, percent, completedBytes, totalBytes });
	}
	if (last !== 'success') throw new Error(`Downloading ${name} did not finish (last status: ${last || 'none'}).`);
}

/** Removes a downloaded model. */
export async function removeModel(name: string, options: ClientOptions = {}): Promise<void> {
	await client(options).request('/api/delete', { method: 'DELETE', body: { model: name } });
}

/** A model the framework knows how to recommend. Sizes are the download size of the default quantization. */
export interface CatalogModel {
	name: string;
	/** Download size in bytes, roughly. */
	sizeBytes: number;
	/** Higher is better at agent work. */
	quality: number;
	tools: boolean;
	purposes: Array<'general' | 'code'>;
}

const GB = 1024 ** 3;

/**
 * Open models with tool calling in Ollama's library, as of 2026-11. Update this list as better
 * models appear; sizes are rough download sizes.
 */
export const MODEL_CATALOG: readonly CatalogModel[] = [
	{ name: 'qwen3:1.7b', sizeBytes: 1.4 * GB, quality: 1, tools: true, purposes: ['general'] },
	{ name: 'llama3.2:3b', sizeBytes: 2.0 * GB, quality: 2, tools: true, purposes: ['general'] },
	{ name: 'qwen3:4b', sizeBytes: 2.5 * GB, quality: 3, tools: true, purposes: ['general', 'code'] },
	{ name: 'qwen3:8b', sizeBytes: 5.2 * GB, quality: 5, tools: true, purposes: ['general', 'code'] },
	{ name: 'qwen3:14b', sizeBytes: 9.3 * GB, quality: 6, tools: true, purposes: ['general', 'code'] },
	{ name: 'gpt-oss:20b', sizeBytes: 14 * GB, quality: 7, tools: true, purposes: ['general', 'code'] },
	{ name: 'qwen3-coder:30b', sizeBytes: 19 * GB, quality: 8, tools: true, purposes: ['code'] },
	{ name: 'qwen3:30b', sizeBytes: 19 * GB, quality: 8, tools: true, purposes: ['general'] },
	{ name: 'gpt-oss:120b', sizeBytes: 65 * GB, quality: 10, tools: true, purposes: ['general', 'code'] },
];

export interface Recommendation extends CatalogModel {
	/** Where it runs fast enough: on the GPU, in unified memory, or on the CPU from RAM. */
	runsOn: 'gpu' | 'unified' | 'cpu';
	reason: string;
}

/**
 * Models that fit this computer, best first. A model fits when it fits in video memory (90%), in
 * unified memory (60% of RAM on Apple silicon), or, slower, in half of the RAM; and when the disk
 * has room for it.
 */
export function recommendModels(
	system: SystemInfo,
	options: { purpose?: 'general' | 'code'; tools?: boolean; catalog?: readonly CatalogModel[] } = {},
): Recommendation[] {
	const purpose = options.purpose ?? 'general';
	const needsTools = options.tools ?? true;
	const vram = Math.max(0, ...system.gpus.map((g) => g.vramBytes ?? 0));
	const gpuBudget = system.unifiedMemory ? system.memory.totalBytes * 0.6 : vram * 0.9;
	const cpuBudget = system.memory.totalBytes * 0.5;
	const diskFree = system.disk?.freeBytes ?? Infinity;
	const show = (bytes: number) => `${(bytes / GB).toFixed(1)} GB`;

	return (options.catalog ?? MODEL_CATALOG)
		.filter((m) => m.purposes.includes(purpose) && (!needsTools || m.tools) && m.sizeBytes * 1.1 < diskFree)
		.flatMap((m): Recommendation[] => {
			if (m.sizeBytes * 1.2 <= gpuBudget) {
				const runsOn = system.unifiedMemory ? 'unified' : 'gpu';
				return [{ ...m, runsOn, reason: `${show(m.sizeBytes)} fits in ${runsOn === 'gpu' ? 'video' : 'unified'} memory (${show(gpuBudget)} usable)` }];
			}
			if (m.sizeBytes * 1.2 <= cpuBudget) {
				return [{ ...m, runsOn: 'cpu', reason: `${show(m.sizeBytes)} fits in RAM (${show(cpuBudget)} usable); runs on the CPU, slower` }];
			}
			return [];
		})
		.sort((a, b) => Number(b.runsOn !== 'cpu') - Number(a.runsOn !== 'cpu') || b.quality - a.quality);
}
