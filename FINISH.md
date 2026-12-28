# Finish and play

You need the Android tablet, the phone and a web browser. No computer, no terminal. It takes about ten minutes, most of it waiting.

Do parts 1 to 3 on the **tablet in Chrome**, signed in to github.com. If a page looks cramped, open Chrome's menu (three dots) and tick **Desktop site**.

## 1. Switch on the website (once)
1. Open <https://github.com/Matej675/capylanche/settings/pages>.
2. Under **Build and deployment**, find **Source**. Tap it and choose **GitHub Actions**.
3. That is all, it saves by itself. Do not pick a suggested workflow, the game already has one.

## 2. Bring the work into `main`
1. Open <https://github.com/Matej675/capylanche/compare/main...claude/nifty-gauss-7ihcge>.
2. Tap **Create pull request**. On the next page tap **Create pull request** again.
3. Wait until **Merge pull request** is green. Tap it, then **Confirm merge**.

You can also just tell Claude "yes, bring it into main" and skip this part.

## 3. Wait for the game to go online
1. Open <https://github.com/Matej675/capylanche/actions>.
2. The top line is called **Publish the game**. A yellow dot means it is working, a green tick means it is done. This takes about 2 to 4 minutes.
3. If it shows a red cross, part 1 was probably not done yet. Do part 1, open the red line, tap **Re-run jobs**, then **Re-run all jobs**.

The game is then at **<https://matej675.github.io/capylanche/>**. The same link is shown on the settings page from part 1. Anyone who has the link can play, because the project is public.

## 4. Put it on the tablet
1. Open the link in **Chrome** on the tablet and hold the tablet sideways.
2. Tap the three dots at the top right, then **Add to Home screen** (it may say **Install app**), then confirm.
3. Start the game from the new icon. It then fills the whole screen.

## 5. Connect the phone
1. On the tablet, tap the screen once. This allows sound. A square code appears.
2. Open the phone's camera, point it at the code, tap the link that appears.
3. Hold the phone sideways and tap **Tap to connect**. It then goes full screen.
4. The tablet says that the phone is connected. From now on everything is done with the phone.

No camera at hand? Open `https://matej675.github.io/capylanche/controller.html` on the phone and type the room code from the tablet.

Both devices need the internet for the first contact. Have them in the same Wi-Fi: then the steering goes directly from phone to tablet and feels quickest. If the phone locks or loses the connection, the race pauses and goes on when the phone is back. If it does not come back by itself, scan the code again.

## 6. Ten-minute check
Things nobody could test without your tablet and phone. Do them in this order.

| Minutes | Check | Good | If not |
|---|---|---|---|
| 1 | **Smooth picture.** Play a Quick race on Easy and watch the start and the village | No stutter | Settings, **Graphics**: Medium or Low. Smooth already? Try **120 Hz** on |
| 2 | **Joystick.** Small and large movements | The sled does what you mean, straight ahead is easy | Settings, **Joystick size** |
| 1 | **Delay.** Flick the stick left and right | Sled follows at once | Same Wi-Fi, no VPN on either device, router close by |
| 1 | **Buttons without looking.** Drift, item, brake | The thumb finds all three | Settings, **Button size** |
| 1 | **Drift and jump.** Stick to a side and hold the big button until the snow behind the sled turns orange, let go. Tap it on a painted jump | A clear push after both | See the table below |
| 2 | **Sound.** Music, sled, explosion, avalanche | Nothing drowns the rest, nothing hurts | Settings: **Music**, **Effects**, **Voices** |
| 1 | **Reconnect.** Lock the phone in the middle of a race, unlock it | Race pauses and goes on | Scan the code again |
| 1 | **Difficulty.** Quick race on Normal | You have to work for a place on the podium | Easy or Hard, or the table below |

What you notice can go to Claude in plain words, for example "drifting turns too sharply" or "the avalanche is too loud".

## 7. The most useful numbers
All gameplay numbers are in one file: <https://github.com/Matej675/capylanche/blob/main/src/tuning.ts>. To change one, open it, tap the **pencil**, change the number, tap **Commit changes** twice. The game is online again with the new value after 2 to 4 minutes. Change one thing at a time and only by a little.

| What you want | Number | Now | Try |
|---|---|---|---|
| Faster or calmer game | `SPEED.base` | 30 | 27 to 33 |
| Sled turns more | `STEER.yawRate` | 0.88 | 0.8 to 1.0 |
| Sled answers softer | `STEER.response` | 22 | 10 to 22 |
| More sliding | `STEER.grip` | 6.2 | 5 to 8 |
| Tighter drifts | `DRIFT.rateIn` | 1.52 | 1.4 to 1.7 |
| Drift without steering turns more | `DRIFT.rateMid` | 0.78 | 0.65 to 0.9 |
| Quicker drift boost | `DRIFT.chargeTimes` | 0.72, 1.55, 2.5 | 0.6, 1.4, 2.3 |
| Easier or harder rivals | `RIVALS`, value `pace` | 0.95 / 1.0 / 1.01 | steps of 0.01 |
| Rivals closer around you | `RIVALS`, value `company` (metres ahead or behind you) | see file | smaller numbers |
| Rivals wait less near the end | `RIVALS`, value `fade` | 0.3 / 0.5 / 0.5 | 0.3 to 1 |
| Rivals helped or slowed less | `RIVALS`, values `catchUp` and `holdBack` | 0.05 / 0.09 to 0.12 | 0.03 to 0.14 |
| All help for rivals together | `CHASE.max` | 0.12 | 0.06 to 0.15 |
| Easier balance on the cable and mine rails | `RAIL.tip` | 0.32 | 0.2 to 0.4 |
| Failed tricks cost less | `AIR.trickFail` | 0.88 | 0.8 to 0.95 |
| Avalanche closer (smaller) or further away | `AVALANCHE.heels` | 26 | 18 to 40 |
| Rockets that follow better or worse | `ITEM.rpg.homing` | 1.5 | 1.0 to 2.0 |
| Camera further away | `CAMERA.dist` | 4.75 | 4.5 to 6 |
