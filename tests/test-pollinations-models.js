import fs from 'fs';
import path from 'path';
import os from 'os';

// Load Pollinations API Key from config
const HOME_DIR = os.homedir();
const CONFIG_FILE = path.join(HOME_DIR, '.config', 'antigravity-proxy', 'config.json');
let apiKey = '';

try {
    if (fs.existsSync(CONFIG_FILE)) {
        const config = JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf8'));
        apiKey = config.pollinationsApiKey;
    }
} catch (err) {
    console.error('Error loading config:', err.message);
}

if (!apiKey) {
    console.error('No Pollinations API Key found in config.json. Please ensure it is configured.');
    process.exit(1);
}

const ENDPOINT = 'https://gen.pollinations.ai/v1/chat/completions';

const modelsToTest = [
    "openai", "openai-fast", "openai-large", "qwen-coder", "mistral",
    "openai-audio", "gemini", "gemini-fast", "deepseek", "grok",
    "gemini-search", "chickytutor", "midijourney", "claude-fast",
    "claude", "claude-large", "perplexity-fast", "perplexity-reasoning",
    "kimi", "gemini-large", "gemini-legacy", "nova-fast", "glm",
    "minimax", "nomnom", "gpt-5-nano", "gpt-5-nano-2025-08-07",
    "gpt-5.2", "openai-reasoning", "gpt-5.2-reasoning", "qwen3-coder",
    "qwen3-coder-30b-a3b-instruct", "mistral-small", "mistral-small-3.2",
    "mistral-small-3.2-24b-instruct-2506", "gpt-4o-mini-audio-preview",
    "gpt-4o-mini-audio-preview-2024-12-17", "gemini-3-flash",
    "gemini-3-flash-preview", "gemini-2.5-flash-lite", "deepseek-v3",
    "deepseek-reasoning", "grok-fast", "grok-4", "grok-4-fast",
    "gemini-3-flash-search", "claude-haiku-4.5", "claude-haiku",
    "claude-sonnet-4.5", "claude-sonnet", "claude-opus-4.6", "claude-opus",
    "sonar", "sonar-reasoning", "sonar-reasoning-pro", "kimi-k2.5",
    "kimi-k2p5", "kimi-reasoning", "kimi-large", "gemini-3-pro",
    "gemini-3", "gemini-3-pro-preview", "gemini-2.5-pro",
    "amazon-nova-micro", "nova", "nova-micro", "glm-4.7", "glm-4p7",
    "minimax-m2.1", "minimax-m2p1", "gemini-scrape", "web-research"
];

const results = {
    working: [],
    premium: [],
    error: []
};

async function testModel(model) {
    process.stdout.write(`Testing ${model}... `);
    try {
        const response = await fetch(ENDPOINT, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${apiKey}`
            },
            body: JSON.stringify({
                model: model,
                messages: [{ role: 'user', content: 'hi' }],
                max_tokens: 1
            })
        });

        if (response.ok) {
            console.log('\x1b[32mWORKING\x1b[0m');
            results.working.push(model);
        } else if (response.status === 402) {
            console.log('\x1b[33mPREMIUM (402)\x1b[0m');
            results.premium.push(model);
        } else {
            const err = await response.text();
            console.log(`\x1b[31mERROR (${response.status})\x1b[0m: ${err.substring(0, 50)}...`);
            results.error.push({ model, status: response.status, msg: err });
        }
    } catch (err) {
        console.log(`\x1b[31mFETCH ERROR\x1b[0m: ${err.message}`);
        results.error.push({ model, status: 'FETCH_ERROR', msg: err.message });
    }
}

async function runTests() {
    console.log(`Starting Pollinations Model Validation (${modelsToTest.length} models)\n`);

    // Run tests sequentially to avoid rate limits
    for (const model of modelsToTest) {
        await testModel(model);
    }

    console.log('\n' + '='.repeat(40));
    console.log('SUMMARY');
    console.log('='.repeat(40));
    console.log(`Working Free: ${results.working.length}`);
    console.log(`Premium (402): ${results.premium.length}`);
    console.log(`Total Errors: ${results.error.length}`);
    console.log('='.repeat(40));

    console.log('\nWorking Models (JSON):');
    console.log(JSON.stringify(results.working, null, 2));

    console.log('\nPremium Models (JSON):');
    console.log(JSON.stringify(results.premium, null, 2));

    process.exit(0);
}

runTests();
