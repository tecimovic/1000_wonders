#!/usr/bin/env node
// Writes zw/database.rules.json from zw/rules/database.rules.mjs (whose
// numbers come from zw/src/config.js). Run: npm run build:zw-rules
import { writeFileSync } from 'node:fs'
import { buildRules } from '../rules/database.rules.mjs'

const out = new URL('../database.rules.json', import.meta.url)
writeFileSync(out, JSON.stringify(buildRules(), null, 2) + '\n')
console.log('Wrote zw/database.rules.json')
