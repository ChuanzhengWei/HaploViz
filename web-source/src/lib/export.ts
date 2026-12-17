import type {
  EditorPayload,
  HaploVizProject,
} from "../types";
import { createEditorStateFile } from "./editorState";

export function downloadBlob(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = fileName;
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}

function serializeSvg(svg: SVGSVGElement): string {
  const clone = svg.cloneNode(true) as SVGSVGElement;
  clone.setAttribute("xmlns", "http://www.w3.org/2000/svg");
  clone.setAttribute("width", String(svg.viewBox.baseVal.width));
  clone.setAttribute("height", String(svg.viewBox.baseVal.height));
  clone.style.removeProperty("width");
  clone.style.removeProperty("height");
  clone.querySelectorAll(".selection-ring, .node-pin, .alignment-guides").forEach((el) => el.remove());
  const source = new XMLSerializer().serializeToString(clone);
  return `<?xml version="1.0" encoding="UTF-8"?>\n${source}`;
}

export function exportSvg(svg: SVGSVGElement, baseName: string): void {
  downloadBlob(
    new Blob([serializeSvg(svg)], { type: "image/svg+xml;charset=utf-8" }),
    `${baseName}.svg`,
  );
}

export async function exportPng(
  svg: SVGSVGElement,
  baseName: string,
): Promise<void> {
  const source = serializeSvg(svg);
  const blob = new Blob([source], { type: "image/svg+xml;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const image = new Image();
  image.decoding = "sync";
  await new Promise<void>((resolve, reject) => {
    image.onload = () => resolve();
    image.onerror = () => reject(new Error("Could not rasterize the SVG."));
    image.src = url;
  });
  const canvas = document.createElement("canvas");
  canvas.width = svg.viewBox.baseVal.width;
  canvas.height = svg.viewBox.baseVal.height;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Canvas export is unavailable.");
  context.fillStyle = "#FFFFFF";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  URL.revokeObjectURL(url);
  const png = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (value) =>
        value ? resolve(value) : reject(new Error("PNG export failed.")),
      "image/png",
    );
  });
  downloadBlob(png, `${baseName}.png`);
}

export function exportProject(project: HaploVizProject, editor: EditorPayload): void {
  const payload = { ...project, web_editor: editor };
  const title = project.view?.title || "haploviz-project";
  downloadBlob(
    new Blob([`${JSON.stringify(payload, null, 2)}\n`], {
      type: "application/json;charset=utf-8",
    }),
    `${title}.edited.json`,
  );
}

export async function exportEditorState(
  project: HaploVizProject,
  editor: EditorPayload,
): Promise<void> {
  const payload = await createEditorStateFile(project, editor);
  const title = project.view?.title || "haploviz-project";
  downloadBlob(
    new Blob([`${JSON.stringify(payload, null, 2)}\n`], {
      type: "application/json;charset=utf-8",
    }),
    `${title}.haploviz-state.json`,
  );
}
