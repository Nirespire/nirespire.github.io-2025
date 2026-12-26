'use strict';

const fs = require('node:fs');
const path = require('node:path');

// Front-matter contract for a blog post, enforced at build time through
// Eleventy's `eleventyDataSchema` hook (registered in src/blog/blog.11tydata.js).
// A post that breaks it fails `npm run build` with the file and every bad field
// named, instead of shipping a page with an empty <title>, an "Invalid Date"
// byline or an LCP cover image without alt text.

const IMAGES_DIR = path.join(__dirname, '..', 'assets', 'images');
const POST_LAYOUT = 'layouts/post.njk';

const nonEmptyString = (value) => typeof value === 'string' && value.trim() !== '';

/** Returns a list of problems with one post's data; empty when it is valid. */
function postProblems(data) {
  const problems = [];

  if (!nonEmptyString(data.title)) problems.push('`title` must be a non-empty string');

  if (!(data.date instanceof Date) || Number.isNaN(data.date.getTime())) {
    problems.push('`date` must be a valid date (YYYY-MM-DD)');
  } else {
    // The URL slug starts with the date, so the two must agree. This also
    // catches an impossible date: the YAML parser silently rolls 2018-13-45
    // over into 2019-02-14 rather than rejecting it.
    const slugDate = /(?:^|\/)(\d{4}-\d{2}-\d{2})-[^/]*\.md$/.exec(data.page?.inputPath ?? '')?.[1];
    const isoDate = data.date.toISOString().slice(0, 10);
    if (slugDate && slugDate !== isoDate) {
      problems.push(`\`date\` (${isoDate}) must match the file name's date (${slugDate})`);
    }
  }

  // Published as the JSON-LD `dateModified`; absent means never modified.
  if (data.dateModified !== undefined) {
    if (!(data.dateModified instanceof Date) || Number.isNaN(data.dateModified.getTime())) {
      problems.push('`dateModified`, when set, must be a valid date (YYYY-MM-DD)');
    } else if (data.date instanceof Date && data.dateModified < data.date) {
      problems.push('`dateModified` must not be earlier than `date`');
    }
  }

  if (data.layout !== POST_LAYOUT) problems.push(`\`layout\` must be "${POST_LAYOUT}"`);

  if (!Array.isArray(data.tags) || data.tags.length === 0 || !data.tags.every(nonEmptyString)) {
    problems.push('`tags` must be a non-empty list of non-empty strings');
  }

  if (data.subtitle !== undefined && !nonEmptyString(data.subtitle)) {
    problems.push('`subtitle`, when set, must be a non-empty string');
  }

  if (data.coverImage !== undefined) {
    // post.njk renders the cover as the page's LCP image and its og:image.
    const valid =
      nonEmptyString(data.coverImage) &&
      data.coverImage.startsWith('/assets/images/') &&
      fs.existsSync(path.join(IMAGES_DIR, data.coverImage.slice('/assets/images/'.length)));
    if (!valid) problems.push('`coverImage` must name an existing file under /assets/images/');
    // Empty alt reads as decorative to axe, so only this check catches it.
    if (!nonEmptyString(data.coverImageAlt)) {
      problems.push('`coverImageAlt` is required with `coverImage`');
    }
  }

  return problems;
}

/** The eleventyDataSchema callback: throws on an invalid post. */
function validatePost(data) {
  // The directory also holds the blog index (index.njk); only posts are checked.
  if (!data.page || !data.page.inputPath.endsWith('.md')) return;
  const problems = postProblems(data);
  if (problems.length > 0) {
    throw new Error(`Invalid front matter:\n  - ${problems.join('\n  - ')}`);
  }
}

module.exports = { postProblems, validatePost };
