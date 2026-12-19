#!/usr/bin/env node
// Prints the admin password part of zigbeeWarsAdmin ({ public, key }), for a
// new admin password (see zw/src/admin.js for how it works). The password is
// read from stdin (prompted when interactive), never from arguments, so it
// doesn't land in shell history.
//
//   node zw/scripts/admin-setup.mjs > admin.json
//   npx -y firebase-tools@16.0.0 database:update /zigbeeWarsAdmin admin.json --project zigbee-wars
//   rm admin.json
//
// database:update MERGES: it replaces public and key, and keeps the
// statistics and login sessions next to them. (Don't use the console's
// Import JSON for this: it replaces everything at the chosen location.)
//
// Don't commit the output: its "key" logs you in as admin without the
// password. (It's a PBKDF2 hash, so the password itself can't be read back.)

import { createInterface } from 'node:readline/promises'
import { adminRecord, proofFor } from '../src/admin.js'

let password
if (process.stdin.isTTY) {
  const rl = createInterface({ input: process.stdin, output: process.stderr })
  password = await rl.question('Admin password: ')
  rl.close()
} else {
  let text = ''
  for await (const chunk of process.stdin) text += chunk
  password = text.split(/\r?\n/)[0]
}
if (!password) {
  console.error('A password is required.')
  process.exit(1)
}
const rec = await adminRecord(password)
if ((await proofFor(password, rec.public.salt, rec.public.iterations)) !== rec.key) process.exit(1)
console.log(JSON.stringify(rec, null, 2))
