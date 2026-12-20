#!/usr/bin/env node
// Writes lg/database.rules.json from lg/rules/database.rules.mjs.
// Run: npm run build:lg-rules
import { writeFileSync } from 'node:fs'
import { buildRules } from '../rules/database.rules.mjs'

const out = new URL('../database.rules.json', import.meta.url)
writeFileSync(out, JSON.stringify(buildRules(), null, 2) + '\n')
console.log('Wrote lg/database.rules.json')
