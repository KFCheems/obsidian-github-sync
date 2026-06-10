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
  onDiff: (unitId: string, title: string) => void;
  onHistory: (unitId: string, title: string) => void;
  onConflict: (unitId: string, title: string) => void;
  onOpenUnits: (row: OverviewRow) => void;
  onEdit: (tracked: TrackedFile) => void;
  onRemove: (id: string) => void;
  onOpenFile: (relativePath: string) => void;
  onRefresh: () => void;
  onGotoSettings: () => void;
}

function sourceLabel(t: TrackedFile): string {
  switch (t.source.provider) {
    case 'url':
      return t.source.url;
    case 'local':
      return t.source.localRoot;
    case 'github':
      return `${t.source.owner}/${t.source.repo}/${t.source.path || '(根)'}@${t.source.ref}`;
    default: {
      const _exhaustive: never = t.source.provider;
      return String(_exhaustive);
    }
  }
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
        <div style={{ color: 'var(--fg-dim)' }}>共 {props.rows.length} 个追踪项</div>
        <div className="inline">
          <button className="sm" onClick={props.onRefresh}>
            刷新
          </button>
          <button className="primary" onClick={props.onAdd}>
            + 添加
          </button>
        </div>
      </div>

      {props.rows.length === 0 ? (
        <div className="empty">还没有追踪项。点「添加」，粘一个 GitHub 链接（文件或文件夹）开始。</div>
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
              const t = r.tracked;
              const isDir = t.kind === 'dir';
              return (
                <tr key={t.id}>
                  <td>
                    <div className="path">
                      {isDir ? '📁 ' : '📄 '}
                      {t.target.relativePath}
                      {!t.enabled && <span className="badge muted" style={{ marginLeft: 6 }}>已停用</span>}
                    </div>
                    <div className="src">
                      {sourceLabel(t)}
                      {isDir && <span style={{ marginLeft: 6 }}>· {t.includeGlob}</span>}
                    </div>
                    <div style={{ marginTop: 4, display: 'flex', gap: 6 }}>
                      {t.summarize && <span className="badge info">摘要</span>}
                      {t.pushBack && <span className="badge info">回推</span>}
                    </div>
                  </td>
                  <td>
                    <select value={t.mergeMode} onChange={(e) => props.onChangeMode(t.id, e.target.value)}>
                      <option value="overwrite">覆盖</option>
                      <option value="incremental">增量合并</option>
                      <option value="keepBoth">两版都留</option>
                    </select>
                  </td>
                  <td>
                    {isDir ? (
                      <>
                        <span className="badge muted">{r.dir?.fileCount ?? 0} 文件</span>
                        {(r.dir?.conflictCount ?? 0) > 0 && (
                          <span className="badge warn" style={{ marginLeft: 6 }}>
                            {r.dir!.conflictCount} 冲突
                          </span>
                        )}
                      </>
                    ) : (
                      <>
                        <span className={`badge ${resultBadge(r.manifest?.lastResult ?? 'never').cls}`}>
                          {resultBadge(r.manifest?.lastResult ?? 'never').text}
                        </span>
                        {r.manifest?.openConflict && (
                          <span className="badge warn" style={{ marginLeft: 6 }}>
                            待解决
                          </span>
                        )}
                      </>
                    )}
                  </td>
                  <td style={{ color: 'var(--fg-dim)', fontSize: 12 }}>
                    <div>{fmtDate(isDir ? r.dir?.lastSyncedAt : r.manifest?.lastSyncedAt)}</div>
                    {(isDir ? r.dir?.lastCheckedAt : r.manifest?.lastCheckedAt) && (
                      <div style={{ fontSize: 11, opacity: 0.7 }}>
                        检查 {fmtDate(isDir ? r.dir?.lastCheckedAt : r.manifest?.lastCheckedAt)}
                      </div>
                    )}
                  </td>
                  <td>
                    <div className="row-actions">
                      <button className="sm" disabled={props.busy} onClick={() => props.onSync(t.id)}>
                        同步
                      </button>
                      {isDir ? (
                        <button className="sm" onClick={() => props.onOpenUnits(r)}>
                          文件…
                        </button>
                      ) : (
                        <>
                          <button className="sm" onClick={() => props.onDiff(t.id, t.target.relativePath)}>
                            差异
                          </button>
                          <button className="sm" onClick={() => props.onHistory(t.id, t.target.relativePath)}>
                            历史
                          </button>
                          {r.manifest?.openConflict && (
                            <button className="sm" onClick={() => props.onConflict(t.id, t.target.relativePath)}>
                              解决冲突
                            </button>
                          )}
                          <button className="sm" onClick={() => props.onOpenFile(t.target.relativePath)}>
                            打开
                          </button>
                        </>
                      )}
                      <button className="sm" onClick={() => props.onEdit(t)}>
                        编辑
                      </button>
                      <button className="sm danger" onClick={() => props.onRemove(t.id)}>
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
