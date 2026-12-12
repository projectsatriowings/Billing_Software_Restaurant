import type { Metadata } from "next";
import { LegalDocument } from "@/components/LegalDocument";
import { LEGAL_UPDATED, PRIVACY_SECTIONS } from "@/lib/legal";

export const metadata: Metadata = {
  title: "Privacy Policy · Atriowings",
};

export default function PrivacyPage() {
  return (
    <LegalDocument
      title="Privacy Policy"
      subtitle="Atriowings Restaurant Platform"
      updated={LEGAL_UPDATED}
      sections={PRIVACY_SECTIONS}
      otherHref="/terms"
      otherLabel="Terms & Conditions"
    />
  );
}
