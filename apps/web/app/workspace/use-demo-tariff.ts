"use client";

import { useSyncExternalStore } from "react";

export type DemoTariff = {
  regular_paise: number;
  reduced_paise: number;
  reduced_start_min: number;
  reduced_end_min: number;
  reduced_enabled: boolean;
};

const key = "urja-demo-billing-tariff";
const defaults: DemoTariff = {
  regular_paise: 800, reduced_paise: 500, reduced_start_min: 1080, reduced_end_min: 1110, reduced_enabled: true,
};
const defaultSnapshot = JSON.stringify(defaults);
let lastValue = defaultSnapshot;

function subscribe(callback: () => void) {
  window.addEventListener("storage", callback);
  window.addEventListener(key, callback);
  return () => {
    window.removeEventListener("storage", callback);
    window.removeEventListener(key, callback);
  };
}

function getSnapshot() {
  try { return localStorage.getItem(key) ?? lastValue; }
  catch { return lastValue; }
}

function update(tariff: DemoTariff) {
  lastValue = JSON.stringify(tariff);
  try { localStorage.setItem(key, lastValue); } catch {}
  window.dispatchEvent(new Event(key));
}

export function useDemoTariff() {
  const snapshot = useSyncExternalStore(subscribe, getSnapshot, () => defaultSnapshot);
  let tariff = defaults;
  try {
    const saved = JSON.parse(snapshot);
    if (typeof saved?.regular_paise === "number" && typeof saved.reduced_enabled === "boolean") tariff = saved;
  } catch {}
  return { tariff, tariffKey: snapshot, update };
}

export function tariffQuery(tariff: DemoTariff) {
  return new URLSearchParams(Object.entries(tariff).map(([field, value]) => [field, String(value)]));
}
