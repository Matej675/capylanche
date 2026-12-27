// The first ride: four small lessons taught by doing. Each one waits until it was really done.
import type { Race } from '../sim/race';
import type { UiApi } from './types';

type Step = 'steer' | 'drift' | 'item' | 'jump' | 'done';
export class Lesson {
  private step: Step | '' = ''; private t = 0; private left = 0; private right = 0; private hold = 0; private boosted = 0; private started = false; private over = 0;
  constructor(private readonly race: Race, private readonly ui: UiApi) {}

  private go(s: Step): void { this.step = s; this.t = 0; this.ui.onTutorial(s); }
  update(dt: number): void {
    const me = this.race.player!; if (this.race.time < 0) return; if (!this.started) { this.started = true; this.go('steer'); }
    this.t += dt;
    switch (this.step) {
      case 'steer': if (me.ctl.steer < -0.35) this.left += dt; if (me.ctl.steer > 0.35) this.right += dt; if (this.left > 0.3 && this.right > 0.3 && this.t > 3 || this.t > 16) this.go('drift'); break;
      case 'drift': if (me.driftLevel > 0) this.hold = 1; if (this.hold && !me.driftDir && me.boostT > 0) this.boosted += dt; if (this.boosted > 0.2 || this.t > 22) this.go('item'); break;
      case 'item': if (!me.item && me.itemRoulette <= 0 && this.t > 0.6 && !this.over) { this.race.giveItem(me, 'mate'); this.over = 1; } if (this.over === 1 && !me.item && this.t > 1) this.go('jump'); else if (this.t > 18) this.go('jump'); break;
      case 'jump': if (me.trick >= 0 && this.t > 0.5 || this.t > 24) this.finish(); break;
      default: break;
    }
  }
  finish(): void { if (this.step !== 'done') this.go('done'); }
}
