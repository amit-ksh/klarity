"use client";

import { createContext, useContext } from "react";
import { roleAtLeast, type ProjectRole } from "@/lib/schemas";

/**
 * The reader's role on the open project. This only decides which controls to show;
 * the API enforces the same minimum roles.
 */
const RoleContext = createContext<ProjectRole>("viewer");
export const RoleProvider = RoleContext.Provider;

export const useCan = (minimum: ProjectRole) => roleAtLeast(useContext(RoleContext), minimum);

export function Can({ role, children }: { role: ProjectRole; children: React.ReactNode }) {
  return useCan(role) ? children : null;
}
