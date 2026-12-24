import { activeLevelId, levelProject } from '../architecture/core/levels.js';
import { EditorApiError } from '../editor/editorApi.js';
import { projectRooms } from '../insights/geometry.js';
import { buildRenderBrief, pickRenderRoom } from '../render/renderBrief.js';
import { normalizeYaw, pickView, roomInView } from '../render/renderCamera.js';
import {
  renderPreviewSize,
  renderReferenceSize,
  renderRequestSchema,
} from '../render/renderRequest.js';
import { chooseRoomViews, proposeViews } from '../render/renderViews.js';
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
  let ranked = null;
  async function rankRoom(controller, room, levelData, aspect) {
    const key = JSON.stringify([room.id, aspect, levelData]);
    if (ranked?.key === key) return ranked.views;
    const proposal = proposeViews(room, levelData.furniture || [], { aspect });
    let measured = [];
    if (proposal.candidates.length) {
      try {
        measured = await controller.measureViews(
          proposal.candidates.map(({ position, yawDeg, pitchDeg, eyeMm, hfovDeg }) => ({
            position,
            yawDeg,
            pitchDeg,
            eyeMm,
            hfovDeg,
          })),
          { aspect },
        );
      } catch (error) {
        if (error?.message === 'BUSY')
          throw new EditorApiError('BUSY', 'Wait for the 3D view to finish moving.');
        throw error;
      }
    }
    const views = chooseRoomViews(proposal, measured);
    ranked = { key, views };
    return views;
  }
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
    const custom = request.camera === 'custom';
    const rooms = projectRooms(levelProject(project, level)).filter(
      (candidate) => candidate.settings?.counted !== false,
    );
    const room = custom
      ? null
      : pickRenderRoom(project, {
          levelId: level,
          roomId: request.roomId,
          selectedRoomId: getSelectedRoomId(),
        });
    if (!custom && request.roomId && room?.id !== request.roomId)
      throw new EditorApiError('NOT_FOUND', `Unknown room: ${request.roomId}`);
    let views = [],
      picked = null,
      shotView = null;
    if (custom) {
      const pose = request.view;
      shotView = {
        position: [pose.x, pose.y],
        yawDeg: pose.yawDeg,
        pitchDeg: pose.pitchDeg,
        eyeMm: pose.eyeMm,
        hfovDeg: pose.hfovDeg,
      };
    } else if (!current) {
      if (!room) throw new EditorApiError('NO_ROOM', 'Add a room to the plan before rendering.');
      views = await rankRoom(
        controller,
        room,
        levelProject(project, level),
        renderPreviewSize.width / renderPreviewSize.height,
      );
      picked = pickView(views, request.angle);
      if (!picked)
        throw new EditorApiError(
          'NO_VIEW',
          'This room is too small or too full to frame from eye level. Use the current 3D view instead.',
        );
      shotView = {
        position: picked.position,
        yawDeg: normalizeYaw(
          (Math.atan2(
            picked.target[1] - picked.position[1],
            picked.target[0] - picked.position[0],
          ) *
            180) /
            Math.PI,
        ),
        pitchDeg: picked.pitchDeg ?? 0,
        eyeMm: picked.eyeMm,
        hfovDeg: picked.hfovDeg,
      };
    }
    let shot;
    try {
      shot = await controller.renderShot({
        view: shotView,
        preview: renderPreviewSize,
        reference: renderReferenceSize,
      });
    } catch (error) {
      if (error?.message === 'BUSY')
        throw new EditorApiError('BUSY', 'Wait for the 3D view to finish moving.');
      throw error;
    }
    const pose = shot.camera,
      cameraRoom =
        room && !current
          ? room
          : roomInView(rooms, { x: pose.positionMm[0], y: pose.positionMm[1] }, pose.yawDeg);
    const mode = current ? 'current' : custom ? 'custom' : 'auto';
    const view = {
      x: pose.positionMm[0],
      y: pose.positionMm[1],
      yawDeg: pose.yawDeg,
      pitchDeg: pose.pitchDeg,
      eyeMm: pose.eyeMm,
      hfovDeg: pose.hfovDeg,
    };
    const camera = {
      mode,
      ...(picked ? { kind: picked.kind, targetMm: picked.target } : {}),
      ...(custom ? { kind: 'custom' } : {}),
      ...pose,
    };
    const brief = buildRenderBrief(project, {
      levelId: level,
      roomId: cameraRoom?.id,
      visibleIds: shot.visibleIds,
      observed: shot.observed,
      camera,
      materials,
      catalog,
    });
    return {
      request: {
        ...request,
        levelId: level,
        camera: mode,
        ...(cameraRoom ? { roomId: cameraRoom.id } : {}),
        angle: views.length ? request.angle % views.length : 0,
      },
      angles: views.length,
      view,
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
