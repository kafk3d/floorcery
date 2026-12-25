import type { TranslateParams } from '../types/editor.ts';
import { LIB } from '../data/catalog.ts';
import {
  getAllModels,
  loadModelFile,
  deleteModel,
  refreshModelCatalog,
} from '../furniture/models/modelStore.ts';
import { parseGLB, invalidateModelCache } from '../furniture/models/modelLoader.ts';
import { t, localeState } from '../i18n/index.ts';
import * as THREE from 'three';
let overlay: HTMLDivElement | null = null;
function close() {
  overlay?.remove();
  overlay = null;
}
function text(el: HTMLElement, content: string): void {
  el.textContent = content;
}
const tr = (text: string, params?: TranslateParams): string => t(text, params);
export async function openModelManager({
  onChange,
}: { onChange?: () => void } = {}): Promise<void> {
  close();
  overlay = document.createElement('div');
  overlay.className =
    'f5-overlay fixed inset-0 z-[110000] grid place-items-center bg-zinc-950/45 p-4';
  overlay.innerHTML = `<section class="f5-dialog flex max-h-[92dvh] w-[min(650px,100%)] flex-col gap-4 overflow-auto rounded-2xl border border-zinc-200 bg-white p-6 text-sm shadow-2xl [&_header]:flex [&_header]:items-center [&_header]:justify-between [&_header]:text-lg [&_header]:font-semibold [&_p]:text-zinc-500 [&_label]:flex [&_label]:flex-col [&_label]:gap-1 [&_input]:min-w-0 [&_input]:rounded-lg [&_input]:border [&_input]:border-zinc-200 [&_input]:p-2 [&_button]:rounded-lg [&_button]:border [&_button]:border-zinc-200 [&_button]:px-3 [&_button]:py-2" role="dialog" aria-modal="true" aria-label="${tr('ui.catalog.my.models')}"><header><strong>${tr('ui.catalog.my.models')}</strong><button type="button" class="f5-close">×</button></header>
    <p>${tr('ui.editor.import.glb.max.30.mb.saved.in.browser.model.dimensions.in.mm.adjustable.later.in.properties')}</p>
    <label>${tr('ui.editor.select.glb.file')} <input class="f5-file" type="file" accept=".glb,model/gltf-binary"></label>
    <div class="f5-fields grid grid-cols-2 gap-3"><label>${tr('ui.prop.name')} <input class="f5-name" placeholder="${tr('ui.editor.e.g.nordic.armchair')}"></label><label>${tr('ui.editor.width.mm')} <input class="f5-width" type="number" min="50" value="1000"></label><label>${tr('ui.editor.depth.mm')} <input class="f5-depth" type="number" min="50" value="1000"></label><label>${tr('ui.editor.height.mm')} <input class="f5-height" type="number" min="50" value="1000"></label></div>
    <button type="button" class="f5-import bg-zinc-900! text-white!">${tr('ui.editor.import.model')}</button><div class="f5-status min-h-5 text-xs text-graphite" role="status"></div><h4>${tr('ui.editor.imported.models')}</h4><div class="f5-list flex flex-col gap-2"></div>
    <footer>${tr('ui.editor.notice.clearing.browser.data.or.changing.devices.requires.re.importing.glb.models.are.not.uploaded.to.rem')}</footer></section>`;
  document.body.appendChild(overlay);
  overlay.querySelector<HTMLButtonElement>('.f5-close')!.onclick = close;
  overlay.addEventListener('pointerdown', (e) => {
    if (e.target === overlay) close();
  });
  const fileInput = overlay.querySelector<HTMLInputElement>('.f5-file')!,
    status = overlay.querySelector<HTMLDivElement>('.f5-status')!;
  fileInput.addEventListener('change', async () => {
    const f = fileInput.files?.[0];
    if (!f) return;
    overlay!.querySelector<HTMLInputElement>('.f5-name')!.value = f.name.replace(/\.glb$/i, '');
    if (!/\.glb$/i.test(f.name)) {
      text(status, tr('ui.editor.please.select.a.glb.file'));
      return;
    }
    try {
      const model = await parseGLB(f),
        box = new THREE.Box3().setFromObject(model),
        s = box.getSize(new THREE.Vector3());
      const w = Math.round(s.x * 1000),
        d = Math.round(s.z * 1000),
        h = Math.round(s.y * 1000);
      if (w > 0 && w < 20000)
        overlay!.querySelector<HTMLInputElement>('.f5-width')!.value = w as unknown as string;
      if (d > 0 && d < 20000)
        overlay!.querySelector<HTMLInputElement>('.f5-depth')!.value = d as unknown as string;
      if (h > 0 && h < 20000)
        overlay!.querySelector<HTMLInputElement>('.f5-height')!.value = h as unknown as string;
      text(status, tr('ui.editor.model.size.identified.please.verify.dimensions'));
    } catch (e) {
      text(status, tr('ui.editor.model.parse.failed') + (e as Error).message);
    }
  });
  overlay.querySelector<HTMLButtonElement>('.f5-import')!.onclick = async () => {
    const f = fileInput.files?.[0];
    if (!f) {
      text(status, tr('ui.editor.please.select.a.glb.file.first'));
      return;
    }
    const fields = ['width', 'depth', 'height'].map((k) =>
      Number(overlay!.querySelector<HTMLInputElement>('.f5-' + k)!.value),
    );
    if (fields.some((v) => !Number.isFinite(v) || v < 50 || v > 30000)) {
      text(status, tr('ui.editor.dimensions.must.be.between.50.and.30000.mm'));
      return;
    }
    try {
      await parseGLB(f);
      await loadModelFile(f, {
        name: overlay!.querySelector<HTMLInputElement>('.f5-name')!.value.trim() || undefined,
        width: fields[0],
        depth: fields[1],
        height: fields[2],
      });
      await refreshModelCatalog(LIB);
      onChange?.();
      await renderList();
      text(status, tr('ui.editor.imported.successfully.available.in.my.3d.models.category'));
    } catch (e) {
      text(status, tr('ui.editor.import.failed') + (e as Error).message);
    }
  };
  async function renderList(): Promise<void> {
    const entries = await getAllModels(),
      host = overlay?.querySelector<HTMLDivElement>('.f5-list');
    if (!host) return;
    host.replaceChildren();
    if (!entries.length) {
      host.textContent = tr('ui.editor.no.custom.models.yet');
      return;
    }
    for (const entry of entries) {
      const row = document.createElement('div');
      row.className =
        'f5-row flex items-center justify-between gap-2 rounded-lg border border-zinc-200 p-3 text-xs [&_span]:wrap-anywhere';
      const label = document.createElement('span');
      label.textContent = `${entry.name} · ${entry.width}×${entry.depth}×${entry.height} mm · ${(entry.bytes / 1024 / 1024).toFixed(1)} MB`;
      const remove = document.createElement('button');
      remove.type = 'button';
      remove.textContent = tr('ui.keyboard.delete.description');
      remove.onclick = async () => {
        if (
          !confirm(
            tr('ui.editor.delete.value1.placed.furniture.will.lose.its.model', {
              value1: entry.name,
            }),
          )
        )
          return;
        await deleteModel(entry.id);
        invalidateModelCache(entry.id);
        await refreshModelCatalog(LIB);
        onChange?.();
        renderList();
      };
      row.append(label, remove);
      host.append(row);
    }
  }
  try {
    await renderList();
  } catch (e) {
    text(status, tr('ui.editor.model.library.failed.to.open') + (e as Error).message);
  }
}
