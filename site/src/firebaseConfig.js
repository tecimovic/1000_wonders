// Firebase web config for the landing page's click counters: the site's OWN
// Firebase project, separate from Zigbee Wars' and the fire pit's (see
// site/doc/firebase-setup.md). These values are NOT secrets: Firebase web
// configs are public by design, and the rules in site/database.rules.json
// control access. From the Firebase console: Project settings → Your apps →
// Web app. Only the values go here.
//
// While apiKey or databaseURL is empty, the landing page shows no counters.
// ./p deploy reads projectId from here to publish the rules (and skips that
// while it's empty).
export default {
  apiKey: "AIzaSyCXgKYbaBtydCtw8mY_Q_HmdEqOuvNxXXo",
  authDomain: "platycore-site.firebaseapp.com",
  databaseURL: "https://platycore-site-default-rtdb.firebaseio.com",
  projectId: "platycore-site",
  storageBucket: "platycore-site.firebasestorage.app",
  messagingSenderId: "310278704884",
  appId: "1:310278704884:web:b89798f35a4b06373bd8a1",
  measurementId: "G-MF1J99EVCV"
}
