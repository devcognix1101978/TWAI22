"use client";
import { create } from "zustand";

/** Real work-in-progress flags raised by subsystems (never simulated). */
export type JobState = "idle" | "running" | "done" | "error";

export interface Job {
  state: JobState;
  startedAt: number | null;
  finishedAt: number | null;
  message: string | null;
}

const idle: Job = { state: "idle", startedAt: null, finishedAt: null, message: null };

interface ActivityState {
  backtest: Job;
  research: Job;
  set: (key: "backtest" | "research", job: Partial<Job>) => void;
}

export const useActivity = create<ActivityState>((set) => ({
  backtest: idle,
  research: idle,
  set: (key, job) => set((s) => ({ [key]: { ...s[key], ...job } }) as Partial<ActivityState>),
}));
