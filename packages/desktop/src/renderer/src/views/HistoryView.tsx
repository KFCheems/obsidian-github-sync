import { useEffect, useState } from 'react';
import { Modal } from '../components/Modal';
import { api } from '../api';
import type { OverviewRow } from '../../../shared/contract';
import type { VersionEntry } from '@obsync/engine';
import { fmtDate } from '../ui';

export function HistoryDialog(props: {
  row: OverviewRow;
  onClose: () => void;
  onReverted: () => void;
  showToast: (msg: string, cls?: string) => void;
}) {
  const id = props.row.tracked.id;
  const [versions, setVersions] = useState<VersionEntry[]>([]);

  const load = () =>
    api
      .listVersions(id)
      .then(setVersions)
      .catch((e) => props.showToast(String(e), 'err'));

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  const revert = async (v: number) => {
    if (!window.confirm(`回滚到 v${v}？当前文件内容会先存为新的备份版本。`)) return;
    try {
      await api.revert(id, v);
      props.onReverted();
      await load();
    } catch (e) {
      props.showToast((e as Error).message, 'err');
    }
  };

  return (
    <Modal title={`版本历史 — ${props.row.tracked.target.relativePath}`} width={760} onClose={props.onClose}>
      {versions.length === 0 ? (
        <div className="empty">暂无历史版本。</div>
      ) : (
        <table>
          <thead>
            <tr>
              <th>版本</th>
              <th>类型</th>
              <th>时间</th>
              <th>上游 sha</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {versions
              .slice()
              .reverse()
              .map((v) => (
                <tr key={v.version}>
                  <td>v{v.version}</td>
                  <td>{v.kind}</td>
                  <td style={{ color: 'var(--fg-dim)', fontSize: 12 }}>{fmtDate(v.ts)}</td>
                  <td className="src">{v.upstreamSha ? v.upstreamSha.slice(0, 8) : '—'}</td>
                  <td>
                    <button className="sm" onClick={() => revert(v.version)}>
                      回滚到此版本
                    </button>
                  </td>
                </tr>
              ))}
          </tbody>
        </table>
      )}
    </Modal>
  );
}
