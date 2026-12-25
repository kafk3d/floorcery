import { reactive } from 'vue';
import type { NoteTarget } from '../types/project.ts';

export type HomeRecordState = {
  target: NoteTarget | false | null;
  open: boolean;
  filter: string;
};
export const homeRecordState = reactive<HomeRecordState>({ target: null, open: false, filter: '' });
