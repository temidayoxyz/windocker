"use client";
import { useEffect } from "react";
import { initClock } from "@/scripts/clock";
import { initAnatomy } from "@/scripts/landing/anatomy";
import { initCustomize } from "@/scripts/landing/customize";
import { initDockFx } from "@/scripts/landing/dock-fx";
import { initGenie } from "@/scripts/landing/genie";
import { initSafety } from "@/scripts/landing/safety";
import { initTabs } from "@/scripts/landing/tabs";
let initialized = false;
export default function Demo() {
  useEffect(() => {
    if (initialized) return;
    initialized = true;
    initClock();
    initDockFx();
    initAnatomy();
    initGenie();
    initTabs();
    initCustomize();
    initSafety();
  }, []);
  return null;
}
