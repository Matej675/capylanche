// Teaches with a moving picture of the phone, no reading needed.
import { h, raw } from './dom';
import { ICON } from './icons';
import type { Ui } from './Ui';

type Step = '' | 'steer' | 'drift' | 'item' | 'jump' | 'done';

const phone = (cls: string): string => `<svg class="ph ${cls}" viewBox="0 0 420 210"><rect x="6" y="6" width="408" height="198" rx="34" fill="#1c120b"/><rect x="18" y="18" width="384" height="174" rx="24" fill="#dcebf3"/><path d="M18 150c90-34 150 18 240-4 60-14 100-10 144 2v20a24 24 0 0 1-24 24H42a24 24 0 0 1-24-24z" fill="#fff"/>
<g class="base"><circle cx="104" cy="112" r="56" fill="#8a552e"/><circle cx="104" cy="112" r="56" fill="none" stroke="#c98f55" stroke-width="7"/><circle cx="104" cy="112" r="38" fill="#4d2f1a"/><path class="hintl" d="M62 112l14-11v22z" fill="#ffd98a"/><path class="hintr" d="M146 112l-14-11v22z" fill="#ffd98a"/></g>
<g class="knob"><circle cx="104" cy="112" r="27" fill="#eaf6fc"/><circle cx="104" cy="112" r="27" fill="none" stroke="#9fd0e6" stroke-width="5"/><circle cx="96" cy="103" r="7" fill="#fff"/></g>
<g class="bdrift"><circle cx="320" cy="126" r="46" fill="#8a552e"/><circle cx="320" cy="126" r="46" fill="none" stroke="#c98f55" stroke-width="7"/><path d="M297 140c12-26 26-34 44-34M341 106l-13-9M341 106l-8 14" stroke="#fff3dc" stroke-width="9" fill="none" stroke-linecap="round" stroke-linejoin="round"/></g>
<g class="bitem"><circle cx="308" cy="50" r="25" fill="#8a552e"/><circle cx="308" cy="50" r="25" fill="none" stroke="#c98f55" stroke-width="6"/><path d="M297 46h22v14h-22zM297 46l5-8h12l5 8" fill="#9fd0e6" stroke="#fff3dc" stroke-width="3" stroke-linejoin="round"/></g></svg>`;

export class TutorialCard {
  readonly el = h('div', 'tutorial');
  constructor(private readonly ui: Ui) {}
  show(step: Step): void {
    if (!step) { this.el.classList.remove('on'); return; }
    if (step === 'done') { this.el.replaceChildren(raw('donebox', ICON.check, 'div')); this.ui.sfx('uiUnlock'); }
    else {
      const extra: Record<Exclude<Step, '' | 'done'>, string> = {
        steer: '<svg class="aside" viewBox="0 0 120 120"><path d="M14 104C20 60 92 70 100 18M100 18L82 30M100 18l8 20" stroke="currentColor" stroke-width="13" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>',
        drift: '<svg class="aside" viewBox="0 0 120 120"><path d="M18 106c0-50 26-76 84-78" stroke="currentColor" stroke-width="13" fill="none" stroke-linecap="round" stroke-dasharray="3 21"/><path class="sp s1" d="M44 74l5 11 11 5-11 5-5 11-5-11-11-5 11-5z" fill="#4fc0e6"/><path class="sp s2" d="M68 50l5 11 11 5-11 5-5 11-5-11-11-5 11-5z" fill="#ff9a3c"/><path class="sp s3" d="M98 34l6 13 13 6-13 6-6 13-6-13-13-6 13-6z" fill="#b06cf0"/></svg>',
        item: `<svg class="aside" viewBox="0 0 120 120"><g class="crate"><path d="M60 14l42 20v48l-42 22-42-22V34z" fill="#9fd9f2"/><path d="M60 14l42 20-42 20-42-20z" fill="#e4f7ff"/><path d="M60 54v50l42-22V34z" fill="#6db9dc"/><path d="M60 62v20M60 92v2" stroke="#fff" stroke-width="10" stroke-linecap="round"/></g></svg>`,
        jump: '<svg class="aside" viewBox="0 0 120 120"><path d="M8 104h36L66 74v30h46" stroke="#eaf6fc" stroke-width="12" fill="none" stroke-linejoin="round" stroke-linecap="round"/><path class="hop" d="M62 56c14-22 30-26 46-14M108 42l-4-17M108 42l-17 3" stroke="currentColor" stroke-width="11" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>',
      };
      this.el.innerHTML = phone(step) + extra[step];
    }
    this.el.classList.remove('on');
    void this.el.offsetWidth;
    this.el.classList.add('on');
  }
}
