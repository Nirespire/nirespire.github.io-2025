// scripts/fetch-raindrop.js

require('../src/_lib/load-env').loadEnv();
const fs = require('fs').promises;
const path = require('path');

let fetch = global.fetch;

const RAINDROP_API_URL = 'https://api.raindrop.io/rest/v1/raindrops/0'; // 0 is for "Unsorted" or "All" collection, check API for specifics if needed

// Abort a hung request so a stalled upstream can't hang the CI job indefinitely.
const FETCH_TIMEOUT_MS = 10000;

if (require.main === module) {
  main();
}
function getOutputPath() {
  return process.env.RAINDROP_OUTPUT_PATH || path.join(__dirname, '../src/_data/raindrop.json');
}

async function main() {
  console.log('Starting fetch-raindrop.js script...');

  const testToken = process.env.RAINDROP_TEST_TOKEN;
  const searchTag = process.env.RAINDROP_SEARCH_TAG;

  if (!testToken) {
    console.error('Error: RAINDROP_TEST_TOKEN environment variable is not set.');
    process.exit(1);
  }
  if (!searchTag) {
    console.error('Error: RAINDROP_SEARCH_TAG environment variable is not set.');
    process.exit(1);
  }

  console.log(`Fetching items with tag: #${searchTag}`);

  try {
    let allItems = [];
    let page = 0;
    let hasMorePages = true;

    while (hasMorePages) {
      const queryParams = new URLSearchParams({
        search: `#${searchTag}`,
        sort: '-created', // Sort by creation date descending
        page: page,
        per_page: 50, // Maximum allowed by Raindrop API - use per_page not perPage
      });

      const response = await fetch(`${RAINDROP_API_URL}?${queryParams.toString()}`, {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${testToken}`,
          'Content-Type': 'application/json',
        },
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      });

      if (!response.ok) {
        const errorBody = await response.text();
        console.error(
          `Error fetching data from Raindrop.io: ${response.status} ${response.statusText}`
        );
        console.error('Error details:', errorBody);
        process.exit(1);
      }

      const data = await response.json();

      if (!data.items || !Array.isArray(data.items)) {
        console.error(
          'Error: Unexpected data structure from Raindrop.io API. "items" array not found.'
        );
        console.error('Received data:', JSON.stringify(data, null, 2));
        process.exit(1);
      }

      allItems = [...allItems, ...data.items];
      console.log(`Successfully fetched ${data.items.length} items from page ${page + 1}.`);

      // Guard against an infinite loop: if the API reports a count larger than
      // the items it actually returns, an empty page would spin forever.
      if (data.items.length === 0) {
        break;
      }

      // Check if we've fetched all items by comparing with total count
      hasMorePages = allItems.length < data.count;
      page++;
    }

    console.log(`Successfully fetched a total of ${allItems.length} items.`);

    const transformedData = allItems.map((item) => ({
      title: item.title || '',
      url: item.link || '',
      excerpt: item.excerpt || '',
      note: item.note || '', // Authored in the Raindrop app; rendered as "My note" commentary
      dateAdded: toIsoOrNull(item.created), // Normalize to ISO; null for missing/invalid dates
      tags: item.tags || [],
    }));

    const outPath = getOutputPath();
    await fs.writeFile(outPath, JSON.stringify(transformedData, null, 2));
    console.log(`Successfully wrote ${transformedData.length} items to ${outPath}`);
  } catch (error) {
    console.error('An error occurred during the fetch process:', error);
    process.exit(1);
  }
}

// Convert a Raindrop `created` value to an ISO string, tolerating missing or
// unparseable dates. `new Date(bad).toISOString()` throws a RangeError, which
// previously aborted the entire fetch (and produced no output file) if a single
// bookmark had a malformed date; return null instead so the run still succeeds.
function toIsoOrNull(value) {
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

// Helper to inject a fetch implementation for tests
function setFetchForTest(fn) {
  fetch = fn;
}

// Export functions for testing
module.exports = {
  main,
  setFetchForTest,
  toIsoOrNull,
};
