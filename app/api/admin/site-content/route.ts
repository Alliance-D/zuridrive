/**
 * PATCH /api/admin/site-content — saves the home page's text, section order,
 * hidden sections and questions (lib/site-content.ts).
 *
 * Communications or Super Admin, like promotions. Only listed keys can be
 * changed. A value that is empty, or the same as the built-in text, removes
 * the saved row so the translation shows again. Logged with what changed.
 */

import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { prisma } from '@/lib/db'
import { logAdminAction } from '@/lib/admin-logger'
import { authorisePromotions, firstIssue } from '@/lib/admin/promo-auth'
import { SETTINGS_ID } from '@/lib/platform-settings'
import {
  DEFAULT_FAQ,
  HOME_SECTIONS,
  MAX_FAQ,
  SITE_LOCALES,
  isHomeField,
  loadHomeLayout,
  maxLengthFor,
  type SiteLocale,
} from '@/lib/site-content'
import { builtInText, fieldLabel, helpQuestions } from '@/lib/site-content-defaults'

const SiteContentInput = z.object({
  texts: z
    .array(
      z.object({
        key: z.string().refine(isHomeField, 'That text is not on the home page.'),
        locale: z.enum(SITE_LOCALES),
        value: z.string(),
      }),
    )
    .max(500),
  order: z
    .array(z.enum(HOME_SECTIONS))
    .refine((o) => o.length === HOME_SECTIONS.length && new Set(o).size === o.length, 'Every section must be in the order once.'),
  hidden: z.array(z.enum(HOME_SECTIONS)),
  faq: z
    .array(z.string())
    .max(MAX_FAQ, `Pick at most ${MAX_FAQ} questions.`)
    .refine((f) => new Set(f).size === f.length, 'A question is picked twice.'),
})

const LANGUAGE: Record<SiteLocale, string> = { en: 'English', rw: 'Kinyarwanda' }

/** Short enough to read in the audit log. */
function clip(s: string | null): string {
  if (!s) return 'built-in text'
  const one = s.replace(/\s+/g, ' ')
  return `"${one.length > 60 ? `${one.slice(0, 57)}…` : one}"`
}

export async function PATCH(req: NextRequest) {
  const auth = await authorisePromotions()
  if (auth instanceof NextResponse) return auth

  const parsed = SiteContentInput.safeParse(await req.json().catch(() => ({})))
  if (!parsed.success) return NextResponse.json({ error: firstIssue(parsed.error) }, { status: 400 })
  const { texts, order, hidden, faq } = parsed.data

  const known = new Set(helpQuestions().map((q) => q.key))
  if (faq.some((q) => !known.has(q))) {
    return NextResponse.json({ error: 'One of those questions is no longer in the help centre.' }, { status: 400 })
  }
  for (const t of texts) {
    const max = maxLengthFor(t.key)
    if (t.value.trim().length > max) {
      return NextResponse.json(
        { error: `${fieldLabel(t.key)} (${LANGUAGE[t.locale]}) is too long: at most ${max} characters.` },
        { status: 400 },
      )
    }
  }

  const [saved, layout] = await Promise.all([prisma.siteText.findMany(), loadHomeLayout()])
  const savedValue = new Map(saved.map((r) => [`${r.key}:${r.locale}`, r.value]))
  const lines: string[] = []
  const writes = []

  for (const t of texts) {
    const value = t.value.trim()
    // Same as the built-in text, or empty: nothing to keep.
    const next = !value || value === builtInText(t.key, t.locale) ? null : value
    const before = savedValue.get(`${t.key}:${t.locale}`) ?? null
    if (next === before) continue
    lines.push(`${fieldLabel(t.key)} (${LANGUAGE[t.locale]}): ${clip(before)} → ${clip(next)}`)
    const id = { key_locale: { key: t.key, locale: t.locale } }
    writes.push(
      next === null
        ? prisma.siteText.delete({ where: id })
        : prisma.siteText.upsert({
            where: id,
            create: { key: t.key, locale: t.locale, value: next, updatedById: auth.userId },
            update: { value: next, updatedById: auth.userId },
          }),
    )
  }

  const sectionName = (s: string) => fieldLabel(`section:${s}`)
  if (order.join() !== layout.order.join()) {
    lines.push(`Section order: ${layout.order.map(sectionName).join(', ')} → ${order.map(sectionName).join(', ')}`)
  }
  const hiddenNow = HOME_SECTIONS.filter((s) => hidden.includes(s))
  for (const s of HOME_SECTIONS) {
    const was = layout.hidden.includes(s)
    const is = hiddenNow.includes(s)
    if (was !== is) lines.push(`${sectionName(s)}: ${is ? 'hidden' : 'shown again'}`)
  }
  // No pick, or the built-in pick, is stored as empty so it follows the built-in list.
  const faqNow = faq.length === 0 || faq.join() === DEFAULT_FAQ.join() ? [] : faq
  const faqShown = faqNow.length ? faqNow : [...DEFAULT_FAQ]
  if (faqShown.join() !== layout.faq.join()) {
    const name = (keys: string[]) => keys.map((k) => k.toUpperCase()).join(', ')
    lines.push(`Questions: ${name(layout.faq)} → ${name(faqShown)}`)
  }

  if (lines.length === 0) return NextResponse.json({ success: true, changed: 0 })

  const settings = { homeSectionOrder: order, homeSectionsHidden: hiddenNow, homeFaq: faqNow }
  await prisma.$transaction([
    ...writes,
    prisma.platformSetting.upsert({
      where: { id: SETTINGS_ID },
      create: { id: SETTINGS_ID, ...settings },
      update: { ...settings, updatedById: auth.userId },
    }),
  ])

  await logAdminAction({
    actorId: auth.userId,
    action: 'SITE_CONTENT_UPDATED',
    targetType: 'SiteContent',
    targetId: 'home',
    description: `Changed the home page (${lines.length} ${lines.length === 1 ? 'change' : 'changes'})`,
    metadata: { changes: lines },
  })

  return NextResponse.json({ success: true, changed: lines.length })
}
