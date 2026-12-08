/**
 * PATCH /api/owner/agreement — the owner switches their rental agreement on
 * or off and sets their own terms (lib/agreement.ts).
 *
 * Only while a Super Admin has agreements switched on. A PDF must be one
 * uploaded to ZuriDrive's storage (POST /api/upload, folder "agreements").
 * Bookings already made keep the copy their renter accepted.
 */

import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { z } from 'zod'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/db'
import { getPlatformSettings } from '@/lib/platform-settings'
import { MAX_OWNER_CLAUSES } from '@/lib/agreement-template'

/** Our Cloudinary account's raw uploads in the agreements folder, and nothing else. */
function isOurPdf(url: string): boolean {
  const cloud = process.env.CLOUDINARY_CLOUD_NAME
  if (!cloud) return false
  return url.startsWith(`https://res.cloudinary.com/${cloud}/raw/upload/`) && url.includes('/zuridrive/agreements/')
}

const AgreementInput = z.object({
  enabled: z.boolean(),
  clauses: z.string().max(MAX_OWNER_CLAUSES, `Your terms can be at most ${MAX_OWNER_CLAUSES} characters.`),
  pdfUrl: z.string().url().nullable(),
  pdfName: z.string().trim().max(120).nullable(),
})

export async function PATCH(req: NextRequest) {
  const session = await getServerSession(authOptions)
  if (!session?.user?.id) return NextResponse.json({ error: 'Please sign in to continue.' }, { status: 401 })

  const profile = await prisma.carOwnerProfile.findUnique({ where: { userId: session.user.id }, select: { id: true } })
  if (!profile) return NextResponse.json({ error: 'Owner profile not found.' }, { status: 404 })

  if (!(await getPlatformSettings()).agreementsEnabled) {
    return NextResponse.json({ error: 'Rental agreements are not available yet.' }, { status: 403 })
  }

  const parsed = AgreementInput.safeParse(await req.json().catch(() => ({})))
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? 'Check the form and try again.' }, { status: 400 })
  }
  const { enabled, clauses, pdfUrl, pdfName } = parsed.data
  if (pdfUrl && !isOurPdf(pdfUrl)) {
    return NextResponse.json({ error: 'Upload the PDF here rather than linking to it.' }, { status: 400 })
  }

  await prisma.carOwnerProfile.update({
    where: { id: profile.id },
    data: {
      agreementEnabled: enabled,
      agreementClauses: clauses.trim() || null,
      agreementPdfUrl: pdfUrl,
      agreementPdfName: pdfUrl ? pdfName || 'terms.pdf' : null,
      agreementUpdatedAt: new Date(),
    },
  })

  return NextResponse.json({ success: true })
}
