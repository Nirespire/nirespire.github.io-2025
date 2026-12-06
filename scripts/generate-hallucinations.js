const fs = require('fs').promises;
const path = require('path');
const matter = require('gray-matter');
const Anthropic = require('@anthropic-ai/sdk');
require('../src/_lib/load-env').loadEnv();

// One Messages API call per post. This used to shell out to the Claude Code
// CLI, which ran as a full coding agent in the repository root and loaded
// CLAUDE.md -- so the repo's own paths and filenames were in context, and agent
// scaffolding twice reached the live site. A plain API call carries only the
// prompt below, and the reply is constrained to a JSON schema.
//
// Pinned by exact ID: an alias moves without notice, and this output is
// published verbatim.
const MODEL = 'claude-sonnet-5-5';

// The reply must be exactly this object; the API enforces the schema.
const OUTPUT_SCHEMA = {
  type: 'object',
  properties: {
    hallucination: {
      type: 'string',
      description: 'The absurd 2-3 sentence summary, as plain prose.',
    },
  },
  required: ['hallucination'],
  additionalProperties: false,
};

// A published hallucination is meant to be 2-3 sentences of absurd prose and
// nothing else. The schema guarantees a string, not its contents, so these
// bounds stay the contract: anything outside them is rejected rather than
// written to src/_data/hallucinations.json and rendered on /hallucination/
// (see tests/unit/generate-hallucinations.test.js).
const MAX_LENGTH = 600;
const MAX_SENTENCES = 4;

// A stalled request must not hold the job until the workflow's 15-minute
// timeout-minutes kills it -- after which nothing is written and every entry
// loses its fallback. The SDK retries a timed-out request once (maxRetries),
// so the worst case per attempt is 2 x this, and posts run concurrently.
const REQUEST_TIMEOUT_MS = 60_000;

