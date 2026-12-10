# Cloud Garden

A standalone 3D garden game built on Cloud House: the floating island, the house and your Sprouts, now with a care-and-grow game. The weather card is gone; it is just the game.

## How a game starts
1. **Launcher**: the cloud mascot bobs while the island loads (with a progress bar and a Reload button if it takes too long), then the Cloud Garden logo and **Play** appear.
2. **Intro**: the camera starts up in the clouds and glides down in an arc to Cloud House.
3. **Planting level** (first time, and whenever you plant a new Sprout):
   pick a seed → pick a Vitamix sprouter → dig with the shovel (tap the grass; soil sound, dirt clods fly, bounce and heap up) → the seed drops in → shake the Vitamix packet side to side → touch and hold the clouds to suck up cloud water → touch and hold the seed to water it.
4. **Sprout cutscene**: the mound trembles, a shoot pushes out and unfurls, then pops into your Sprout.
5. **Welcome**: a winning tune plays with confetti of flowers and leaves, the Sprout faces you and dances to say hello, then you keep its generated name, roll a new one, or type your own.

## Run it
Static site, no build step. Serve the `src` folder:

    cd src
    python -m http.server 8000

Then open http://localhost:8000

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
