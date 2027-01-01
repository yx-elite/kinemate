import type { Page } from "@playwright/test";

/** The colours the window really shows in `clip`, each the mean of one place: so many across and down. Styles alone don't tell what lies over what. */
export async function drawn(page: Page, clip: { x: number; y: number; width: number; height: number }, across = 1) {
  const shot = await page.screenshot({ clip });
  return page.evaluate(
    async ([data, across]) => {
      const image = new Image(),
        pen = Object.assign(document.createElement("canvas"), { width: across, height: across }).getContext("2d")!;
      image.src = `data:image/png;base64,${data}`;
      await image.decode();
      pen.imageSmoothingQuality = "high";
      pen.drawImage(image, 0, 0, across, across);
      return [...pen.getImageData(0, 0, across, across).data];
    },
    [shot.toString("base64"), across] as const,
  );
}
/** How far two of them are apart, in their worst part. */
export const apart = (one: number[], other: number[]) => Math.max(...one.map((part, i) => Math.abs(part - other[i])));
