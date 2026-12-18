import { createContext, useContext } from 'react';
import { MOE_VISUAL } from './visual-system';

export const MOE_TAB_OCCUPIED = MOE_VISUAL.bar.height + MOE_VISUAL.bar.bottomGap;
export const MOE_TAB_BOTTOM_PADDING = MOE_TAB_OCCUPIED + 18;
export const MoeTabInsetContext = createContext(0);
export const useMoeTabInset = () => useContext(MoeTabInsetContext);
