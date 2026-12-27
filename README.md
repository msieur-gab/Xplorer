# Xplorer

A way to discover a city without looking at a screen.

You take any street you like. The app never plans a route. Within 200 metres, a discovery appears on the map as an empty circle, with its distance but no name. Within 70 metres you feel it: one touch for left, two for right, three for ahead. Walk towards it and the phone leads you through the last streets, with a long touch when you are there. Walk on and it goes quiet. If you want to be led from further away, tap **Take me there**.

If you gave a time to be back, two long touches say when to drift home. Once.

The map is black on white and starts empty. Streets appear as you walk them, so the map shows what you discovered instead of giving it away. Tap it to see the neighbourhood, pinch and drag to look around, hold it to see every street.

This first version covers four parts of Valencia: El Carmen, the old town around Plaça de la Reina and Plaça de la Mare de Déu, Russafa and El Cabanyal. You don't choose one: it leads you to whatever is nearest. It is a test on a phone, before the touches move to the wrist and the map to an e-ink screen.

**Pause** whenever a place deserves more time: nothing touches you, the clock waits, and up to three other places close by are listed. Pictures come out like those of a thermal-printer camera, one black dot for every pixel of the screen, and mark the place you are at or a find of your own. A find has a name, a sentence and its GPS position, and is private unless you mark it as shareable. Pictures and finds can be removed, right away or later. Nothing is shared yet: the mark only records your choice. Finished walks can be opened again; tap a place to find it on the map.

## Run it

Any static host over HTTPS works, such as GitHub Pages. Location and vibration need a phone; vibration works in Chrome on Android, not on iPhone. Keep the page open while walking: **Pocket** blacks out the screen and ignores accidental taps.

    python3 -m http.server   # then open http://localhost:8000
    node tests/test.js

## What to change

- `data/places.json`: the places. One sentence each, when they make sense (`when`) and when they are open (`hours`, Sunday first; 25.5 is 1:30 the next morning; `special` for holidays; `r` when a place is large and counts as reached from further away).
- `RULES` in `js/core.js`: how close, how often, and how poor the GPS may be before it stays silent.

A switch on the first screen turns everything dark for the evening. Prints stay on white paper.

## Sharing an address with other apps

Every GitHub Pages site of one account shares the same browser storage. This app keeps to its own folder, and all its saved data is named `xplorer-…`. With each release, raise the number in `js/release.js`: the new files are saved together in the background and used at the next opening. The page never reloads by itself.

## The map

Streets come from OpenStreetMap as plain coordinates, in `data/streets.json`. The **Refresh streets** action downloads them again; areas are listed in `tools/fetch-osm.mjs`. The drawing is the app's own: a few lines of canvas code, with no map library and no map tiles.

## Privacy

Your position, walks and pictures stay on the phone. A picture is kept as a dotted print, with the photo behind it at up to 2048 pixels. Nothing is sent anywhere: streets and places are part of the app.

Streets © OpenStreetMap contributors, ODbL. Most places are positioned from OpenStreetMap, a few are approximate; opening hours were checked on 27 December 2026.
