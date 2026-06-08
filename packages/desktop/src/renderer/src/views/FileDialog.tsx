import { useState } from 'react';
import { Modal } from '../components/Modal';
import { api } from '../api';
import type { TrackedFile } from '@obsync/engine';
import type { UpstreamPreview, AddTrackedInput } from '../../../shared/contract';
import { fmtBytes } from '../ui';

export interface FileDialogProps {
  existing?: TrackedFile;
  onClose: () => void;
  onSaved: () => void;
  showToast: (msg: string, cls?: string) => void;
}

export function FileDialog(props: FileDialogProps) {
  const ex = props.existing;
  const [owner, setOwner] = useState(ex?.source.owner ?? '');
  const [repo, setRepo] = useState(ex?.source.repo ?? '');
  const [pathStr, setPathStr] = useState(ex?.source.path ?? '');
  const [ref, setRef] = useState(ex?.source.ref ?? 'main');
  const [target, setTarget] = useState(ex?.target.relativePath ?? '');
  const [mergeMode, setMergeMode] = useState<TrackedFile['mergeMode']>(ex?.mergeMode ?? 'keepBoth');
  const [keepBothMode, setKeepBothMode] = useState<TrackedFile['keepBothMode']>(
    ex?.keepBothMode ?? 'latest',
  );
  const [summarize, setSummarize] = useState(ex?.summarize ?? false);
  const [pushBack, setPushBack] = useState(ex?.pushBack ?? false);
  const [enabled, setEnabled] = useState(ex?.enabled ?? true);
  const [preview, setPreview] = useState<UpstreamPreview | null>(null);
  const [busy, setBusy] = useState(false);

  const doPreview = async () => {
    setBusy(true);
    try {
      const p = await api.previewUpstream(owner.trim(), repo.trim(), pathStr.trim(), ref.trim());
      setPreview(p);
      if (!target) {
        const base = pathStr.trim().split('/').pop() || 'note.md';
        setTarget('Imported/' + base);
      }
    } catch (e) {
      props.showToast((e as Error).message, 'err');
    } finally {
      setBusy(false);
    }
  };

  const save = async () => {
    if (!owner || !repo || !pathStr || !target) {
      props.showToast('请填写 owner / repo / path 和目标路径', 'err');
      return;
    }
    setBusy(true);
    try {
      const payload: AddTrackedInput = {
        source: { owner: owner.trim(), repo: repo.trim(), path: pathStr.trim(), ref: ref.trim() || 'main' },
        target: { relativePath: target.trim() },
        mergeMode,
        keepBothMode,
        summarize,
        pushBack,
        enabled,
      };
      if (ex) await api.updateTracked(ex.id, payload);
      else await api.addTracked(payload);
      props.onSaved();
    } catch (e) {
      props.showToast((e as Error).message, 'err');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      title={ex ? '编辑追踪文件' : '添加追踪文件'}
      width={700}
      onClose={props.onClose}
      footer={
        <>
          <button onClick={props.onClose}>取消</button>
          <button className="primary" disabled={busy} onClick={save}>
            {busy ? '…' : '保存'}
          </button>
        </>
      }
    >
      <div className="row3">
        <div className="field">
          <label>GitHub owner</label>
          <input value={owner} onChange={(e) => setOwner(e.target.value)} placeholder="如 obsidianmd" />
        </div>
        <div className="field">
          <label>repo</label>
          <input value={repo} onChange={(e) => setRepo(e.target.value)} placeholder="如 obsidian-help" />
        </div>
        <div className="field">
          <label>分支/标签 ref</label>
          <input value={ref} onChange={(e) => setRef(e.target.value)} placeholder="main" />
        </div>
      </div>
      <div className="field">
        <label>源文件路径 path</label>
        <input value={pathStr} onChange={(e) => setPathStr(e.target.value)} placeholder="如 en/Home.md" />
      </div>

      <div className="inline" style={{ marginBottom: 12 }}>
        <button className="sm" disabled={busy || !owner || !repo || !pathStr} onClick={doPreview}>
          预览上游
        </button>
        {preview && (
          <span style={{ color: 'var(--fg-dim)', fontSize: 12 }}>
            大小 {fmtBytes(preview.size)} · 最近 {preview.commits.length} 次提交
          </span>
        )}
      </div>
      {preview && (
        <>
          <div className="preview-box">
            {preview.content.slice(0, 1500)}
            {preview.content.length > 1500 ? '\n…' : ''}
          </div>
          {preview.commits.length > 0 && (
            <div style={{ marginTop: 8 }}>
              {preview.commits.map((c) => (
                <div className="commit" key={c.sha}>
                  {(c.date ?? '').slice(0, 10)} · {c.message.split('\n')[0].slice(0, 72)}
                </div>
              ))}
            </div>
          )}
        </>
      )}

      <div className="field" style={{ marginTop: 12 }}>
        <label>目标路径（相对 vault 根，用正斜杠）</label>
        <input value={target} onChange={(e) => setTarget(e.target.value)} placeholder="如 Imported/Home.md" />
      </div>

      <div className="row2">
        <div className="field">
          <label>合并模式</label>
          <select value={mergeMode} onChange={(e) => setMergeMode(e.target.value as TrackedFile['mergeMode'])}>
            <option value="keepBoth">两版都留（最安全）</option>
            <option value="incremental">增量合并（保留你的编辑）</option>
            <option value="overwrite">覆盖（丢弃本地编辑）</option>
          </select>
        </div>
        {mergeMode === 'keepBoth' && (
          <div className="field">
            <label>副本策略</label>
            <select
              value={keepBothMode}
              onChange={(e) => setKeepBothMode(e.target.value as TrackedFile['keepBothMode'])}
            >
              <option value="latest">只留最新 .upstream</option>
              <option value="timestamped">每个版本带时间戳</option>
            </select>
          </div>
        )}
      </div>

      <div className="inline" style={{ gap: 18 }}>
        <label className="checkbox">
          <input type="checkbox" checked={summarize} onChange={(e) => setSummarize(e.target.checked)} />
          生成 AI 摘要
        </label>
        <label className="checkbox">
          <input type="checkbox" checked={pushBack} onChange={(e) => setPushBack(e.target.checked)} />
          回推私有仓库
        </label>
        <label className="checkbox">
          <input type="checkbox" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} />
          启用
        </label>
      </div>
    </Modal>
  );
}
