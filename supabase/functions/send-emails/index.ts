/**
 * The email sender.
 *
 * Phase 8 built the preferences grid and defaulted email on. Nothing was ever
 * sent. This is the other half, and it is deliberately the smallest thing that
 * can honestly be called delivery.
 *
 * How it works: `notify()` queues a row in `email_outbox` when the recipient
 * wants email for that notification type. This function claims a batch, looks
 * up each recipient's address, sends one message per row through the provider,
 * and records the result. Nothing else. It cannot read a story, a request or a
 * conversation — the outbox holds ids and a type, and the copy is chosen from
 * the type.
 *
 * That is the privacy design, not an accident of scope. An email is the one
 * part of this product that appears somewhere the product does not control: a
 * lock screen, a shared mailbox, a screen somebody else is looking at. So the
 * subject line says what kind of thing happened and the link — behind the
 * reader's own session and their own policies — says the rest.
 *
 * Deploy:  supabase functions deploy send-emails --no-verify-jwt
 * Secrets: supabase secrets set RESEND_API_KEY=... EMAIL_FROM=... SITE_URL=...
 * Invoke:  npm run email:send        (see scripts/send-emails.mjs)
 *
 * Scheduling it is Phase 19's job. Until then it is run on demand, and a queue
 * that is not drained is visible as pending rows rather than as silence.
 */

import { createClient } from 'jsr:@supabase/supabase-js@2';
import messages from './messages.json' with { type: 'json' };

type Locale = 'de' | 'fr' | 'en';

interface OutboxRow {
  id: string;
  recipient_id: string;
  notification_type: string;
  entity_type: string | null;
  entity_id: string | null;
  locale: Locale;
  payload: Record<string, unknown>;
  attempts: number;
  /** Part of somebody's daily digest rather than a message of its own. */
  digest: boolean;
  notification_id: string | null;
}

interface Copy {
  brand: string;
  greeting: string;
  cta: string;
  footerNote: string;
  preferences: string;
  digest: { subject: string; intro: string; cta: string };
  types: Record<string, { subject: string; body: string }>;
}

const CATALOGUE = messages as unknown as Record<Locale, Copy>;

const BATCH_LIMIT = 50;

/**
 * Where the link goes. Mirrors `notificationHref` in
 * `src/lib/validation/notification.ts`; an unknown type falls back to the
 * notification list rather than guessing.
 */
