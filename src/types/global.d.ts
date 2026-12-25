import type { Translate } from './editor.ts';

declare global {
  interface Window {
    floorplanTranslate?: Translate;
  }
}
