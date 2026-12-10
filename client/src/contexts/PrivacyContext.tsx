import React, { createContext, useCallback, useContext, useState } from 'react';

const HIDE_AMOUNTS_KEY = 'aetherwealth_hide_amounts_v1';

export const MASK_AMOUNT = '••••••';
export const MASK_SHORT = '••••';

interface PrivacyContextValue {
  hideAmounts: boolean;
  toggleHideAmounts: () => void;
  setHideAmounts: (next: boolean) => void;
}

const PrivacyContext = createContext<PrivacyContextValue>({
  hideAmounts: false,
  toggleHideAmounts: () => {},
  setHideAmounts: () => {},
});

function loadInitialHideAmounts(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return localStorage.getItem(HIDE_AMOUNTS_KEY) === '1';
  } catch {
    return false;
  }
}

export const PrivacyProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [hideAmounts, setHideAmountsState] = useState<boolean>(loadInitialHideAmounts);

  const setHideAmounts = useCallback((next: boolean) => {
    setHideAmountsState(next);
    try {
      localStorage.setItem(HIDE_AMOUNTS_KEY, next ? '1' : '0');
    } catch {
      // ignore storage quota errors
    }
  }, []);

  const toggleHideAmounts = useCallback(() => {
    setHideAmountsState((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(HIDE_AMOUNTS_KEY, next ? '1' : '0');
      } catch {
        // ignore storage quota errors
      }
      return next;
    });
  }, []);

  return (
    <PrivacyContext.Provider value={{ hideAmounts, toggleHideAmounts, setHideAmounts }}>
      {children}
    </PrivacyContext.Provider>
  );
};

export function usePrivacy(): PrivacyContextValue {
  return useContext(PrivacyContext);
}
