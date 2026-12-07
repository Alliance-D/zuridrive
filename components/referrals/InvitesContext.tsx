"use client";

/**
 * Whether referrals are switched on, for the renter tabs. Set once by the
 * dashboard's server layout so every page's tab row agrees without each page
 * reading the settings.
 */

import { createContext, useContext } from "react";

const InvitesContext = createContext(false);

export function InvitesProvider({ on, children }: { on: boolean; children: React.ReactNode }) {
  return <InvitesContext.Provider value={on}>{children}</InvitesContext.Provider>;
}

export function useInvitesOn(): boolean {
  return useContext(InvitesContext);
}
