# Beneath the Gumline

Where does a grown-up tooth wait?

[**Open the 3D exhibit**](https://beneath-the-gumline.acrobat.chatgpt.site/) · [Explore the mouth](https://beneath-the-gumline.acrobat.chatgpt.site/?view=explore) · [Follow the canine](https://beneath-the-gumline.acrobat.chatgpt.site/?t=7.3) · [Look down at a molar](https://beneath-the-gumline.acrobat.chatgpt.site/?t=18.7) · [GitHub Pages mirror](https://jayozer.github.io/poppy-chart-yc/)

[![A window through the gum reveals a permanent canine beneath a baby tooth.](cover.jpg)](https://beneath-the-gumline.acrobat.chatgpt.site/)

Press **Play tour** for a 20-second introduction, or try moving the slider all the way to Surface and slowly dragging it back. The gold tooth below the gum and the little white tooth above it share a place in the jaw.

- **Reveal** opens a window through the gum. Tap either label to examine that tooth.
- **Growth** follows the lower right baby canine (R) and its successor (27). Scrub backward to see where the space came from.
- **Explore** opens both arches. Switch between Baby, Mixed and Permanent to see 20, 24 or 28 teeth. Hover for a name, then click or tap a crown to lift it into view. Use the small tooth map to switch teeth or enlarge it for easier selection. **Full mouth** returns the tooth to its place in the arch.

Try **View crown** on a [molar](https://beneath-the-gumline.acrobat.chatgpt.site/?tooth=19), then pick an incisor to compare. Drag to rotate. Pinch, scroll or use the + and − keys to zoom. Tab to the teeth and use the arrow keys to choose one, then press Enter. With the model focused the arrows rotate it. Escape takes you back. Select the poppy flower to reset. Open the information button for the model notes and credits. The tour starts only on request and respects reduced motion.

## Room to Grow

The page opens in silence. **Play tour** plays the first 20 seconds of the original score. Use **Music** to mute it or bring it back without stopping the tour. Choose **Music** outside the tour for the full 64-second loop. Leaving the tab stops the sound.

I made [Room to Grow](src/room-to-grow.mp3) with OpenAI Sound. The prompt paired a felt piano question with a higher marimba answer, like two generations talking. Strings arrive as the canine emerges. A celesta catches the light as the molar turns. The chord settles just before the next piano phrase at 20 seconds.

Inspired by [Axel Delafosse’s guide to sound in 3D worlds](https://developers.openai.com/blog/how-to-make-your-3d-worlds-sound-better), the [Web Audio mix](src/music.js) gradually restores the bright upper harmonics as you reveal the hidden tooth. The music downloads only on request.

## How it works

The trick was to keep two generations of teeth in the same space and let the visitor decide how far to look.

1. [Anatomy](src/anatomy.js) gives each tooth its proportions and position along a curved arch. [Crown geometry](src/crown.js) builds cusps, grooves and ridges in a local coordinate system. A small texture adds the finest surface detail.
2. [The gum](src/ridge.js) follows the contours of the crowns. The [shader](src/optics.js) opens a soft-edged window anchored to the canine, so the opening follows it as the camera moves.
3. [Growth](src/model.js) changes the length of each root below the neck of the tooth. Two matching gum meshes let the tissue change shape as the new crown emerges. Each frame starts from the same reference geometry, so you can reverse the motion without accumulating distortion.
4. [Explore](src/lift.js) matches a full-root specimen to the position and rotation of the selected crown. As the camera approaches, the rest of the arch fades. Reversing this motion restores the same placement. The [miniature](src/tooth-map.js) uses the same order and tooth dimensions with simplified outlines and extra room for tapping.
5. [The tour](src/exhibit.js) drives the same controls a visitor uses. Add a time in seconds such as `?t=12` to open a particular moment. The [timing curve](src/timeline.js) gives the baby tooth 2.4 seconds to come free. The renderer rests when the scene is still.

This fictional example simplifies spacing, tissue, root length and timing. Only the canine changes during Growth. The close-up shows full roots for comparison. Third molars are omitted. The exhibit has no clinical or diagnostic purpose.

## Making the exhibit

This standalone exhibit is from [Poppy Kids Pediatric Dentistry](https://www.poppykidsdental.com/). I started with the tooth models from a larger 3D dental chart. With GPT-6.3 Astra and Three.js, I turned them into something a kid in the chair could control. The hardest part was letting a child rewind a tooth coming in without changing the shape of its crown.

Three design prompts, paraphrased from the process

- Give someone five seconds to find the hidden tooth. Keep both teeth in place as the gum opens.
- Let visitors rewind the change. Preserve the crown shape while the roots change length and the gum settles around the new tooth.
- End with a view close enough to follow the grooves on a molar. Make that same view available without playing the tour.

I studied how [The Weight of the Sea](https://astra-games.ycombinator.com/g/the-weight-of-the-sea-2k7) tells a story through a single object, how [Through the Canvas](https://astra-games.ycombinator.com/g/through-the-canvas-28h) hands control to the viewer, and how [Yingxian Wooden Pagoda](https://astra-games.ycombinator.com/g/yingxian-wooden-pagoda-2k4) reveals hidden structure.

## Running locally

This static site uses native JavaScript modules, WebGL 2 and [Three.js r169](vendor/THREE-LICENSE). All runtime assets are included. There is no build, account, API key or external asset service.

Serve this directory with a local static file server, for example `python3 -m http.server 8000 --bind 127.0.0.1`, then open `http://127.0.0.1:8000/`.

For the geometry checks, use a current Node.js release and run `npm run check`. For the optional browser tests, install Playwright and its Chromium and WebKit browsers, then run `POPPY_EVIDENCE=artifacts npm test`. The tests serve the scene on loopback and write a JSON report and screenshots to the chosen directory. Run `POPPY_EVIDENCE=artifacts node tests/picking.cjs` to verify the 3D and map targets in all three examples.

## Rendering the launch film

The [portrait film](tests/film.js) uses the same 3D models and growth curve as the tour. The last eight seconds use Explore’s [lift](src/lift.js) and [tooth map](src/tooth-map.js) to turn a molar, switch back to the grown-up canine and return it to the arch.

With Playwright and Chromium installed, run `POPPY_EVIDENCE=artifacts/frames node tests/film.cjs` to render 600 frames at 1080 × 1350. Add `PROOF=1` to sample 20 moments in a separate folder. Each frame is calculated from its time in the score, so slower machines can render it without dropping frames.

To assemble a 20-second MP4 with the included score, run this command with FFmpeg installed.

```sh
ffmpeg -framerate 30 -i artifacts/frames/frame-%04d.jpg -i src/room-to-grow.mp3 \
  -t 20 -c:v libx264 -crf 16 -pix_fmt yuv420p -movflags +faststart \
  -af 'afade=t=out:st=19.2:d=0.8' -c:a aac -b:a 224k artifacts/launch.mp4
```
