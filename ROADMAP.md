# Roadmap

Written on 28 December 2026, after walking with release 32.

**What Xplorer is:** a companion for wandering in selected areas of some cities. Not a map app with less in it.

**What already works and must not be lost:** the map that reveals itself as you walk, and the pictures printed in black dots.

**How we work:** one step at a time. Each step is tried locally first, then on a real walk. The next one starts when the walk was good. Nothing is added on the side.

## Step 1. Choosing a place, and getting there

What went wrong: the list says "A shop, 150 m" and nothing else, it is a long page with its close button at the end, and being led did not work.

- [x] One sheet that behaves like an app: a handle, swipe down to close, tap beside to close, half or full height, its title always in view. Every sheet uses it (places, camera, past walk).
- [x] The list shows each place: its name, what kind of place, its sentence, how far, open or not.
- [x] Places grouped or filtered by kind, so 29 places are not one long scroll.
- [x] Tap a place: the map goes to it and the sheet tells its story, with one clear button, "Take me there".
- [ ] Find out why being led failed on the phone. Found so far: with a GPS worse than 35 m the app ignored the position and said nothing. It says so now, and the walk's log is kept with the finished walk and can be sent.
- [x] Test places around Carrer de Borriana removed.
- [x] While being led, the place's name and the next move are always readable, and losing the position is said plainly.

Built in release 33. First test on the phone found two bugs, fixed in release 34:

- Ruzafa chosen, but the list showed Borriana: the neighbourhood you choose now always wins over the one you stand in.
- A dotted line instead of a way: the crossings of the big avenues were missing from the streets, and real detours were refused.

Both are now in `tests/test.js`: a chosen neighbourhood, and a way to every place of Ruzafa from all around it.

**Good when:** on the street, from the list to walking the right way takes two taps, and the lead holds until arrival with the screen on.

The walking screen, redrawn in release 37 (version B of the prototype was chosen):

- [x] The map is the whole screen. The top is only for reading, the bottom for touching. A sheet appears only for things you can act on, below the buttons.
- [x] Tags straight on the map, "All" fixed. They work in a pause too: that is when you look for food.
- [x] Being led does not hide the rest: other places stay on the map and are said in words, never as a touch.
- [ ] Tried on a phone, on a real walk.
- [ ] More places to eat: Ruzafa has three.

## Step 2. A phone in the pocket (thin Android app)

What went wrong: being led stopped when the screen went off. A web page is put to sleep by Android then: no position, no touches. No web fix exists. "Pocket" only works around it by keeping the screen on, black.

- [x] The same web app inside a small Android app (`android/`, built with `sh android/build.sh`). The web version stays, for trying things and for other devices.
- [x] First check, on a Pixel 4 with the screen off for 45 seconds: a position every second, and every touch of a pretend walk arrived.
- [x] The words at the top of the map are also on the locked screen.
- [ ] A real walk of 30 minutes, locked and off the charger: missed touches, and battery.
- [x] The screen you glance at (`js/glance.js`): one arrow, how far, Pause and Picture. It lies over the locked phone during a walk, replaces the black Pocket screen, and is drawn to fit an e-ink device too.
- [ ] A device on a bike, e-ink, with this screen always on; the phone may only give it the position. Which device is open.
- [ ] Walks and pictures already on the phone move to the app, or stay readable where they are.

**Good when:** the phone stays locked in the pocket for a whole walk and every touch arrives.

## Step 3. A home screen that makes you want to go

What went wrong: it reads as a list of settings, not as an invitation.

- [x] One card for each neighbourhood, about half the screen high, swiped through.
- [x] On each: a light map of its streets drawn like the walk map, what you already revealed in ink, its name, how many places are left, and about how long to wander it.
- [x] Country and city stay above the cards.
- [x] "Back in 1, 2, 3 h" reconsidered: the card may already answer it.
- [x] Past walks get their own place, not the bottom of the same page.
- [x] Two or three versions in the lab first, one is chosen.

Version A of three was chosen (cards), built in release 36. "Back in" moved to the settings. What you found on earlier walks is a dot on the card and no longer counted; in a walk it waits at the end of the list. A walk left without ending it is kept.

- [ ] Next: one folder per neighbourhood (`es/valencia/russafa/`) with its places and its streets, each map reaching a little into its neighbours so a way never stops at the edge.
- [ ] Then: "Places on this phone" in the settings, to take neighbourhoods along before a trip.

**Good when:** the choice of where to go is made by looking, not by reading.

## Step 4. Coming home

- [ ] The pictures of a walk in a grid, black dots first, colour behind.
- [ ] Naming, a sentence and sharing, one picture at a time, only when wanted.
- [ ] Quality of the colour photo judged in low light, and the sharper way of taking it tried if needed.

**Good when:** opening yesterday's walk feels like opening a travel notebook.

## Step 5. Further

- [ ] Its own look across all screens, starting from the two things that work: the map and the prints. Made for e-ink too, without looking like a lesser version anywhere.
- [ ] Touches on the wrist, map on an e-ink screen.
- [ ] More cities, each with neighbourhoods and places chosen by hand.
