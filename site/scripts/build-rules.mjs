#!/usr/bin/env node
// Writes site/database.rules.json from site/rules/database.rules.mjs.
// Run: npm run build:site-rules
import { writeFileSync } from 'node:fs'
import { buildRules } from '../rules/database.rules.mjs'

const out = new URL('../database.rules.json', import.meta.url)
writeFileSync(out, JSON.stringify(buildRules(), null, 2) + '\n')
console.log('Wrote site/database.rules.json')
