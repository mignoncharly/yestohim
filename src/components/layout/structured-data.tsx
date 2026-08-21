import { headers } from 'next/headers';
import { NONCE_HEADER } from '@/lib/security/csp';

/**
 * A Schema.org block.
 *
 * Two things it exists for. The first is the nonce: `application/ld+json` is
 * not executed, but `script-src` governs it all the same, so a block without
 * one is a console error on every public page. Reading the header in one place
 * means a third structured-data block cannot forget.
 *
 * The second is the rule in the comment below, which was already written twice
 * and is worth having somewhere it cannot drift: **structured data is a
 * machine-readable copy of the page.** It must never describe something the
 * page itself would not show a stranger. Callers decide whether to render this
 * at all; that decision is the important one.
 */
export async function StructuredData({ data }: { data: Record<string, unknown> }) {
  const nonce = (await headers()).get(NONCE_HEADER) ?? undefined;

  return (
    <script
      type="application/ld+json"
      nonce={nonce}
      dangerouslySetInnerHTML={{ __html: JSON.stringify(data) }}
    />
  );
}
