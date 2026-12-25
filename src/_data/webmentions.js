const fs = require('fs').promises;
const path = require('path');

// Define the data file path
const DATA_FILE_PATH = path.resolve(__dirname, './webmentions.json');

// Webmention data is third-party and attacker-influenceable: anyone can send a
// webmention targeting the site, so author/target URLs and avatar sources are
// untrusted input. Nunjucks autoescaping stops HTML/attribute breakout, but it
// does NOT stop a `javascript:` (or `data:`) URL from executing when rendered
// into an href, and the page CSP allows inline script. Allow only http(s) URLs;
// anything else is dropped to an empty string so it renders inert.
function safeUrl(url) {
  if (typeof url !== 'string') return '';
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:' ? url : '';
  } catch {
    return '';
  }
}

// Plain text from the HTML string webmention.io puts in `data.content`. The
// template autoescapes it again, so decode the common entities first.
function toText(html) {
  const entities = { amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'", nbsp: ' ' };
  return String(html)
    .replace(/<[^>]*>/g, ' ')
    .replace(/&(amp|lt|gt|quot|#39|nbsp);/g, (_m, name) => entities[name])
    .replace(/\s+/g, ' ')
    .trim();
}

// `/api/mentions.json` nests the author, URL and content under `data`; lift
// them to where the template reads them (#564).
function liftData(mention) {
  const { data } = mention;
  if (!data || typeof data !== 'object') return mention;
  return {
    ...mention,
    url: data.url || mention.source,
    author: data.author,
    content: data.content ? { text: toText(data.content) } : undefined,
  };
}

// Return a copy of a mention with its URL fields scheme-sanitized.
function sanitizeMention(mention) {
  // Mentions are untrusted, third-party data (see header note). A `null` or
  // non-object entry would make `mention.author` throw a TypeError inside the
  // `.map` below, bubble to the caller's catch, and wipe *every* like/repost/
  // reply site-wide — the same failure mode the `activity?.` guard prevents.
  // Return an inert, uncategorized entry instead.
  if (!mention || typeof mention !== 'object') {
    return { url: '', author: { url: '', photo: '' } };
  }
  const lifted = liftData(mention);
  const author = lifted.author && typeof lifted.author === 'object' ? lifted.author : {};
  return {
    ...lifted,
    url: safeUrl(lifted.url),
    author: {
      ...author,
      url: safeUrl(author.url),
      photo: safeUrl(author.photo),
    },
  };
}

// Function to process and categorize webmentions
function processWebmentions(mentions) {
  const safe = mentions.map(sanitizeMention);
  // `activity` is untrusted, third-party data (see header note) and may be
  // absent or malformed. Read it with optional chaining so a single mention
  // missing `activity` is simply left uncategorized rather than throwing —
  // an unguarded `m.activity.type` would bubble up to the caller's catch and
  // wipe *every* like/repost/reply site-wide.
  const likes = safe.filter((m) => m.activity?.type === 'like');
  const reposts = safe.filter((m) => m.activity?.type === 'repost');
  // webmention.io calls a plain mention `link`.
  const replies = safe.filter((m) => ['reply', 'mention', 'link'].includes(m.activity?.type));

  return {
    likes,
    reposts,
    replies,
  };
}

module.exports = async function () {
  try {
    const data = await fs.readFile(DATA_FILE_PATH, 'utf8');
    const webmentions = JSON.parse(data);
    return processWebmentions(webmentions.all || []);
  } catch (_err) {
    console.warn(
      'Webmentions: No data file found or error reading it. Returning empty webmentions.'
    );
    return processWebmentions([]);
  }
};

module.exports.processWebmentions = processWebmentions;
module.exports.sanitizeMention = sanitizeMention;
module.exports.safeUrl = safeUrl;
