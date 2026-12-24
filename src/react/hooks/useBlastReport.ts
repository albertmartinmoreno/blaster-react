import { useBlastContext, type BlastReportState } from '../composition/BlastContext';

/** The loading status of the report, and the report once it is ready. */
export function useBlastReport(): BlastReportState {
  return useBlastContext().load;
}
