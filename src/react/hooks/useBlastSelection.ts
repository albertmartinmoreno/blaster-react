import { useBlastContext, type BlastSelection } from '../composition/BlastContext';

/** What is selected, how hits are coloured, and the actions that change either. */
export function useBlastSelection(): BlastSelection {
  return useBlastContext().selection;
}
