"use client";
import { useEffect } from "react";
import { startPage } from "./start-page.ts";

/** Starts the moving parts of a side page. */
export function StartSide() {
  useEffect(() => startPage(), []);
  return null;
}
