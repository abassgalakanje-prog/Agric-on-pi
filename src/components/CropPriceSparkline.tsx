import React from 'react';
import {
  Area,
  AreaChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  YAxis,
} from 'recharts';
import { CropPriceTrendPoint, ResolvedCropSparkline } from '../lib/marketNews';

interface SparklineTooltipProps {
  active?: boolean;
  payload?: Array<{
    payload?: CropPriceTrendPoint;
  }>;
}

const SparklineTooltip: React.FC<SparklineTooltipProps> = ({ active, payload }) => {
  if (!active || !payload || payload.length === 0) return null;
  const pt = payload[0]?.payload;
  if (!pt) return null;

  return (
    <div className="bg-white border border-[#E2E5DF] rounded px-2 py-1 shadow-sm text-[11px] font-mono tabular-nums text-[#18221D] whitespace-nowrap">
      <span>{pt.shortDate}: </span>
      <span className="font-semibold text-[#1B4332]">{pt.avgPricePi.toFixed(2)} π/kg</span>
      {pt.tradeCount > 0 ? (
        <span className="text-[#4A5A52]">
          {' '}
          ({pt.tradeCount} settled · {pt.settledVolumeKg.toLocaleString()} kg)
        </span>
      ) : pt.isCarryForward ? (
        <span className="text-[#6B7280]"> (carried)</span>
      ) : (
        <span className="text-[#6B7280]"> (spot)</span>
      )}
    </div>
  );
};

interface CropPriceSparklineProps {
  resolved: ResolvedCropSparkline;
  targetPricePi?: number;
  variant?: 'compact' | 'builder';
  onApplyTargetPrice?: (price: number, suggestedCondition?: 'below' | 'above') => void;
  onFocusTrendChart?: (cropKey: string) => void;
}

