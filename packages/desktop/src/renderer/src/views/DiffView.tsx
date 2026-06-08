import { useEffect, useState } from 'react';
import { Modal } from '../components/Modal';
import { api } from '../api';
import type { OverviewRow, VersionSelector } from '../../../shared/contract';
import type { VersionEntry } from '@obsync/engine';

export function DiffRender({ patch }: { patch: string }) {
  if (!patch) return <div className="empty">无差异，或所选两个版本内容相同。</div>;
  const lines = patch.split('\n');
  return (
    <div className="diff">
      {lines.map((ln, i) => {
        let cls = 'ctx';
        if (ln.startsWith('+') && !ln.startsWith('+++')) cls = 'add';
        else if (ln.startsWith('-') && !ln.startsWith('---')) cls = 'del';
        else if (ln.startsWith('@@')) cls = 'hunk';
        return (
          <span className={cls} key={i}>
            {ln || ' '}
          </span>
        );
      })}
    </div>
  );
}

function parseSel(v: string): VersionSelector {
  return v === 'current' ? 'current' : Number(v);
}

export function DiffDialog(props: { row: OverviewRow; onClose: () => void }) {
  const id = props.row.tracked.id;
  const [versions, setVersions] = useState<VersionEntry[]>([]);
  const [from, setFrom] = useState<VersionSelector | ''>('');
  const [to, setTo] = useState<VersionSelector | ''>('current');
  const [patch, setPatch] = useState('');
  const [err, setErr] = useState('');

  useEffect(() => {
    api
      .listVersions(id)
      .then((vs) => {
        setVersions(vs);
        const ups = vs.filter((v) => v.kind === 'upstream');
        if (ups.length >= 2) {
          setFrom(ups[ups.length - 2]!.version);
          setTo(ups[ups.length - 1]!.version);
        } else if (vs.length) {
          setFrom(vs[vs.length - 1]!.version);
          setTo('current');
        }
      })
      .catch((e) => setErr(String(e)));
  }, [id]);

  useEffect(() => {
    if (from === '' || to === '') return;
    api
      .getDiff(id, from as VersionSelector, to as VersionSelector)
      .then((d) => {
        setPatch(d.patch);
        setErr('');
      })
      .catch((e) => {
        setErr((e as Error).message);
        setPatch('');
      });
  }, [id, from, to]);

  const options = () => [
    <option key="current" value="current">
      当前文件（vault）
    </option>,
    ...versions
      .slice()
      .reverse()
      .map((v) => (
        <option key={v.version} value={v.version}>
          v{v.version} · {v.kind} · {(v.ts || '').slice(0, 16).replace('T', ' ')}
        </option>
      )),
  ];

  return (
    <Modal title={`差异 — ${props.row.tracked.target.relativePath}`} width={900} onClose={props.onClose}>
      <div className="row2" style={{ marginBottom: 12 }}>
        <div className="field">
          <label>旧版本</label>
          <select value={String(from)} onChange={(e) => setFrom(parseSel(e.target.value))}>
            {options()}
          </select>
        </div>
        <div className="field">
          <label>新版本</label>
          <select value={String(to)} onChange={(e) => setTo(parseSel(e.target.value))}>
            {options()}
          </select>
        </div>
      </div>
      {err && (
        <div className="toast err" style={{ position: 'static', transform: 'none', marginBottom: 10 }}>
          {err}
        </div>
      )}
      <DiffRender patch={patch} />
    </Modal>
  );
}
