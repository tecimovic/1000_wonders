#!/usr/bin/env node
// Run by ./p deploy after the rules: the first time, uploads lg/places.json
// into the empty database; afterwards only adds the place types. See sync.mjs.
// node lg/scripts/deploy-data.mjs --project <id> [--dry-run]
process.argv.splice(2, 0, 'deploy')
await import('./sync.mjs')
