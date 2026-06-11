import { useCallback, useEffect, useState } from 'react';
import { api } from './api';
import type { OverviewRow, SecretStatus, ScheduleStatus, AppInfo } from '../../shared/contract';
import type { Settings, SyncRunResult, SyncFileResult, TrackedFile } from '@obsync/engine';
import { TrackedFiles } from './views/TrackedFiles';
import { SettingsView } from './views/SettingsView';
import { FileDialog } from './views/FileDialog';
import { DiffDialog } from './views/DiffView';
import { HistoryDialog } from './views/HistoryView';
import { ConflictDialog } from './views/ConflictResolver';
import { SubFilesDialog } from './views/SubFilesDialog';

type Toast = { msg: string; cls?: string };
type UnitTarget = { unitId: string; title: string };

const RESULT_LABEL: Record<string, string> = {
  created: '新建',
  updated: '更新',
  merged: '合并',
  'kept-both': '留两版',
  conflict: '冲突',
  unchanged: '无变化',
  error: '错误',
  skipped: '跳过',
};
function summarizeCounts(c: Record<string, number>): string {
  const order = ['created', 'updated', 'merged', 'kept-both', 'conflict', 'unchanged', 'error', 'skipped'];
  const parts = order.filter((k) => c[k]).map((k) => `${RESULT_LABEL[k]} ${c[k]}`);
  return parts.length ? parts.join('，') : '无项目';
}
function countResults(rs: SyncFileResult[]): Record<string, number> {
  const c: Record<string, number> = {};
  for (const r of rs) c[r.result] = (c[r.result] ?? 0) + 1;
  return c;
}
function firstSyncError(rs: SyncFileResult[]): string | null {
  const failed = rs.find((r) => r.result === 'error' && r.error);
  return failed?.error ?? null;
}
function firstAuxiliaryError(rs: SyncFileResult[]): string | null {
  const failed = rs.find((r) => r.summary?.error || r.pushBack?.error);
  return failed?.summary?.error ?? failed?.pushBack?.error ?? null;
}
function compactError(message: string): string {
  return message.length > 120 ? `${message.slice(0, 119)}…` : message;
}
function runToast(prefix: string, counts: Record<string, number>, results: SyncFileResult[]): { msg: string; cls: 'err' | 'ok' } {
  const syncError = firstSyncError(results);
  if (syncError) return { msg: `${prefix}失败：${compactError(syncError)}`, cls: 'err' };
  const auxiliaryError = firstAuxiliaryError(results);
  if (auxiliaryError) return { msg: `${prefix}完成：${summarizeCounts(counts)}；附加步骤失败：${compactError(auxiliaryError)}`, cls: 'err' };
  return { msg: `${prefix}完成：${summarizeCounts(counts)}`, cls: 'ok' };
}
const errMsg = (e: unknown) => (e as Error)?.message ?? String(e);

