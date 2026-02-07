/**
 * Pollinations API Response Converter
 * Converts OpenAI Chat Completions format to Anthropic Messages API format
 */

import { logger } from '../utils/logger.js';

/**
 * Convert OpenAI Chat Completions response to Anthropic Messages API format
 * @param {Object} response - OpenAI-style response
 * @returns {Object} Anthropic-style response
 */
export function convertResponse(response) {
    const choice = response.choices?.[0];
    if (!choice) {
        throw new Error('Invalid OpenAI response: no choices');
    }

    const message = choice.message;
    const content = [];

    // Handle reasoning/thinking content
    if (message.reasoning_content) {
        content.push({
            type: 'thinking',
            thinking: message.reasoning_content
        });
    }

    // Handle regular content
    if (message.content) {
        content.push({
            type: 'text',
            text: message.content
        });
    }

    // Handle tool calls
    if (message.tool_calls && message.tool_calls.length > 0) {
        for (const toolCall of message.tool_calls) {
            content.push({
                type: 'tool_use',
                id: toolCall.id,
                name: toolCall.function.name,
                input: JSON.parse(toolCall.function.arguments)
            });
        }
    }

    // Build Anthropic response
    const anthropicResponse = {
        id: response.id || `msg_${Date.now()}`,
        type: 'message',
        role: 'assistant',
        content: content,
        model: response.model,
        stop_reason: mapStopReason(choice.finish_reason),
        stop_sequence: null,
        usage: {
            input_tokens: response.usage?.prompt_tokens || 0,
            output_tokens: response.usage?.completion_tokens || 0
        }
    };

    logger.debug('[Pollinations] Converted response:', JSON.stringify(anthropicResponse, null, 2));

    return anthropicResponse;
}

/**
 * Convert OpenAI streaming chunk to Anthropic streaming event
 * @param {Object} chunk - OpenAI streaming chunk
 * @returns {Object|null} Anthropic streaming event or null to skip
 */
export function convertStreamChunk(chunk) {
    const delta = chunk.choices?.[0]?.delta;
    if (!delta) {
        return null;
    }

    // Handle reasoning content
    if (delta.reasoning_content) {
        return {
            type: 'content_block_delta',
            index: 0,
            delta: {
                type: 'thinking_delta',
                thinking: delta.reasoning_content
            }
        };
    }

    // Handle regular content
    if (delta.content) {
        return {
            type: 'content_block_delta',
            index: 0,
            delta: {
                type: 'text_delta',
                text: delta.content
            }
        };
    }

    // Handle tool calls
    if (delta.tool_calls && delta.tool_calls.length > 0) {
        const toolCall = delta.tool_calls[0];
        return {
            type: 'content_block_delta',
            index: 0,
            delta: {
                type: 'input_json_delta',
                partial_json: toolCall.function?.arguments || ''
            }
        };
    }

    return null;
}

/**
 * Map OpenAI finish_reason to Anthropic stop_reason
 * @param {string} finishReason - OpenAI finish_reason
 * @returns {string} Anthropic stop_reason
 */
function mapStopReason(finishReason) {
    const mapping = {
        'stop': 'end_turn',
        'length': 'max_tokens',
        'tool_calls': 'tool_use',
        'content_filter': 'stop_sequence'
    };
    return mapping[finishReason] || 'end_turn';
}
