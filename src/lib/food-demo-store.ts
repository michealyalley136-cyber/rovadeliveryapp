"use client";

import { EMPTY_FOOD_DEMO_STATE, createInitialFoodDemoState, parseFoodDemoState, type FoodDemoState } from "./food-demo";

const storageKey = "rova-food-phase-1-demo-v1";
const changeEvent = "rova-food-demo-changed";

export function subscribeFoodDemo(callback: () => void) {
  window.addEventListener("storage", callback);
  window.addEventListener(changeEvent, callback);
  return () => {
    window.removeEventListener("storage", callback);
    window.removeEventListener(changeEvent, callback);
  };
}

export function getFoodDemoSnapshot() {
  try {
    return localStorage.getItem(storageKey) ?? EMPTY_FOOD_DEMO_STATE;
  } catch {
    return EMPTY_FOOD_DEMO_STATE;
  }
}

export function getFoodDemoServerSnapshot() {
  return EMPTY_FOOD_DEMO_STATE;
}

export function readFoodDemoState() {
  return parseFoodDemoState(getFoodDemoSnapshot());
}

export function writeFoodDemoState(state: FoodDemoState) {
  try {
    localStorage.setItem(storageKey, JSON.stringify(state));
    window.dispatchEvent(new Event(changeEvent));
  } catch {
    throw new Error("Could not save the demo state on this device. Check browser storage settings.");
  }
}

export function mutateFoodDemo(
  mutation: (current: FoodDemoState) => FoodDemoState,
) {
  const next = mutation(readFoodDemoState());
  writeFoodDemoState(next);
  return next;
}

export function resetFoodDemoState() {
  const next = createInitialFoodDemoState();
  writeFoodDemoState(next);
  return next;
}
