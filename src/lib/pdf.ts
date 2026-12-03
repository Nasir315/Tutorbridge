import { jsPDF } from 'jspdf'
import QRCode from 'qrcode'

export interface CertificatePdf {
  mentorName: string
  collegeName: string
  totalHours: number
  totalSessions: number
  studentsCount: number
  periodStart: string
  periodEnd: string
  signedBy: string
  code: string
  origin: string
}

export async function downloadCertificatePdf(input: CertificatePdf): Promise<void> {
  const doc = new jsPDF()
  const verifyUrl = `${input.origin}/verify/${input.code}`
  const qr = await QRCode.toDataURL(verifyUrl, { margin: 1, width: 240 })
  doc.setFontSize(18)
  doc.text('TutorBridge mentor record', 14, 20)
  doc.setFontSize(12)
  const lines = [
    `Mentor: ${input.mentorName}`,
    `College: ${input.collegeName}`,
    `Counted hours: ${input.totalHours}`,
    `Confirmed sessions: ${input.totalSessions}`,
    `Students (count only): ${input.studentsCount}`,
    `Dates: ${input.periodStart} to ${input.periodEnd}`,
    `Signer: ${input.signedBy}`,
    `Code: ${input.code}`,
    'This file does not award activity points.',
  ]
  lines.forEach((line, index) => doc.text(line, 14, 36 + index * 8))
  doc.addImage(qr, 'PNG', 14, 120, 40, 40)
  doc.text(verifyUrl, 60, 140)
  doc.save(`tutorbridge-${input.code}.pdf`)
}

export interface ActivityRow {
  date: string
  minutes: number
  topics: string
  studentNumber: number
}

export async function downloadActivityPdf(rows: ActivityRow[], mentorName: string): Promise<void> {
  const doc = new jsPDF()
  doc.setFontSize(16)
  doc.text(`Activity log for ${mentorName}`, 14, 18)
  doc.setFontSize(11)
  doc.text('Dates, minutes, and topics. Students are numbers, not names.', 14, 28)
  doc.text('Counted hours cap at 3 per day. This file does not award activity points.', 14, 34)
  rows.forEach((row, index) => {
    doc.text(`${row.date}  ${row.minutes} min  student ${row.studentNumber}  ${row.topics}`, 14, 46 + index * 8)
  })
  doc.save('tutorbridge-activity.pdf')
}

export function activityCsv(rows: ActivityRow[]): string {
  const header = 'date,minutes,topics,student_number'
  const body = rows.map((row) => [row.date, row.minutes, JSON.stringify(row.topics), row.studentNumber].join(','))
  return [header, ...body].join('\n')
}
