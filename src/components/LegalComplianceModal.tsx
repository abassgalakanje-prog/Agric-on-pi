import React, { useEffect, useState } from 'react';
import { ArrowUpRight, FileCheck2, HelpCircle, Lock, Scale, X } from 'lucide-react';
import {
  getLegalSectionsForTab,
  LEGAL_PAGE_TABS,
  LegalComplianceTab,
} from '../lib/legalContent';

export type { LegalComplianceTab };

interface LegalComplianceModalProps {
  openTab: LegalComplianceTab | null;
  onSelectTab: (tab: LegalComplianceTab) => void;
  onOpenFullPage?: (tab: LegalComplianceTab) => void;
  onClose: () => void;
}

const TAB_ICONS: Record<LegalComplianceTab, React.ElementType> = {
  terms: FileCheck2,
  privacy: Lock,
  escrow: Scale,
  support: HelpCircle,
};

export const LegalComplianceModal: React.FC<LegalComplianceModalProps> = ({
  openTab,
  onSelectTab,
  onOpenFullPage,
  onClose,
}) => {
  const [supportEmail, setSupportEmail] = useState('support@agripi.exchange');

  useEffect(() => {
    if (!openTab) return;
    let cancelled = false;
    void fetch('/api/support-config')
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { supportEmail?: string } | null) => {
        if (!cancelled && typeof data?.supportEmail === 'string' && data.supportEmail.includes('@')) {
          setSupportEmail(data.supportEmail);
        }
      })
      .catch(() => {
        // Fallback default support address
      });
    return () => {
      cancelled = true;
    };
  }, [openTab]);

  if (!openTab) return null;

  const activeMeta =
    LEGAL_PAGE_TABS.find((t) => t.id === openTab) || LEGAL_PAGE_TABS[0];
  const sections = getLegalSectionsForTab(openTab, supportEmail);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#18221D]/55"
      role="dialog"
      aria-modal="true"
      aria-labelledby="legal-compliance-title"
    >
      <div className="bg-white border border-[#E2E5DF] rounded-2xl w-full max-w-2xl max-h-[88vh] flex flex-col shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-[#E2E5DF] bg-[#F8F8F6]">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[#1B4332]">
              Pi Network Ecosystem Compliance · Effective {activeMeta.effectiveDate}
            </p>
            <h2 id="legal-compliance-title" className="text-lg font-bold text-[#18221D]">
              Agric on Pi Policies &amp; Support
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close legal and compliance dialog"
            className="p-2 text-[#4A5A52] hover:text-[#18221D] rounded-lg"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="px-6 py-3 border-b border-[#E2E5DF] flex flex-wrap items-center justify-between gap-2 bg-white">
          <div className="flex flex-wrap items-center gap-1 p-1 bg-[#ECEEE8] rounded-lg">
            {LEGAL_PAGE_TABS.map(({ id, shortLabel }) => {
              const Icon = TAB_ICONS[id];
              const active = openTab === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => onSelectTab(id)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-white text-[#18221D] shadow-sm'
                      : 'text-[#4A5A52] hover:text-[#18221D]'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5 text-[#1B4332]" />
                  <span>{shortLabel}</span>
                </button>
              );
            })}
          </div>

          <a
            href={activeMeta.route}
            onClick={(e) => {
              if (onOpenFullPage && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) {
                e.preventDefault();
                onOpenFullPage(openTab);
                onClose();
              }
            }}
            className="inline-flex items-center gap-1 text-xs font-medium text-[#1B4332] hover:underline whitespace-nowrap"
          >
            <span>Open Full Page ({activeMeta.route})</span>
            <ArrowUpRight className="w-3.5 h-3.5" />
          </a>
        </div>

        <div className="p-6 overflow-y-auto space-y-4 text-sm text-[#3F4E46] leading-relaxed">
          {openTab === 'support' && (
            <div className="p-4 rounded-xl bg-[#F0FDF4] border border-[#BBF7D0] space-y-1.5">
              <div className="text-xs font-semibold uppercase tracking-wide text-[#1B4332]">
                Operations &amp; Compliance Desk
              </div>
              <a
                href={`mailto:${supportEmail}`}
                className="font-mono text-sm font-bold text-[#18221D] hover:underline inline-block"
              >
                {supportEmail}
              </a>
              <p className="text-xs text-[#3F4E46]">
                Need to submit a tracked support ticket or account deletion request?{' '}
                {onOpenFullPage ? (
                  <button
                    type="button"
                    onClick={() => {
                      onOpenFullPage('support');
                      onClose();
                    }}
                    className="font-semibold text-[#1B4332] underline"
                  >
                    Open the Support Request Form
                  </button>
                ) : (
                  <a href="/support" className="font-semibold text-[#1B4332] underline">
                    Open /support
                  </a>
                )}
                .
              </p>
            </div>
          )}

          {sections.map((section) => (
            <div key={section.heading} className="space-y-1.5">
              <h3 className="text-base font-semibold text-[#18221D]">{section.heading}</h3>
              {section.paragraphs.map((p, idx) => (
                <p key={idx}>{p}</p>
              ))}
            </div>
          ))}
        </div>

        <div className="px-6 py-3.5 border-t border-[#E2E5DF] bg-[#F8F8F6] flex items-center justify-between gap-3">
          <span className="text-xs text-[#4A5A52]">Agric on Pi Wholesale Exchange · Pi SDK v2.0</span>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-semibold bg-[#1B4332] text-white rounded-lg hover:bg-[#2D6A4F]"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
