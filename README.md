# Cloud Garden

A standalone 3D garden game built on Cloud House: the floating island, the house and your Sprouts, now with a care-and-grow game. The weather card is gone; it is just the game.

## How a game starts
1. **Launcher**: the cloud mascot bobs while the island loads, with a progress bar and what is happening (size, speed, slow connection, offline). Then the Cloud Garden logo, **who is playing** and **Play** appear.
2. **Intro**: the camera starts up in the clouds and glides down in an arc to Cloud House.
3. **Planting level** (first time, and whenever you plant a new Sprout):
   pick a seed → pick a Vitamix sprouter → dig with the shovel (tap the grass; soil sound, dirt clods fly, bounce and heap up) → the seed drops in → shake the Vitamix packet side to side → touch and hold the clouds to suck up cloud water → touch and hold the seed to water it.
4. **Sprout cutscene**: the mound trembles, a shoot pushes out and unfurls, then pops into your Sprout.
5. **Welcome**: a winning tune plays with confetti of flowers and leaves, the Sprout faces you and dances to say hello, then you keep its generated name, roll a new one, or type your own.

## Players
- The launcher asks for your name the first time. Each player has their own garden: Sprouts and their names, seeds, Vitamix, Dewdrops and levels.
- **Switch player** on the launcher picks another player or makes a **New player**.
- Coming back, your Sprouts are waiting: a short swoop instead of the long glide, and your Sprout dances and says "Welcome back, <your name>!".
- Saved in the browser. In the Claude preview it is also saved to your account's private storage there, so it follows you.

## Weak connections
- **Smaller download**: about 4.5 MB for a first visit instead of 21 MB (WebP textures, meshopt-compressed models, one minified code bundle).
- **Light island**: on a slow link, Data Saver or 2G/3G it loads a lighter island (about 2.7 MB). "Load the light island" on the launcher does it by hand; `?full` forces the full one.
- **Never gives up**: each file is retried with backoff, a stalled download is restarted after 20 s, a cut-off one resumes where the server allows it, and while the device is offline it waits and carries on by itself.
- **Next visit is fast**: every file is kept on the device (Cache API, plus a service worker on a normal web host), so the game opens even with no signal.

## Run it
Static site. Serve the `src` folder (the built files are included, so no build step is needed to play):

    cd src
    python -m http.server 8000

Then open http://localhost:8000 (add `?dev` to run the unbundled modules while editing).

## Build tools (only when changing the code or models)
    cd tools
    npm install
    node optimize-models.mjs   # models-src/ (full-quality originals) -> src/*.gltf + .bin
    node build.mjs             # src/main.js -> src/app.js, new build id, boot loader inlined into index.html

## What's in the game (from your SproutGarden design)
- **Needs**: hunger, thirst, energy, happiness, health. They drop over time (half speed while the app is closed, up to 12 hours).
- **Sprouts look after themselves on Auto**: a hungry Sprout goes fishing and grills its catch, a thirsty one drinks at the spring, and a tired one goes home to sleep.
- **Care**: Feed, Water, Pet and Tonic in the Garden panel or the View Sprout bar.
- **Levels and EXP**: from care and from catching fish. Level-ups pay Dewdrops and can drop a seed into your Bag.
- **Elements**: Earth (Moss), Fire (Ember), Light (Glow), Bloom (Pearl), Ice (Frost). Each has a class, talents and favourite weather for bonus EXP.
- **Shop**: spend Dewdrops on treats, Vitamix packets and seeds.
- **Cross**: two Sprouts at level 4+ that have dropped a seed make a hybrid.
- Up to 3 Sprouts on the island at a time. Progress saves in the browser.

## Left out of the app on purpose
- Hunt Arena combat and betting
- Separate environments (the island is the environment)
- Unlimited Sprouts (the island holds 3)
- The 2D concept images (Sprouts use the 3D character)

## sprout_garden.py
Your original text game with the bugs fixed: seed drops reach the inventory, energy and health recover, Hunt bonuses are granted, random moods work, max health scales with level, blank input no longer crashes, and Petal Pearl is Bloom instead of a second Water. The Hunt Arena is still in this version.
