import type { Metadata } from "next";
import { LegalDocument } from "@/components/LegalDocument";
import { LEGAL_UPDATED, TERMS_SECTIONS } from "@/lib/legal";

export const metadata: Metadata = {
  title: "Terms & Conditions · Atriowings",
};

export default function TermsPage() {
  return (
    <LegalDocument
      title="Terms & Conditions"
      subtitle="Atriowings Restaurant Platform"
      updated={LEGAL_UPDATED}
      sections={TERMS_SECTIONS}
      otherHref="/privacy"
      otherLabel="Privacy Policy"
    />
  );
}
