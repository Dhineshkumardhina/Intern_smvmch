import { getNeonClient } from '../../lib/neonClient';

export const COLLEGE_NAME = 'Sri Manakula Vinayagar Medical College & Hospital';
export const INSTITUTION_CODE = 'SMVMCH';

/**
 * Sample / demo credential access is permanently disabled in SMVMCH Medical College Edition.
 */
export const isDemoAccountAccessPermitted = (): boolean => false;

export interface SampleLoginItem {
  email: string;
  name: string;
  dept: string;
  studentId?: string;
  id?: string;
}

export function getDefaultSampleLogins(): {
  hods: SampleLoginItem[];
  mentors: SampleLoginItem[];
  students: SampleLoginItem[];
} {
  return { hods: [], mentors: [], students: [] };
}

export async function fetchNeonLiveSampleLogins(): Promise<{
  hods: SampleLoginItem[];
  mentors: SampleLoginItem[];
  students: SampleLoginItem[];
}> {
  void getNeonClient;
  return { hods: [], mentors: [], students: [] };
}
