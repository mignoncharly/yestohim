/**
 * Who is running this deployment.
 *
 * German law (§5 DDG, formerly §5 TMG) requires a reachable, named operator on
 * a page a visitor can find in two clicks, and the GDPR requires a named
 * controller in the privacy notice. Neither can be answered by a repository:
 * they are facts about whoever deployed it, and inventing plausible ones would
 * be worse than an empty page — an Impressum naming nobody real is a legal
 * problem wearing the clothes of a solved one.
 *
 * So they come from the environment, and the Impressum says plainly when they
 * are missing rather than rendering a convincing blank.
 *
 * `NEXT_PUBLIC_` on purpose: an Impressum is public by definition, and the
 * page that renders it is statically shaped. There is nothing here that is not
 * already legally required to be on a public page.
 */

export interface OperatorDetails {
  /** Legal name of the person or company. §5 DDG. */
  name: string | null;
  /** Postal address. A PO box is not sufficient under §5. */
  address: string | null;
  /** An address a person actually reads. §5 requires electronic contact. */
  email: string | null;
  /** For a company: who represents it. Null for a sole operator. */
  representative: string | null;
  /** Commercial register entry, where there is one. */
  register: string | null;
  /** VAT identification number, where there is one. */
  vatId: string | null;
  /** A data protection officer, where one has been appointed. */
  dpoEmail: string | null;
  /** The supervisory authority a complaint would go to. */
  supervisoryAuthority: string | null;
}

function value(raw: string | undefined): string | null {
  const trimmed = raw?.trim();
  return trimmed ? trimmed : null;
}

/**
 * Read statically so the Next compiler can inline them. Do not rewrite this as
 * a loop over `process.env` — it will silently produce `undefined` in the
 * browser, which for this particular page means an Impressum that is legally
 * absent rather than obviously absent.
 */
export const operator: OperatorDetails = {
  name: value(process.env.NEXT_PUBLIC_OPERATOR_NAME),
  address: value(process.env.NEXT_PUBLIC_OPERATOR_ADDRESS),
  email: value(process.env.NEXT_PUBLIC_OPERATOR_EMAIL),
  representative: value(process.env.NEXT_PUBLIC_OPERATOR_REPRESENTATIVE),
  register: value(process.env.NEXT_PUBLIC_OPERATOR_REGISTER),
  vatId: value(process.env.NEXT_PUBLIC_OPERATOR_VAT_ID),
  dpoEmail: value(process.env.NEXT_PUBLIC_DPO_EMAIL),
  supervisoryAuthority: value(process.env.NEXT_PUBLIC_SUPERVISORY_AUTHORITY),
};

/** The minimum §5 needs: a name, somewhere to write, and somewhere to send mail. */
export function operatorIsConfigured(): boolean {
  return Boolean(operator.name && operator.address && operator.email);
}

/** The contact address to show in the legal documents, or null. */
export function contactEmail(): string | null {
  return operator.email;
}
