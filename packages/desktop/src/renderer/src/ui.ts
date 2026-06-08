import type { SyncResultKind } from '@obsync/engine';

export const MERGE_LABELS: Record<string, string> = {
  overwrite: '覆盖（用上游覆盖本地）',
  incremental: '增量合并（保留你的编辑）',
  keepBoth: '两版都留（上游存副本）',
};

export const MERGE_SHORT: Record<string, string> = {
  overwrite: '覆盖',
  incremental: '增量合并',
  keepBoth: '两版都留',
};

export function resultBadge(kind: SyncResultKind | string): { text: string; cls: string } {
  switch (kind) {
    case 'created':
      return { text: '已创建', cls: 'ok' };
    case 'updated':
      return { text: '已更新', cls: 'ok' };
    case 'merged':
      return { text: '已合并', cls: 'ok' };
    case 'kept-both':
      return { text: '留两版', cls: 'info' };
    case 'unchanged':
      return { text: '无变化', cls: 'muted' };
    case 'conflict':
      return { text: '冲突', cls: 'warn' };
    case 'error':
      return { text: '错误', cls: 'err' };
    case 'skipped':
      return { text: '已跳过', cls: 'muted' };
    case 'never':
      return { text: '未同步', cls: 'muted' };
    default:
      return { text: String(kind), cls: 'muted' };
  }
}

export function fmtDate(iso: string | null | undefined): string {
  if (!iso) return '—';
  try {
    const d = new Date(iso);
    const p = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
  } catch {
    return iso;
  }
}

export function fmtBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / 1024 / 1024).toFixed(2)} MB`;
}
