# Greg's Virtual Fire Pit: setting up its Firebase project

The fire pit has its **own** Firebase project, separate from Zigbee Wars
(`zigbee-wars`): its own database, its own rules, its own 100-connection
quota. Until it exists, the app runs in local demo mode (the tabs of one
browser share a fire), so none of this blocks development.

One-time setup, in the Firebase console (https://console.firebase.google.com),
signed in with the same Google account as for Zigbee Wars:

1. **Create the project.** "Create a project", name it e.g. `virtual-fire-pit`.
   Note the **project ID** it shows under the name (Firebase may add a suffix,
   like `virtual-fire-pit-3f2a1`). Google Analytics: off (not needed).
   Plan: the free Spark plan is fine.
2. **Anonymous sign-in.** Build → Authentication → Get started → Sign-in
   method → **Anonymous** → Enable → Save. Then Authentication → Settings →
   Authorized domains: add `platycore.com` (`localhost` is there already).
3. **The database.** Build → Realtime Database → Create database. Pick a
   location (e.g. Belgium `europe-west1`, or `us-central1`), and **Start in
   locked mode** (our rules replace that anyway). Copy the database URL shown
   at the top of the Data tab, e.g.
   `https://virtual-fire-pit-default-rtdb.europe-west1.firebasedatabase.app`.
4. **The web config.** Project settings (gear icon) → General → Your apps →
   the web icon `</>` → nickname `fp`, no Firebase Hosting → Register app.
   Copy the values of the `firebaseConfig` it shows into
   `fp/src/firebaseConfig.js` (`apiKey`, `authDomain`, `databaseURL`,
   `projectId`, `storageBucket`, `messagingSenderId`, `appId`). If the
   snippet has no `databaseURL`, use the URL from step 3. These values are
   public by design: committing them is fine.
5. **Publish the rules.** `./p deploy` (or `./p deploy --app fp`) does it from now on: it reads `projectId`
   from `fp/src/firebaseConfig.js`, runs the rules tests in the emulator,
   publishes `fp/database.rules.json` to that project, and only then uploads
   the site. The `npx firebase-tools@16.0.0 login` done for Zigbee Wars
   covers this project too (same Google account). To publish them by hand:
   `npx -y firebase-tools@16.0.0 deploy --only database --config fp/firebase.json --project <project-id>`
   (or paste `fp/database.rules.json` into Realtime Database → Rules → Publish).
6. **Try it.** `npm run dev:fp`, open `/fp/` in two different browsers (or one
   normal and one private window: two tabs of one browser are the same
   anonymous user on Firebase), join with both, walk around.

Optional: in the Google Cloud console (APIs & Services → Credentials), restrict
the project's browser API key to the referrers `platycore.com/*` and
`localhost:*`.

Limits: the Spark plan allows 100 simultaneous connections (every open fire
pit page is one, joined or not) and 10 GB/month of downloads. Each walking man
sends at most ~8 small position updates per second, which every viewer
downloads, so a few dozen men are fine.
