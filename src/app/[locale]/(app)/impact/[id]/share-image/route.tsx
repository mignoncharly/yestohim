import { ImageResponse } from 'next/og';
import { getTranslations } from 'next-intl/server';
import { getImpactDetail } from '@/features/impact/queries';
import { isShareable } from '@/features/sharing/shareable';
import { uuidSchema } from '@/lib/validation/common';

const size = { width: 1200, height: 630 };

/**
 * The Open Graph image for one Impact Story.
 *
 * An explicit route rather than Next's `opengraph-image` file convention, and
 * that is the whole point. The file convention injects an `og:image` tag into
 * every page under the route *regardless of what `generateMetadata` returns* —
 * so a story still waiting for somebody to agree to be named would advertise a
 * share card anyway. Owning the route means the tag appears only when
 * `isShareable` says the story may leave this product.
 *
 * Two things make the image itself safe, because it is fetched by crawlers and
 * chat apps with no session at all:
 *
 *   1. The query runs with no credentials, so Row Level Security returns
 *      nothing for anything that is not public.
 *   2. `isShareable` is asked again regardless. It is the same predicate that
 *      governs indexing, Open Graph and the share buttons, and one answer in
 *      one place is what keeps those four from drifting apart.
 *
 * When either says no, the generic product card is returned rather than an
 * error — a broken image in a chat is a worse signal than a plain one, and
 * neither reveals anything.
 *
 * The design follows the roadmap's emphasis: the action fills the card, the
 * author is a line at the bottom. There is no photograph, ever — the story's
 * own images live in a private bucket behind short-lived signed URLs, and an
 * OG image is cached by every service that touches the link.
 */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ locale: string; id: string }> },
) {
  const { locale, id } = await params;
  const t = await getTranslations({ locale, namespace: 'sharing' });

  const parsed = uuidSchema.safeParse(id);
  const impact = parsed.success ? await getImpactDetail(parsed.data) : null;
  const shareable = impact ? isShareable(impact) : false;

  const peopleReached = shareable
    ? (impact?.beneficiaries ?? []).reduce((total, b) => total + (b.peopleCount ?? 0), 0)
    : 0;

  const headline =
    shareable && impact
      ? peopleReached > 0
        ? t('reached', { count: peopleReached })
        : impact.title
      : t('genericHeadline');

  const attribution =
    shareable && impact?.authorName ? t('initiatedBy', { name: impact.authorName }) : '';

  return new ImageResponse(
    (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          padding: '80px',
          background: '#fbfaf8',
          fontFamily: 'sans-serif',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
          <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="#b05c2f" strokeWidth="1.6">
            <circle cx="12" cy="12" r="2.2" fill="#b05c2f" stroke="none" />
            <circle cx="12" cy="12" r="6" opacity="0.6" />
            <circle cx="12" cy="12" r="9.5" opacity="0.3" />
          </svg>
          <span style={{ fontSize: 28, color: '#7c736c' }}>Impact Network</span>
        </div>

        {/* The action, filling the card. */}
        <div
          style={{
            display: 'flex',
            fontSize: peopleReached > 0 ? 76 : 60,
            lineHeight: 1.15,
            letterSpacing: '-0.02em',
            color: '#241f1c',
            fontWeight: 600,
            maxWidth: '90%',
          }}
        >
          {headline}
        </div>

        {/* The person, small. */}
        <div style={{ display: 'flex', fontSize: 28, color: '#7c736c' }}>{attribution}</div>
      </div>
    ),
    size,
  );
}
