import type { ImpactDetail, ImpactSummary } from '@/features/impact/queries';

/**
 * The one predicate that decides whether anything about a story may leave this
 * product.
 *
 * "Never generate public cards for content that is not shareable under its
 * privacy/consent state" — and the same question governs indexing, Open Graph
 * tags, the sitemap and the share buttons. Writing it four times would mean
 * four chances to write it slightly differently, and the one that was slightly
 * different would be the one that leaked.
 *
 * Three conditions, all of them necessary:
 *
 *   * **published**, because a draft is a private thought;
 *   * **public**, because community-only and connections-only are not the
 *     internet;
 *   * **no beneficiary awaiting a decision**. A story naming somebody who has
 *     not yet agreed is not the author's to broadcast, even while the page
 *     itself politely omits the name.
 *
 * Note what is *not* here: anonymity. An anonymous beneficiary is safe to
 * share precisely because the row cannot hold an identity — the database
 * refuses it — so the card carries a family, a neighbour, a group, and nobody
 * in particular.
 */
export function isShareable(
  impact: Pick<ImpactSummary, 'visibility' | 'status'> &
    Partial<Pick<ImpactDetail, 'beneficiaries'>>,
): boolean {
  if (impact.status !== 'published') return false;
  if (impact.visibility !== 'public') return false;

  const beneficiaries = impact.beneficiaries ?? [];
  const awaitingConsent = beneficiaries.some(
    (beneficiary) => !beneficiary.isAnonymous && beneficiary.consentState === 'pending',
  );

  return !awaitingConsent;
}

/**
 * The line a share card leads with.
 *
 * The roadmap is specific about the emphasis: "18 families received
 * school-registration assistance this month", with "initiated by Karl" small
 * underneath. The action is the headline; the person is a footnote. That is
 * the opposite of every other sharing card on the internet, and it is the
 * point — a card that leads with a face is an advert for a person, and this
 * platform is not a place to become known.
 *
 * When a story records how many people it reached, that number leads. When it
 * does not, the title does. Neither ever carries a name.
 */
export function shareHeadline(
  impact: Pick<ImpactSummary, 'title'>,
  peopleReached: number | null,
  labels: { reached: (count: number) => string },
): string {
  if (peopleReached && peopleReached > 0) return labels.reached(peopleReached);
  return impact.title;
}

/** Where a card can be sent, and how each one wants its link. */
export type ShareTarget = 'whatsapp' | 'linkedin' | 'facebook' | 'x' | 'copy';

export function shareUrlFor(target: ShareTarget, url: string, text: string): string | null {
  const encodedUrl = encodeURIComponent(url);
  const encodedText = encodeURIComponent(text);

  switch (target) {
    case 'whatsapp':
      return `https://wa.me/?text=${encodeURIComponent(`${text} ${url}`)}`;
    case 'linkedin':
      return `https://www.linkedin.com/sharing/share-offsite/?url=${encodedUrl}`;
    case 'facebook':
      return `https://www.facebook.com/sharer/sharer.php?u=${encodedUrl}`;
    case 'x':
      return `https://x.com/intent/post?text=${encodedText}&url=${encodedUrl}`;
    case 'copy':
      // Instagram has no web share endpoint at all, and the roadmap lists it.
      // Copying the link is the honest answer rather than a button that opens
      // a page which cannot accept the post.
      return null;
  }
}
