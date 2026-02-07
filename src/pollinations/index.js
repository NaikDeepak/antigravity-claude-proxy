/**
 * Pollinations API Client
 * Handles communication with Pollinations AI API
 */

import { logger } from '../utils/logger.js';
import { config } from '../config.js';
import { convertRequest } from './request-converter.js';
import { convertResponse, convertStreamChunk } from './response-converter.js';

/**
 * Send a non-streaming message to Pollinations API
 * @param {Object} request - Anthropic-style request
 * @returns {Promise<Object>} Anthropic-style response
 */
export async function sendMessage(request) {
    const apiKey = config.pollinationsApiKey;
    if (!apiKey) {
        throw new Error('Pollinations API key not configured');
    }

    // Convert request format
    const openaiRequest = convertRequest(request, config);

    // Make API call
    const response = await fetch(config.pollinationsEndpoint, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${apiKey}`
        },
        body: JSON.stringify(openaiRequest)
    });

    if (!response.ok) {
        const errorText = await response.text();
        logger.error(`[Pollinations] API error: ${response.status} - ${errorText}`);
        throw new Error(`Pollinations API error: ${response.status} - ${errorText}`);
    }

    const data = await response.json();

    // Convert response format
    return convertResponse(data);
}

/**
 * Send a streaming message to Pollinations API
 * @param {Object} request - Anthropic-style request
 * @returns {AsyncGenerator} Yields Anthropic-style streaming events
 */
export async function* sendMessageStream(request) {
    const apiKey = config.pollinationsApiKey;
    if (!apiKey) {
        throw new Error('Pollinations API key not configured');
    }

    // Convert request format
    const openaiRequest = convertRequest(request, config);
    openaiRequest.stream = true;

    // Make API call
    const response = await fetch(config.pollinationsEndpoint, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${apiKey}`
        },
        body: JSON.stringify(openaiRequest)
    });

    if (!response.ok) {
        const errorText = await response.text();
        logger.error(`[Pollinations] API error: ${response.status} - ${errorText}`);
        throw new Error(`Pollinations API error: ${response.status} - ${errorText}`);
    }

    // Yield message_start event
    yield {
        type: 'message_start',
        message: {
            id: `msg_${Date.now()}`,
            type: 'message',
            role: 'assistant',
            content: [],
            model: request.model || config.pollinationsDefaultModel,
            usage: {
                input_tokens: 0,
                output_tokens: 0
            }
        }
    };

    // Yield content_block_start for thinking if enabled
    if (request.thinking) {
        yield {
            type: 'content_block_start',
            index: 0,
            content_block: {
                type: 'thinking',
                thinking: ''
            }
        };
    }

    // Yield content_block_start for text
    yield {
        type: 'content_block_start',
        index: request.thinking ? 1 : 0,
        content_block: {
            type: 'text',
            text: ''
        }
    };

    // Parse SSE stream
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';

    try {
        while (true) {
            const { done, value } = await reader.read();
            if (done) break;

            buffer += decoder.decode(value, { stream: true });
            const lines = buffer.split('\n');
            buffer = lines.pop() || '';

            for (const line of lines) {
                if (!line.trim() || line.startsWith(':')) continue;

                if (line.startsWith('data: ')) {
                    const data = line.slice(6);
                    if (data === '[DONE]') continue;

                    try {
                        const chunk = JSON.parse(data);
                        const event = convertStreamChunk(chunk);
                        if (event) {
                            yield event;
                        }
                    } catch (e) {
                        logger.warn('[Pollinations] Failed to parse chunk:', e.message);
                    }
                }
            }
        }
    } finally {
        reader.releaseLock();
    }

    // Yield content_block_stop
    yield {
        type: 'content_block_stop',
        index: request.thinking ? 1 : 0
    };

    // Yield message_delta with usage
    yield {
        type: 'message_delta',
        delta: {
            stop_reason: 'end_turn',
            stop_sequence: null
        },
        usage: {
            output_tokens: 0
        }
    };

    // Yield message_stop
    yield {
        type: 'message_stop'
    };
}

/**
 * List available models (returns Pollinations models)
 * @returns {Promise<Object>} Model list in Anthropic format
 */
export async function listModels() {
    // Return static list of popular Pollinations models
    const timestamp = Math.floor(Date.now() / 1000);

    return {
        object: 'list',
        data: [
            // Claude models
            {
                id: 'claude-opus',
                object: 'model',
                created: timestamp,
                owned_by: 'pollinations',
                description: 'Claude Opus - Most capable Claude model'
            },
            {
                id: 'claude-sonnet-4.5',
                object: 'model',
                created: timestamp,
                owned_by: 'pollinations',
                description: 'Claude Sonnet 4.5 - Balanced performance'
            },
            {
                id: 'claude-sonnet',
                object: 'model',
                created: timestamp,
                owned_by: 'pollinations',
                description: 'Claude Sonnet - Fast and efficient'
            },
            {
                id: 'claude-haiku',
                object: 'model',
                created: timestamp,
                owned_by: 'pollinations',
                description: 'Claude Haiku - Fastest Claude model'
            },
            // GPT models
            {
                id: 'gpt-5.2-reasoning',
                object: 'model',
                created: timestamp,
                owned_by: 'pollinations',
                description: 'GPT-5.2 with advanced reasoning'
            },
            {
                id: 'openai-reasoning',
                object: 'model',
                created: timestamp,
                owned_by: 'pollinations',
                description: 'OpenAI reasoning model'
            },
            {
                id: 'openai-large',
                object: 'model',
                created: timestamp,
                owned_by: 'pollinations',
                description: 'Large OpenAI model'
            },
            {
                id: 'openai',
                object: 'model',
                created: timestamp,
                owned_by: 'pollinations',
                description: 'Standard OpenAI model'
            },
            // Gemini models
            {
                id: 'gemini-3-pro',
                object: 'model',
                created: timestamp,
                owned_by: 'pollinations',
                description: 'Gemini 3 Pro - Most capable Gemini'
            },
            {
                id: 'gemini-3-flash',
                object: 'model',
                created: timestamp,
                owned_by: 'pollinations',
                description: 'Gemini 3 Flash - Fast and efficient'
            },
            {
                id: 'gemini',
                object: 'model',
                created: timestamp,
                owned_by: 'pollinations',
                description: 'Standard Gemini model'
            },
            // Other popular models
            {
                id: 'deepseek-v3',
                object: 'model',
                created: timestamp,
                owned_by: 'pollinations',
                description: 'DeepSeek V3 - Advanced reasoning'
            },
            {
                id: 'grok-4',
                object: 'model',
                created: timestamp,
                owned_by: 'pollinations',
                description: 'Grok 4 - Latest Grok model'
            }
        ]
    };
}
