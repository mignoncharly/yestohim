/**
 * Running the closed beta.
 *
 * Invitations and staff grants are deliberately not self-service and have no
 * screen: a table that decides who gets in, and a table that decides who can
 * remove other people's writing, should not be one XSS away from being
 * writable. Both are administered here, with the service role, by somebody
 * with the key.
 *
 *   node scripts/beta.mjs invite a@example.com b@example.com
 *   node scripts/beta.mjs invite --file people.txt --cohort beta-1
 *   node scripts/beta.mjs list
 *   node scripts/beta.mjs revoke a@example.com
 *   node scripts/beta.mjs staff a@example.com moderator
 *   node scripts/beta.mjs unstaff a@example.com
 *   node scripts/beta.mjs open        end the closed beta
 *   node scripts/beta.mjs close       start it again
 *   node scripts/beta.mjs metrics
 */

import { createClient } from '@supabase/supabase-js';
import { readFileSync } from 'node:fs';

const env = Object.fromEntries(
  readFileSync('.env.local', 'utf8')
    .split('\n')
    .filter((line) => line.includes('=') && !line.trimStart().startsWith('#'))
    .map((line) => {
      const index = line.indexOf('=');
      return [line.slice(0, index).trim(), line.slice(index + 1).trim()];
    }),
);

const admin = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
  auth: { persistSession: false },
});

const [command, ...args] = process.argv.slice(2);

const commands = { invite, list, revoke, staff, unstaff, open, close, metrics };

if (!command || !(command in commands)) {
  console.log(readFileSync(new URL(import.meta.url)).toString().split('*/')[0].slice(3));
  process.exit(command ? 1 : 0);
}

await commands[command](args);

async function invite(args) {
  const cohortIndex = args.indexOf('--cohort');
  const cohort = cohortIndex === -1 ? 'beta-1' : args[cohortIndex + 1];

  const fileIndex = args.indexOf('--file');
  const emails =
    fileIndex === -1
      ? args.filter((arg) => arg.includes('@'))
      : readFileSync(args[fileIndex + 1], 'utf8')
          .split('\n')
          .map((line) => line.trim())
          .filter((line) => line.includes('@') && !line.startsWith('#'));

  if (emails.length === 0) {
    console.error('No addresses given.');
    process.exit(1);
  }

  // Lowercased here rather than in the database, so a mixed-case address fails
  // loudly at the constraint instead of silently never matching anybody.
  const rows = emails.map((email) => ({ email: email.toLowerCase(), cohort }));

  const { error, count } = await admin
    .from('beta_invitations')
    .upsert(rows, { onConflict: 'email', ignoreDuplicates: true, count: 'exact' });

  if (error) {
    console.error(error.message);
    process.exit(1);
  }
  console.log(`${count ?? rows.length} invited to ${cohort}.`);
}

async function list() {
  const { data, error } = await admin
    .from('beta_invitations')
    .select('email, cohort, claimed_at')
    .order('created_at');
  if (error) {
    console.error(error.message);
    process.exit(1);
  }

  const claimed = data.filter((row) => row.claimed_at).length;
  for (const row of data) {
    console.log(`  ${row.claimed_at ? '✓' : ' '} ${row.email.padEnd(40)} ${row.cohort}`);
  }
  console.log(`\n${claimed}/${data.length} arrived.`);
}

async function revoke([email]) {
  const { error } = await admin
    .from('beta_invitations')
    .delete()
    .eq('email', email.toLowerCase());
  if (error) {
    console.error(error.message);
    process.exit(1);
  }
  // The account, if there is one, is untouched: uninviting somebody is not a
  // reason to delete what they wrote.
  console.log(`${email} is no longer invited. Their account and content remain.`);
}

async function staff([email, role = 'moderator']) {
  const id = await profileIdFor(email);
  const { error } = await admin
    .from('platform_staff')
    .upsert({ profile_id: id, role, revoked_at: null }, { onConflict: 'profile_id' });
  if (error) {
    console.error(error.message);
    process.exit(1);
  }
  console.log(`${email} is now a platform ${role}.`);
}

async function unstaff([email]) {
  const id = await profileIdFor(email);
  // Revoked, not deleted: a decision they made should still be attributable to
  // the role they held when they made it.
  const { error } = await admin
    .from('platform_staff')
    .update({ revoked_at: new Date().toISOString() })
    .eq('profile_id', id);
  if (error) {
    console.error(error.message);
    process.exit(1);
  }
  console.log(`${email} is no longer staff. The grant is kept, marked revoked.`);
}

async function open() {
  await admin.from('platform_settings').update({ closed_beta: false }).eq('id', true);
  console.log('The closed beta is over. Everybody with an account is admitted.');
}

async function close() {
  await admin.from('platform_settings').update({ closed_beta: true }).eq('id', true);
  console.log('The beta is closed again. Only invited addresses and staff are admitted.');
}

async function metrics() {
  const from = new Date(Date.now() - 30 * 86_400_000).toISOString();
  const to = new Date().toISOString();

  // The RPC is administrator-only by design, so this reads the same counts the
  // page reads rather than pretending the service role is a person.
  const { data, error } = await admin.rpc('product_metrics', { p_from: from, p_to: to });
  if (error) {
    console.error(error.message);
    process.exit(1);
  }
  for (const row of data ?? []) {
    console.log(`  ${String(row.value).padStart(6)}  ${row.metric}`);
  }

  const { data: loop } = await admin.rpc('loop_health', { p_from: from, p_to: to });
  console.log('');
  for (const stage of loop ?? []) {
    const rate =
      stage.denominator >= 10
        ? `${Math.round((stage.numerator / stage.denominator) * 100)}%`
        : 'too few';
    console.log(
      `  ${String(stage.numerator).padStart(4)}/${String(stage.denominator).padEnd(4)} ` +
        `${rate.padEnd(8)} ${stage.stage}`,
    );
  }
}

async function profileIdFor(email) {
  const { data } = await admin.auth.admin.listUsers({ perPage: 1000 });
  const user = data?.users.find((u) => u.email?.toLowerCase() === email.toLowerCase());
  if (!user) {
    console.error(`No account for ${email}. They have to sign up first.`);
    process.exit(1);
  }
  return user.id;
}
