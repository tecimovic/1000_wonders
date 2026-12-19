#!/usr/bin/env node
// Writes fp/database.rules.json from fp/rules/database.rules.mjs.
// Run: npm run build:fp-rules
import { writeFileSync } from 'node:fs'
import { buildRules } from '../rules/database.rules.mjs'

const out = new URL('../database.rules.json', import.meta.url)
writeFileSync(out, JSON.stringify(buildRules(), null, 2) + '\n')
console.log('Wrote fp/database.rules.json')
