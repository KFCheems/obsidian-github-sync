import { useCallback, useEffect, useState } from 'react';
import { api } from './api';
import type { OverviewRow, SecretStatus, ScheduleStatus, AppInfo } from '../../shared/contract';
import type { Settings, SyncRunResult, TrackedFile } from '@obsync/engine';
import { TrackedFiles } from './views/TrackedFiles';
import { SettingsView } from './views/SettingsView';
import { FileDialog } from './views/FileDialog';
import { DiffDialog } from './views/DiffView';
import { HistoryDialog } from './views/HistoryView';
import { ConflictDialog } from './views/ConflictResolver';

type Toast = { msg: string; cls?: string };

function summarizeCounts(c: Record<string, number>): string {
  const map: Record<string, string> = {
    created: '新建',
    updated: '更新',
    merged: '合并',
    'kept-both': '留两版',
    conflict: '冲突',
    unchanged: '无变化',
    error: '错误',
    skipped: '跳过',
  };
  const order = ['created', 'updated', 'merged', 'kept-both', 'conflict', 'unchanged', 'error', 'skipped'];
  const parts = order.filter((k) => c[k]).map((k) => `${map[k]} ${c[k]}`);
  return parts.length ? parts.join('，') : '无项目';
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
  const [diffFor, setDiffFor] = useState<OverviewRow | null>(null);
  const [historyFor, setHistoryFor] = useState<OverviewRow | null>(null);
  const [conflictFor, setConflictFor] = useState<OverviewRow | null>(null);

  const showToast = useCallback((msg: string, cls?: string) => {
    setToast({ msg, cls });
    window.setTimeout(() => setToast(null), 3400);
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
      showToast(`同步完成：${summarizeCounts(r.counts)}`, (r.counts['error'] ?? 0) > 0 ? 'err' : 'ok');
    } catch (e) {
      showToast(errMsg(e), 'err');
    } finally {
      setBusy(false);
    }
  };

  const syncOne = async (id: string) => {
    setBusy(true);
    try {
      const r = await api.syncFile(id);
      await refresh();
      showToast(`「${r.relativePath}」：${r.result}`, r.result === 'error' ? 'err' : 'ok');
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
        <div className="brand">
          Obsidian × GitHub Sync <small>把 GitHub 的更新定时同步到你的 vault</small>
        </div>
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
            onSync={syncOne}
            onChangeMode={changeMode}
            onDiff={setDiffFor}
            onHistory={setHistoryFor}
            onConflict={setConflictFor}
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
      {diffFor && <DiffDialog row={diffFor} onClose={() => setDiffFor(null)} />}
      {historyFor && (
        <HistoryDialog
          row={historyFor}
          onClose={() => setHistoryFor(null)}
          onReverted={async () => {
            await refresh();
            showToast('已回滚');
          }}
          showToast={showToast}
        />
      )}
      {conflictFor && (
        <ConflictDialog
          row={conflictFor}
          onClose={() => setConflictFor(null)}
          onResolved={async () => {
            setConflictFor(null);
            await refresh();
            showToast('冲突已解决', 'ok');
          }}
          showToast={showToast}
        />
      )}
    </div>
  );
}
