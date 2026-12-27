const MAX_EDGE = 2048

/** Draws a frame from the viewfinder into a JPEG, at most 2048px on the long edge. */
export function captureFrame(video: HTMLVideoElement, mirror: boolean, zoom = 1): Promise<Blob> {
  // zoom > 1 is digital zoom: keep the centre of the frame, as the viewfinder shows it.
  const z = Math.max(1, zoom)
  const sw = video.videoWidth / z
  const sh = video.videoHeight / z
  const sx = (video.videoWidth - sw) / 2
  const sy = (video.videoHeight - sh) / 2
  const scale = Math.min(1, MAX_EDGE / Math.max(sw, sh))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(sw * scale)
  canvas.height = Math.round(sh * scale)
  const ctx = canvas.getContext('2d')!
  if (mirror) {
    ctx.translate(canvas.width, 0)
    ctx.scale(-1, 1)
  }
  ctx.drawImage(video, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height)
  return toJpeg(canvas)
}

/** Shrinks a photo picked through the phone's own camera app. */
export async function compressFile(file: File): Promise<Blob> {
  const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' })
  const scale = Math.min(1, MAX_EDGE / Math.max(bmp.width, bmp.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(bmp.width * scale)
  canvas.height = Math.round(bmp.height * scale)
  canvas.getContext('2d')!.drawImage(bmp, 0, 0, canvas.width, canvas.height)
  bmp.close()
  return toJpeg(canvas)
}

function toJpeg(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Could not save the photo'))), 'image/jpeg', 0.85),
  )
}

/** A small copy of a frame for the note card, kept on the phone. */
export async function makeThumb(blob: Blob): Promise<Blob> {
  try {
    const bmp = await createImageBitmap(blob)
    const scale = Math.min(1, 240 / Math.max(bmp.width, bmp.height))
    const canvas = document.createElement('canvas')
    canvas.width = Math.round(bmp.width * scale)
    canvas.height = Math.round(bmp.height * scale)
    canvas.getContext('2d')!.drawImage(bmp, 0, 0, canvas.width, canvas.height)
    bmp.close()
    return await new Promise((resolve) => canvas.toBlob((b) => resolve(b ?? blob), 'image/jpeg', 0.7))
  } catch {
    return blob
  }
}
