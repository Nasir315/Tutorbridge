import { formatHours, totalMinutes, verifiedMinutes, type MentorSession } from '../features/mentor/types'

function niceDate(iso: string): string {
  return new Date(`${iso}T00:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' })
}

/** Builds a simple PDF that records the mentoring hours the mentor logged. */
export async function downloadCertificate(mentorName: string, sessions: MentorSession[]): Promise<void> {
  const { jsPDF } = await import('jspdf')
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' })
  const width = doc.internal.pageSize.getWidth()
  const height = doc.internal.pageSize.getHeight()
  const dates = sessions.map((session) => session.date).sort()

  doc.setFillColor(247, 245, 239)
  doc.rect(0, 0, width, height, 'F')
  doc.setFillColor(17, 17, 17)
  doc.rect(16, 16, width - 32, height - 32, 'F')
  doc.setFillColor(255, 255, 255)
  doc.rect(13, 13, width - 32, height - 32, 'F')
  doc.setDrawColor(17, 17, 17)
  doc.setLineWidth(1.2)
  doc.rect(13, 13, width - 32, height - 32, 'S')
  doc.setFillColor(255, 212, 0)
  doc.rect(13, 13, width - 32, 14, 'F')
  doc.line(13, 27, width - 19, 27)

  doc.setTextColor(17, 17, 17)
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(11)
  doc.text('TUTORBRIDGE', 22, 22)
  doc.text('CERTIFICATE OF MENTORING HOURS', width - 25, 22, { align: 'right' })

  doc.setFont('helvetica', 'normal')
  doc.setFontSize(14)
  doc.text('This records that', width / 2 - 3, 55, { align: 'center' })
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(32)
  doc.text(mentorName, width / 2 - 3, 72, { align: 'center' })
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(14)
  doc.text('mentored school students (Classes 6 to 10) for a total of', width / 2 - 3, 88, { align: 'center' })
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(40)
  doc.text(formatHours(totalMinutes(sessions)), width / 2 - 3, 108, { align: 'center' })
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(13)
  const range = dates.length ? `across ${sessions.length} session${sessions.length === 1 ? '' : 's'}, from ${niceDate(dates[0])} to ${niceDate(dates[dates.length - 1])}.` : 'No sessions logged yet.'
  doc.text(range, width / 2 - 3, 122, { align: 'center' })

  const verified = verifiedMinutes(sessions)
  if (verified > 0) {
    doc.setFont('helvetica', 'bold')
    doc.text(`Of this, ${formatHours(verified)} ${verified === 1 ? 'was' : 'were'} verified live classes held in TutorBridge.`, width / 2 - 3, 134, { align: 'center' })
    doc.setFont('helvetica', 'normal')
  }

  doc.setFontSize(10)
  doc.text('Verified hours come from live classes in TutorBridge (real minutes and attendance). Other hours are logged by the mentor.', width / 2 - 3, 146, { align: 'center' })
  doc.text('This is a record of time, not a grade or an official award.', width / 2 - 3, 152, { align: 'center' })
  doc.text(`Made on ${new Date().toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' })}`, 22, height - 26)
  doc.setFont('helvetica', 'bold')
  doc.text('Built by A Mohammad Nasir ©', width - 25, height - 26, { align: 'right' })

  doc.save(`tutorbridge-hours-${mentorName.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.pdf`)
}
