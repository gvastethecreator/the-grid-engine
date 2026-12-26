/**
 * Grid Engine - Animation Adapter Interface
 *
 * Unified interface for different animation libraries.
 * Supports: waapi (Web Animations API), css
 */

export type AnimationEngine = "waapi" | "css" | "gsap" | "none";

export interface AnimationAdapterConfig {
  /** Animation engine to use */
  engine: AnimationEngine;
  /** Duration in ms (default: 300) */
  duration?: number;
  /** Easing function */
  easing?: string;
  /** Spring stiffness (for spring animations) */
  stiffness?: number;
  /** Spring damping */
  damping?: number;
  /** Spring mass */
  mass?: number;
  /** Enable/disable animations */
  enabled?: boolean;
}

export interface AnimationTarget {
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  left?: number;
  top?: number;
  opacity?: number;
  scale?: number;
}

export interface AnimationAdapter {
  /** Unique identifier for the adapter */
  name: AnimationEngine;

  /** Initialize the adapter (called once) */
  init?: () => void | Promise<void>;

  /**
   * Get adapter version for change detection
   */
  getVersion?: () => number;

  /**
   * Animate a DOM element to new values
   * @param target - DOM element or selector
   * @param props - Animation properties (x, y, width, height, etc.)
   * @param options - Animation config (duration, easing, etc.)
   */
  animate: (
    target: HTMLElement | string,
    props: AnimationTarget,
    options?: {
      duration?: number;
      easing?: string;
      stiffness?: number;
      damping?: number;
      mass?: number;
      /**
       * Explicit starting values for the animation.
       * When provided, the adapter animates FROM these values regardless of the
       * element's current DOM state. This is required for smooth squeeze animations
       * whose target has already been applied as an inline style by React before
       * the useEffect fires.
       */
      from?: AnimationTarget;
    },
  ) => AnimationController;

  /**
   * Set values instantly without animation
   * @param target - DOM element or selector
   * @param props - Properties to set
   */
  set: (target: HTMLElement | string, props: AnimationTarget) => void;

  /**
   * Stop all active animations on a target
   * @param target - DOM element or selector
   */
  kill: (target: HTMLElement | string) => void;

  /**
   * Check if reduced motion is preferred
   */
  prefersReducedMotion?: () => boolean;
}

export interface AnimationController {
  /** Stop the animation */
  stop: () => void;
  /** Promise that resolves when animation completes */
  finished?: Promise<void>;
}

export const ANIMATION_ENGINES: AnimationEngine[] = ["waapi", "css", "gsap", "none"];