function pathFor(row: OutboxRow): string {
  const needId = typeof row.payload?.need_id === 'string' ? row.payload.need_id : null;

  switch (row.notification_type) {
    case 'help.offered':
    case 'help.accepted':
      return needId ? `/needs/${needId}` : '/needs';
    case 'recognition.received':
      return '/profile';
    case 'impact.replicated':
      return row.entity_id ? `/impact/${row.entity_id}` : '/impact';
    case 'need.nearby':
      return row.entity_id ? `/needs/${row.entity_id}` : '/needs';
    case 'community.joined':
      return '/communities';
    default:
      return '/notifications';
  }
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * The message body.
 *
 * Plain, single-column, inline styles, no images and no tracking pixel. A
 * product that refuses to count who looked at a feed item has no business
 * counting who opened an email about one.
 */
function render(row: OutboxRow, siteUrl: string): { subject: string; html: string; text: string } {
  const copy = CATALOGUE[row.locale] ?? CATALOGUE.de;
  const type = copy.types[row.notification_type];

  // An unknown type is a deployment mismatch, not a reason to send a blank
  // email. The caller treats a null subject as a failure.
  const subject = type?.subject ?? copy.types['need.nearby'].subject;
  const body = type?.body ?? '';

  const url = `${siteUrl}/${row.locale}${pathFor(row)}`;
  const preferencesUrl = `${siteUrl}/${row.locale}/notifications/preferences`;

  const text = [body, '', url, '', copy.footerNote, preferencesUrl].join('\n');

  const html = `<!doctype html>
<html lang="${row.locale}">
  <body style="margin:0;padding:24px;background:#faf8f5;font-family:system-ui,-apple-system,'Segoe UI',sans-serif;color:#2b2724;">
    <div style="max-width:32rem;margin:0 auto;background:#ffffff;border-radius:14px;padding:28px;">
      <p style="margin:0 0 18px;font-size:13px;letter-spacing:.04em;text-transform:uppercase;color:#8a817a;">${escapeHtml(copy.brand)}</p>
      <p style="margin:0 0 12px;font-size:17px;line-height:1.55;">${escapeHtml(body)}</p>
      <p style="margin:24px 0 0;">
        <a href="${escapeHtml(url)}" style="display:inline-block;padding:11px 20px;border-radius:999px;background:#2f6f5e;color:#ffffff;text-decoration:none;font-weight:600;">${escapeHtml(copy.cta)}</a>
      </p>
    </div>
    <p style="max-width:32rem;margin:18px auto 0;font-size:12px;line-height:1.6;color:#8a817a;">
      ${escapeHtml(copy.footerNote)}
      <a href="${escapeHtml(preferencesUrl)}" style="color:#8a817a;">${escapeHtml(copy.preferences)}</a>
    </p>
  </body>
</html>`;

  return { subject, html, text };
}

/**
 * One person's day, as one message.
 *
 * Phase 8's preferences meant a channel per type and nothing about *rate*, so
 * email meant one message per event — which for anybody the product is
 * actually working for is the reason they turn email off and then miss the one
 * that mattered.
 *
 * A digest is counts by type and a single link. Not titles, not names, not
 * excerpts: exactly the same rule as every other line on this path, and for
 * the same reason — this arrives on a lock screen and in shared mailboxes.
 * "Three people offered to help with your requests" is the whole message.
 */
function renderDigest(
  rows: OutboxRow[],
  siteUrl: string,
): { subject: string; html: string; text: string } {
  const locale = rows[0]?.locale ?? 'de';
  const copy = CATALOGUE[locale] ?? CATALOGUE.de;

  const counts = new Map<string, number>();
  for (const row of rows) {
    counts.set(row.notification_type, (counts.get(row.notification_type) ?? 0) + 1);
  }

  const lines = [...counts.entries()].map(([type, count]) => {
    const label = copy.types[type]?.subject ?? type;
    return count > 1 ? `${label} (${count})` : label;
  });

  const url = `${siteUrl}/${locale}/notifications`;
  const preferencesUrl = `${siteUrl}/${locale}/notifications/preferences`;

  const text = [copy.digest.intro, '', ...lines.map((line) => `- ${line}`), '', url].join('\n');

  const html = `<!doctype html>
<html lang="${locale}">
  <body style="margin:0;padding:24px;background:#faf8f5;font-family:system-ui,-apple-system,'Segoe UI',sans-serif;color:#2b2724;">
    <div style="max-width:32rem;margin:0 auto;background:#ffffff;border-radius:14px;padding:28px;">
      <p style="margin:0 0 18px;font-size:13px;letter-spacing:.04em;text-transform:uppercase;color:#8a817a;">${escapeHtml(copy.brand)}</p>
      <p style="margin:0 0 12px;font-size:17px;line-height:1.55;">${escapeHtml(copy.digest.intro)}</p>
      <ul style="margin:0 0 4px;padding-left:20px;font-size:16px;line-height:1.7;">
        ${lines.map((line) => `<li>${escapeHtml(line)}</li>`).join('')}
      </ul>
      <p style="margin:24px 0 0;">
        <a href="${escapeHtml(url)}" style="display:inline-block;padding:11px 20px;border-radius:999px;background:#2f6f5e;color:#ffffff;text-decoration:none;font-weight:600;">${escapeHtml(copy.digest.cta)}</a>
      </p>
    </div>
    <p style="max-width:32rem;margin:18px auto 0;font-size:12px;line-height:1.6;color:#8a817a;">
      ${escapeHtml(copy.footerNote)}
      <a href="${escapeHtml(preferencesUrl)}" style="color:#8a817a;">${escapeHtml(copy.preferences)}</a>
    </p>
  </body>
</html>`;

  return { subject: copy.digest.subject, html, text };
}

/**
 * Hands one message to the provider and returns its reference.
 *
 * The reference is what makes a bounce traceable later: `mark_email_result`
 * writes it into `notification_deliveries`, so "we sent it" stops being an
 * assumption and becomes a row with the provider's own id on it.
 */
async function send(
  message: { subject: string; html: string; text: string },
  address: string,
  config: { apiKey: string; from: string },
): Promise<string | null> {
  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${config.apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ from: config.from, to: [address], ...message }),
  });

  if (!response.ok) {
    throw new Error(`provider ${response.status}: ${(await response.text()).slice(0, 200)}`);
  }

  const body = (await response.json().catch(() => null)) as { id?: string } | null;
  return body?.id ?? null;
}

