export function fitWithin(width: number, height: number, max = 1600): { width: number; height: number } {
  const longest = Math.max(width, height)
  if (longest <= max) return { width, height }
  const scale = max / longest
  return { width: Math.round(width * scale), height: Math.round(height * scale) }
}

export async function compressImage(file: File, crop: { top: number; height: number }): Promise<{ blob: Blob; width: number; height: number }> {
  const bitmap = await createImageBitmap(file)
  const top = Math.min(0.9, Math.max(0, crop.top))
  const heightRatio = Math.min(1 - top, Math.max(0.1, crop.height))
  const sourceY = Math.round(bitmap.height * top)
  const sourceH = Math.max(1, Math.round(bitmap.height * heightRatio))
  const fitted = fitWithin(bitmap.width, sourceH)
  const canvas = document.createElement('canvas')
  canvas.width = fitted.width
  canvas.height = fitted.height
  const context = canvas.getContext('2d')
  if (!context) throw new Error('canvas')
  context.drawImage(bitmap, 0, sourceY, bitmap.width, sourceH, 0, 0, fitted.width, fitted.height)
  bitmap.close()
  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((result) => (result ? resolve(result) : reject(new Error('jpeg'))), 'image/jpeg', 0.7)
  })
  return { blob, width: fitted.width, height: fitted.height }
}
