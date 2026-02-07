/**
 * Pollinations API Request Converter
 * Converts Anthropic Messages API format to OpenAI Chat Completions format
 */

import { logger } from '../utils/logger.js';

/**
 * Map Anthropic/Claude model names to Pollinations model names
 * Prioritizes verified free-tier models that are excellent for coding.
 * Based on automated validation tests.
 * @param {string} model - Original model name from request
 * @returns {string} Mapped Pollinations model name
 */
function mapModelName(model) {
    if (!model) return 'deepseek-v3';

    const lower = model.toLowerCase();

    // Verified Working Free Models (as of latest test)
    const workingModels = [
        "qwen-coder", "mistral", "gemini", "gemini-fast", "deepseek",
        "gemini-search", "chickytutor", "claude-fast", "claude-large",
        "perplexity-fast", "perplexity-reasoning", "kimi", "nova-fast",
        "glm", "minimax", "qwen3-coder", "qwen3-coder-30b-a3b-instruct",
        "mistral-small", "mistral-small-3.2", "mistral-small-3.2-24b-instruct-2506",
        "gemini-2.5-flash-lite", "deepseek-v3", "deepseek-reasoning",
        "gemini-3-flash-search", "claude-haiku-4.5", "claude-haiku",
        "sonar", "sonar-reasoning", "sonar-reasoning-pro", "kimi-k2.5",
        "kimi-k2p5", "kimi-reasoning", "kimi-large", "amazon-nova-micro",
        "nova", "nova-micro", "glm-4.7", "glm-4p7", "minimax-m2.1", "minimax-m2p1"
    ];

    // If it's already a working model, use it as-is
    if (workingModels.includes(lower)) {
        return lower;
    }

    // Map Claude models to verified free alternatives
    if (lower.includes('claude')) {
        // High-end Claude -> DeepSeek V3 (excellent for coding)
        if (lower.includes('opus') || lower.includes('4-5') || lower.includes('4.5') || lower.includes('4-6') || lower.includes('4.6')) {
            logger.info(`[Pollinations] Mapping premium Claude to deepseek-v3 for free tier`);
            return 'deepseek-v3';
        }
        // Standard Sonnet -> Qwen3 Coder
        if (lower.includes('sonnet')) {
            return 'qwen3-coder';
        }
        // Haiku -> Haiku (it's working) or gemini-2.5-flash-lite
        if (lower.includes('haiku')) {
            return workingModels.includes('claude-haiku') ? 'claude-haiku' : 'gemini-2.5-flash-lite';
        }
        return 'qwen3-coder';
    }

    // Map Gemini models
    if (lower.includes('gemini')) {
        if (lower.includes('search')) return 'gemini-search';
        // Pro models are often premium, map to gemini or deepseek-v3
        if (lower.includes('pro')) return 'deepseek-v3';
        return 'gemini';
    }

    // Map GPT/OpenAI models
    if (lower.includes('gpt') || lower.includes('openai')) {
        // Reasoning/o1/o3 -> deepseek-reasoning (which is verified working)
        if (lower.includes('reasoning') || lower.includes('o1') || lower.includes('o3')) {
            return 'deepseek-reasoning';
        }
        // GPT-4 level -> deepseek-v3
        if (lower.includes('4')) return 'deepseek-v3';
        return 'openai';
    }

    // Default fallback to best verified free coding model
    logger.warn(`[Pollinations] Unknown model "${model}", falling back to deepseek-v3`);
    return 'deepseek-v3';
}

/**
 * Convert Anthropic Messages API request to OpenAI Chat Completions format
 * @param {Object} request - Anthropic-style request
 * @param {Object} config - Pollinations configuration
 * @returns {Object} OpenAI-style request
 */
export function convertRequest(request, config) {
    const {
        model,
        messages,
        system,
        max_tokens,
        temperature,
        top_p,
        thinking,
        stream
    } = request;

    // Build OpenAI messages array
    const openaiMessages = [];

    // Add system message if present
    if (system) {
        if (typeof system === 'string') {
            openaiMessages.push({
                role: 'system',
                content: system
            });
        } else if (Array.isArray(system)) {
            // Handle system as array of content blocks
            const systemText = system
                .filter(block => block.type === 'text')
                .map(block => block.text)
                .join('\n');
            if (systemText) {
                openaiMessages.push({
                    role: 'system',
                    content: systemText
                });
            }
        }
    }

    // Convert messages
    for (const msg of messages) {
        const openaiMsg = {
            role: msg.role
        };

        // Handle content
        if (typeof msg.content === 'string') {
            openaiMsg.content = msg.content;
        } else if (Array.isArray(msg.content)) {
            // Convert content blocks
            const textBlocks = [];
            for (const block of msg.content) {
                if (block.type === 'text') {
                    textBlocks.push(block.text);
                } else if (block.type === 'image') {
                    // OpenAI format for images
                    textBlocks.push(`[Image: ${block.source?.type || 'unknown'}]`);
                } else if (block.type === 'tool_use') {
                    // Handle tool use
                    openaiMsg.tool_calls = openaiMsg.tool_calls || [];
                    openaiMsg.tool_calls.push({
                        id: block.id,
                        type: 'function',
                        function: {
                            name: block.name,
                            arguments: JSON.stringify(block.input)
                        }
                    });
                } else if (block.type === 'tool_result') {
                    // Tool results go in separate message
                    openaiMessages.push({
                        role: 'tool',
                        tool_call_id: block.tool_use_id,
                        content: typeof block.content === 'string'
                            ? block.content
                            : JSON.stringify(block.content)
                    });
                    continue;
                }
            }

            if (textBlocks.length > 0) {
                openaiMsg.content = textBlocks.join('\n');
            }
        }

        // Only add message if it has content or tool_calls
        if (openaiMsg.content || openaiMsg.tool_calls) {
            openaiMessages.push(openaiMsg);
        }
    }

    // Build OpenAI request with mapped model name
    const mappedModel = mapModelName(model || config.pollinationsDefaultModel);
    logger.info(`[Pollinations] Model mapping: ${model || 'default'} -> ${mappedModel}`);

    // Pollinations/OpenAI backend limitation: max_tokens > 16000 requires stream=true
    let finalMaxTokens = max_tokens || config.pollinationsMaxTokens;
    if (!stream && finalMaxTokens > 16000) {
        logger.info(`[Pollinations] Capping max_tokens to 16000 for non-streaming request (requested ${finalMaxTokens})`);
        finalMaxTokens = 16000;
    }

    const openaiRequest = {
        model: mappedModel,
        messages: openaiMessages,
        max_tokens: finalMaxTokens,
        stream: stream || false
    };

    // Add optional parameters
    if (temperature !== undefined) {
        openaiRequest.temperature = temperature;
    }
    if (top_p !== undefined) {
        openaiRequest.top_p = top_p;
    }

    // Handle thinking/reasoning mode
    if (thinking) {
        openaiRequest.thinking = {
            type: 'enabled',
            budget_tokens: thinking.budget_tokens || config.pollinationsThinkingBudget
        };
    }

    logger.debug('[Pollinations] Converted request:', JSON.stringify(openaiRequest, null, 2));

    return openaiRequest;
}