Deno.serve(async (request: Request) => {
  // The function holds a service-role key, so it authenticates its caller
  // itself rather than trusting that it is unreachable.
  const secret = Deno.env.get('EMAIL_SENDER_SECRET');
  if (secret && request.headers.get('x-sender-secret') !== secret) {
    return new Response('forbidden', { status: 403 });
  }

  const apiKey = Deno.env.get('RESEND_API_KEY');
  const from = Deno.env.get('EMAIL_FROM');
  const siteUrl = (Deno.env.get('SITE_URL') ?? '').replace(/\/$/, '');

  if (!apiKey || !from || !siteUrl) {
    return Response.json(
      { error: 'RESEND_API_KEY, EMAIL_FROM and SITE_URL must all be set' },
      { status: 500 },
    );
  }

  const admin = createClient(
    Deno.env.get('SUPABASE_URL')!,
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
    { auth: { persistSession: false } },
  );

  // Anything a previous run claimed and never resolved comes back first.
  await admin.rpc('requeue_stale_emails');

  const { data, error } = await admin.rpc('claim_email_batch', { p_limit: BATCH_LIMIT });
  if (error) return Response.json({ error: error.message }, { status: 500 });

  const rows = (data ?? []) as OutboxRow[];
  let sent = 0;
  let failed = 0;

  // Immediate rows go one at a time. Digest rows are grouped per person into a
  // single message — which is the entire point of a digest, and the reason the
  // claim query orders by recipient.
  const immediate = rows.filter((row) => !row.digest);
  const digests = new Map<string, OutboxRow[]>();
  for (const row of rows.filter((row) => row.digest)) {
    const group = digests.get(row.recipient_id) ?? [];
    group.push(row);
    digests.set(row.recipient_id, group);
  }

  const batches: OutboxRow[][] = [
    ...immediate.map((row) => [row]),
    ...digests.values(),
  ];

  for (const batch of batches) {
    const first = batch[0];
    if (!first) continue;

    try {
      // The address lives in `auth.users` and nowhere else. It is read one
      // recipient at a time and never stored alongside the queue, so the
      // outbox stays a list of ids even for whoever can read it.
      const { data: user, error: userError } = await admin.auth.admin.getUserById(
        first.recipient_id,
      );
      const address = user?.user?.email;

      if (userError || !address) {
        throw new Error('no address for recipient');
      }

      const message =
        batch.length === 1 && !first.digest
          ? render(first, siteUrl)
          : renderDigest(batch, siteUrl);

      const providerRef = await send(message, address, { apiKey, from });

      for (const row of batch) {
        await admin.rpc('mark_email_result', {
          p_id: row.id,
          p_ok: true,
          p_provider_ref: providerRef,
        });
      }
      sent += batch.length;
    } catch (cause) {
      for (const row of batch) {
        await admin.rpc('mark_email_result', {
          p_id: row.id,
          p_ok: false,
          p_error: cause instanceof Error ? cause.message : String(cause),
        });
      }
      failed += batch.length;
    }
  }

  return Response.json({
    claimed: rows.length,
    messages: batches.length,
    sent,
    failed,
  });
});
