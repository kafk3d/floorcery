interface Window {
  renderCalls: number;
  shareCalls: number;
  gpuUploads: number;
  walkFrames: import('./walkFrames.ts').WalkFrames;
}
