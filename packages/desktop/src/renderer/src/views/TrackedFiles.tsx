import type { OverviewRow } from '../../../shared/contract';
import type { TrackedFile } from '@obsync/engine';
import { resultBadge, fmtDate } from '../ui';

export interface TrackedFilesProps {
  rows: OverviewRow[];
  busy: boolean;
  vaultSet: boolean;
  onAdd: () => void;
  onSync: (id: string) => void;
  onChangeMode: (id: string, mode: string) => void;
  onDiff: (row: OverviewRow) => void;
  onHistory: (row: OverviewRow) => void;
  onConflict: (row: OverviewRow) => void;
  onEdit: (tracked: TrackedFile) => void;
  onRemove: (id: string) => void;
  onOpenFile: (relativePath: string) => void;
  onRefresh: () => void;
  onGotoSettings: () => void;
}

export function TrackedFiles(props: TrackedFilesProps) {
  if (!props.vaultSet) {
    return (
      <div className="empty">
        请先到{' '}
        <a style={{ color: 'var(--accent)', cursor: 'pointer' }} onClick={props.onGotoSettings}>
          「设置」
        </a>{' '}
        里选择你的 Obsidian vault 文件夹。
      </div>
    );
  }

  return (
    <div>
      <div className="inline" style={{ justifyContent: 'space-between', marginBottom: 14 }}>
        <div style={{ color: 'var(--fg-dim)' }}>共 {props.rows.length} 个追踪文件</div>
        <div className="inline">
          <button className="sm" onClick={props.onRefresh}>
            刷新
          </button>
          <button className="primary" onClick={props.onAdd}>
            + 添加文件
          </button>
        </div>
      </div>

      {props.rows.length === 0 ? (
        <div className="empty">还没有追踪文件。点「添加文件」从 GitHub 选一个 Markdown 开始。</div>
      ) : (
        <table>
          <thead>
            <tr>
              <th>目标 / 来源</th>
              <th>合并模式</th>
              <th>状态</th>
              <th>上次同步</th>
              <th>操作</th>
            </tr>
          </thead>
          <tbody>
            {props.rows.map((r) => {
              const m = r.manifest;
              const badge = resultBadge(m?.lastResult ?? 'never');
              return (
                <tr key={r.tracked.id}>
                  <td>
                    <div className="path">
                      {r.tracked.target.relativePath}{' '}
                      {!r.tracked.enabled && <span className="badge muted">已停用</span>}
                    </div>
                    <div className="src">
                      {r.tracked.source.owner}/{r.tracked.source.repo}/{r.tracked.source.path}@
                      {r.tracked.source.ref}
                    </div>
                    <div style={{ marginTop: 4, display: 'flex', gap: 6 }}>
                      {r.tracked.summarize && <span className="badge info">摘要</span>}
                      {r.tracked.pushBack && <span className="badge info">回推</span>}
                    </div>
                  </td>
                  <td>
                    <select
                      value={r.tracked.mergeMode}
                      onChange={(e) => props.onChangeMode(r.tracked.id, e.target.value)}
                    >
                      <option value="overwrite">覆盖</option>
                      <option value="incremental">增量合并</option>
                      <option value="keepBoth">两版都留</option>
                    </select>
                  </td>
                  <td>
                    <span className={`badge ${badge.cls}`}>{badge.text}</span>
                    {m?.openConflict && (
                      <span className="badge warn" style={{ marginLeft: 6 }}>
                        待解决
                      </span>
                    )}
                    {m?.lastPushBack && !m.lastPushBack.ok && (
                      <span className="badge err" style={{ marginLeft: 6 }}>
                        回推失败
                      </span>
                    )}
                  </td>
                  <td style={{ color: 'var(--fg-dim)', fontSize: 12 }}>{fmtDate(m?.lastSyncedAt)}</td>
                  <td>
                    <div className="row-actions">
                      <button className="sm" disabled={props.busy} onClick={() => props.onSync(r.tracked.id)}>
                        同步
                      </button>
                      <button className="sm" onClick={() => props.onDiff(r)}>
                        差异
                      </button>
                      <button className="sm" onClick={() => props.onHistory(r)}>
                        历史
                      </button>
                      {m?.openConflict && (
                        <button className="sm" onClick={() => props.onConflict(r)}>
                          解决冲突
                        </button>
                      )}
                      <button className="sm" onClick={() => props.onEdit(r.tracked)}>
                        编辑
                      </button>
                      <button className="sm" onClick={() => props.onOpenFile(r.tracked.target.relativePath)}>
                        打开
                      </button>
                      <button className="sm danger" onClick={() => props.onRemove(r.tracked.id)}>
                        删除
                      </button>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </div>
  );
}
