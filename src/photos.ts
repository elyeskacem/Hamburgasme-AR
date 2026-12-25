export interface Photo {
  blob: Blob
  url: string
  name: string
}

export function makePhoto(blob: Blob): Photo {
  const d = new Date()
  const p = (n: number) => String(n).padStart(2, '0')
  const stamp = `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}_${p(d.getHours())}-${p(d.getMinutes())}-${p(d.getSeconds())}`
  return { blob, url: URL.createObjectURL(blob), name: `hamburgasme-${stamp}.jpg` }
}

export const isIOS = () =>
  /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)

/**
 * iPhone: the share sheet, whose "Save Image" puts the photo in Photos.
 * Elsewhere: a normal download.
 */
export async function savePhoto(photo: Photo): Promise<'shared' | 'downloaded' | 'cancelled'> {
  const file = new File([photo.blob], photo.name, { type: photo.blob.type })
  if (isIOS() && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] })
      return 'shared'
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') return 'cancelled'
      // Fall through to a download.
    }
  }
  const link = document.createElement('a')
  link.href = photo.url
  link.download = photo.name
  document.body.append(link)
  link.click()
  link.remove()
  return 'downloaded'
}
