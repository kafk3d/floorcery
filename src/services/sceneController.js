export let sceneController = null;
export function registerScene(controller) {
  sceneController = controller;
}
let loading;
export async function ensureScene() {
  if (sceneController) return sceneController;
  loading ||= import('../scenes/threeScene.js').catch((error) => {
    loading = null;
    throw error;
  });
  await loading;
  return sceneController;
}
