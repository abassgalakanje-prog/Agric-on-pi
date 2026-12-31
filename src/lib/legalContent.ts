export type LegalComplianceTab = 'terms' | 'privacy' | 'escrow' | 'support';

export interface LegalPageMeta {
  id: LegalComplianceTab;
  label: string;
  shortLabel: string;
  route: '/terms' | '/privacy' | '/escrow-policy' | '/support';
  title: string;
  subtitle: string;
  effectiveDate: string;
}

export const LEGAL_PAGE_TABS: LegalPageMeta[] = [
  {
    id: 'terms',
    label: 'Terms of Service',
    shortLabel: 'Terms',
    route: '/terms',
    title: 'Terms of Service',
    subtitle:
      'Rules governing wholesale agricultural listings, verified partner directories, and Pi Network escrow trade on Agric on Pi.',
    effectiveDate: '2026-12-05',
  },
  {
    id: 'privacy',
    label: 'Privacy Policy',
    shortLabel: 'Privacy',
    route: '/privacy',
    title: 'Privacy Policy',
    subtitle:
      'How Agric on Pi collects, protects, uses, and deletes Pi Network identifiers, business KYC licenses, pickup locators, and alerts.',
    effectiveDate: '2026-12-05',
  },
  {
    id: 'escrow',
    label: 'Escrow Policy',
    shortLabel: 'Escrow Rules',
    route: '/escrow-policy',
    title: 'Escrow & Dispute Policy',
    subtitle:
      'Milestone protection rules, cargo inspection windows, QR delivery confirmation, and App-to-User (A2U) arbitration.',
    effectiveDate: '2026-12-05',
  },
  {
    id: 'support',
    label: 'Support & Appeals',
    shortLabel: 'Support',
    route: '/support',
    title: 'Merchant & Buyer Support',
    subtitle:
      'Submit an inquiry, escalate an escrow dispute, request account/data deletion, or contact the compliance desk.',
    effectiveDate: '2026-12-05',
  },
];

export function resolveLegalTabFromPathname(pathname: string): LegalComplianceTab | null {
  const clean = pathname.trim().toLowerCase().replace(/\/+$/, '') || '/';
  if (clean === '/terms' || clean === '/terms-of-service' || clean === '/legal') {
    return 'terms';
  }
  if (clean === '/privacy' || clean === '/privacy-policy') {
    return 'privacy';
  }
  if (clean === '/escrow-policy' || clean === '/escrow') {
    return 'escrow';
  }
  if (clean === '/support' || clean === '/help' || clean === '/support-desk') {
    return 'support';
  }
  return null;
}

export function getRouteForLegalTab(tab: LegalComplianceTab): string {
  return LEGAL_PAGE_TABS.find((item) => item.id === tab)?.route || '/terms';
}

