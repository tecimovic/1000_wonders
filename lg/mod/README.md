# World of 1000 Wonders: Map Marker

A Fabric **client** mod for Minecraft Java **26.4.1**: press **Ctrl-M**
wherever you stand, give the place a name, a type and some features, and
"Post to the map": it appears on https://platycore.com/lg/ for everyone,
within a second. It never talks to the Minecraft server, so it works on any
server (and in single-player), and nobody else needs it.

## For players

1. Install [Fabric Loader](https://fabricmc.net/use/) for Minecraft 26.4.1,
   and put [Fabric API](https://modrinth.com/mod/fabric-api) (for 26.4.1) and
   `lgmap-1.0.0.jar` (from the map's owner) into your `.minecraft/mods`.
2. In the game, press **Ctrl-M**. The first time, it says you're not on the
   allow-list yet: click **Copy my id** and send the id to the map's owner.
3. Once you're on the list, Ctrl-M → name, type (click to cycle), features
   (optional, comma-separated) → **Post to the map**.

The key is in Options → Controls → Key Binds → "World of 1000 Wonders".
`config/lgmap.json` has `"requireCtrl": true`; set it to `false` to use the
key without Ctrl. Your sign-in (and with it your id on the allow-list) is in
`config/lgmap-signin.json`: keep it, or you'll get a new id.

## For the owner

`./p lg mod build` builds `lg/mod/build/libs/lgmap-<version>.jar`, with the
lg-world Firebase config from `lg/src/firebaseConfig.js` baked in (needs
Java 25+; the first build downloads Minecraft). `./p lg mod install` also copies
it into your own mods folder. `./p lg allow add <id> <name>` lets someone post.
Setup of the database: `lg/doc/firebase-setup.md`.

Code: `LgMapClient` (the key, the config), `MarkScreen` (the screen, the
post), `FirebaseRest` (Firebase Auth + Realtime Database over REST, no
Minecraft in it). Minecraft 26.x is unobfuscated, so the code uses Mojang's
own names (no mappings).
