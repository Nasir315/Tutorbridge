/**
 * Cleans up a phone photo of a page before OCR. Plain functions on pixel arrays, so they run the same
 * in the browser and in the tests. Steps: grey, even out light and shadows, stretch contrast,
 * straighten a tilted page, and (optionally) turn it into black text on white.
 */
export interface Gray {
  data: Uint8ClampedArray
  width: number
  height: number
}

/** Long side, in pixels, that suits Tesseract for a photo of a full page. */
export const TARGET_LONG_SIDE = 2400
export const MIN_LONG_SIDE = 1600

export function targetSize(width: number, height: number): { width: number; height: number } {
  const longest = Math.max(width, height)
  const scale = longest > TARGET_LONG_SIDE ? TARGET_LONG_SIDE / longest : longest < MIN_LONG_SIDE ? MIN_LONG_SIDE / longest : 1
  return { width: Math.round(width * scale), height: Math.round(height * scale) }
}

export function toGray(rgba: ArrayLike<number>, width: number, height: number): Gray {
  const data = new Uint8ClampedArray(width * height)
  for (let i = 0, p = 0; i < data.length; i += 1, p += 4) data[i] = (rgba[p] * 299 + rgba[p + 1] * 587 + rgba[p + 2] * 114) / 1000
  return { data, width, height }
}

/** Resize with area averaging when shrinking and bilinear filtering when growing. */
export function resizeGray(img: Gray, width: number, height: number): Gray {
  if (width === img.width && height === img.height) return img
  const out = new Uint8ClampedArray(width * height)
  const sx = img.width / width
  const sy = img.height / height
  if (sx >= 1 && sy >= 1) {
    for (let y = 0; y < height; y += 1) {
      const y0 = Math.floor(y * sy)
      const y1 = Math.max(y0 + 1, Math.floor((y + 1) * sy))
      for (let x = 0; x < width; x += 1) {
        const x0 = Math.floor(x * sx)
        const x1 = Math.max(x0 + 1, Math.floor((x + 1) * sx))
        let sum = 0
        for (let yy = y0; yy < y1; yy += 1) for (let xx = x0; xx < x1; xx += 1) sum += img.data[yy * img.width + xx]
        out[y * width + x] = sum / ((y1 - y0) * (x1 - x0))
      }
    }
  } else {
    for (let y = 0; y < height; y += 1) {
      const fy = Math.min(img.height - 1, (y + 0.5) * sy - 0.5)
      for (let x = 0; x < width; x += 1) out[y * width + x] = sample(img, Math.min(img.width - 1, (x + 0.5) * sx - 0.5), fy, 255)
    }
  }
  return { data: out, width, height }
}

function sample(img: Gray, x: number, y: number, fill: number): number {
  if (x < 0 || y < 0 || x > img.width - 1 || y > img.height - 1) return fill
  const x0 = Math.floor(x)
  const y0 = Math.floor(y)
  const x1 = Math.min(x0 + 1, img.width - 1)
  const y1 = Math.min(y0 + 1, img.height - 1)
  const fx = x - x0
  const fy = y - y0
  const d = img.data
  const top = d[y0 * img.width + x0] * (1 - fx) + d[y0 * img.width + x1] * fx
  const bottom = d[y1 * img.width + x0] * (1 - fx) + d[y1 * img.width + x1] * fx
  return top * (1 - fy) + bottom * fy
}

/**
 * Evens out uneven light and soft shadows. Estimates how bright the paper is everywhere
 * (the brightest parts of small tiles, smoothed) and divides by it, so the paper becomes evenly white.
 */
