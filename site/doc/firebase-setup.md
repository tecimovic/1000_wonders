# The landing page's click counters: setting up their Firebase project

The counters (the small number in the bottom-right corner of each app's card
on http://platycore.com) live in the site's **own** Firebase project,
separate from Zigbee Wars (`zigbee-wars`) and Greg's Virtual Fire Pit
(`virtual-fire-pit`). Until it exists, the landing page simply shows no
numbers.

One-time setup, in the Firebase console (https://console.firebase.google.com),
signed in with the same Google account as for the other two:

1. **Create the project.** "Create a project", name it e.g. `platycore-site`.
   Note the **project ID** under the name (Firebase may add a suffix).
   Google Analytics: off. Plan: the free Spark plan is fine.
2. **Anonymous sign-in.** Build → Authentication → Get started → Sign-in
   method → **Anonymous** → Enable → Save. Then Authentication → Settings →
   Authorized domains: add `platycore.com` (`localhost` is there already).
3. **The database.** Build → Realtime Database → Create database. Pick a
   location, and **Start in locked mode** (our rules replace that). Copy the
   database URL from the top of the Data tab.
4. **The web config.** Project settings (gear icon) → General → Your apps →
   the web icon `</>` → nickname `site`, no Firebase Hosting → Register app.
   Copy the **values** of the `firebaseConfig` it shows into
   `site/src/firebaseConfig.js` (`apiKey`, `authDomain`, `databaseURL`,
   `projectId`, `storageBucket`, `messagingSenderId`, `appId`), keeping
   that file's `export default { ... }` shape. Don't paste the whole snippet
   (no `initializeApp`, no Analytics). If it has no `databaseURL`, use the URL
   from step 3. These values are public by design: committing them is fine.
5. **Publish the rules and the page.** `./p deploy --app home` (or a
   plain `./p deploy`): it reads `projectId` from that file, runs
   `npm run test:site-rules` in the emulator, publishes
   `site/database.rules.json`, then uploads the landing page. Your
   `firebase-tools` login covers this project too.
6. **Try it.** Open http://platycore.com, click an app, go back: its number
   went up by one. (One counted click per browser per 2 s.)

The counters start at 0. The rules know the apps from `public/apps.json`:
after adding an app, deploy the landing page again (`./p deploy --app home`),
or clicks on the new app are refused (the click still works; it just isn't
counted).
