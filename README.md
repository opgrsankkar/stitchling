<img src="public/favicon.svg" width="64" height="64" alt="">

# Stitchling

A 3D isometric platformer for the browser, set in a hand-sewn world of felt, knit,
corrugated card and buttons. Built with Three.js, TypeScript and Vite. Every texture,
model, sound and tune is generated in code, so there are no asset files to manage.

```sh
npm install
npm run dev        # play at http://localhost:5173
npm run build      # type-check and bundle to dist/
npm run playtest   # automated mechanics checks plus full runs of all three levels by bots (about a minute)
```

`npm run playtest` uses installed Chrome. Set `CHROME_PATH` for another Chromium, or
run some parts with `npm run playtest -- zip steer`: `solid`, `2solid` and `3solid` (nothing that looks solid
can be walked through, one for each level), `hands`, `mend`, `ribbon`,
`pocket`, `oops`, `bounds`, `steer`, `zip`, `kitten`, `gamepad`, `touch`, `phone`, `quality`, and the bots that play the whole level,
`walk`, `run`, `right45`, `right27` (only hold right, at each camera angle) and `child1`
to `child3`. The `child` bots play like a small child: mostly holding right, wandering,
and mashing at random. `child1` only ever uses the stick and the jump button. `biscuits`
and `climb` check level 2, and `2walk`, `2run`, `2right45`, `2right27`, `2child1` to `2child5` play it.
Level 3 is checked by `opening` (the first scene), `shell` (the snails, the ending, the rips), `slopes`, `thread`, `hoop`, `drops` and
`shoves` (the ball in every place and corner) and `behind` (a hero who went on without the ball), and played by
`3walk`, `3run` and `3child1` to `3child5`.

## Controls

The game controller comes first. Pictures in the game show the buttons of whatever was
used last: controller, keyboard or touch.

