const MAX_EDGE = 1280
const MAX_BYTES = 8 * 1024 * 1024

export const MAX_REFERENCE_IMAGES = 4

function allowedImage(file: File): boolean {
  if (file.type === 'image/svg+xml') return false
  if (/^image\/(jpeg|png|webp)$/.test(file.type)) return true
  return /\.(jpe?g|png|webp)$/i.test(file.name)
}

export async function referenceImageDataUrl(file: File): Promise<string> {
  if (!allowedImage(file)) {
    throw new Error('请上传 JPEG、PNG 或 WebP')
  }
  if (file.size > MAX_BYTES) {
    throw new Error('单张图片请小于 8MB')
  }
  if (typeof createImageBitmap !== 'function') {
    return readFile(file)
  }
  try {
    const bitmap = await createImageBitmap(file)
    try {
      const scale = Math.min(1, MAX_EDGE / Math.max(bitmap.width, bitmap.height))
      const width = Math.max(1, Math.round(bitmap.width * scale))
      const height = Math.max(1, Math.round(bitmap.height * scale))
      const canvas = document.createElement('canvas')
      canvas.width = width
      canvas.height = height
      const context = canvas.getContext('2d')
      if (!context) return readFile(file)
      context.drawImage(bitmap, 0, 0, width, height)
      const url = canvas.toDataURL('image/jpeg', 0.82)
      return url.startsWith('data:image/jpeg') ? url : readFile(file)
    } finally {
      bitmap.close()
    }
  } catch {
    return readFile(file)
  }
}

function readFile(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => {
      const result = reader.result
      if (typeof result === 'string' && result.startsWith('data:image/')) {
        resolve(result)
        return
      }
      reject(new Error('图片无法读取'))
    }
    reader.onerror = () => reject(new Error('图片无法读取'))
    reader.readAsDataURL(file)
  })
}
