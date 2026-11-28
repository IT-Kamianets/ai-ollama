import { execFile, spawn } from 'node:child_process';
import { client, type ClientOptions } from './client.js';

export interface OllamaStatus {
	/** The `ollama` command exists on this computer. */
	installed: boolean;
	/** The server answers at `host`. */
	running: boolean;
	/** The server version, or the command's version when the server is down. */
	version?: string;
	host: string;
}

/** Runs a program; resolves with its output, or null when it is missing or fails. */
export type Runner = (file: string, args: string[]) => Promise<string | null>;

const defaultRunner: Runner = (file, args) =>
	new Promise((resolve) => {
		execFile(file, args, { timeout: 10_000, windowsHide: true }, (error, stdout, stderr) => resolve(error ? null : `${stdout}${stderr}`));
	});

/** Whether Ollama is installed and running, and its version. */
export async function detectOllama(options: ClientOptions & { run?: Runner } = {}): Promise<OllamaStatus> {
	const c = client(options);
	let running = false;
	let version: string | undefined;
	try {
		const body = (await (await c.request('/api/version', { timeoutMs: 3000 })).json()) as { version?: string };
		running = true;
		version = body.version;
	} catch {
		running = false;
	}
	const out = await (options.run ?? defaultRunner)('ollama', ['--version']);
	const installed = running || out !== null;
	version ??= out?.match(/(\d+\.\d+\.\d+)/)?.[1];
	return { installed, running, ...(version ? { version } : {}), host: c.host };
}

export interface InstallPlan {
	/** The command that installs Ollama on this OS. */
	file: string;
	args: string[];
	/** The same, as one line to show the user. */
	display: string;
}

/** How Ollama is installed on this OS: winget on Windows, Homebrew on macOS, the official script on Linux. */
export function installPlan(platform: NodeJS.Platform = process.platform): InstallPlan {
	if (platform === 'win32') {
		const args = ['install', '--id', 'Ollama.Ollama', '--exact', '--accept-source-agreements', '--accept-package-agreements'];
		return { file: 'winget', args, display: `winget ${args.join(' ')}` };
	}
	if (platform === 'darwin') return { file: 'brew', args: ['install', 'ollama'], display: 'brew install ollama' };
	const script = 'curl -fsSL https://ollama.com/install.sh | sh';
	return { file: 'sh', args: ['-c', script], display: script };
}

/**
 * Installs Ollama for this OS. Call it only after the user agrees: it runs the OS package manager
 * (or Ollama's install script on Linux), which may ask for an administrator password.
 */
export async function installOllama(
	options: { platform?: NodeJS.Platform; spawnProcess?: typeof spawn } = {},
): Promise<void> {
	const plan = installPlan(options.platform);
	const child = (options.spawnProcess ?? spawn)(plan.file, plan.args, { stdio: 'inherit', windowsHide: true });
	await new Promise<void>((resolve, reject) => {
		child.on('error', (error) => reject(new Error(`Could not run "${plan.display}": ${error.message}. Install Ollama from https://ollama.com/download.`)));
		child.on('exit', (code) => (code === 0 ? resolve() : reject(new Error(`"${plan.display}" exited with code ${code}. Install Ollama from https://ollama.com/download.`))));
	});
}

/** Starts `ollama serve` in the background and waits until it answers. */
export async function startOllama(options: ClientOptions & { spawnProcess?: typeof spawn; waitMs?: number } = {}): Promise<void> {
	const child = (options.spawnProcess ?? spawn)('ollama', ['serve'], { detached: true, stdio: 'ignore', windowsHide: true });
	child.on('error', () => undefined);
	child.unref();
	const deadline = Date.now() + (options.waitMs ?? 15_000);
	const c = client(options);
	while (Date.now() < deadline) {
		try {
			await c.request('/api/version', { timeoutMs: 1000 });
			return;
		} catch {
			await new Promise((r) => setTimeout(r, 300));
		}
	}
	throw new Error(`Ollama did not start at ${c.host}. Start it with "ollama serve".`);
}
