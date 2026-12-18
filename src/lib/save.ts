/**
 * Puts photos in the guest's own gallery.
 * A web page can't write to the gallery by itself, so on phones that support it this opens
 * the share sheet (iPhone: "Save Image"; Android: "Save to device" or Photos). Anywhere else
 * it downloads the files.
 */
export type SaveResult = 'shared' | 'downloaded' | 'cancelled'

export function photoFile(blob: Blob, event: string, number: number): File {
  const n = String(number).padStart(2, '0')
  return new File([blob], `gauri-adi-${event}-${n}.jpg`, { type: blob.type || 'image/jpeg' })
}

export async function savePhotos(files: File[]): Promise<SaveResult> {
  if (files.length === 0) return 'cancelled'
  const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean }
  if (nav.share && nav.canShare?.({ files })) {
    try {
      await nav.share({ files })
      return 'shared'
    } catch (e) {
      // The guest closed the sheet: leave it there. Anything else: fall back to downloading.
      if ((e as DOMException)?.name === 'AbortError') return 'cancelled'
    }
  }
  for (const [i, f] of files.entries()) {
    const url = URL.createObjectURL(f)
    const a = document.createElement('a')
    a.href = url
    a.download = f.name
    document.body.appendChild(a)
    a.click()
    a.remove()
    setTimeout(() => URL.revokeObjectURL(url), 60_000)
    // Browsers drop rapid back-to-back downloads, so space them out a little.
    if (i < files.length - 1) await new Promise((r) => setTimeout(r, 350))
  }
  return 'downloaded'
}
