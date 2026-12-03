import type { jsPDF } from 'jspdf'

/** Family name used with jsPDF setFont after embedCertificateFonts(). */
export const CERT_FONT = 'PlusJakartaSans'

const FONT_URLS: Record<string, string> = {
  'PlusJakartaSans-Regular.ttf': new URL('../assets/fonts/PlusJakartaSans-Regular.ttf', import.meta.url).href,
  'PlusJakartaSans-Medium.ttf': new URL('../assets/fonts/PlusJakartaSans-Medium.ttf', import.meta.url).href,
  'PlusJakartaSans-Bold.ttf': new URL('../assets/fonts/PlusJakartaSans-Bold.ttf', import.meta.url).href,
  'PlusJakartaSans-ExtraBold.ttf': new URL('../assets/fonts/PlusJakartaSans-ExtraBold.ttf', import.meta.url).href,
}

const FONTS: { file: string; style: string }[] = [
  { file: 'PlusJakartaSans-Regular.ttf', style: 'normal' },
  { file: 'PlusJakartaSans-Medium.ttf', style: 'medium' },
  { file: 'PlusJakartaSans-Bold.ttf', style: 'bold' },
  { file: 'PlusJakartaSans-ExtraBold.ttf', style: 'extrabold' },
]

/** Loads Plus Jakarta Sans into a jsPDF document so the certificate matches the app. */
export async function embedCertificateFonts(doc: jsPDF): Promise<void> {
  for (const font of FONTS) {
    const base64 = await asBase64(font.file)
    doc.addFileToVFS(font.file, base64)
    doc.addFont(font.file, CERT_FONT, font.style)
  }
}

async function asBase64(file: string): Promise<string> {
  const url = FONT_URLS[file]
  const isNode = typeof window === 'undefined' && typeof process !== 'undefined' && Boolean(process.versions?.node)
  if (isNode) {
    const { existsSync, readFileSync } = await import('node:fs')
    const { join } = await import('node:path')
    const candidates = [
      url.startsWith('file:') ? new URL(url).pathname : '',
      url.startsWith('/src/') ? join(process.cwd(), url.slice(1)) : '',
      join(process.cwd(), 'src/assets/fonts', file),
    ]
    for (const path of candidates) {
      if (path && existsSync(path)) return readFileSync(path).toString('base64')
    }
  }
  const response = await fetch(url)
  if (!response.ok) throw new Error(`Could not load a certificate font (${response.status}).`)
  return arrayBufferToBase64(await response.arrayBuffer())
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer)
  const chunk = 0x8000
  let binary = ''
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk))
  }
  return btoa(binary)
}