export function evenOutLight(img: Gray, tile = 32): Gray {
  const gw = Math.ceil(img.width / tile)
  const gh = Math.ceil(img.height / tile)
  let grid = new Float32Array(gw * gh)
  const cell = Math.max(2, tile / 4)
  for (let gy = 0; gy < gh; gy += 1) {
    for (let gx = 0; gx < gw; gx += 1) {
      // The brightest small cell in the tile: paper, not ink.
      let best = 0
      for (let cy = gy * tile; cy < Math.min(img.height, (gy + 1) * tile); cy += cell) {
        for (let cx = gx * tile; cx < Math.min(img.width, (gx + 1) * tile); cx += cell) {
          let sum = 0
          let count = 0
          for (let y = cy; y < Math.min(img.height, cy + cell); y += 1) {
            for (let x = cx; x < Math.min(img.width, cx + cell); x += 1) {
              sum += img.data[y * img.width + x]
              count += 1
            }
          }
          if (count && sum / count > best) best = sum / count
        }
      }
      grid[gy * gw + gx] = best
    }
  }
  for (let pass = 0; pass < 2; pass += 1) {
    const next = new Float32Array(grid.length)
    for (let gy = 0; gy < gh; gy += 1) {
      for (let gx = 0; gx < gw; gx += 1) {
        let sum = 0
        let count = 0
        for (let dy = -1; dy <= 1; dy += 1) {
          for (let dx = -1; dx <= 1; dx += 1) {
            const x = gx + dx
            const y = gy + dy
            if (x >= 0 && y >= 0 && x < gw && y < gh) {
              sum += grid[y * gw + x]
              count += 1
            }
          }
        }
        next[gy * gw + gx] = sum / count
      }
    }
    grid = next
  }
  const background: Gray = { data: new Uint8ClampedArray(grid), width: gw, height: gh }
  const out = new Uint8ClampedArray(img.data.length)
  for (let y = 0; y < img.height; y += 1) {
    const by = Math.min(gh - 1, Math.max(0, (y + 0.5) / tile - 0.5))
    for (let x = 0; x < img.width; x += 1) {
      const bx = Math.min(gw - 1, Math.max(0, (x + 0.5) / tile - 0.5))
      const paper = Math.max(24, sample(background, bx, by, 255))
      out[y * img.width + x] = (img.data[y * img.width + x] / paper) * 245
    }
  }
  return { data: out, width: img.width, height: img.height }
}

/** Stretches the darkest 1% to black and the brightest 2% to white. */
export function stretchContrast(img: Gray): Gray {
  const histogram = new Uint32Array(256)
  for (const value of img.data) histogram[value] += 1
  const total = img.data.length
  let low = 0
  let high = 255
  for (let sum = 0; low < 255 && sum + histogram[low] < total * 0.01; low += 1) sum += histogram[low]
  for (let sum = 0; high > 0 && sum + histogram[high] < total * 0.02; high -= 1) sum += histogram[high]
  if (high - low < 16) return img
  const out = new Uint8ClampedArray(img.data.length)
  const scale = 255 / (high - low)
  for (let i = 0; i < out.length; i += 1) out[i] = (img.data[i] - low) * scale
  return { data: out, width: img.width, height: img.height }
}

export function otsuThreshold(img: Gray): number {
  const histogram = new Float64Array(256)
  for (const value of img.data) histogram[value] += 1
  const total = img.data.length
  let sumAll = 0
  for (let i = 0; i < 256; i += 1) sumAll += i * histogram[i]
  let sumBack = 0
  let weightBack = 0
  let best = 0
  let threshold = 128
  for (let i = 0; i < 256; i += 1) {
    weightBack += histogram[i]
    if (!weightBack) continue
    const weightFore = total - weightBack
    if (!weightFore) break
    sumBack += i * histogram[i]
    const meanBack = sumBack / weightBack
    const meanFore = (sumAll - sumBack) / weightFore
    const between = weightBack * weightFore * (meanBack - meanFore) ** 2
    if (between > best) {
      best = between
      threshold = i
    }
  }
  return threshold
}

/**
 * Finds how many degrees the text lines are tilted (between -8 and 8), using the
 * "projection profile": when the page is straight, rows of ink and rows of paper alternate sharply.
 */
