import { writeFile } from "node:fs/promises";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import sharp from "sharp";

import { SendloomMark } from "../src/components/sendloom-logo";

// ICO stores a six-byte header, a 16-byte directory entry per size, then the PNGs.
function favicon(images: { size: number; png: Buffer }[]) {
  const directory = Buffer.alloc(6 + images.length * 16);
  directory.writeUInt16LE(1, 2);
  directory.writeUInt16LE(images.length, 4);

  let offset = directory.length;
  images.forEach(({ size, png }, index) => {
    const entry = 6 + index * 16;
    directory[entry] = directory[entry + 1] = size;
    directory.writeUInt16LE(1, entry + 4);
    directory.writeUInt16LE(32, entry + 6);
    directory.writeUInt32LE(png.length, entry + 8);
    directory.writeUInt32LE(offset, entry + 12);
    offset += png.length;
  });
  return Buffer.concat([directory, ...images.map(({ png }) => png)]);
}

async function generate() {
  const svg = renderToStaticMarkup(createElement(SendloomMark, { idPrefix: "sendloom", size: 512 }));
  const raster = (size: number) => sharp(Buffer.from(svg)).resize(size, size).png().toBuffer();
  const icons = await Promise.all([16, 32, 48].map(async size => ({ size, png: await raster(size) })));

  await writeFile("src/app/icon.svg", svg + "\n");
  await writeFile("src/app/favicon.ico", favicon(icons));
  for (const size of [192, 512]) {
    await writeFile(`public/icon-${size}.png`, await raster(size));
  }
}

generate().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
