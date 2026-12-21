import { activeLevelId, levelProject } from '../architecture/core/levels.js';
import { EditorApiError } from '../editor/editorApi.js';
import { projectRooms, roomAt } from '../insights/geometry.js';
import { buildRenderBrief, pickRenderRoom } from '../render/renderBrief.js';
import { frameRoom, pickView } from '../render/renderCamera.js';
import {
  renderPreviewSize,
  renderReferenceSize,
  renderRequestSchema,
} from '../render/renderRequest.js';
import { ensureScene } from './sceneController.js';

export function createRenderCapture({
  getProject,
  getSelectedRoomId = () => null,
  isBusy = () => false,
  materials = {},
  catalog = [],
  scene = ensureScene,
  settleMs = 4000,
  pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
}) {
  let queue = Promise.resolve();
  async function settle(controller) {
    const busy = () => isBusy() || !!controller?.animating?.();
    for (let waited = 0; busy() && waited < settleMs; waited += 100) await pause(100);
    if (busy()) throw new EditorApiError('BUSY', 'Finish the current interaction first.');
  }
  async function capture(input) {
    const request = renderRequestSchema.parse(input);
    await settle();
    const project = getProject(),
      level = request.levelId || activeLevelId(project);
    if (level !== activeLevelId(project))
      throw new EditorApiError('LEVEL_NOT_ACTIVE', `Show level ${level} before rendering it.`);
    const controller = await scene();
    if (!controller?.renderShot)
      throw new EditorApiError('UNAVAILABLE', 'The 3D scene could not be loaded.');
    await settle(controller);
    const current = request.camera === 'current' && controller.active?.();
    const room = pickRenderRoom(project, {
      levelId: level,
      roomId: request.roomId,
      selectedRoomId: getSelectedRoomId(),
    });
    if (request.roomId && room?.id !== request.roomId)
      throw new EditorApiError('NOT_FOUND', `Unknown room: ${request.roomId}`);
    let views = [],
      view = null;
    if (!current) {
      if (!room) throw new EditorApiError('NO_ROOM', 'Add a room to the plan before rendering.');
      views = frameRoom(room, levelProject(project, level).furniture || [], {
        aspect: renderPreviewSize.width / renderPreviewSize.height,
      });
      view = pickView(views, request.angle);
      if (!view)
        throw new EditorApiError(
          'NO_VIEW',
          'This room is too small or too full to frame from eye level. Use the current 3D view instead.',
        );
    }
    let shot;
    try {
      shot = await controller.renderShot({
        view,
        preview: renderPreviewSize,
        reference: renderReferenceSize,
      });
    } catch (error) {
      if (error?.message === 'BUSY')
        throw new EditorApiError('BUSY', 'Wait for the 3D view to finish moving.');
      throw error;
    }
    const cameraRoom = current
      ? roomAt(projectRooms(levelProject(project, level)), {
          x: shot.camera.positionMm[0],
          y: shot.camera.positionMm[1],
        })
      : room;
    const camera = {
      mode: shot.mode,
      ...(view ? { kind: view.kind, targetMm: view.target } : {}),
      ...shot.camera,
    };
    const brief = buildRenderBrief(project, {
      levelId: level,
      roomId: cameraRoom?.id,
      visibleIds: shot.visibleIds,
      camera,
      materials,
      catalog,
    });
    return {
      request: {
        ...request,
        levelId: level,
        camera: shot.mode,
        ...(cameraRoom ? { roomId: cameraRoom.id } : {}),
        angle: views.length ? request.angle % views.length : 0,
      },
      angles: views.length,
      reference: { ...renderReferenceSize, dataUrl: shot.reference },
      preview: { ...renderPreviewSize, dataUrl: shot.preview },
      brief,
    };
  }
  return function prepareRender(input = {}) {
    const next = queue.then(() => capture(input));
    queue = next.catch(() => {});
    return next;
  };
}
