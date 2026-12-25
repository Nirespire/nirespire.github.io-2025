'use strict';

// Directory data for src/blog/: validate every post's front matter at build
// time (see src/_lib/post-schema.js).
const { validatePost } = require('../_lib/post-schema');
const { metaDescription } = require('../_lib/description');

module.exports = {
  eleventyDataSchema: validatePost,
  eleventyComputed: {
    // A separate key: a computed `description` cannot read the front-matter
    // value it would replace.
    metaDescription: (data) => metaDescription(data),
  },
};
