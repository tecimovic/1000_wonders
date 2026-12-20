#!/usr/bin/env node
// lg/places.json ⇄ the lg-world database, with the firebase-tools login (the
// owner: the rules don't apply). Run through ./p:
//   download  ./p lg download   the database's places → lg/places.json
//   upload    ./p lg upload     lg/places.json → the database (on top: see
//                               uploadUpdates in lg/src/places.js)
//   deploy    ./p deploy        the first time (no places in the database
//                               yet): upload; afterwards only adds the types
// node lg/scripts/sync.mjs <download|upload|deploy> --project <id> [--dry-run]
//
// firebase-tools' database commands don't work against the emulator, so the
// tests (lg/test/rules.test.mjs) run toFile() and uploadUpdates() over REST.
import { execFileSync } from 'node:child_process'
import { readFileSync, writeFileSync, mkdtempSync, rmSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { toFile, formatFile, uploadUpdates, DIMENSIONS } from '../src/places.js'

const FILE = fileURLToPath(new URL('../places.json', import.meta.url))
const [what, ...args] = process.argv.slice(2)
const project = args.includes('--project') ? args[args.indexOf('--project') + 1] : null
const dryRun = args.includes('--dry-run')
if (!['download', 'upload', 'deploy'].includes(what) || !project) {
  console.error('usage: sync.mjs <download|upload|deploy> --project <id> [--dry-run]')
  process.exit(2)
}

const firebase = (...a) =>
  execFileSync('npx', ['-y', 'firebase-tools@16.0.0', ...a, '--project', project], { encoding: 'utf8' })
const getPlaces = () => JSON.parse(firebase('database:get', '/places').trim() || 'null') ?? {}
const readFile = () => (existsSync(FILE) ? JSON.parse(readFileSync(FILE, 'utf8')) : {})
const count = (data) => DIMENSIONS.reduce((n, d) => n + Object.keys(data?.[d] ?? {}).length, 0)
const list = (xs) => (xs.length > 8 ? xs.slice(0, 8).join(', ') + `, ... (${xs.length})` : xs.join(', '))

function update(updates) {
  const dir = mkdtempSync(join(tmpdir(), 'lg-sync-'))
  try {
    const file = join(dir, 'update.json')
    writeFileSync(file, JSON.stringify(updates))
    firebase('database:update', '/', file, '--force')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

function upload(file, current) {
  const { updates, written, removed, kept, types } = uploadUpdates(file, current)
  console.log(`lg/places.json → ${project}: ${written} places written, ${removed.length} removed` +
    `${removed.length ? ` (${list(removed)})` : ''}, ${types.length} types.`)
  if (kept.length) {
    console.log(`Kept ${kept.length} posted places that lg/places.json doesn't have (posted since the last download?` +
      ` "./p lg download" brings them in; to delete one, use the Firebase console): ${list(kept)}`)
  }
  if (dryRun) return console.log('Dry run: nothing written.')
  update(updates)
  console.log('Uploaded.')
}

if (what === 'download') {
  const data = getPlaces()
  const old = readFile()
  const file = toFile(data, old)
  const key = (d, p) => d + '/' + JSON.stringify(p)
  const before = new Set(DIMENSIONS.flatMap((d) => (old[d] ?? []).map((p) => key(d, p))))
  const after = new Set(DIMENSIONS.flatMap((d) => file[d].map((p) => key(d, p))))
  const changed = [...after].filter((p) => !before.has(p)).length
  const gone = [...before].filter((p) => !after.has(p)).length
  console.log(`${project} → lg/places.json: ${count(file)} places (${changed} new or changed, ${gone} gone or changed).`)
  if (count(file) === 0 && count(old) > 0) {
    console.error('The database has no places: not overwriting lg/places.json with nothing. (First time? Use ./p lg upload.)')
    process.exit(1)
  }
  if (dryRun) process.exit(0)
  writeFileSync(FILE, formatFile(file))
  console.log('Written. (git diff lg/places.json shows what changed.)')
} else if (what === 'upload') {
  upload(readFile(), getPlaces())
} else {
  const current = getPlaces()
  if (count(current) === 0) {
    console.log('The database has no places yet: uploading lg/places.json.')
    upload(readFile(), current)
  } else {
    // Places are synced only by ./p lg upload/download; deploy just makes
    // sure every type in places.json (and EXTRA_TYPES) is offered.
    const { updates, types } = uploadUpdates(readFile(), current)
    const typeUpdates = Object.fromEntries(Object.entries(updates).filter(([k]) => k.startsWith('meta/types/')))
    console.log(`The database has ${count(current)} places: leaving them (./p lg upload/download sync them); ${types.length} types.`)
    if (!dryRun) update(typeUpdates)
  }
}
