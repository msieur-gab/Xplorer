# Xplorer

A way to discover a city without looking at a screen.

You take any street you like. The app never plans a route. Within 200 metres, a discovery appears on the map as an empty circle, without a name. Within 70 metres you feel it: one touch for left, two for right, three for ahead. Walk towards it and the phone leads you through the last streets, with a long touch when you are there. Walk on and it goes quiet. If you want to be led, tap a circle or a tag, choose a place, then **Take me there**. The other circles stay while you are led, so you can still get lost on the way.

After the time you set in the settings (two hours unless you change it), two long touches say when to drift home. Once.

The map is a light around your walk. Streets turn to ink as you walk them, the city around them fades to nothing, and the map shows what you discovered. Tap it to see the neighbourhood, tap a place to read about it, pinch and drag to look around, hold it to see every street.

This first version covers parts of Valencia: El Carmen, the old town around Plaça de la Reina and Plaça de la Mare de Déu, Russafa and El Cabanyal. Munich (Glockenbach, Haidhausen, Westend) and Paris (Le Marais, Montmartre, Canal Saint-Martin) are there as a first selection, not yet walked: their places come from OpenStreetMap and reading, and are still to be judged on the spot. Each neighbourhood is a card on the first screen, the nearest first: its streets, in ink where you have walked, what is left to discover and about how long it takes. Swipe to one and start. Tap the name of the city to pick another. From far away you can look around a neighbourhood; the walk waits until you are there. The app opens the city closest to you. It is a test on a phone, before the touches move to the wrist and the map to an e-ink screen.

While walking, the map is the whole screen. The top is only for reading, and stays silent until there is something to say. The bottom is for touching: the buttons, and a row of tags (sights, art, cafés, food, bars, shops). Tap one when you want something, food for example: a sheet rises below the tags with what is open first, nearest first, and how much there is to discover on the way. **All** stays in place and sets everything back. Tap a place to see the way, then **Take me there**. The app never guesses what you need. Every sheet closes with a swipe down, and opens wide with a swipe up. When the GPS is too vague to follow, the app says so.

**Pause** whenever a place deserves more time: nothing touches you, the clock waits, and the map stays as it is. The tags still work, and a walk is ended from there too. The phone's back gesture goes one step back inside the app; during a walk it pauses. The camera opens in a sheet over the walk: take the picture, then keep it or go back and take it again. Pictures come out like those of a thermal-printer camera, one black dot for every pixel of the screen, and mark the place you are at or a find of your own. A find is called after its street and keeps its GPS position. At home, in the finished walk, you can give it a name of its own and a sentence, move it, mark it as shareable or remove it; until then it is private. Nothing is shared yet: the mark only records your choice. Finished walks can be opened again; tap a place to find it on the map.

## Run it

Any static host over HTTPS works, such as GitHub Pages. Location and vibration need a phone; vibration works in Chrome on Android, not on iPhone. In a browser, keep the page open while walking: the lock button shows a plain screen with the next turn, where a button must be held to answer. In the Android app (`sh android/build.sh`), just lock the phone.

    python3 -m http.server   # then open http://localhost:8000
    node tests/test.js

## What to change

Each city has its own folder, `data/<country>/<city>/`, such as `data/es/valencia/`, and is listed in `data/cities.json`. Each of its neighbourhoods has a folder in there, such as `data/es/valencia/russafa/`, with its own places and streets.

- `city.json`: its name, its centre (distances are measured from it), its time zone, its neighbourhoods (`areas`), the simulated walk (`demo`), and the boxes its streets are downloaded from (`osm`, south,west,north,east).
- `<neighbourhood>/places.json`: its places. Its tag (`kind`: `see`, `museum`, `art`, `cafe`, `eat`, `night` or `shop`), one sentence each, when they make sense (`when`) and when they are open (`hours`, Sunday first; 25.5 is 1:30 the next morning; `special` for holidays; `r` when a place is large and counts as reached from further away).
- `<neighbourhood>/streets.json`: every street within 500 m of one of its places. Neighbours overlap, so a way never stops at an edge. The city's own `streets.json` holds what lies in between.
- `streets.json` and `osm-named.json`: downloaded, never written by hand (see The map).
- `RULES` in `js/core.js`: how close, how often, and how poor the GPS may be before it stays silent.

The settings hold a choice between light, dark and like the phone (prints stay on white paper), and a switch to be pointed only to what is open. It is off for now, while testing. The map and the lists always show every place: what is closed is paler, and says when it opens. The settings open from the first screen and from the map.

## Sharing an address with other apps

Every GitHub Pages site of one account shares the same browser storage. This app keeps to its own folder, and all its saved data is named `xplorer-…`. With each release, raise the number in `js/release.js`: the new files are saved together in the background and used at the next opening. The page never reloads by itself.

## The map

Streets come from OpenStreetMap, in the `streets.json` files: every street is its kind (`residential`, `footway`…) then its name (empty if it has none), then its points. The **Refresh streets** action downloads them again, for every city, from the boxes in each `city.json`. It also runs by itself when a `city.json` or `data/cities.json` changes. Locally: `node tools/fetch-osm.mjs`, or `node tools/fetch-osm.mjs de/munich` for one city. After adding or moving a place, run `node tools/split.mjs es/valencia`: it shares the streets out again, without downloading.

The app draws them itself, in black on white and the greys between. Main streets are heavier than streets, and streets heavier than alleys and paths. Your walk carries a light: the streets it touched are in ink, the city around them shows in grey, weaker and weaker, and beyond about 320 metres the unexplored is invisible. A finished walk looks the same. There the map stays in place and a sheet over its foot tells the walk: tap a place, on the map or in the sheet, and the map goes to it. When you are led somewhere, the way ahead is lit too. Hold the map to see every street in ink.

### Adding a city

1. Make its folder, such as `data/de/munich/`, with a `city.json` (copy Valencia's and change it), and in it a folder with a `places.json` for each neighbourhood.
2. Add `"de/munich"` to `data/cities.json`.
3. Download its streets: `node tools/fetch-osm.mjs de/munich`. `osm-named.json` then lists the named places of OpenStreetMap there, to choose from and to check pins.
4. Run `node tests/test.js`: every place must sit in one of the city's neighbourhoods and be reachable on foot. Then push.

A phone keeps the cities it has opened, so it works offline there. The drawing is the app's own: a few lines of canvas code, with no map library and no map tiles.

## Privacy

Your position, walks and pictures stay on the phone. A picture is kept as a dotted print, with the photo behind it at up to 2048 pixels. Nothing is sent anywhere: streets and places are part of the app.

Streets © OpenStreetMap contributors, ODbL. Most places are positioned from OpenStreetMap, a few are approximate; opening hours were checked on 27 December 2026.

## The look

Every screen is made of the same few parts: pills, rows, switches, forms, sheets. How they look is in `css/style.css`, how they are made is in `js/ui.js`, and `design.html` shows them all. A new screen uses these; a new size or shape is added there, never on one screen.
