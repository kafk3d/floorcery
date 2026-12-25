import { reactive } from 'vue';
import type { HostActions } from '../types/editor.ts';

export const hostActions = reactive<HostActions>({ share: null, render: null });
