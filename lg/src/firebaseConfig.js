// Firebase web config of the World of 1000 Wonders map: its OWN Firebase
// project, "lg-world" (see lg/doc/firebase-setup.md), separate from the
// others. These values are NOT secrets: Firebase web configs are public by
// design, and the rules in lg/database.rules.json control access. From the
// Firebase console: Project settings → Your apps → Web app. Only the values
// go here.
//
// While apiKey or databaseURL is empty, the map shows lg/places.json and the
// Map Marker mod can't post. ./p deploy reads projectId from here to publish
// the rules and the first places (and skips that while it's empty); ./p lg mod build
// bakes apiKey and databaseURL into the mod.
export default {
  apiKey: "AIzaSyASM93hKuXncu4wPVNmBVvCxZNHmJCirm8",
  authDomain: "lg-world.firebaseapp.com",
  databaseURL: "https://lg-world-default-rtdb.firebaseio.com",
  projectId: "lg-world",
  storageBucket: "lg-world.firebasestorage.app",
  messagingSenderId: "507854491808",
  appId: "1:507854491808:web:0d9d3f16ea6349439ef9c5"

}
