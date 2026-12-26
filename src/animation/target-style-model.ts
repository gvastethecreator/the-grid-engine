import type { AnimationTarget } from "./types";
import { getCurrentTranslate } from "./transform-utils";

export function applyAnimationTargetStyles(element: HTMLElement, props: AnimationTarget): void {
  if (props.x !== undefined || props.y !== undefined) {
    const { x: currentX, y: currentY } = getCurrentTranslate(element);
    const nextX = props.x ?? currentX;
    const nextY = props.y ?? currentY;
    element.style.transform = `translate(${nextX}px, ${nextY}px)`;
  }

  if (props.width !== undefined) element.style.width = `${props.width}px`;
  if (props.height !== undefined) element.style.height = `${props.height}px`;
  if (props.left !== undefined) element.style.left = `${props.left}px`;
  if (props.top !== undefined) element.style.top = `${props.top}px`;
}

export function resolveAnimationElement(target: HTMLElement | string): HTMLElement | null {
  if (typeof target === "string") {
    return document.querySelector(target) as HTMLElement | null;
  }

  return target;
}
