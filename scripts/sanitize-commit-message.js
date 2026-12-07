import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';

const BOT_MENTIONS = [
    'aider',
    'amazon q',
    'anthropic',
    'chatgpt',
    'claude',
    'cline',
    'codex',
    'codebuff',
    'commandcode',
    'commandcodebot',
    'continue.dev',
    'copilot',
    'cursor',
    'devin',
    'gemini',
    'mistral',
    'openai',
    'roo code',
    'sourcegraph cody',
    'tabnine',
    'windsurf',
];

const botMentionPattern = new RegExp(
    `\\b(?:${BOT_MENTIONS.map(escapeRegExp).join('|')})\\b`,
    'i'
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
    const lines = message.split(/\r?\n/).filter((line) => !isBotAttribution(line));

    while (lines.length > 0 && lines.at(-1).trim() === '') {
        lines.pop();
    }

    return lines.join('\n') + (message.endsWith('\n') && lines.length > 0 ? '\n' : '');
}

function checkRange(range) {
    const commits = execFileSync('git', ['rev-list', range], { encoding: 'utf8' })
        .trim()
        .split('\n')
        .filter(Boolean);
    const dirtyCommits = [];

    for (const commit of commits) {
        const message = execFileSync('git', ['show', '-s', '--format=%B', commit], { encoding: 'utf8' });
        if (sanitize(message) !== message) {
            const subject = execFileSync('git', ['show', '-s', '--format=%s', commit], { encoding: 'utf8' }).trim();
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
        process.stdout.write(dirtyCommits.join('\n'));
        process.exitCode = 1;
    }
} else {
    process.stderr.write('Usage: sanitize-commit-message.js sanitize <message-file> | check-range <revision-range>\n');
    process.exitCode = 2;
}