export const CropPriceSparkline: React.FC<CropPriceSparklineProps> = ({
  resolved,
  targetPricePi,
  variant = 'compact',
  onApplyTargetPrice,
  onFocusTrendChart,
}) => {
  const { summary, scopeLabel } = resolved;
  const {
    points,
    thirtyDayMinPi,
    thirtyDayMaxPi,
    thirtyDayAvgPi,
    currentAvgPi,
    change30dPct,
    historySource,
    totalSettledTrades,
  } = summary;

  const prices = points.map((p) => p.avgPricePi);
  const rawMin = Math.min(...prices);
  const rawMax = Math.max(...prices);
  const span = Math.max(rawMax - rawMin, currentAvgPi * 0.04, 0.02);
  const yDomain: [number, number] = [
    Math.max(0.01, Number((rawMin - span * 0.15).toFixed(3))),
    Number((rawMax + span * 0.15).toFixed(3)),
  ];

  const hasValidTarget =
    typeof targetPricePi === 'number' &&
    Number.isFinite(targetPricePi) &&
    targetPricePi > 0;
  const isUp = change30dPct >= 0;
  const strokeColor = isUp ? '#1B4332' : '#B45309';
  const fillId = `spark-${variant}-${summary.cropKey.replace(/[^a-z0-9]/gi, '')}`;
  const hasRealHistory = historySource === 'settled_trades';

  if (variant === 'compact') {
    return (
      <div className="flex items-center gap-3 shrink-0">
        <div className="text-right leading-tight">
          <div className="text-[11px] font-mono font-medium text-[#18221D] tabular-nums">
            Spot {currentAvgPi.toFixed(2)} π
          </div>
          <div
            className={`text-[11px] font-mono tabular-nums ${
              hasRealHistory
                ? isUp
                  ? 'text-[#1B4332]'
                  : 'text-[#B45309]'
                : 'text-[#6B7280]'
            }`}
          >
            {hasRealHistory
              ? `${totalSettledTrades} settled · ${
                  change30dPct > 0 ? `+${change30dPct}%` : `${change30dPct}%`
                }`
              : 'Spot baseline'}
          </div>
        </div>

        <button
          type="button"
          onClick={() => onFocusTrendChart?.(summary.cropKey)}
          title={`View full 30-day trend for ${summary.cropName}`}
          aria-label={`30-day price sparkline for ${summary.cropName}: spot ${currentAvgPi.toFixed(
            2
          )} Pi per kg`}
          className="w-28 h-10 bg-white border border-[#E2E5DF] rounded-md px-1 py-0.5 hover:border-[#1B4332] transition-colors shrink-0"
        >
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={points} margin={{ top: 2, right: 2, left: 2, bottom: 2 }}>
              <defs>
                <linearGradient id={fillId} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={strokeColor} stopOpacity={0.18} />
                  <stop offset="100%" stopColor={strokeColor} stopOpacity={0.01} />
                </linearGradient>
              </defs>
              <YAxis domain={yDomain} hide />
              <Tooltip content={<SparklineTooltip />} />
              {hasValidTarget && (
                <ReferenceLine
                  y={targetPricePi}
                  stroke="#B45309"
                  strokeDasharray="2 2"
                  strokeWidth={1}
                  ifOverflow="hidden"
                />
              )}
              <Area
                type="monotone"
                dataKey="avgPricePi"
                stroke={strokeColor}
                strokeWidth={1.75}
                fill={`url(#${fillId})`}
                isAnimationActive={false}
              />
            </AreaChart>
          </ResponsiveContainer>
        </button>
      </div>
    );
  }

  return (
    <div className="pt-3 mt-1 border-t border-[#E2E5DF] space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="min-w-0">
          <span className="font-medium text-[#18221D] truncate">{summary.cropName}</span>
          <span className="text-[#4A5A52]">
            {hasRealHistory
              ? ` · ${totalSettledTrades} Settled Trade${totalSettledTrades === 1 ? '' : 's'} (${scopeLabel})`
              : ` · Active Spot Baseline (${scopeLabel})`}
          </span>
        </div>
        <div className="flex items-center gap-2 font-mono tabular-nums shrink-0">
          <span className="font-semibold text-[#18221D]">
            Spot {currentAvgPi.toFixed(2)} π/kg
          </span>
          {hasRealHistory && (
            <span className={isUp ? 'text-[#1B4332] font-medium' : 'text-[#B45309] font-medium'}>
              {change30dPct > 0 ? `+${change30dPct}%` : `${change30dPct}%`}
            </span>
          )}
        </div>
      </div>

      <div className="h-16 w-full bg-[#F8F8F6] border border-[#E2E5DF] rounded-lg px-2 py-1">
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={points} margin={{ top: 4, right: 4, left: 4, bottom: 4 }}>
            <defs>
              <linearGradient id={fillId} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={strokeColor} stopOpacity={0.2} />
                <stop offset="100%" stopColor={strokeColor} stopOpacity={0.02} />
              </linearGradient>
            </defs>
            <YAxis domain={yDomain} hide />
            <Tooltip content={<SparklineTooltip />} />
            {hasValidTarget && (
              <ReferenceLine
                y={targetPricePi}
                stroke="#B45309"
                strokeDasharray="3 3"
                strokeWidth={1.25}
                ifOverflow="hidden"
              />
            )}
            <Area
              type="monotone"
              dataKey="avgPricePi"
              stroke={strokeColor}
              strokeWidth={2}
              fill={`url(#${fillId})`}
              isAnimationActive={false}
            />
          </AreaChart>
        </ResponsiveContainer>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#4A5A52]">
        <div className="font-mono tabular-nums">
          Low {thirtyDayMinPi.toFixed(2)} π · Avg {thirtyDayAvgPi.toFixed(2)} π · High{' '}
          {thirtyDayMaxPi.toFixed(2)} π
        </div>

        {onApplyTargetPrice && (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onApplyTargetPrice(thirtyDayMaxPi, 'above')}
              className="font-medium text-[#1B4332] hover:underline whitespace-nowrap"
            >
              Use 30d High ({thirtyDayMaxPi.toFixed(2)} π)
            </button>
            <span aria-hidden="true">·</span>
            <button
              type="button"
              onClick={() => onApplyTargetPrice(thirtyDayMinPi, 'below')}
              className="font-medium text-[#B45309] hover:underline whitespace-nowrap"
            >
              Use 30d Low ({thirtyDayMinPi.toFixed(2)} π)
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
