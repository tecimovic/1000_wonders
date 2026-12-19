#!/usr/bin/env node
// Prints the zigbeeWarsAdmin record for the database, for a new admin password
// (see zw/src/admin.js for how it works). The password is read from stdin
// (prompted when interactive), never from arguments, so it doesn't land in
// shell history.
//
//   node zw/scripts/admin-setup.mjs > zigbee-wars-admin.json
//
// Then import the file in the Firebase console (Realtime Database → Data →
// ⋮ → Import JSON). Importing at the root REPLACES THE WHOLE DATABASE, which
// is a wipe of the etherverse. Then delete the file.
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
console.log(JSON.stringify({ zigbeeWarsAdmin: rec }, null, 2))
