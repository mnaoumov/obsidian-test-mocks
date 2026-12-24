/**
 * @file
 *
 * Mock of Obsidian's `ProgressBarComponent`, a horizontal progress bar.
 */

import type { ProgressBarComponent as ProgressBarComponentOriginal } from 'obsidian';

import { clamp } from '../globals/Math.ts';
import { castTo } from '../internal/castTo.ts';
import { noop } from '../internal/noop.ts';
import { strictProxy } from '../internal/strict-proxy.ts';
import { ValueComponent } from './ValueComponent.ts';

const MAX_VALUE = 100;

/**
 * Mock of Obsidian's `ProgressBarComponent`, a progress bar whose value is a percentage.
 *
 * As in Obsidian, a `setting-progress-bar` element holds a `setting-progress-bar-inner` line, and the value is
 * mirrored onto the line, {@link ProgressBarComponent.lineEl}, as its `width` style.
 */
export class ProgressBarComponent extends ValueComponent<number> {
  /**
   * The line element inside {@link ProgressBarComponent.progressBar}, whose width reflects the progress.
   */
  public lineEl: HTMLDivElement;

  /**
   * The outer bar element, which holds {@link ProgressBarComponent.lineEl}.
   */
  public progressBar: HTMLDivElement;

  /**
   * The progress last set with {@link ProgressBarComponent.setValue}. Unset until then, as in Obsidian.
   */
  public value?: number;

  /**
   * Creates the progress bar inside `containerEl`, with no value set.
   *
   * @param containerEl - The element to create the progress bar in.
   */
  public constructor(containerEl: HTMLElement) {
    super();
    this.progressBar = containerEl.createDiv('setting-progress-bar');
    this.lineEl = this.progressBar.createDiv('setting-progress-bar-inner');
    const self = strictProxy(this);
    self.constructor3__(containerEl);
    return self;
  }

  /**
   * Mock-only factory: creates a progress bar, spyable via `vi.spyOn(ProgressBarComponent, 'create__')`.
   *
   * @param containerEl - The element to create the progress bar in.
   * @returns The new progress bar.
   */
  public static create__(containerEl: HTMLElement): ProgressBarComponent {
    return new ProgressBarComponent(containerEl);
  }

  /**
   * Mock-only: views a value typed as Obsidian's `ProgressBarComponent` as this mock.
   *
   * @param value - The value typed as the original `ProgressBarComponent`.
   * @returns The same object, typed as the mock.
   */
  public static fromOriginalType3__(value: ProgressBarComponentOriginal): ProgressBarComponent {
    return strictProxy(value, ProgressBarComponent);
  }

  /**
   * Mock-only: views this mock as Obsidian's `ProgressBarComponent` type.
   *
   * @returns The same object, typed as the original `ProgressBarComponent`.
   */
  public asOriginalType3__(): ProgressBarComponentOriginal {
    return strictProxy<ProgressBarComponentOriginal>(this);
  }

  /**
   * Mock-only construction hook, called at the end of the constructor; a no-op meant for
   * `vi.spyOn(ProgressBarComponent.prototype, 'constructor3__')`.
   *
   * @param _containerEl - The element the progress bar was created in.
   */
  public constructor3__(_containerEl: HTMLElement): void {
    noop();
  }

  /**
   * Gets the current progress.
   *
   * @returns The progress amount, between 0 and 100. As in Obsidian, it is `undefined` until
   * {@link ProgressBarComponent.setValue} is called, although the declared type does not say so.
   */
  public override getValue(): number {
    return castTo<number>(this.value);
  }

  /**
   * Sets the progress, updating the width of {@link ProgressBarComponent.lineEl}.
   *
   * @param value - The progress amount. As in Obsidian, it is clamped to between 0 and 100.
   * @returns This component, for chaining.
   */
  public override setValue(value: number): this {
    const clampedValue = clamp(value, 0, MAX_VALUE);
    this.value = clampedValue;
    this.lineEl.style.width = `${String(clampedValue)}%`;
    return this;
  }

  /**
   * Shows or hides the progress bar, through the `hidden` property of {@link ProgressBarComponent.progressBar}.
   *
   * @param visible - Whether the progress bar is visible.
   * @returns This component, for chaining.
   */
  public setVisibility(visible: boolean): this {
    this.progressBar.hidden = !visible;
    return this;
  }
}
