/** 与 backend/app/services/video_models.py 保持同一组上限。 */

export const VIDEO_ASPECTS = ['21:9', '16:9', '4:3', '1:1', '3:4', '9:16'] as const

export type VideoAspect = (typeof VIDEO_ASPECTS)[number]
export type VideoResolution = '480p' | '720p' | '1080p' | '4k'
export type VideoModelId = 'seedance-2.5' | 'seedance-2.0' | 'kling-4'

export type VideoModelSpec = {
  id: VideoModelId
  label: string
  minSeconds: number
  maxSeconds: number
  resolutions: readonly VideoResolution[]
  defaultResolution: VideoResolution
  fps: number | null
}

export const VIDEO_MODELS: readonly VideoModelSpec[] = [
  {
    id: 'seedance-2.5',
    label: 'Seedance 2.5',
    minSeconds: 4,
    maxSeconds: 30,
    resolutions: ['480p', '720p', '1080p', '4k'],
    defaultResolution: '720p',
    fps: 24,
  },
  {
    id: 'seedance-2.0',
    label: 'Seedance 2.0',
    minSeconds: 4,
    maxSeconds: 15,
    resolutions: ['480p', '720p', '1080p', '4k'],
    defaultResolution: '720p',
    fps: 24,
  },
  {
    id: 'kling-4',
    label: '可灵 4.0',
    minSeconds: 3,
    maxSeconds: 30,
    resolutions: ['720p', '1080p', '4k'],
    defaultResolution: '1080p',
    fps: null,
  },
]

export function videoModelSpec(id: VideoModelId): VideoModelSpec {
  const spec = VIDEO_MODELS.find((item) => item.id === id)
  if (!spec) throw new Error(`未知视频模型：${id}`)
  return spec
}

export function resolutionLabel(value: VideoResolution): string {
  return value === '4k' ? '4K' : value
}
