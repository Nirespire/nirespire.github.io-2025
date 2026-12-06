'use strict';

// Load a local, gitignored `.env` into process.env — for running the content
// scripts or an analytics-on build on a developer machine. CI never has one;
// it passes real environment variables.
//
// Node's built-in process.loadEnvFile replaces the dotenv package with the same
// precedence: a variable already set in the environment wins over the file. It
// throws ENOENT when the file does not exist, which is the normal case, so that
// one error is swallowed; anything else (an unreadable file) still surfaces.
function loadEnv(file = '.env') {
  try {
    process.loadEnvFile(file);
  } catch (err) {
    if (err.code !== 'ENOENT') throw err;
  }
}

module.exports = { loadEnv };
