const fs = require('fs').promises;
const path = require('path');

const raindropFilePath = path.join(__dirname, '../src/_data/raindrop.json');
// Committed by update-raindrop.reads.yml: a runner keeps nothing between runs,
// and without this record every run would resend everything.
const sentWebmentionsPath = path.join(__dirname, '../src/_data/sent-webmentions.json');
const sourceUrl = 'https://sanjaynair.me/reads/';

const USER_AGENT = 'sanjaynair.me-webmention/1.0 (+https://sanjaynair.me)';
const REQUEST_TIMEOUT_MS = 10_000;
// Endpoint discovery only needs the <head> of the target page; cap the read
// so a huge (or hostile) page can't burn memory/time across the whole fan-out.
const MAX_HTML_BYTES = 262_144;
// One link can take two timeouts, so a long backlog of slow sites would outlast
// the job (#595). No link is started past this; the rest wait for the next run.
const RUN_BUDGET_MS = 5 * 60_000;
// How long a failure is left alone before the link is tried again.
const DAY_MS = 86_400_000;
const RETRY_AFTER_DAYS = { 'no-endpoint': 30, error: 7 };

function splitLinkHeader(header) {
  const entries = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < header.length; i++) {
    const c = header[i];
    if (c === '<') depth++;
    else if (c === '>') depth--;
    else if (c === ',' && depth === 0) {
      entries.push(header.slice(start, i));
      start = i + 1;
    }
  }
  entries.push(header.slice(start));
  return entries;
}

function findWebmentionInLinkHeader(header) {
  for (const entry of splitLinkHeader(header)) {
    const urlMatch = entry.match(/<([^>]*)>/);
    if (!urlMatch) continue;
    const params = entry.slice(urlMatch[0].length);
    const relMatch = params.match(/;\s*rel\s*=\s*(?:"([^"]*)"|'([^']*)'|([^;,\s]+))/i);
    if (!relMatch) continue;
    const rel = (relMatch[1] || relMatch[2] || relMatch[3] || '').toLowerCase();
    if (rel.split(/\s+/).includes('webmention')) return urlMatch[1].trim();
  }
  return null;
}

function findWebmentionInHtml(html) {
  const re = /<(?:link|a)\b([^>]*?)\/?>/gi;
  let m;
  while ((m = re.exec(html)) !== null) {
    const attrs = m[1];
    const relMatch = attrs.match(/\srel\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i);
    if (!relMatch) continue;
    const rel = (relMatch[1] || relMatch[2] || relMatch[3] || '').toLowerCase();
    if (!rel.split(/\s+/).includes('webmention')) continue;
    const hrefMatch = attrs.match(/\shref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i);
    if (!hrefMatch) continue;
    const href =
      hrefMatch[1] !== undefined
        ? hrefMatch[1]
        : hrefMatch[2] !== undefined
          ? hrefMatch[2]
          : hrefMatch[3];
    return href;
  }
  return null;
}

async function readCappedText(response, maxBytes) {
  if (!response.body) return await response.text();
  const reader = response.body.getReader();
  const decoder = new TextDecoder('utf-8', { fatal: false });
  let received = 0;
  let out = '';
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    received += value.byteLength;
    out += decoder.decode(value, { stream: true });
    if (received >= maxBytes) {
      try {
        await reader.cancel();
      } catch {}
      break;
    }
  }
  out += decoder.decode();
  return out;
}

async function discoverWebmentionEndpoint(targetUrl) {
  const res = await fetch(targetUrl, {
    method: 'GET',
    redirect: 'follow',
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    headers: { 'User-Agent': USER_AGENT, Accept: 'text/html, */*;q=0.8' },
  });

  // An error page says nothing about whether the target takes webmentions.
  if (!res.ok) {
    try {
      await res.body?.cancel();
    } catch {}
    throw new Error(`HTTP ${res.status}`);
  }

  const baseUrl = res.url || targetUrl;

  const linkHeader = res.headers.get('link');
  if (linkHeader) {
    const found = findWebmentionInLinkHeader(linkHeader);
    if (found !== null) {
      try {
        await res.body?.cancel();
      } catch {}
      return new URL(found, baseUrl).toString();
    }
  }

  const contentType = (res.headers.get('content-type') || '').toLowerCase();
  if (!contentType.includes('text/html') && !contentType.includes('application/xhtml')) {
    try {
      await res.body?.cancel();
    } catch {}
    return null;
  }

  const html = await readCappedText(res, MAX_HTML_BYTES);
  const found = findWebmentionInHtml(html);
  if (found === null) return null;
  return new URL(found, baseUrl).toString();
}

