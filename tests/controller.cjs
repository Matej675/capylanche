// The phone's controls with real multi-touch: joystick, buttons, swipe, menu mode, and every phone size.
// node tests/controller.cjs     (env BASE = address of the dev or preview server)
const k = require('./controller-kit.cjs');
const { check, until, sleep, input, presses, setState, pad, view } = k;

const SIZES = [
  ['iPhone SE', 667, 375], ['iPhone SE with bars', 667, 325], ['iPhone 14', 844, 390], ['iPhone 14 with bars', 750, 340], ['iPhone 15 Pro Max', 932, 430],
  ['Galaxy S', 915, 412], ['Galaxy S with bars', 800, 360], ['small Android', 740, 320], ['fold, outer screen', 1000, 360],
];

k.run('controller', 110000, async (kit, peer) => {
  const host = await k.openHost(kit, peer);
  const phone = await k.openPhone(kit, host);
  await k.connect(phone);
  await setState(host, { screen: 'race', item: 'grenade', itemReady: true });
  await until('race layout', () => phone.evaluate(() => document.getElementById('pad').dataset.screen === 'race'));
  const f = await k.Fingers.on(phone);
  let L = await pad(phone);
  const S = L.stick, travel = S.d * 0.30;
  const clear = () => host.evaluate(() => { window.presses.length = 0; });
  const knob = () => phone.evaluate(() => { const m = new DOMMatrix(getComputedStyle(document.querySelector('.knob')).transform); return { x: m.e, y: m.f }; });
  const settle = () => sleep(140);
  const steer = async want => until(`x near ${want}`, async () => Math.abs((await input(host)).x - want) < 0.02, 2500).then(() => true, () => false);

  // ---- joystick
  await f.down(1, S.x, S.y);
  await settle();
  check('centre gives no steering', (await input(host)).x === 0);
  await f.move(1, S.x + travel * 0.07, S.y);
  await settle();
  check('inside the 8% dead zone nothing happens', (await input(host)).x === 0);
  await f.move(1, S.x + travel * 0.5, S.y);
  await settle();
  const half = (await input(host)).x;
  check('half push is a gentle turn', half > 0.25 && half < 0.5, half.toFixed(2));
  await f.move(1, S.x - travel * 0.91, S.y);
  check('full steering at about 90% of the travel', await steer(-1));
  await f.move(1, S.x + travel * 0.6, S.y + travel * 3);
  await settle();
  check('up and down do nothing while racing', (await input(host)).y === 0 && (await input(host)).x > 0.4, JSON.stringify(await input(host)));
  const box0 = await phone.locator('.stick').boundingBox();
  await f.move(1, S.x + 330, S.y - 120);
  check('keeps following the thumb far outside its circle', await steer(1));
  const far = await knob();
  check('knob is held at the edge', Math.abs(Math.hypot(far.x, far.y) - travel) < 1.5, `${Math.hypot(far.x, far.y).toFixed(1)} of ${travel.toFixed(1)} px`);
  await f.move(1, S.x - 60, S.y);
  check('comes back from outside without letting go', await steer(-1));
  const box1 = await phone.locator('.stick').boundingBox();
  check('the base never moves', box0.x === box1.x && box0.y === box1.y);
  await f.up(1);
  await until('centred', async () => (await input(host)).x === 0, 400);
  check('steering returns to the centre quickly', true);
  await sleep(600);
  const rest = await knob();
  check('knob springs back', Math.hypot(rest.x, rest.y) < 0.5);
  // Grab it well outside the drawn base.
  await f.down(1, S.x + S.d * 0.62, S.y - S.d * 0.55);
  check('touch area is larger than the drawn base', await steer(1));
  await f.up(1);
  await settle();

  // ---- everything at once
  await clear();
  await f.down(1, S.x + travel * 1.2, S.y);
  await f.down(2, L.big.x, L.big.y);
  await until('drift held', async () => (await input(host)).driftHeld);
  await f.down(3, L.item.x, L.item.y);
  await sleep(120);
  const both = await input(host);
  check('steer + drift + item held together', both.x > 0.98 && both.driftHeld && await phone.locator('.item.pressed').count() === 1, JSON.stringify(both));
  await f.move(1, S.x - travel * 1.2, S.y);
  check('steering still moves while both are held', await steer(-1) && (await input(host)).driftHeld);
  await f.up(3);
  await until('item used', async () => (await presses(host)).includes('item'), 2000);
  const mid = await input(host);
  check('item goes off while drifting, drift and steering untouched', mid.driftHeld && mid.x < -0.98);
  await f.up(2);
  await until('drift released', async () => !(await input(host)).driftHeld, 1000);
  check('drift ends when that finger lifts, steering stays', (await input(host)).x < -0.98);
  await f.up(1);
  await settle();
  check('each press counted once', (await presses(host)).join() === 'drift,item', (await presses(host)).join());

  // ---- one thumb: roll from DRIFT onto ITEM and BRAKE without losing the drift
  await clear();
  const glide = async (from, to) => { for (let i = 1; i <= 6; i++) await f.move(2, from.x + (to.x - from.x) * i / 6, from.y + (to.y - from.y) * i / 6); };
  await f.down(2, L.big.x, L.big.y);
  await until('drift held again', async () => (await input(host)).driftHeld);
  await f.move(2, L.big.x + 14, L.big.y - 18); await f.move(2, L.big.x - 12, L.big.y - 10);
  await settle();
  check('a wobbling thumb on DRIFT sets nothing off', (await presses(host)).join() === 'drift', (await presses(host)).join());
  await glide(L.big, L.item);
  await until('item by rolling', async () => (await presses(host)).includes('item'), 1000);
  check('rolling from DRIFT onto ITEM uses it and keeps the drift', (await input(host)).driftHeld && await phone.locator('.item.pressed').count() === 1);
  await glide(L.item, L.big);
  await glide(L.big, L.brake);
  await until('brake by rolling', async () => (await input(host)).brakeHeld, 1000);
  check('rolling onto BRAKE brakes and keeps the drift', (await input(host)).driftHeld);
  await glide(L.brake, L.big);
  await until('brake off', async () => !(await input(host)).brakeHeld, 1000);
  check('rolling back lets go of the brake only', (await input(host)).driftHeld && await phone.locator('.brake.pressed, .item.pressed').count() === 0);
  await glide(L.big, L.brake);
  await f.up(2);
  await until('all off', async () => { const i = await input(host); return !i.brakeHeld && !i.driftHeld; }, 1000);
  await settle();
  check('lifting ends both, each press counted once', (await presses(host)).join() === 'drift,item,brake,brake', (await presses(host)).join());

  // ---- item, brake, pause
  await clear();
  await f.down(1, L.item.x, L.item.y);
  await sleep(80);
  check('item waits to see if it becomes a swipe', (await presses(host)).length === 0);
  for (let i = 1; i <= 6; i++) await f.move(1, L.item.x, L.item.y + i * 9);
  await until('backward', async () => (await presses(host)).includes('itemBack'), 1000);
  check('swiping down uses the item backward, before the finger lifts', true);
  await f.move(1, L.big.x, L.big.y);
  await f.up(1);
  await settle();
  check('the swipe fires once and never presses DRIFT below it', (await presses(host)).join() === 'itemBack', (await presses(host)).join());
  await clear();
  for (let i = 0; i < 25; i++) await f.tap(1, L.item.x, L.item.y, 4);
  await settle();
  check('25 rapid item taps arrive exactly once each', (await presses(host)).filter(b => b === 'item').length === 25 && (await presses(host)).length === 25, (await presses(host)).length);
  await clear();
  await f.down(1, L.brake.x, L.brake.y);
  await until('brake held', async () => (await input(host)).brakeHeld, 1000);
  check('brake is held', !(await input(host)).driftHeld);
  await f.up(1);
  await until('brake released', async () => !(await input(host)).brakeHeld, 1000);
  await f.tap(1, L.pause.x, L.pause.y);
  await settle();
  check('brake and pause arrive once', (await presses(host)).join() === 'brake,pause', (await presses(host)).join());
  await clear();
  await f.tap(1, innerMid(L), L.stick.y);
  await settle();
  check('touching the empty middle does nothing', (await presses(host)).length === 0 && (await input(host)).x === 0);

  // ---- a held button must not leak into the next screen
  await f.down(1, L.big.x, L.big.y);
  await until('held', async () => (await input(host)).driftHeld);
  await setState(host, { screen: 'menu' });
  await until('menu layout', () => phone.evaluate(() => document.getElementById('pad').dataset.screen === 'menu'));
  await settle();
  check('switching to a menu lets go of drift', !(await input(host)).driftHeld);
  await f.up(1);
  await settle();

  // ---- menu mode
  await clear();
  await f.down(1, S.x, S.y - travel);
  await until('up', async () => (await input(host)).y < -0.98, 1000);
  await f.move(1, S.x + travel * 2, S.y + travel * 2);
  await settle();
  const diag = await input(host);
  check('menu joystick has two axes', Math.abs(diag.x - 0.707) < 0.03 && Math.abs(diag.y - 0.707) < 0.03, `${diag.x.toFixed(2)}, ${diag.y.toFixed(2)}`);
  await f.up(1);
  await f.tap(1, L.big.x, L.big.y);
  await f.tap(1, L.item.x, L.item.y);
  await f.tap(1, L.brake.x, L.brake.y);
  await settle();
  check('big button confirms, item button goes back, brake is gone', (await presses(host)).join() === 'confirm,back', (await presses(host)).join());
  await f.down(1, L.big.x, L.big.y);
  await setState(host, { screen: 'race' });
  await until('race layout', () => phone.evaluate(() => document.getElementById('pad').dataset.screen === 'race'));
  await settle();
  check('the Confirm press that starts a race does not start a drift', !(await input(host)).driftHeld);
  await f.up(1);

  // ---- finger stolen by the system
  await f.down(1, L.big.x, L.big.y);
  await until('held', async () => (await input(host)).driftHeld);
  f.points.clear();
  await f.send('touchCancel');
  await until('released', async () => !(await input(host)).driftHeld, 1000);
  check('a cancelled touch releases the button', true);

  // ---- browser gestures are off
  const css = await phone.evaluate(() => { const c = getComputedStyle(document.getElementById('pad')); return { ta: c.touchAction, us: c.userSelect || c.webkitUserSelect, ob: getComputedStyle(document.documentElement).overscrollBehavior }; });
  check('no scrolling, zooming or selecting', css.ta === 'none' && css.us === 'none' && css.ob === 'none', JSON.stringify(css));

  // ---- upright phone
  await phone.evaluate(() => document.fullscreenElement && document.exitFullscreen());
  await sleep(300);
  await phone.setViewportSize({ width: 390, height: 844 });
  await until('turn picture', () => phone.locator('#turn').isVisible(), 3000);
  check('upright phone shows "Turn your phone"', true);
  await phone.setViewportSize({ width: 844, height: 390 });
  await until('controls back', async () => !(await phone.locator('#turn').isVisible()), 3000);

  // ---- layout on every size, with the smallest and largest settings
  const worst = [];
  for (const [name, w, h] of SIZES) {
    for (const size of [0.8, 1, 1.25]) {
      const bad = await phone.evaluate(async ([w, h, size]) => {
        const computeLayout = window.__computeLayout;
        const out = [];
        for (const safe of [{ top: 0, right: 0, bottom: 0, left: 0 }, { top: 0, right: 47, bottom: 21, left: 47 }]) {
          const L = computeLayout(w, h, safe, { stick: size, buttons: size });
          const names = Object.keys(L);
          for (const n of names) {
            const c = L[n], r = c.d / 2;
            if (c.x - r < safe.left + 14 || c.x + r > w - safe.right - 14 || c.y - r * 1.12 < safe.top || c.y + r > h - safe.bottom) out.push(`${n} leaves the screen`);
            for (const m of names) if (m > n) { const o = L[m], gap = Math.hypot(c.x - o.x, c.y - o.y) - r - o.d / 2; if (gap < 10) out.push(`${n}/${m} ${gap.toFixed(0)} px apart`); }
          }
          if (L.big.d <= L.item.d || L.item.d <= L.brake.d || L.brake.d <= L.pause.d) out.push('sizes out of order');
          if (L.item.d < 70 || L.brake.d < 52) out.push('buttons too small');
        }
        return out;
      }, [w, h, size]);
      for (const b of bad) worst.push(`${name} x${size}: ${b}`);
    }
  }
  check(`controls fit and stay apart on ${SIZES.length} phone sizes x 3 settings, with and without notch`, worst.length === 0, worst.slice(0, 5).join('; '));

  function innerMid(l) { return (l.stick.x + l.stick.d / 2 + l.brake.x - l.brake.d / 2) / 2 + 60; }
});
