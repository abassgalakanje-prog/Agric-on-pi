import React from 'react';
import { Scale, ShoppingBasket, Sprout, Truck } from 'lucide-react';
import {
  PiUserSession,
  REGISTRATION_ROLES,
  RegistrationRole,
  UserProfile,
} from '../types';

interface RoleRegistrationSectionProps {
  activeRole: RegistrationRole | null;
  isAuthenticated: boolean;
  piSession: PiUserSession | null;
  profile: UserProfile | null;
  piBrowserDetected: boolean;
  piSandboxMode?: boolean;
  onSelectRole: (role: RegistrationRole) => void;
}

const ROLE_ICONS: Record<RegistrationRole, React.ReactNode> = {
  farmer: <Sprout className="w-5 h-5 text-[#1B4332]" />,
  trader: <Scale className="w-5 h-5 text-[#1B4332]" />,
  distributor: <Truck className="w-5 h-5 text-[#1B4332]" />,
  consumer: <ShoppingBasket className="w-5 h-5 text-[#1B4332]" />,
};

export const RoleRegistrationSection: React.FC<RoleRegistrationSectionProps> = ({
  activeRole,
  isAuthenticated,
  piSession,
  profile,
  piBrowserDetected,
  piSandboxMode = false,
  onSelectRole,
}) => {
  const networkLabel = 'Pi Mainnet';
  return (
    <section id="register" className="py-14 bg-[#F8F8F6] border-b border-[#E2E5DF]">
      <div className="max-w-[1200px] mx-auto px-6 space-y-8">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div className="space-y-1.5">
            <p className="text-xs font-medium text-[#4A5A52]">
              Role-Based Pi Network Onboarding · Farmers, Traders, Distributors & Consumers
            </p>
            <h2 className="text-2xl md:text-3xl font-bold text-[#18221D]">
              Register or Sign In with Pi
            </h2>
          </div>

          <div className="text-xs text-[#4A5A52]">
            {isAuthenticated ? (
              <span>
                Signed in as{' '}
                <span className="font-semibold text-[#18221D]">
                  {piSession ? `@${piSession.username}` : profile?.displayName || 'Verified Member'}
                </span>
              </span>
            ) : piBrowserDetected ? (
              <span>{networkLabel} SDK active — one-tap Pi authentication ready</span>
            ) : (
              <span>Connect via Pi Browser (Mainnet) or Google + Pi Handle</span>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
          {REGISTRATION_ROLES.map((roleItem) => {
            const isCurrentRole = isAuthenticated && activeRole === roleItem.id;

            return (
              <div
                key={roleItem.id}
                className={`bg-white rounded-2xl p-5 flex flex-col justify-between space-y-5 border transition-all duration-200 hover:-translate-y-0.5 hover:shadow-[0_14px_32px_-16px_rgba(24,34,29,0.14)] ${
                  isCurrentRole
                    ? 'border-[#1B4332] ring-1 ring-[#1B4332]/15'
                    : 'border-[#E2E5DF] hover:border-[#1B4332]/40'
                }`}
              >
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-3">
                    <div className="w-10 h-10 rounded-xl bg-[#F0FDF4] flex items-center justify-center shrink-0">
                      {ROLE_ICONS[roleItem.id]}
                    </div>
                    <span className="text-xs font-mono text-[#4A5A52]">
                      {isCurrentRole ? 'Active Role' : networkLabel}
                    </span>
                  </div>

                  <h3 className="text-base font-semibold text-[#18221D]">
                    {roleItem.label}
                  </h3>
                  <p className="text-xs text-[#4A5A52] leading-relaxed">
                    {roleItem.summary}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => onSelectRole(roleItem.id)}
                  className={`w-full min-h-[40px] py-2 px-3 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                    isCurrentRole
                      ? 'bg-[#ECEEE8] text-[#18221D] hover:bg-[#E2E5DF]'
                      : 'bg-[#1B4332] text-white hover:bg-[#2D6A4F]'
                  }`}
                >
                  {isCurrentRole
                    ? 'Manage Profile'
                    : isAuthenticated
                    ? `Switch to ${roleItem.shortLabel}`
                    : `${roleItem.ctaLabel} (π)`}
                </button>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
};
