// Firebase web config for Greg's Virtual Fire Pit (project "virtual-fire-pit"): its
// OWN Firebase project, separate from Zigbee Wars (see
// fp/doc/firebase-setup.md). These values are NOT secrets: Firebase web
// configs are public by design, and access is controlled by the database
// rules in fp/database.rules.json. From the Firebase console: Project
// settings → Your apps → Web app. Only the values go here: net/firebaseDb.js
// does the initializing (no Analytics).
//
// While apiKey or databaseURL is empty, the pit runs in "local demo mode":
// the tabs of one browser stand around the same fire. ./p deploy also reads
// projectId from here to publish the rules (and skips that while it's empty).
export default {
  apiKey: 'AIzaSyAAyDPnl0AASK7QlV4DP66E6wA6FHDXxC4',
  authDomain: 'virtual-fire-pit.firebaseapp.com',
  databaseURL: 'https://virtual-fire-pit-default-rtdb.firebaseio.com',
  projectId: 'virtual-fire-pit',
  storageBucket: 'virtual-fire-pit.firebasestorage.app',
  messagingSenderId: '747334171754',
  appId: '1:747334171754:web:d83c72e216b397ee439e13'
}
