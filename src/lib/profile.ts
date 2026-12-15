"use client";

import { useEffect, useState } from "react";

export type LocalProfile = {
  name: string;
  email: string;
  role: string;
  workspace: string;
};

const KEY = "klarity.profile.v1";
const EVENT = "klarity-profile";

export const defaultProfile: LocalProfile = {
  name: "Researcher",
  email: "",
  role: "PhD researcher",
  workspace: "Klarity",
};

export function readProfile(): LocalProfile {
  if (typeof window === "undefined") return defaultProfile;
  try {
    const raw = window.localStorage.getItem(KEY);
    return raw ? { ...defaultProfile, ...(JSON.parse(raw) as Partial<LocalProfile>) } : defaultProfile;
  } catch {
    return defaultProfile;
  }
}

export function saveProfile(profile: LocalProfile) {
  window.localStorage.setItem(KEY, JSON.stringify(profile));
  window.dispatchEvent(new Event(EVENT));
}

export function clearProfile() {
  window.localStorage.removeItem(KEY);
  window.dispatchEvent(new Event(EVENT));
}

/** Local-only profile; there is no authentication in the demo workspace. */
export function useProfile() {
  const [profile, setProfile] = useState<LocalProfile>(defaultProfile);

  useEffect(() => {
    const sync = () => setProfile(readProfile());
    sync();
    window.addEventListener(EVENT, sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener(EVENT, sync);
      window.removeEventListener("storage", sync);
    };
  }, []);

  return [profile, saveProfile] as const;
}