export function getLegalSectionsForTab(
  tab: LegalComplianceTab,
  supportEmail: string
): { heading: string; paragraphs: string[] }[] {
  if (tab === 'terms') {
    return [
      {
        heading: '1. Marketplace Scope, Eligibility & Operator Notice',
        paragraphs: [
          'Agric on Pi ("Agric on Pi") connects verified agricultural producers, cooperative aggregators, wholesale traders, cold-chain logistics providers, and direct buyers to settle agricultural commerce in Pi (π).',
          'You must be at least 18 years old and legally authorized to contract for yourself or your agricultural business. Partners are responsible for complying with local food safety, phytosanitary, and commercial export laws.',
        ],
      },
      {
        heading: '2. Pi Network Ecosystem & Mandatory Escrow Conduct',
        paragraphs: [
          'Agric on Pi integrates official Pi Network SDK v2.0 authentication and server-verified payment settlement for physical goods and freight. Agric on Pi is not a bank, securities broker, or fiat money transmitter.',
          'All commercial wholesale orders must execute through server-verified Pi Escrow. Soliciting off-platform payments or pressuring counterparties to bypass inspection windows violates these Terms and may result in listing pause and partner KYC revocation.',
        ],
      },
      {
        heading: '3. Merchant Accuracy, Prohibited Items & Moderation',
        paragraphs: [
          'Sellers must truthfully state crop grades, moisture lab status, minimum order quantities, available tonnage, and commercial pickup locators. Forged certificates, counterfeit farm inputs, non-agricultural contraband, and abusive trade messaging are strictly prohibited.',
          'Users can flag suspicious listings or partners directly for compliance review. Verified administrators may pause flagged listings or revoke partner verification badges.',
        ],
      },
      {
        heading: '4. Disclaimers, Liability & Notices',
        paragraphs: [
          'Physical commodity transit involves weather and third-party haulage risks. To the maximum extent permitted by law, Agric on Pi provides the exchange software "as is" and limits platform liability for transit delays or force-majeure crop loss to disputed platform administration fees, if any.',
          `Formal terms inquiries or merchant suspension appeals may be emailed to ${supportEmail} or submitted via the Support tab.`,
        ],
      },
    ];
  }

  if (tab === 'privacy') {
    return [
      {
        heading: '1. Information We Collect',
        paragraphs: [
          'Account & Identity Data: When signing in with Pi Network SDK or Google authentication, Agric on Pi stores your verified Pi UID, Pi @username, display name, role, organization name, region, and optional email or phone supplied for trade coordination or requested alerts.',
          'Trade & Verification Data: Harvest listings, RFQs, escrow contracts, order chats, Proof-of-Delivery records, and optional business KYC registration IDs or export license files.',
          'Technical & Alert Data: Optional Web Push subscription endpoints (when explicitly activated by you) and commercial pickup coordinates/digital codes.',
        ],
      },
      {
        heading: '2. Strict KYC Privacy & No Sale of Personal Data',
        paragraphs: [
          'Agric on Pi never sells, rents, or shares your personal data with third-party advertisers or data brokers.',
          'Business registration IDs and uploaded KYC license documents are stripped from all public partner directory responses and protected behind authenticated owner and compliance administrator access checks.',
        ],
      },
      {
        heading: '3. Third-Party Processors & Anonymized Price History',
        paragraphs: [
          'Authentication and blockchain verification rely on Pi Network APIs and optional Firebase Auth/Firestore cloud sync. Settled unit trade prices populate an anonymized 30-day commodity sparkline without exposing buyer or farmer private identities. Weather and FX conversion feeds request only regional hub coordinates or ticker rates.',
        ],
      },
      {
        heading: '4. Retention, Notification Controls & Account Deletion',
        paragraphs: [
          'You may unsubscribe from Web Push alerts, clear notification dispatch logs, or pause active listings anytime inside the app.',
          `To request full account or KYC record deletion (fulfilled within 7 business days, subject to active escrow dispute retention), submit an "Account / Data Deletion Request" in Support or email ${supportEmail}.`,
        ],
      },
    ];
  }

  if (tab === 'escrow') {
    return [
      {
        heading: '1. Inventory Reservation & Payment Verification',
        paragraphs: [
          'Staging an order reserves contracted tonnage from the harvest listing immediately. Once the buyer signs payment in the Pi Wallet SDK, Agric on Pi executes server-side approval and blockchain transaction verification before locking the contract in escrow_funded status.',
        ],
      },
      {
        heading: '2. Inspection Windows & QR Delivery Confirmation',
        paragraphs: [
          'Contracts specify an agreed inspection window (1 to 336 hours). Producers or assigned distributors mark shipments in_transit at dispatch. At destination, the buyer or distributor verifies cargo condition, records Proof-of-Delivery photos/signature, and scans the Order QR pass to confirm delivery and trigger settlement.',
        ],
      },
      {
        heading: '3. Cargo Disputes & Neutral Arbitration',
        paragraphs: [
          'If cargo arrives damaged or fails weight/grade inspection within the inspection window, either party may freeze settlement by opening a dispute with photographic or lab evidence and escalating to Agric on Pi Compliance Arbitration.',
          `Verified compliance administrators review waybills, moisture certificates, and POD records before executing an App-to-User release to the producer or full refund to the buyer. Questions: ${supportEmail}.`,
        ],
      },
    ];
  }

  return [
    {
      heading: '1. Direct Operations & Compliance Desk',
      paragraphs: [
        `Email our operations and compliance desk at ${supportEmail} (24–48 business hour response target) with your Order Number (e.g. AG-12345), Batch ID, or Partner Business Name for expedited assistance.`,
      ],
    },
    {
      heading: '2. In-App Safety Reporting & Dispute Escalation',
      paragraphs: [
        'Open any Harvest Lot drawer or Partner Directory card and tap Report to notify moderators of counterfeit certificates, off-platform payment coercion, or misleading lot metrics.',
        'For active contracts in escrow_funded, in_transit, or disputed status, open the contract inside Orders to attach cargo photos and click Escalate to Arbitration.',
      ],
    },
    {
      heading: '3. Account Deletion & Pi Ecosystem Diagnostics',
      paragraphs: [
        'To permanently delete your account profile or uploaded KYC files, select "Account / Data Deletion Request" in the support request form below.',
        'Agric on Pi runs exclusively inside Pi Browser SDK v2.0 on Pi Mainnet. Domain verification is served at /validation-key.txt and service status at /api/health.',
      ],
    },
  ];
}
