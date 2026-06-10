import { useEffect, useState } from 'react';
import { Modal } from '../components/Modal';
import { api } from '../api';
import type { OverviewRow, UnitInfo } from '../../../shared/contract';
import { resultBadge, fmtDate } from '../ui';

function sourceLabel(t: OverviewRow['tracked']): string {
  switch (t.source.provider) {
    case 'url':
      return t.source.url;
    case 'local':
      return t.source.localRoot;
    case 'github':
      return `${t.source.owner}/${t.source.repo}/${t.source.path || '根'}`;
    default: {
      const _exhaustive: never = t.source.provider;
      return String(_exhaustive);
    }
  }
}

export function SubFilesDialog(props: {
  row: OverviewRow;
  onClose: () => void;
  onSyncEntry: (id: string) => void;
  onDiff: (unitId: string, title: string) => void;
  onHistory: (unitId: string, title: string) => void;
  onConflict: (unitId: string, title: string) => void;
  onOpenFile: (rel: string) => void;
  showToast: (m: string, c?: string) => void;
}) {
  const t = props.row.tracked;
  const [units, setUnits] = useState<UnitInfo[]>([]);

  useEffect(() => {
    api
      .listUnits(t.id)
      .then(setUnits)
      .catch((e) => props.showToast(String(e), 'err'));
  }, [t.id, props]);

  return (
    <Modal
      title={`文件夹 — ${t.target.relativePath}  (${sourceLabel(t)})`}
      width={900}
      onClose={props.onClose}
      footer={
        <>
          <span style={{ flex: 1, color: 'var(--fg-dim)', fontSize: 12 }}>共 {units.length} 个文件</span>
          <button onClick={() => props.onSyncEntry(t.id)}>同步整个文件夹</button>
          <button onClick={props.onClose}>关闭</button>
        </>
      }
    >
      {units.length === 0 ? (
        <div className="empty">还没同步过这个文件夹。点「同步整个文件夹」后，这里会列出每个文件。</div>
      ) : (
        <table>
          <thead>
            <tr>
              <th>文件</th>
              <th>状态</th>
              <th>上次同步</th>
              <th>操作</th>
            </tr>
          </thead>
          <tbody>
            {units.map((u) => {
              const m = u.manifest;
              const b = resultBadge(m?.lastResult ?? 'never');
              return (
                <tr key={u.unitId}>
                  <td className="path">{u.subPath}</td>
                  <td>
                    <span className={`badge ${b.cls}`}>{b.text}</span>
                    {m?.openConflict && (
                      <span className="badge warn" style={{ marginLeft: 6 }}>
                        待解决
                      </span>
                    )}
                  </td>
                  <td style={{ color: 'var(--fg-dim)', fontSize: 12 }}>{fmtDate(m?.lastSyncedAt)}</td>
                  <td>
                    <div className="row-actions">
                      <button className="sm" onClick={() => props.onDiff(u.unitId, u.targetRelPath)}>
                        差异
                      </button>
                      <button className="sm" onClick={() => props.onHistory(u.unitId, u.targetRelPath)}>
                        历史
                      </button>
                      {m?.openConflict && (
                        <button className="sm" onClick={() => props.onConflict(u.unitId, u.targetRelPath)}>
                          解决冲突
                        </button>
                      )}
                      <button className="sm" onClick={() => props.onOpenFile(u.targetRelPath)}>
                        打开
                      </button>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </Modal>
  );
}