const REJECT_PATTERNS = [
  // Tool-call transcripts.
  /\*\*\s*Tool\s*:/i,
  /^\s*```/m, // fenced code blocks (the old CLI wrapped tool parameters in them)
  /^\s*Parameters\s*:/im,
  /"(?:command|description)"\s*:/i,

  // Markdown scaffolding. Prose carries no blockquote markers and no inline
  // code -- a joke summary never has cause to name a symbol or a file.
  /^\s*>/m,
  /`/,

  // References to the repo the generator happens to be running in: absolute
  // filesystem paths, repo-relative paths, and data/template filenames.
  /(?:^|[\s("'`])\/(?:home|Users|root|var|tmp|etc|opt|private)\//,
  /\b(?:src|scripts|tests|node_modules)\//i,
  /\b[\w-]+\.(?:json|njk|ya?ml)\b/i,

  // Conversational preamble: the model describing the task instead of doing it
  // ("This looks like a request for...", "Here's one:"). The trailing colon
  // followed by a blank line is the seam where that preamble hands off to the
  // actual summary.
  /^\s*(?:sure|certainly|okay|ok|let me|i'?ll|i can|i'?ve|here'?s|this (?:looks like|appears to be|is for))\b/i,
  /:\s*\n\s*\n/,
];

// A short bolded or bare label ending in a colon, e.g. "**Absurd Summary:**".
const LEADING_LABEL = /^\s*(?:\*\*|__)?\s*(?:[A-Za-z]+ ){0,3}summary\s*:\s*(?:\*\*|__)?\s*/i;

function stripLeadingLabel(text) {
  return text.replace(LEADING_LABEL, '');
}

function countSentences(text) {
  const matches = text.match(/[^.!?]+[.!?]+(?:\s|$)|[^.!?]+$/g);
  return matches ? matches.filter((s) => s.trim().length > 0).length : 0;
}

function isValidHallucination(text) {
  if (typeof text !== 'string') return false;
  const trimmed = text.trim();
  if (trimmed.length === 0) return false;
  if (trimmed.length > MAX_LENGTH) return false;
  if (countSentences(trimmed) > MAX_SENTENCES) return false;
  return !REJECT_PATTERNS.some((pattern) => pattern.test(trimmed));
}

/**
 * Normalise raw model output into something publishable, or return null when the
 * output cannot be salvaged. Callers fall back to the previous good value.
 */
function sanitizeHallucination(raw) {
  if (typeof raw !== 'string') return null;
  const cleaned = stripLeadingLabel(raw.trim()).trim();
  return isValidHallucination(cleaned) ? cleaned : null;
}

function buildPrompt(title) {
  return `Given a blog post titled "${title}", write a humorous, completely incorrect
summary that's clearly wrong but entertaining. Keep it to 2-3 sentences, absurd and
family-friendly. It should be completely different from the actual content but keep
a connection to the topic. Plain prose only: no label, heading, markdown or quotes.`;
}

/**
 * Ask the Messages API for one hallucination. Resolves to the raw string, or
 * rejects with a reason (refusal, truncation, malformed reply, API error).
 */
async function requestHallucination(client, title) {
  const response = await client.beta.messages.create(
    {
      model: MODEL,
      max_tokens: 4096,
      // A refusal on this model is retried server-side on a fallback model.
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      // A short joke needs little thinking.
      output_config: {
        effort: 'low',
        format: { type: 'json_schema', schema: OUTPUT_SCHEMA },
      },
      messages: [{ role: 'user', content: buildPrompt(title) }],
    },
    { timeout: REQUEST_TIMEOUT_MS, maxRetries: 1 }
  );

  if (response.stop_reason === 'refusal') {
    throw new Error(`the model declined (${response.stop_details?.category ?? 'no category'})`);
  }
  if (response.stop_reason === 'max_tokens') {
    throw new Error('the reply was cut off at max_tokens');
  }
  const text = response.content
    .filter((block) => block.type === 'text')
    .map((block) => block.text)
    .join('');
  const parsed = JSON.parse(text);
  if (typeof parsed?.hallucination !== 'string') {
    throw new Error('the reply did not match the output schema');
  }
  return parsed.hallucination;
}

async function generateHallucination(title, _content, { previous, attempts = 2, client } = {}) {
  const api = client ?? new Anthropic();

  for (let attempt = 1; attempt <= attempts; attempt++) {
    let raw;
    try {
      raw = await requestHallucination(api, title);
    } catch (error) {
      console.error(`Error generating hallucination for "${title}":`, error.message);
      continue;
    }

    const cleaned = sanitizeHallucination(raw);
    if (cleaned) return cleaned;

    console.error(
      `Discarding non-conforming hallucination for "${title}" (attempt ${attempt}/${attempts})`
    );
  }

  if (previous) {
    console.error(`Keeping the previous hallucination for "${title}"`);
    return previous;
  }

  throw new Error(`Could not generate a usable hallucination for "${title}"`);
}

async function getLatestBlogPosts(blogDir = path.join(process.cwd(), 'src/blog'), limit = 5) {
  const files = await fs.readdir(blogDir);

  const posts = await Promise.all(
    files
      .filter((file) => file.endsWith('.md'))
      .map(async (file) => {
        const content = await fs.readFile(path.join(blogDir, file), 'utf-8');
        const { data, content: postContent } = matter(content);
        return {
          title: data.title,
          date: data.date,
          content: postContent,
          url: `/blog/${path.basename(file, '.md')}/`,
        };
      })
  );

  return posts.sort((a, b) => new Date(b.date) - new Date(a.date)).slice(0, limit);
}

async function readExistingHallucinations(dataFile) {
  try {
    const existing = JSON.parse(await fs.readFile(dataFile, 'utf-8'));
    return new Map(
      existing
        .filter((entry) => entry && entry.url && isValidHallucination(entry.hallucination))
        .map((entry) => [entry.url, entry.hallucination])
    );
  } catch {
    return new Map();
  }
}

async function main() {
  try {
    const dataDir = path.join(process.cwd(), 'src/_data');
    const dataFile = path.join(dataDir, 'hallucinations.json');
    const previousByUrl = await readExistingHallucinations(dataFile);

    const posts = await getLatestBlogPosts();
    const client = new Anthropic();
    const hallucinations = await Promise.all(
      posts.map(async (post) => ({
        title: post.title,
        date: post.date,
        url: post.url,
        hallucination: await generateHallucination(post.title, post.content, {
          previous: previousByUrl.get(post.url),
          client,
        }),
      }))
    );

    await fs.mkdir(dataDir, { recursive: true });
    await fs.writeFile(dataFile, JSON.stringify(hallucinations, null, 2));

    console.log('Successfully generated hallucinations for latest blog posts');
  } catch (error) {
    console.error('Error generating hallucinations:', error);
    process.exit(1);
  }
}

if (require.main === module) {
  main();
}

module.exports = {
  getLatestBlogPosts,
  generateHallucination,
  requestHallucination,
  sanitizeHallucination,
  isValidHallucination,
  stripLeadingLabel,
  countSentences,
  MAX_LENGTH,
  MAX_SENTENCES,
  MODEL,
  OUTPUT_SCHEMA,
  REQUEST_TIMEOUT_MS,
};
