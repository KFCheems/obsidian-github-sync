import { useState } from 'react';
import { Modal } from '../components/Modal';
import { api } from '../api';
import type { TrackedFile } from '@obsync/engine';
import type { UpstreamPreview, FolderPreview, AddTrackedInput } from '../../../shared/contract';
import { fmtBytes } from '../ui';

export interface FileDialogProps {
  existing?: TrackedFile;
  onClose: () => void;
  onSaved: () => void;
  showToast: (msg: string, cls?: string) => void;
}

export function FileDialog(props: FileDialogProps) {
  const ex = props.existing;
  const [provider, setProvider] = useState<TrackedFile['source']['provider']>(
    ex?.source.provider ?? 'github',
  );
  const [rawUrl, setRawUrl] = useState(ex?.source.url ?? '');
  const [localRoot, setLocalRoot] = useState(ex?.source.localRoot ?? '');
  const [url, setUrl] = useState('');
  const [owner, setOwner] = useState(ex?.source.owner ?? '');
  const [repo, setRepo] = useState(ex?.source.repo ?? '');
  const [pathStr, setPathStr] = useState(ex?.source.path ?? '');
  const [ref, setRef] = useState(ex?.source.ref ?? 'main');
  const [kind, setKind] = useState<TrackedFile['kind']>(ex?.kind ?? 'file');
  const [includeGlob, setIncludeGlob] = useState(ex?.includeGlob ?? '**/*.md');
  const [target, setTarget] = useState(ex?.target.relativePath ?? '');
  const [mergeMode, setMergeMode] = useState<TrackedFile['mergeMode']>(ex?.mergeMode ?? 'keepBoth');
  const [keepBothMode, setKeepBothMode] = useState<TrackedFile['keepBothMode']>(ex?.keepBothMode ?? 'latest');
  const [summarize, setSummarize] = useState(ex?.summarize ?? false);
  const [pushBack, setPushBack] = useState(ex?.pushBack ?? false);
  const [enabled, setEnabled] = useState(ex?.enabled ?? true);
  const [branches, setBranches] = useState<string[]>([]);
  const [filePreview, setFilePreview] = useState<UpstreamPreview | null>(null);
  const [folderPreview, setFolderPreview] = useState<FolderPreview | null>(null);
  const [busy, setBusy] = useState(false);

  const fetchBranches = async (o: string, r: string, preferRef?: string) => {
    try {
      const b = await api.listBranches(o, r);
      setBranches(b.branches);
      if (preferRef) setRef(preferRef);
      else if (b.defaultBranch) setRef(b.defaultBranch);
    } catch {
      setBranches([]); // private without token / rate-limited — user can type the branch
    }
  };

  const defaultTarget = (k: TrackedFile['kind'], p: string) => {
    const last = p.split('/').filter(Boolean).pop();
    if (k === 'dir') return `Imported/${last || repo || 'folder'}`;
    return `Imported/${last || 'note.md'}`;
  };

  const defaultLocalTarget = (k: TrackedFile['kind'], p: string) => {
    const last = p.replace(/\\/g, '/').split('/').filter(Boolean).pop();
    if (k === 'dir') return `Imported/${last || 'folder'}`;
    return `Imported/${last || 'note.md'}`;
  };

  const pickLocalFolder = async () => {
    setBusy(true);
    try {
      const picked = await api.pickVaultFolder();
      if (!picked) return;
      setLocalRoot(picked);
      if (!target) setTarget(defaultLocalTarget('dir', picked));
      setKind('dir');
    } catch (e) {
      props.showToast((e as Error).message, 'err');
    } finally {
      setBusy(false);
    }
  };

  const parseLink = async () => {
    if (!url.trim()) return;
    setBusy(true);
    try {
      const p = await api.parseSource(url.trim());
      if (!p) {
        props.showToast('无法识别该链接，请检查格式', 'err');
        return;
      }
      setOwner(p.owner);
      setRepo(p.repo);
      const k = p.kind ?? kind;
      setKind(k);
      setPathStr(p.path ?? '');
      if (!target) setTarget(defaultTarget(k, p.path ?? ''));
      await fetchBranches(p.owner, p.repo, p.ref);
    } catch (e) {
      props.showToast((e as Error).message, 'err');
    } finally {
      setBusy(false);
    }
  };

  const doPreview = async () => {
    setBusy(true);
    try {
      if (kind === 'dir') {
        const fp = await api.previewFolder(owner.trim(), repo.trim(), pathStr.trim(), ref.trim(), includeGlob.trim());
        setFolderPreview(fp);
        setFilePreview(null);
        if (!target) setTarget(defaultTarget('dir', pathStr.trim()));
      } else {
        const pv = await api.previewUpstream(owner.trim(), repo.trim(), pathStr.trim(), ref.trim());
        setFilePreview(pv);
        setFolderPreview(null);
        if (!target) setTarget(defaultTarget('file', pathStr.trim()));
      }
    } catch (e) {
      props.showToast((e as Error).message, 'err');
    } finally {
      setBusy(false);
    }
  };

  const save = async () => {
    if (provider === 'url') {
      if (!rawUrl.trim() || !target.trim()) {
        props.showToast('请填写文件 URL 和目标路径', 'err');
        return;
      }
    } else if (provider === 'local') {
      if (!localRoot.trim() || !target.trim()) {
        props.showToast('请填写本地路径和目标路径', 'err');
        return;
      }
    } else {
      if (!owner || !repo || !target) {
        props.showToast('请填写 owner / repo 和目标路径', 'err');
        return;
      }
      if (kind === 'file' && !pathStr.trim()) {
        props.showToast('文件类型需要填写源文件路径', 'err');
        return;
      }
    }
    setBusy(true);
    try {
      const source: AddTrackedInput['source'] =
        provider === 'url'
          ? { provider: 'url', url: rawUrl.trim() }
          : provider === 'local'
            ? { provider: 'local', localRoot: localRoot.trim() }
            : {
                provider: 'github',
                owner: owner.trim(),
                repo: repo.trim(),
                path: pathStr.trim(),
                ref: ref.trim() || 'main',
              };
      const payload: AddTrackedInput = {
        kind: provider === 'url' ? 'file' : kind, // url sources are file-only
        source,
        target: { relativePath: target.trim() },
        includeGlob: includeGlob.trim() || '**/*.md',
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

  const branchOptions = branches.includes(ref) || !ref ? branches : [ref, ...branches];

  return (
    <Modal
      title={ex ? '编辑追踪项' : '添加追踪项'}
      width={720}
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
      <div className="field">
        <label>来源类型</label>
        <select
          value={provider}
          onChange={(e) => setProvider(e.target.value as TrackedFile['source']['provider'])}
        >
          <option value="github">GitHub 仓库</option>
          <option value="url">任意文件 URL（直接 GET 纯文本 / Markdown）</option>
          <option value="local">本地文件 / 文件夹</option>
        </select>
      </div>

      {provider === 'url' && (
        <div className="field">
          <label>文件 URL</label>
          <input
            value={rawUrl}
            onChange={(e) => setRawUrl(e.target.value)}
            placeholder="https://raw.githubusercontent.com/owner/repo/main/doc.md"
          />
        </div>
      )}

      {provider === 'local' && (
        <>
          <div className="row2">
            <div className="field">
              <label>类型</label>
              <select value={kind} onChange={(e) => setKind(e.target.value as TrackedFile['kind'])}>
                <option value="file">单个文件</option>
                <option value="dir">整个文件夹</option>
              </select>
            </div>
            <div className="field">
              <label>{kind === 'dir' ? '本地文件夹路径' : '本地文件路径'}</label>
              <div className="inline">
                <input
                  value={localRoot}
                  onChange={(e) => {
                    setLocalRoot(e.target.value);
                    if (!target) setTarget(defaultLocalTarget(kind, e.target.value));
                  }}
                  placeholder={kind === 'dir' ? '/Users/me/Documents/source' : '/Users/me/Documents/source/doc.md'}
                />
                {kind === 'dir' && (
                  <button className="sm" disabled={busy} onClick={pickLocalFolder}>
                    选择…
                  </button>
                )}
              </div>
            </div>
          </div>
          {kind === 'dir' && (
            <div className="field">
              <label>包含文件（glob，默认只同步 Markdown）</label>
              <input value={includeGlob} onChange={(e) => setIncludeGlob(e.target.value)} placeholder="**/*.md" />
            </div>
          )}
        </>
      )}

      {provider === 'github' && (
        <>
      <div className="field">
        <label>粘贴 GitHub 链接（自动识别 owner/repo/分支/路径，文件或文件夹）</label>
        <div className="inline">
          <input
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder="https://github.com/obsidianmd/obsidian-help/tree/master/en"
          />
          <button className="sm" disabled={busy || !url.trim()} onClick={parseLink}>
            解析
          </button>
        </div>
      </div>

      <div className="row3">
        <div className="field">
          <label>owner</label>
          <input value={owner} onChange={(e) => setOwner(e.target.value)} />
        </div>
        <div className="field">
          <label>repo</label>
          <input value={repo} onChange={(e) => setRepo(e.target.value)} />
        </div>
        <div className="field">
          <label>类型</label>
          <select value={kind} onChange={(e) => setKind(e.target.value as TrackedFile['kind'])}>
            <option value="file">单个文件</option>
            <option value="dir">整个文件夹</option>
          </select>
        </div>
      </div>

      <div className="row2">
        <div className="field">
          <label>{kind === 'dir' ? '源文件夹路径（空 = 仓库根）' : '源文件路径'}</label>
          <input
            value={pathStr}
            onChange={(e) => setPathStr(e.target.value)}
            placeholder={kind === 'dir' ? 'en/notes' : 'en/Home.md'}
          />
        </div>
        <div className="field">
          <label>分支 / 标签</label>
          <div className="inline">
            {branches.length > 0 ? (
              <select value={ref} onChange={(e) => setRef(e.target.value)}>
                {branchOptions.map((b) => (
                  <option key={b} value={b}>
                    {b}
                  </option>
                ))}
              </select>
            ) : (
              <input value={ref} onChange={(e) => setRef(e.target.value)} placeholder="main" />
            )}
            <button
              className="sm"
              disabled={busy || !owner || !repo}
              onClick={() => fetchBranches(owner.trim(), repo.trim(), ref.trim())}
            >
              拉取分支
            </button>
          </div>
        </div>
      </div>

      {kind === 'dir' && (
        <div className="field">
          <label>包含文件（glob，默认只同步 Markdown）</label>
          <input value={includeGlob} onChange={(e) => setIncludeGlob(e.target.value)} placeholder="**/*.md" />
        </div>
      )}

      <div className="inline" style={{ marginBottom: 12 }}>
        <button className="sm" disabled={busy || !owner || !repo} onClick={doPreview}>
          预览
        </button>
        {filePreview && (
          <span style={{ color: 'var(--fg-dim)', fontSize: 12 }}>
            文件大小 {fmtBytes(filePreview.size)} · 最近 {filePreview.commits.length} 次提交
          </span>
        )}
        {folderPreview && (
          <span style={{ color: 'var(--fg-dim)', fontSize: 12 }}>
            匹配 {folderPreview.total} 个文件{folderPreview.truncated ? '（仓库过大，列表被截断）' : ''}
          </span>
        )}
      </div>
      {filePreview && (
        <div className="preview-box">
          {filePreview.content.slice(0, 1500)}
          {filePreview.content.length > 1500 ? '\n…' : ''}
        </div>
      )}
      {folderPreview && (
        <div className="preview-box">
          {folderPreview.files.slice(0, 40).join('\n')}
          {folderPreview.files.length > 40 ? `\n… 还有 ${folderPreview.files.length - 40} 个` : ''}
        </div>
      )}
        </>
      )}

      <div className="field" style={{ marginTop: 12 }}>
        <label>
          {provider !== 'url' && kind === 'dir'
            ? '目标文件夹（相对 vault 根）'
            : '目标路径（相对 vault 根）'}
        </label>
        <input value={target} onChange={(e) => setTarget(e.target.value)} placeholder="Imported/Home.md" />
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
