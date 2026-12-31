import React, { useState } from 'react';
import {
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  CloudOff,
  Loader2,
  RefreshCw,
  Trash2,
  WifiOff,
} from 'lucide-react';
import { useI18n } from '../lib/i18n';
import { OfflineDeliveryTask } from '../lib/offlineSyncQueue';

interface OfflineSyncBarProps {
  isOnline: boolean;
  tasks: OfflineDeliveryTask[];
  syncing: boolean;
  isSignedIn: boolean;
  onSyncNow: () => void;
  onRetryTask: (taskId: string) => void;
  onRemoveTask: (taskId: string) => void;
  onClearFailed: () => void;
  onRequireSignIn: () => void;
}

export const OfflineSyncBar: React.FC<OfflineSyncBarProps> = ({
  isOnline,
  tasks,
  syncing,
  isSignedIn,
  onSyncNow,
  onRetryTask,
  onRemoveTask,
  onClearFailed,
  onRequireSignIn,
}) => {
  const { t } = useI18n();
  const [expanded, setExpanded] = useState(false);

  if (isOnline && tasks.length === 0) {
    return null;
  }

  const failedCount = tasks.filter((item) => item.status === 'failed').length;

  return (
    <div
      className={`border-b text-xs ${
        !isOnline
          ? 'bg-[#FFFBEB] border-[#FDE68A] text-[#92400E]'
          : failedCount > 0
          ? 'bg-[#FEF2F2] border-[#FECACA] text-[#991B1B]'
          : 'bg-[#F0FDF4] border-[#BBF7D0] text-[#166534]'
      }`}
    >
      <div className="max-w-[1200px] mx-auto px-3 sm:px-6 py-2 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          {!isOnline ? (
            <WifiOff className="w-4 h-4 shrink-0 text-[#B45309]" />
          ) : syncing ? (
            <Loader2 className="w-4 h-4 shrink-0 animate-spin text-[#1B4332]" />
          ) : (
            <CloudOff className="w-4 h-4 shrink-0 text-[#1B4332]" />
          )}
          <span className="font-medium truncate">
            {!isOnline
              ? t('offline.bannerOffline')
              : syncing
              ? t('offline.bannerSyncing', { count: tasks.length })
              : t('offline.bannerPending', { count: tasks.length })}
          </span>
          {tasks.length > 0 && (
            <span className="font-mono font-semibold tabular-nums shrink-0">
              ({tasks.length})
            </span>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {isOnline && tasks.length > 0 && (
            isSignedIn ? (
              <button
                type="button"
                disabled={syncing}
                onClick={onSyncNow}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold bg-[#1B4332] text-white rounded-md hover:bg-[#2D6A4F] disabled:opacity-50"
              >
                <RefreshCw className={`w-3 h-3 ${syncing ? 'animate-spin' : ''}`} />
                <span>{t('offline.syncNow')}</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={onRequireSignIn}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold bg-[#1B4332] text-white rounded-md hover:bg-[#2D6A4F]"
              >
                <span>{t('offline.signInToSync')}</span>
              </button>
            )
          )}

          {tasks.length > 0 && (
            <button
              type="button"
              onClick={() => setExpanded((prev) => !prev)}
              aria-expanded={expanded}
              className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium bg-white/80 border border-current/20 rounded-md hover:bg-white"
            >
              <span>{t('offline.queueTitle')}</span>
              {expanded ? (
                <ChevronUp className="w-3.5 h-3.5" />
              ) : (
                <ChevronDown className="w-3.5 h-3.5" />
              )}
            </button>
          )}
        </div>
      </div>

      {expanded && tasks.length > 0 && (
        <div className="bg-white border-t border-[#E2E5DF] text-[#18221D]">
          <div className="max-w-[1200px] mx-auto px-3 sm:px-6 py-3 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-[11px] text-[#4A5A52]">{t('offline.queueSubtitle')}</p>
              {failedCount > 0 && (
                <button
                  type="button"
                  onClick={onClearFailed}
                  className="text-[11px] font-medium text-[#B91C1C] hover:underline"
                >
                  {t('offline.clearFailed')}
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
              {tasks.map((task) => {
                const mediaCount =
                  task.podPhotos.length + (task.podSignatureUrl ? 1 : 0);
                return (
                  <div
                    key={task.id}
                    className="p-3 rounded-lg border border-[#E2E5DF] bg-[#F8F8F6] flex items-start justify-between gap-3"
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-mono font-semibold text-xs text-[#18221D]">
                          {task.orderNumber || task.orderId}
                        </span>
                        <span className="text-[11px] text-[#4A5A52] truncate">
                          {task.cropName}
                        </span>
                      </div>
                      <div className="text-[11px] text-[#4A5A52] flex flex-wrap items-center gap-x-2 gap-y-0.5">
                        <span>
                          {task.kind === 'qr_delivery' ? 'QR Waybill' : 'Manual POD'}
                        </span>
                        {mediaCount > 0 && (
                          <span className="font-mono tabular-nums">
                            · {mediaCount} POD file(s)
                          </span>
                        )}
                        <span
                          className={`font-medium ${
                            task.status === 'failed'
                              ? 'text-[#B91C1C]'
                              : task.status === 'syncing'
                              ? 'text-[#1B4332]'
                              : 'text-[#B45309]'
                          }`}
                        >
                          ·{' '}
                          {task.status === 'failed'
                            ? t('offline.statusFailed')
                            : task.status === 'syncing'
                            ? t('offline.statusSyncing')
                            : t('offline.statusQueued')}
                        </span>
                      </div>
                      {task.lastError && (
                        <p className="text-[11px] text-[#B91C1C] flex items-start gap-1">
                          <AlertTriangle className="w-3 h-3 shrink-0 mt-0.5" />
                          <span>{task.lastError}</span>
                        </p>
                      )}
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      {isOnline && isSignedIn && task.status !== 'syncing' && (
                        <button
                          type="button"
                          onClick={() => onRetryTask(task.id)}
                          className="p-1.5 text-[#1B4332] bg-white border border-[#D4D8D0] rounded hover:border-[#1B4332]"
                          title={t('offline.retry')}
                          aria-label={t('offline.retry')}
                        >
                          <RefreshCw className="w-3.5 h-3.5" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onRemoveTask(task.id)}
                        className="p-1.5 text-[#B91C1C] bg-white border border-[#FECACA] rounded hover:bg-[#FEF2F2]"
                        title={t('offline.remove')}
                        aria-label={t('offline.remove')}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