| | Gamepad | Keyboard |
|---|---|---|
| Move | Left stick / d-pad | WASD / arrows |
| Jump. Hold for height, and to float once the hero has the flower | A | Space / K / Z |
| Hand: punch. On the pocket cushion: hop in. Beside a knitting kit: use it | X | E / X |
| Run | RB / RT | Shift |
| Pause, camera angle, mute | Start, Back, – | Esc, C, M |
| Playtest tools | – | ` |

B, Y, LB and LT do nothing during play. They are kept free for the mechanics of later levels.

Right is always right on screen, on every device. That is diagonal to the path, so a
child who just holds right drifts to the near edge and then slides along it at full
speed. The edge cannot be walked off.

Touch devices get an on-screen stick, a jump button and a hand button. Tapping Play,
Restart or Resume on a phone fills the screen, except on iPhones, where Safari does not allow it. Menus work with
the d-pad or stick: A selects, B closes the pause menu, left/right adjusts a setting.

## Graphics

Auto starts at High and steps down until the game holds 60 frames a second. Low draws at
most 720 lines, leaves out the sheen on cloth and redraws shadows every other frame. Auto
can go one step further, to 540 lines. Text and menus stay sharp. The steps are
`SHARPNESS` in `src/render/stage.ts`.

## Mistakes

Made for ages 3 to 5: there is no dying, no lives, no timer and no game over, and a
mistake never resets anything in the level.

- **Bump into something grumpy:** a head-over-heels roll that spills up to three buttons.
  They can be picked straight back up. Stuffing is never lost.
- **Fall in a gap:** the hero's own scarf catches on the edge, stretches, and springs them
  back up beside it. This is free.
- **Three falls into the same gap:** a knitting kit appears in the hero's lane. Press the
  hand button next to it, hop on it, or tap it, and a bridge as wide as the path knits
  itself across.

The numbers are `SPILL` in `src/game.ts` and `TRIES` in `src/level/mending.ts`.

## Level 1: First Stitch

The first of ten levels of *The Big Unravel*. A giant, playful kitten chased a loose
thread and pulled the quilt world apart. The hero is a doll made of leftover scraps who
mends things. Nobody here is a villain, and nothing in the level needs reading.

- **The friend** waits at the start until a paw boops them far away, and is stranded
  across the last big rip. The yellow rabbit is a placeholder.
- **The pin click:** Mopes are grumpy because their safety pin popped open. A bop clicks
  it shut, and the Mope turns into a smiling cushion that stays to be bounced on. The star
  mends them too. A punch only rolls a Mope back and leaves it dizzy and harmless for a
  moment.
- **The kitten** lives above the quilt and is only glimpsed: the shadow of its head and
  ears, a big soft paw reaching down, and the end of its tail. It pounces on the twitching
  end of the pink thread and boops the friend by accident, then puts its paw through the
  first seam, and fishes about in the next two rips. Its tail dangles behind the path and
  whips up once the hero has gone by, and at the end it waves goodbye. The paw never touches
  or covers the hero: it hurries if a child charges off, and lifts out of the way. The
  loose thread along the level is the same pink as the tail. Nothing else lives up there.
- **The parachute** is a felt flower tucked into the hat. Hold jump to float down.
- **The zip run** ends the level: take hold of the giant pull and run to close the rip.
  Any push that is roughly forwards works, stopping or letting go halfway is fine, and
  there is no way to fail it. Then a hug, and the hero winds the loose thread into a ball.

### Things to use

Everything stands on the ground and is used by touching it, punching it or landing on it.
Nothing is hit from below, because height is hard to judge in an isometric view.

- **Zipped purses:** a punch opens the zip and buttons hop out to the hero. Fat ones take
  three punches, and some hold a star or a treat. Landing on one opens it too.
- **Plants:** power-ups grow. Walk into cotton for stuffing, or a flower for the parachute.
- **Thread spools** stand in the way in place of pipes. They are only for jumping over.
- **The ribbon roll:** punch it, or just walk into it, and it rolls across the rip and lays
  the way over. A star button waits where it ends.
- **The pocket cushion:** a big cushion with a denim pocket on its front. Hop on top and press
  the hand button to jump in, to a room full of buttons. The big springy button in there
  bounces the hero out of the same pocket.
- **The cushion hill:** stairs of cushions with a flower on top, and a line of buttons to
  float down along.

Three star buttons are hidden along the way.

## Level 2: The Knocked-Over Picnic

Pick it with the round patches on the title screen, or open `?level=2`. One little push makes
something enormous happen, and what falls over is the way up or the way on. Holding right alone
does not finish this level: it has to be climbed, and built.

One idea comes three times, harder each time:

1. **A small rip** at the end of the lawn. Three biscuits fall into a bridge. A running jump
   almost makes it without them, so nobody is stuck, and the fall is short.
2. **A wide rip** on top of the cake. No jump gets across, so the row of five has to come down.
3. **A bridge, then a jump**, from the biscuit tin to a tray on teacups and on to the jam jar.

- **Biscuits** stand on end. Punch one, lean on it or land on it, and it falls and takes the
  rest of its row with it. Rows only fall one way, so the row before a rip always ends up as a
  bridge. Fallen biscuits stay down and can be walked on, and anybody underneath is lifted on top.
- **Ramps** are single biscuits that fall against something tall: the mug and the honey pot.
- **Cookie stacks** tumble into three steps. One is the only way up the cake.
- **The food** is the climbing: sandwiches, the tray, the tin, the jam jar. Whatever takes building
  to get up is stepped on its far side, so the way down is never a blind drop.
- **The star buttons** sit on top of the mug, beside the cherry and on the honey pot. Each takes
  a way up that the child knocks into place.
- **The friend** is a mouse, also a placeholder. The kitten is not in this level yet.

## Level 3: The Knitting Basket

Pick it with the round patches on the title screen, or open `?level=3`. It opens at the very end, on the mat
where a snail lives. The kitten goes for the loose thread and bats the shell off the snail. The shell hops back
through the whole level and winds up loose strands on the way, and the camera follows it, past everything there
is to come. It lands as a ball of yarn taller than the hero, and the camera swings on to them, at the start. The
hero rolls it home, and the snail climbs back in.

That opening takes about eleven seconds. Whoever has watched it to its end once on a device can skip it with the
jump button.

The yarn comes off as the ball rolls and never goes back on: it gets smaller all the way, and the yarn it
leaves is what the hero uses. Rolling it to the end is not enough. Three things are in the way:

1. **Slopes.** Pushed straight, the ball goes up. Steered off to one side, it slips past the hero and rolls
   back to the foot. First a wide one, later a narrow one with a bend in it. A berry-red hem marks the top: once
   it is over that, it stays up. After it has rolled back twice, the same slope quietly gets easier.
2. **The basket** is too high to jump. Roll the ball on the springy pad, then jump on the button beside it: the
   ball flies up, its thread hangs down, and pushing towards it climbs it like a rope.
3. **The hoop** in the fence is too small for the ball. Roll it round and round the yard until the yellow yarn
   shows, which is the colour of the hoop. Now it fits.

- **The ball cannot be lost.** Soft rolls lie along every edge it could go over, at rest it leaves room to get
  behind it, and it is fetched from anywhere it should not be. Each stretch has a size it never shrinks below
  (`least` in `level3.ts`), so it always reaches the hoop too big, and never gets too small for anything.
- **The rips in between** are hopped from one tall thing to the next, while the ball rolls ahead down two
  knitting needles. A knitted bridge comes down there in steps, so that it also leads back up to a ball that was
  left behind.
- **Snails** sit all along the way. A pat gets a button out of each. The one without its shell waits at
  home, on its mat.

## What is solid

Models and what stops the hero are made separately: a new model needs a `world.box`, or a `world.beam` if it is
long and thin, or it can be walked straight through. The `solid` checks catch it if that is forgotten. Things meant
to be walked into are not solid: plants, snails, which hide in their shells, and the tips of big leaves. `soft`
boxes are for the hero only, and the ball of yarn ignores them. "Show colliders" in the playtest tools draws every box.

## Where things live

| | |
|---|---|
| `src/level/level1.ts`, `level2.ts`, `level3.ts` | Level layouts as plain data. Start here to change a level. |
| `src/level/data.ts`, `current.ts` | What a level is made of, and which one this page shows |
| `src/entities/biscuit.ts`, `stack.ts` | Toppling biscuits, ramps and cookie stacks. What they share is in `toppler.ts`. |
| `src/level/food.ts` | The picnic food that is climbed on |
| `src/entities/yarn.ts`, `trail.ts` | The ball of yarn in level 3, and the yarn it leaves. How it handles is in `ROLL`. |
| `src/entities/launcher.ts`, `snail.ts` | The springy pad, its button and the thread to climb; the snails |
| `src/level/basket.ts`, `slopes.ts` | The opening, the ending and the hints of level 3, and its slopes |
| `src/level/knits.ts`, `basketScenery.ts` | What is climbed on in the knitting basket, and everything else that stays put |
| `src/entities/player.ts` | Movement; all feel numbers are in `TUNE`. |
| `src/entities/` | Hero model, friend, Mopes, purses, the ribbon roll, plants, pickups. The Yarnail is kept for later levels. |
| `src/level/pocket.ts` | The pocket cushion, and the way in and out of the room |
| `src/art/` | Fabric texture generators, materials, craft geometry |
| `src/level/zip.ts` | The zip run and the hug at the end |
| `src/level/kitten.ts` | What the kitten does and when, the loose thread and the first seam |
| `src/level/kittenModel.ts` | The knitted paw and tail, the twitching thread end and the shadow |
| `src/level/mending.ts` | Knitting kits and the bridges they make |
| `src/art/pictures.ts` | Every picture on signs and in bubbles, for each device |
| `src/level/level.ts`, `scenery.ts` | Turns level data into meshes and colliders |
| `src/render/stage.ts` | Isometric camera, lighting, ambient occlusion, tilt-shift |
| `src/core/` | Collision, input, synthesised audio |
