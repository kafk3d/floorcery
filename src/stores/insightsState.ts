import { reactive } from 'vue';
type InsightsState = { open: boolean; count: number; focusId: string | null };
export const insightsState = reactive<InsightsState>({ open: false, count: 0, focusId: null });
