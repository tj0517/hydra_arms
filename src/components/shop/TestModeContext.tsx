'use client';

import { createContext, useContext, type ReactNode } from 'react';

/**
 * Whether the test-mode banner is on (SHOP_MODE=verification, HA-2.08). The main layout knows
 * it on the server; client components that must leave room for the banner read it here (HA-3.16).
 */
const TestModeContext = createContext(false);

export function TestModeProvider({ value, children }: { value: boolean; children: ReactNode }) {
  return <TestModeContext.Provider value={value}>{children}</TestModeContext.Provider>;
}

export function useTestMode(): boolean {
  return useContext(TestModeContext);
}