export function App() {
  const [tab, setTab] = useState<'files' | 'settings'>('files');
  const [overview, setOverview] = useState<OverviewRow[]>([]);
  const [settings, setSettings] = useState<Settings | null>(null);
  const [secret, setSecret] = useState<SecretStatus | null>(null);
  const [schedule, setSchedule] = useState<ScheduleStatus | null>(null);
  const [appInfo, setAppInfo] = useState<AppInfo | null>(null);
  const [lastRun, setLastRun] = useState<SyncRunResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState<Toast | null>(null);

  const [addOpen, setAddOpen] = useState(false);
  const [editFor, setEditFor] = useState<TrackedFile | null>(null);
  const [subFilesFor, setSubFilesFor] = useState<OverviewRow | null>(null);
  const [diffTarget, setDiffTarget] = useState<UnitTarget | null>(null);
  const [historyTarget, setHistoryTarget] = useState<UnitTarget | null>(null);
  const [conflictTarget, setConflictTarget] = useState<UnitTarget | null>(null);

  const showToast = useCallback((msg: string, cls?: string) => {
    setToast({ msg, cls });
    window.setTimeout(() => setToast(null), 3600);
  }, []);

  const refresh = useCallback(async () => {
    const [ov, st, sec, sch, info] = await Promise.all([
      api.getOverview(),
      api.getSettings(),
      api.getSecretStatus(),
      api.getScheduleStatus(),
      api.getAppInfo(),
    ]);
    setOverview(ov);
    setSettings(st);
    setSecret(sec);
    setSchedule(sch);
    setAppInfo(info);
  }, []);

  useEffect(() => {
    refresh().catch((e) => showToast(errMsg(e), 'err'));
    const off = api.onSyncFinished((r) => {
      setLastRun(r as SyncRunResult);
      refresh().catch(() => {});
      showToast('定时同步完成');
    });
    return off;
  }, [refresh, showToast]);

  const syncAll = async () => {
    setBusy(true);
    try {
      const r = await api.syncAll();
      setLastRun(r);
      await refresh();
      const toast = runToast('同步', r.counts, r.results);
      showToast(toast.msg, toast.cls);
    } catch (e) {
      showToast(errMsg(e), 'err');
    } finally {
      setBusy(false);
    }
  };

  const syncEntry = async (id: string) => {
    setBusy(true);
    try {
      const rs = await api.syncEntry(id);
      await refresh();
      const label = overview.find((o) => o.tracked.id === id)?.tracked.target.relativePath ?? id;
      const counts = countResults(rs);
      const toast = runToast(`「${label}」`, counts, rs);
      showToast(toast.msg, toast.cls);
    } catch (e) {
      showToast(errMsg(e), 'err');
    } finally {
      setBusy(false);
    }
  };

  const changeMode = async (id: string, mode: string) => {
    try {
      await api.updateTracked(id, { mergeMode: mode as TrackedFile['mergeMode'] });
      await refresh();
    } catch (e) {
      showToast(errMsg(e), 'err');
    }
  };

  const remove = async (id: string) => {
    if (!window.confirm('确定删除该追踪项？（不会删除你 vault 里已有的文件）')) return;
    try {
      await api.removeTracked(id);
      await refresh();
      showToast('已删除追踪项');
    } catch (e) {
      showToast(errMsg(e), 'err');
    }
  };

  return (
    <div className="app">
      <div className="topbar">
        <div className="brand">ObSync</div>
        <div className="tabs">
          <div className={`tab ${tab === 'files' ? 'active' : ''}`} onClick={() => setTab('files')}>
            追踪文件
          </div>
          <div className={`tab ${tab === 'settings' ? 'active' : ''}`} onClick={() => setTab('settings')}>
            设置
          </div>
        </div>
        <div className="spacer" />
        {lastRun && <span className="runinfo">上次：{summarizeCounts(lastRun.counts)}</span>}
        <button className="primary" disabled={busy} onClick={syncAll}>
          {busy ? '同步中…' : '全部同步'}
        </button>
      </div>

      <div className="content">
        {tab === 'files' && settings && (
          <TrackedFiles
            rows={overview}
            busy={busy}
            vaultSet={!!settings.vaultRoot}
            onAdd={() => setAddOpen(true)}
            onSync={syncEntry}
            onChangeMode={changeMode}
            onDiff={(unitId, title) => setDiffTarget({ unitId, title })}
            onHistory={(unitId, title) => setHistoryTarget({ unitId, title })}
            onConflict={(unitId, title) => setConflictTarget({ unitId, title })}
            onOpenUnits={setSubFilesFor}
            onEdit={setEditFor}
            onRemove={remove}
            onOpenFile={(p) => void api.openVaultFile(p)}
            onRefresh={() => void refresh()}
            onGotoSettings={() => setTab('settings')}
          />
        )}
        {tab === 'settings' && settings && secret && schedule && appInfo && (
          <SettingsView
            settings={settings}
            secret={secret}
            schedule={schedule}
            appInfo={appInfo}
            onChanged={refresh}
            showToast={showToast}
          />
        )}
      </div>

      {toast && <div className={`toast ${toast.cls ?? ''}`}>{toast.msg}</div>}

      {(addOpen || editFor) && (
        <FileDialog
          existing={editFor ?? undefined}
          onClose={() => {
            setAddOpen(false);
            setEditFor(null);
          }}
          onSaved={async () => {
            setAddOpen(false);
            setEditFor(null);
            await refresh();
            showToast('已保存', 'ok');
          }}
          showToast={showToast}
        />
      )}

      {subFilesFor && (
        <SubFilesDialog
          row={subFilesFor}
          onClose={() => setSubFilesFor(null)}
          onSyncEntry={syncEntry}
          onDiff={(unitId, title) => setDiffTarget({ unitId, title })}
          onHistory={(unitId, title) => setHistoryTarget({ unitId, title })}
          onConflict={(unitId, title) => setConflictTarget({ unitId, title })}
          onOpenFile={(p) => void api.openVaultFile(p)}
          showToast={showToast}
        />
      )}

      {diffTarget && (
        <DiffDialog unitId={diffTarget.unitId} title={diffTarget.title} onClose={() => setDiffTarget(null)} />
      )}
      {historyTarget && (
        <HistoryDialog
          unitId={historyTarget.unitId}
          title={historyTarget.title}
          onClose={() => setHistoryTarget(null)}
          onReverted={async () => {
            await refresh();
            showToast('已回滚');
          }}
          showToast={showToast}
        />
      )}
      {conflictTarget && (
        <ConflictDialog
          unitId={conflictTarget.unitId}
          title={conflictTarget.title}
          onClose={() => setConflictTarget(null)}
          onResolved={async () => {
            setConflictTarget(null);
            await refresh();
            showToast('冲突已解决', 'ok');
          }}
          showToast={showToast}
        />
      )}
    </div>
  );
}
