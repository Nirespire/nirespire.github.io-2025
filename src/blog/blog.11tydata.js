'use strict';

// Directory data for src/blog/: validate every post's front matter at build
// time (see src/_lib/post-schema.js).
const { validatePost } = require('../_lib/post-schema');

module.exports = {
  eleventyDataSchema: validatePost,
};
