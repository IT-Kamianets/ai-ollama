/**
 * ai-ollama: local models through Ollama for the IT Kamianets AI Framework (AI ITKP).
 * https://ai.itkamianets.com/packages/ai-ollama
 */

export { ollama, toOllamaMessages, type OllamaOptions } from './provider.js';
export { detectOllama, installOllama, installPlan, startOllama, type OllamaStatus, type InstallPlan, type Runner } from './setup.js';
export {
	listModels,
	pullModel,
	removeModel,
	recommendModels,
	MODEL_CATALOG,
	type LocalModel,
	type PullProgress,
	type CatalogModel,
	type Recommendation,
} from './models.js';
export { resolveHost, DEFAULT_HOST, OllamaError } from './client.js';

/** The npm name of this package. */
export const packageName = '@wawjs/ai-ollama';