async function sendWebmention(source, target) {
  let endpoint;
  try {
    endpoint = await discoverWebmentionEndpoint(target);
  } catch (err) {
    return { success: false, error: `discovery failed: ${err.message}` };
  }
  if (!endpoint) {
    return { success: false, noEndpoint: true, error: 'no webmention endpoint found' };
  }

  const parsed = new URL(endpoint);
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return { success: false, endpoint, error: `unsupported endpoint scheme: ${parsed.protocol}` };
  }

  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      redirect: 'follow',
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        'User-Agent': USER_AGENT,
        Accept: '*/*',
      },
      body: new URLSearchParams({ source, target }),
    });
    try {
      await res.body?.cancel();
    } catch {}
    if (res.ok) return { success: true, status: res.status, endpoint };
    return { success: false, status: res.status, endpoint, error: `HTTP ${res.status}` };
  } catch (err) {
    return { success: false, endpoint, error: err.message };
  }
}

// A record entry is the ISO date a send succeeded, or `{ failedAt, reason }`.
// Never-tried links come first, so retries cannot starve a new read.
function dueTargets(targets, record, now) {
  const fresh = targets.filter((url) => !record[url]);
  const retries = targets
    .filter((url) => {
      const { failedAt, reason } = record[url] || {};
      return failedAt && now - Date.parse(failedAt) >= RETRY_AFTER_DAYS[reason] * DAY_MS;
    })
    .sort((a, b) => Date.parse(record[a].failedAt) - Date.parse(record[b].failedAt));
  return [...fresh, ...retries];
}

// Written after every link, through a rename, so a killed run keeps its
// progress and never leaves half a file for the commit step.
async function saveRecord(recordPath, record) {
  await fs.writeFile(`${recordPath}.tmp`, JSON.stringify(record, null, 2) + '\n');
  await fs.rename(`${recordPath}.tmp`, recordPath);
}

async function main({
  itemsPath = raindropFilePath,
  recordPath = sentWebmentionsPath,
  now = Date.now,
} = {}) {
  let sentWebmentions = {};
  try {
    const data = await fs.readFile(recordPath, 'utf8');
    sentWebmentions = JSON.parse(data);
  } catch (error) {
    if (error.code !== 'ENOENT') {
      console.error('Error reading sent webmentions record:', error);
      return;
    }
  }

  const items = JSON.parse(await fs.readFile(itemsPath, 'utf8'));
  const targets = dueTargets([...new Set(items.map((item) => item.url))], sentWebmentions, now());
  const deadline = now() + RUN_BUDGET_MS;

  for (const [index, targetUrl] of targets.entries()) {
    if (now() >= deadline) {
      console.log(`Out of time: ${targets.length - index} link(s) left for the next run.`);
      break;
    }
    console.log(`Sending webmention from ${sourceUrl} to ${targetUrl}`);
    let result;
    try {
      result = await sendWebmention(sourceUrl, targetUrl);
    } catch (error) {
      result = { success: false, error: error.message };
    }
    if (result.success) {
      console.log(`Successfully sent webmention for: ${targetUrl}`);
      sentWebmentions[targetUrl] = new Date(now()).toISOString();
    } else {
      console.error(`Failed to send webmention for ${targetUrl}:`, result.error);
      sentWebmentions[targetUrl] = {
        failedAt: new Date(now()).toISOString(),
        reason: result.noEndpoint ? 'no-endpoint' : 'error',
      };
    }
    await saveRecord(recordPath, sentWebmentions);
  }

  console.log('Finished sending webmentions.');
}

if (require.main === module) {
  main().catch((err) => {
    console.error('Error sending webmentions:', err);
    process.exit(1);
  });
}

module.exports = {
  main,
  RUN_BUDGET_MS,
  sendWebmention,
  discoverWebmentionEndpoint,
  splitLinkHeader,
  findWebmentionInLinkHeader,
  findWebmentionInHtml,
  readCappedText,
  MAX_HTML_BYTES,
};
