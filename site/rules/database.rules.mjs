// The Firebase Realtime Database rules of the landing page's click counters,
// as code. Generates site/database.rules.json (never edit that by hand):
// `npm run build:site-rules`. The app names come from public/apps.json, so
// after adding an app, deploy the landing page (`./p deploy --app home`)
// to publish rules that know it.
import { readFileSync } from 'node:fs'
import { CLICK_COOLDOWN_MS } from '../src/config.js'

const apps = JSON.parse(readFileSync(new URL('../../public/apps.json', import.meta.url), 'utf8'))
export const APP_NAMES = apps.map((a) => a.uri.split('/')[1])

export function buildRules() {
  const last = "newData.parent().parent().child('last').child(auth.uid)"
  return {
    rules: {
      clicks: {
        // Anyone may read the counts, even before signing in.
        '.read': true,
        $app: {
          // Never deleted or reset (validate doesn't run on deletes).
          '.write': 'auth != null && newData.exists()',
          // +1, for an app that exists, in the same write as your cooldown
          // stamp (whose own rule refuses clicks that come too fast).
          '.validate': [
            `$app.matches(/^(${APP_NAMES.join('|')})$/)`,
            'newData.isNumber()',
            "newData.val() === (data.isNumber() ? data.val() : 0) + 1",
            `${last}.val() === now`
          ].join(' && ')
        }
      },
      last: {
        $uid: {
          '.write': 'auth != null && auth.uid === $uid && newData.exists()',
          '.validate': `newData.isNumber() && newData.val() === now && (!data.exists() || (data.isNumber() && data.val() <= now - ${CLICK_COOLDOWN_MS}))`
        }
      }
    }
  }
}
