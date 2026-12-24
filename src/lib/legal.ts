export interface LegalSection {
  title: string;
  body: string[];
}

export const LEGAL_UPDATED = "9 December 2026";

export const TERMS_SECTIONS: LegalSection[] = [
  {
    title: "1. Service & Account",
    body: [
      "Atriowings provides cloud-based restaurant ordering, QR table menus, kitchen display (KDS), counter POS, and billing software.",
      "You must provide accurate restaurant details (name, owner email, GSTIN/FSSAI if applicable) and keep your login password and staff PIN secure. You are responsible for all activity under your restaurant account.",
    ],
  },
  {
    title: "2. Free Trial, Plans & Autopay Billing",
    body: [
      "New restaurants receive a free trial for the stated trial period. At the end of the trial, continued access to the counter, kitchen, and QR menu requires an active paid subscription.",
      "Subscription payments are processed via Razorpay. When you authorize monthly or yearly Autopay, Razorpay will automatically charge your selected payment method on each renewal date until cancelled.",
      "Plan limits (such as maximum active tables and plan-specific features) apply according to the plan you select. Plan prices are displayed before checkout and may be updated with prior notice for future billing cycles.",
    ],
  },
  {
    title: "3. Restaurant Responsibilities",
    body: [
      "You are solely responsible for your menu items, dish prices, tax rates (CGST/SGST/service charge), GSTIN/FSSAI accuracy, and compliance with local food-safety and tax laws.",
      "Customer food payments made via your shop UPI ID, POS card terminal, or cash are collected directly by your restaurant; Atriowings only records the transaction summary for your reports.",
    ],
  },
  {
    title: "4. Acceptable Use & Suspension",
    body: [
      "You may not use the platform for unlawful goods, spam, automated scraping, or attempts to access another restaurant's database.",
      "We may suspend or restrict accounts with overdue subscription payments, fraudulent activity, or violations of these terms.",
    ],
  },
  {
    title: "5. Data, Availability & Liability",
    body: [
      "We take reasonable measures to keep the platform available and backed up, but cannot guarantee uninterrupted operation in the event of internet, power, or third-party provider outages.",
      "To the maximum extent permitted by law, Atriowings is not liable for indirect or consequential business losses arising from service downtime.",
    ],
  },
];

export const PRIVACY_SECTIONS: LegalSection[] = [
  {
    title: "1. Information We Collect",
    body: [
      "Account & Shop Info: restaurant name, owner name, email address, phone number, shop address, logo, GSTIN, FSSAI licence number, and web slug.",
      "Operational Data: menu items, dish photos, table layout, dine-in and takeaway orders, bills, payment method totals (UPI/Card/Cash), and optional guest ratings.",
      "Subscription Billing Info: plan, billing cycle, invoice records, and Razorpay subscription IDs.",
    ],
  },
  {
    title: "2. Dedicated Tenant Data Isolation",
    body: [
      "Each registered restaurant is provisioned with its own isolated database for menus, tables, orders, and receipts. Your operational data is never mixed with or exposed to other restaurants.",
    ],
  },
  {
    title: "3. Payments & Security",
    body: [
      "Subscription payments and Autopay mandates are handled securely by Razorpay. Atriowings never stores your full card number, CVV, bank login, or UPI PIN.",
      "Passwords are stored using salted cryptographic hashes, and database credentials are encrypted at rest.",
    ],
  },
  {
    title: "4. Cookies & Essential Storage",
    body: [
      "We use essential HTTP-only cookies to identify your restaurant workspace, keep staff signed in on the counter/kitchen, and validate table QR passes for dine-in guests. We do not sell your data or use third-party advertising trackers.",
    ],
  },
  {
    title: "5. Your Rights & Contact",
    body: [
      "You can update your shop details, logo, tax rates, and login credentials any time from Counter -> Shop settings.",
      "You may request export or deletion of your restaurant account and database by contacting Atriowings support from your registered owner email.",
    ],
  },
];
