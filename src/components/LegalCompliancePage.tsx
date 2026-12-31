import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  FileCheck2,
  HelpCircle,
  Lock,
  Mail,
  Scale,
  Send,
} from 'lucide-react';
import {
  getLegalSectionsForTab,
  LEGAL_PAGE_TABS,
  LegalComplianceTab,
} from '../lib/legalContent';
import {
  SUPPORT_TICKET_CATEGORIES,
  SupportTicketCategory,
} from '../types';

interface LegalCompliancePageProps {
  activeTab: LegalComplianceTab;
  supportEmail?: string;
  defaultRequesterName?: string;
  defaultRequesterEmail?: string;
  defaultReferenceCode?: string;
  getAuthTokens?: () => Promise<{ authToken: string; piToken?: string } | null>;
  onSelectTab: (tab: LegalComplianceTab) => void;
  onBackToMarket: () => void;
}

const TAB_ICONS: Record<LegalComplianceTab, React.ElementType> = {
  terms: FileCheck2,
  privacy: Lock,
  escrow: Scale,
  support: HelpCircle,
};

export const LegalCompliancePage: React.FC<LegalCompliancePageProps> = ({
  activeTab,
  supportEmail: propSupportEmail,
  defaultRequesterName = '',
  defaultRequesterEmail = '',
  defaultReferenceCode = '',
  getAuthTokens,
  onSelectTab,
  onBackToMarket,
}) => {
  const [supportEmail, setSupportEmail] = useState(propSupportEmail || 'support@agripi.exchange');

  // Support ticket form state
  const [requesterName, setRequesterName] = useState(defaultRequesterName);
  const [requesterEmail, setRequesterEmail] = useState(defaultRequesterEmail);
  const [category, setCategory] = useState<SupportTicketCategory>('escrow_dispute');
  const [referenceCode, setReferenceCode] = useState(defaultReferenceCode);
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submittedTicket, setSubmittedTicket] = useState<string | null>(null);

  useEffect(() => {
    if (propSupportEmail) setSupportEmail(propSupportEmail);
  }, [propSupportEmail]);

  useEffect(() => {
    if (defaultRequesterName && !requesterName) setRequesterName(defaultRequesterName);
  }, [defaultRequesterName]);

  useEffect(() => {
    if (defaultRequesterEmail && !requesterEmail) setRequesterEmail(defaultRequesterEmail);
  }, [defaultRequesterEmail]);

  useEffect(() => {
    if (defaultReferenceCode && !referenceCode) setReferenceCode(defaultReferenceCode);
  }, [defaultReferenceCode]);

  useEffect(() => {
    let cancelled = false;
    void fetch('/api/support-config')
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { supportEmail?: string } | null) => {
        if (!cancelled && typeof data?.supportEmail === 'string' && data.supportEmail.includes('@')) {
          setSupportEmail(data.supportEmail);
        }
      })
      .catch(() => {
        // Retain fallback support address
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const activeMeta =
    LEGAL_PAGE_TABS.find((t) => t.id === activeTab) || LEGAL_PAGE_TABS[0];
  const sections = getLegalSectionsForTab(activeTab, supportEmail);

  const handleSubmitSupport = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitError(null);
    setSubmittedTicket(null);

    if (requesterName.trim().length < 2) {
      setSubmitError('Please enter your name or business name.');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(requesterEmail.trim())) {
      setSubmitError('Please enter a valid reply email address.');
      return;
    }
    if (message.trim().length < 10) {
      setSubmitError('Please describe your request in at least 10 characters.');
      return;
    }

    setSubmitting(true);
    try {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (getAuthTokens) {
        const tokens = await getAuthTokens().catch(() => null);
        if (tokens?.authToken) headers.Authorization = `Bearer ${tokens.authToken}`;
        if (tokens?.piToken) headers['X-Pi-Token'] = tokens.piToken;
      }

      const res = await fetch('/api/support-tickets', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          requesterName: requesterName.trim(),
          requesterEmail: requesterEmail.trim(),
          category,
          referenceCode: referenceCode.trim() || undefined,
          message: message.trim(),
        }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        ticketNumber?: string;
        error?: string;
      };
      if (!res.ok || !json.ticketNumber) {
        throw new Error(json.error || 'Unable to submit support request.');
      }

      setSubmittedTicket(json.ticketNumber);
      setMessage('');
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'Unable to submit support request.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section
      aria-labelledby="legal-page-heading"
      className="py-10 bg-[#F8F8F6] min-h-[75vh]"
    >
      <div className="max-w-[920px] mx-auto px-4 sm:px-6 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={onBackToMarket}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-white border border-[#D4D8D0] text-[#18221D] rounded-lg hover:border-[#1B4332] transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to Marketplace</span>
          </button>

          <a
            href={`mailto:${supportEmail}`}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#1B4332] hover:underline"
          >
            <Mail className="w-3.5 h-3.5" />
            <span>{supportEmail}</span>
          </a>
        </div>

        <nav
          aria-label="Legal, privacy, escrow, and support sections"
          className="flex flex-wrap items-center gap-1.5 p-1.5 bg-[#ECEEE8] rounded-xl"
        >
          {LEGAL_PAGE_TABS.map((tab) => {
            const Icon = TAB_ICONS[tab.id];
            const active = tab.id === activeTab;
            return (
              <a
                key={tab.id}
                href={tab.route}
                onClick={(e) => {
                  if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) {
                    e.preventDefault();
                    onSelectTab(tab.id);
                  }
                }}
                aria-current={active ? 'page' : undefined}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-white text-[#18221D] shadow-sm font-semibold'
                    : 'text-[#4A5A52] hover:text-[#18221D]'
                }`}
              >
                <Icon className="w-3.5 h-3.5 text-[#1B4332]" />
                <span>{tab.label}</span>
              </a>
            );
          })}
        </nav>

        <article className="space-y-4">
          <div className="bg-white border border-[#E2E5DF] rounded-2xl p-6 sm:p-8 space-y-2">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-[#1B4332]">
              Pi Network Ecosystem Compliance · Effective {activeMeta.effectiveDate}
            </div>
            <h1 id="legal-page-heading" className="text-2xl sm:text-3xl font-bold text-[#18221D]">
              {activeMeta.title}
            </h1>
            <p className="text-sm text-[#4A5A52] leading-relaxed">{activeMeta.subtitle}</p>
          </div>

          {sections.map((section) => (
            <section
              key={section.heading}
              className="bg-white border border-[#E2E5DF] rounded-2xl p-6 space-y-2.5"
            >
              <h2 className="text-base font-semibold text-[#18221D]">{section.heading}</h2>
              {section.paragraphs.map((p, idx) => (
                <p key={idx} className="text-sm text-[#3F4E46] leading-relaxed">
                  {p}
                </p>
              ))}
            </section>
          ))}

          {activeTab === 'support' && (
            <section className="bg-white border border-[#E2E5DF] rounded-2xl p-6 space-y-4">
              <div className="space-y-1">
                <h2 className="text-base font-semibold text-[#18221D]">
                  Submit a Support, KYC, or Data Deletion Request
                </h2>
                <p className="text-xs text-[#4A5A52]">
                  Requests receive a tracked reference number and are reviewed within 24–48 business hours.
                </p>
              </div>

              <form onSubmit={handleSubmitSupport} className="space-y-3.5">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <label
                      htmlFor="legal-support-name"
                      className="block text-xs font-medium text-[#3F4E46] mb-1"
                    >
                      Your Name or Business
                    </label>
                    <input
                      id="legal-support-name"
                      type="text"
                      required
                      maxLength={80}
                      value={requesterName}
                      onChange={(e) => setRequesterName(e.target.value)}
                      placeholder="e.g. Kwame Mensah / GreenLine Cold-Chain"
                      className="w-full px-3 py-2 text-sm bg-[#F8F8F6] border border-[#D4D8D0] rounded-lg focus:outline-none focus:border-[#1B4332]"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="legal-support-email"
                      className="block text-xs font-medium text-[#3F4E46] mb-1"
                    >
                      Reply Email Address
                    </label>
                    <input
                      id="legal-support-email"
                      type="email"
                      required
                      maxLength={120}
                      value={requesterEmail}
                      onChange={(e) => setRequesterEmail(e.target.value)}
                      placeholder="you@company.com"
                      className="w-full px-3 py-2 text-sm bg-[#F8F8F6] border border-[#D4D8D0] rounded-lg focus:outline-none focus:border-[#1B4332]"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <label
                      htmlFor="legal-support-category"
                      className="block text-xs font-medium text-[#3F4E46] mb-1"
                    >
                      Request Category
                    </label>
                    <select
                      id="legal-support-category"
                      value={category}
                      onChange={(e) => setCategory(e.target.value as SupportTicketCategory)}
                      className="w-full px-3 py-2 text-sm bg-[#F8F8F6] border border-[#D4D8D0] rounded-lg focus:outline-none focus:border-[#1B4332]"
                    >
                      {SUPPORT_TICKET_CATEGORIES.map((item) => (
                        <option key={item.id} value={item.id}>
                          {item.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label
                      htmlFor="legal-support-ref"
                      className="block text-xs font-medium text-[#3F4E46] mb-1"
                    >
                      Order #, Batch ID, or Pi @username (Optional)
                    </label>
                    <input
                      id="legal-support-ref"
                      type="text"
                      maxLength={80}
                      value={referenceCode}
                      onChange={(e) => setReferenceCode(e.target.value)}
                      placeholder="e.g. AG-12345 or @pioneer"
                      className="w-full px-3 py-2 text-sm bg-[#F8F8F6] border border-[#D4D8D0] rounded-lg focus:outline-none focus:border-[#1B4332]"
                    />
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="legal-support-msg"
                    className="block text-xs font-medium text-[#3F4E46] mb-1"
                  >
                    Details
                  </label>
                  <textarea
                    id="legal-support-msg"
                    required
                    minLength={10}
                    maxLength={1500}
                    rows={4}
                    value={message}
                    onChange={(e) => setMessage(e.target.value)}
                    placeholder="Describe your escrow issue, KYC verification question, or account deletion request..."
                    className="w-full px-3 py-2 text-sm bg-[#F8F8F6] border border-[#D4D8D0] rounded-lg focus:outline-none focus:border-[#1B4332]"
                  />
                </div>

                {submitError && (
                  <p className="text-xs text-[#B91C1C] bg-[#FEF2F2] border border-[#FECACA] rounded-lg px-3 py-2">
                    {submitError}
                  </p>
                )}

                {submittedTicket && (
                  <p className="flex items-center gap-2 text-xs text-[#166534] bg-[#F0FDF4] border border-[#BBF7D0] rounded-lg px-3 py-2.5">
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                    <span>
                      Support request submitted (<strong className="font-mono">{submittedTicket}</strong>). Our compliance desk will reply to your email within 24–48 business hours.
                    </span>
                  </p>
                )}

                <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                  <span className="text-[11px] text-[#6B7280]">
                    Or email{' '}
                    <a href={`mailto:${supportEmail}`} className="font-mono text-[#1B4332] hover:underline">
                      {supportEmail}
                    </a>{' '}
                    directly.
                  </span>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold bg-[#1B4332] text-white rounded-lg hover:bg-[#2D6A4F] transition-colors disabled:opacity-50"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>{submitting ? 'Submitting...' : 'Submit Support Request'}</span>
                  </button>
                </div>
              </form>
            </section>
          )}
        </article>
      </div>
    </section>
  );
};
