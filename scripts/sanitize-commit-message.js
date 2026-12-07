import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';

const BOT_MENTIONS = [
    'Aider',
    'Amazon Q',
    'Anthropic',
    'ChatGPT',
    'Claude',
    'Cline',
    'Codex',
    'Codebuff',
    'CommandCode',
    'CommandCodeBot',
    'Continue.dev',
    'Copilot',
    'Cursor',
    'Devin',
    'Gemini',
    'Mistral',
    'OpenAI',
    'Roo Code',
    'Sourcegraph Cody',
    'Tabnine',
    'Windsurf',
];

const botMentionPattern = new RegExp(
    `\\b(?:${BOT_MENTIONS.map(escapeRegExp).join('|')})\\b`
);

function escapeRegExp(value) {
    return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function isBotAttribution(line) {
    if (/^\s*Co-Authored-By\s*:/i.test(line)) {
        return true;
    }

    return botMentionPattern.test(line)
        || /^\s*(?:generated|created|written|authored)\s+by\s+/i.test(line)
        || /^\s*(?:co-authored|co-written)\s+by\s+/i.test(line)
        || /^\s*(?:made|generated|written)\s+with\s+(?:an?\s+)?ai\b/i.test(line);
}

function sanitize(message) {
    const lines = message.split(/(\r\n|\n|\r)/);
    let sanitizedMessage = '';

    for (let index = 0; index < lines.length; index += 2) {
        const line = lines[index];
        const lineEnding = lines[index + 1] ?? '';
        if (!isBotAttribution(line)) {
            sanitizedMessage += line + lineEnding;
        }
    }

    return sanitizedMessage;
}

function checkRange(range) {
    const commits = execFileSync('git', ['rev-list', range], { encoding: 'utf8' })
        .trim()
        .split('\n')
        .filter(Boolean);
    const dirtyCommits = [];

    for (const commit of commits) {
        const commitObject = execFileSync('git', ['cat-file', 'commit', commit], { encoding: 'utf8' });
        const messageStart = commitObject.indexOf('\n\n');
        const message = commitObject.slice(messageStart + 2);
        if (sanitize(message) !== message) {
            const subject = message.split(/\r?\n/, 1)[0];
            dirtyCommits.push(`${commit.slice(0, 12)} ${subject}`);
        }
    }

    return dirtyCommits;
}

const [mode, value] = process.argv.slice(2);

if (mode === 'sanitize' && value) {
    const message = readFileSync(value, 'utf8');
    writeFileSync(value, sanitize(message));
} else if (mode === 'check-range' && value) {
    const dirtyCommits = checkRange(value);
    if (dirtyCommits.length > 0) {
        process.stdout.write(dirtyCommits.join('\n') + '\n');
        process.exitCode = 1;
    }
} else {
    process.stderr.write('Usage: sanitize-commit-message.js sanitize <message-file> | check-range <revision-range>\n');
    process.exitCode = 2;
}
