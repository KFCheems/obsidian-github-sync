import { useEffect, useState } from 'react';
import { Modal } from '../components/Modal';
import { api } from '../api';
import type { OverviewRow } from '../../../shared/contract';

const MARKER = /^<{7}/m;

function takeSide(content: string, side: 'ours' | 'theirs'): string {
  const lines = content.split(/\r?\n/);
  const out: string[] = [];
  let i = 0;
  while (i < lines.length) {
    if (/^<{7}/.test(lines[i] ?? '')) {
      const ours: string[] = [];
      const theirs: string[] = [];
      i++;
      while (i < lines.length && !/^={7}$/.test(lines[i] ?? '') && !/^\|{7}/.test(lines[i] ?? '')) {
        ours.push(lines[i] ?? '');
        i++;
      }
      if (i < lines.length && /^\|{7}/.test(lines[i] ?? '')) {
        i++;
        while (i < lines.length && !/^={7}$/.test(lines[i] ?? '')) i++;
      }
      if (i < lines.length && /^={7}$/.test(lines[i] ?? '')) i++;
      while (i < lines.length && !/^>{7}/.test(lines[i] ?? '')) {
        theirs.push(lines[i] ?? '');
        i++;
      }
      if (i < lines.length && /^>{7}/.test(lines[i] ?? '')) i++;
      out.push(...(side === 'ours' ? ours : theirs));
    } else {
      out.push(lines[i] ?? '');
      i++;
    }
  }
  return out.join('\n');
}

export function ConflictDialog(props: {
  row: OverviewRow;
  onClose: () => void;
  onResolved: () => void;
  showToast: (msg: string, cls?: string) => void;
}) {
  const id = props.row.tracked.id;
  const [content, setContent] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api
      .readVersion(id, 'current')
      .then((v) => setContent(v.content))
      .catch((e) => props.showToast(String(e), 'err'));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  const hasMarkers = MARKER.test(content);

  const save = async () => {
    if (MARKER.test(content)) {
      props.showToast('内容仍含冲突标记，请先解决', 'err');
      return;
    }
    setBusy(true);
    try {
      await api.resolveConflict(id, content);
      props.onResolved();
    } catch (e) {
      props.showToast((e as Error).message, 'err');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      title={`解决冲突 — ${props.row.tracked.target.relativePath}`}
      width={900}
      onClose={props.onClose}
      footer={
        <>
          <button onClick={() => setContent((c) => takeSide(c, 'ours'))}>全部取本地</button>
          <button onClick={() => setContent((c) => takeSide(c, 'theirs'))}>全部取上游</button>
          <div style={{ flex: 1 }} />
          <button onClick={props.onClose}>取消</button>
          <button className="primary" disabled={busy || hasMarkers} onClick={save}>
            保存解决结果
          </button>
        </>
      }
    >
      <p style={{ marginTop: 0, color: 'var(--fg-dim)', fontSize: 13 }}>
        编辑下方内容，删除所有 <code>{'<<<<<<<'}</code> / <code>{'======='}</code> /{' '}
        <code>{'>>>>>>>'}</code> 标记后保存。保存后会把当前上游记为新的同步基线。
      </p>
      <textarea
        style={{ width: '100%', height: '48vh' }}
        value={content}
        onChange={(e) => setContent(e.target.value)}
      />
      {hasMarkers && (
        <div style={{ color: 'var(--warn)', fontSize: 12, marginTop: 6 }}>仍存在冲突标记。</div>
      )}
    </Modal>
  );
}
