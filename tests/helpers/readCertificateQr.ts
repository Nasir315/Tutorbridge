import { spawnSync } from 'node:child_process'
import { mkdirSync } from 'node:fs'

/** Reads the verify URL from a certificate PDF's QR code. Needs pdftoppm and zbarimg. */
export function readCertificateQr(pdfPath: string, workdir: string): string {
  mkdirSync(workdir, { recursive: true })
  const prefix = `${workdir}/page`
  const render = spawnSync('pdftoppm', ['-png', '-r', '300', pdfPath, prefix], { encoding: 'utf8' })
  if (render.status !== 0) throw new Error(`pdftoppm failed: ${render.stderr}`)
  const scan = spawnSync('zbarimg', ['-q', '--raw', `${prefix}-1.png`], { encoding: 'utf8' })
  const url = (scan.stdout || '').trim().split('\n').find((line) => line.includes('/verify/'))
  if (!url) throw new Error(`No verify QR found in ${pdfPath}: ${scan.stderr || scan.stdout}`)
  return url
}