export function estimateSkew(img: Gray): number {
  const step = Math.max(1, Math.round(Math.max(img.width, img.height) / 800))
  const threshold = Math.min(otsuThreshold(img), 160)
  const xs: number[] = []
  const ys: number[] = []
  for (let y = 0; y < img.height; y += step) {
    for (let x = 0; x < img.width; x += step) {
      if (img.data[y * img.width + x] < threshold) {
        xs.push(x)
        ys.push(y)
      }
    }
  }
  if (xs.length < 200) return 0
  const score = (degrees: number) => {
    const angle = (degrees * Math.PI) / 180
    const sin = Math.sin(angle)
    const cos = Math.cos(angle)
    const bins = new Map<number, number>()
    for (let i = 0; i < xs.length; i += 1) {
      const row = Math.round((ys[i] * cos - xs[i] * sin) / step)
      bins.set(row, (bins.get(row) ?? 0) + 1)
    }
    let sum = 0
    for (const count of bins.values()) sum += count * count
    return sum
  }
  let best = 0
  let bestScore = score(0)
  for (let degrees = -8; degrees <= 8; degrees += 0.5) {
    const value = score(degrees)
    if (value > bestScore) {
      bestScore = value
      best = degrees
    }
  }
  for (let degrees = best - 0.4; degrees <= best + 0.4; degrees += 0.1) {
    const value = score(degrees)
    if (value > bestScore) {
      bestScore = value
      best = degrees
    }
  }
  return Math.round(best * 10) / 10
}

/** Rotates the image by `degrees` (positive = clockwise text becomes level), filling corners with white. */
export function rotateGray(img: Gray, degrees: number): Gray {
  if (Math.abs(degrees) < 0.2) return img
  const angle = (degrees * Math.PI) / 180
  const sin = Math.sin(angle)
  const cos = Math.cos(angle)
  const cx = img.width / 2
  const cy = img.height / 2
  const out = new Uint8ClampedArray(img.data.length)
  for (let y = 0; y < img.height; y += 1) {
    for (let x = 0; x < img.width; x += 1) {
      const dx = x - cx
      const dy = y - cy
      out[y * img.width + x] = sample(img, cx + dx * cos - dy * sin, cy + dx * sin + dy * cos, 255)
    }
  }
  return { data: out, width: img.width, height: img.height }
}

export interface PrepareOptions {
  /** Turn into pure black and white. Off by default: Tesseract does its own thresholding well on an evened-out grey page. */
  binarize?: boolean
}

/** The whole clean-up, for an image that is already at the size from `targetSize`. Returns the skew it fixed too. */
export function prepareForOcr(gray: Gray, options: PrepareOptions = {}): { image: Gray; skew: number } {
  const even = stretchContrast(evenOutLight(gray))
  const skew = estimateSkew(even)
  let image = rotateGray(even, skew)
  if (options.binarize) {
    const threshold = otsuThreshold(image)
    const data = new Uint8ClampedArray(image.data.length)
    for (let i = 0; i < data.length; i += 1) data[i] = image.data[i] > threshold ? 255 : 0
    image = { data, width: image.width, height: image.height }
  }
  return { image, skew }
}

/** Reads the EXIF orientation (1-8) from JPEG bytes. 1 means "already upright". */
export function readExifOrientation(bytes: Uint8Array): number {
  if (bytes[0] !== 0xff || bytes[1] !== 0xd8) return 1
  let offset = 2
  while (offset + 4 < bytes.length) {
    if (bytes[offset] !== 0xff) return 1
    const marker = bytes[offset + 1]
    const length = (bytes[offset + 2] << 8) | bytes[offset + 3]
    if (marker === 0xe1 && String.fromCharCode(...bytes.slice(offset + 4, offset + 8)) === 'Exif') {
      const tiff = offset + 10
      const little = bytes[tiff] === 0x49
      const read16 = (at: number) => (little ? bytes[at] | (bytes[at + 1] << 8) : (bytes[at] << 8) | bytes[at + 1])
      const read32 = (at: number) => (little ? read16(at) | (read16(at + 2) << 16) : (read16(at) << 16) | read16(at + 2))
      const ifd = tiff + read32(tiff + 4)
      const entries = read16(ifd)
      for (let i = 0; i < entries; i += 1) {
        const entry = ifd + 2 + i * 12
        if (read16(entry) === 0x0112) return read16(entry + 8)
      }
      return 1
    }
    if (marker === 0xda) return 1
    offset += 2 + length
  }
  return 1
}
