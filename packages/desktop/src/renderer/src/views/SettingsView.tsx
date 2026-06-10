import { useState } from 'react';
import { api } from '../api';
import type { Settings } from '@obsync/engine';
import type { SecretStatus, ScheduleStatus, AppInfo } from '../../../shared/contract';

export function SettingsView(props: {
  settings: Settings;
  secret: SecretStatus;
  schedule: ScheduleStatus;
  appInfo: AppInfo;
  onChanged: () => Promise<void> | void;
  showToast: (msg: string, cls?: string) => void;
}) {
  const [s, setS] = useState<Settings>(structuredClone(props.settings));
  const [token, setToken] = useState('');
  const [llmKey, setLlmKey] = useState('');
  const [busy, setBusy] = useState(false);

  const update = (fn: (d: Settings) => void) => {
    const d = structuredClone(s);
    fn(d);
    setS(d);
  };

  const saveSettings = async () => {
    setBusy(true);
    try {
      await api.saveSettings(s);
      await props.onChanged();
      props.showToast('设置已保存', 'ok');
    } catch (e) {
      props.showToast((e as Error).message, 'err');
    } finally {
      setBusy(false);
    }
  };

  const pickVault = async () => {
    const p = await api.pickVaultFolder();
    if (!p) return;
    const next = structuredClone(s);
    next.vaultRoot = p;
    setS(next);
    try {
      await api.saveSettings(next); // 选完即保存，给即时反馈
      await props.onChanged();
      props.showToast('已选择并保存 vault 目录', 'ok');
    } catch (e) {
      props.showToast((e as Error).message, 'err');
    }
  };
  const saveToken = async () => {
    await api.setGithubToken(token || null);
    setToken('');
    await props.onChanged();
    props.showToast('GitHub 令牌已保存', 'ok');
  };
  const testToken = async () => {
    const r = await api.testGithubToken();
    props.showToast(r.ok ? `令牌有效：${r.login ?? '(匿名限流)'}` : `失败：${r.error}`, r.ok ? 'ok' : 'err');
  };
  const saveLlmKey = async () => {
    await api.setLlmApiKey(llmKey || null);
    setLlmKey('');
    await props.onChanged();
    props.showToast('已保存 API Key', 'ok');
  };
  const registerTask = async () => {
    const r = await api.registerSchtask();
    props.showToast(r.message, r.ok ? 'ok' : 'err');
    await props.onChanged();
  };
  const unregisterTask = async () => {
    const r = await api.unregisterSchtask();
    props.showToast(r.message, r.ok ? 'ok' : 'err');
    await props.onChanged();
  };
  const toggleAutostart = async (enabled: boolean) => {
    const r = await api.setOpenAtLogin(enabled); // OS action, applies immediately
    props.showToast(r.message, r.ok ? 'ok' : 'err');
    await props.onChanged();
  };

  return (
    <div>
      <div className="card">
        <h4>Obsidian Vault</h4>
        <div className="field">
          <label>vault 根目录（本地文件夹）</label>
          <div className="inline">
            <input
              type="text"
              value={s.vaultRoot}
              onChange={(e) => update((d) => (d.vaultRoot = e.target.value))}
              placeholder="C:\\Users\\you\\ObsidianVault"
            />
            <button onClick={pickVault}>选择…</button>
          </div>
        </div>
      </div>

      <div className="card">
        <h4>GitHub 鉴权</h4>
        <div className="sub">
          用于私有源仓库、提高限流、以及回推。当前：
          {props.secret.hasGithubToken ? '已设置令牌' : '未设置'} · 加密存储：
          {props.secret.encryptionAvailable ? '可用 (DPAPI)' : '不可用，将以明文保存'}
        </div>
        <div className="field">
          <label>Personal Access Token（repo 权限）</label>
          <div className="inline">
            <input
              type="password"
              value={token}
              onChange={(e) => setToken(e.target.value)}
              placeholder={props.secret.hasGithubToken ? '••••（已保存，输入可覆盖）' : 'ghp_...'}
            />
            <button onClick={saveToken}>保存</button>
            <button onClick={testToken}>测试</button>
          </div>
          <div className="hint">
            令牌只保存在本机。
            <a
              style={{ cursor: 'pointer', color: 'var(--accent)' }}
              onClick={() => void api.openExternal('https://github.com/settings/tokens')}
            >
              {' '}
              去 GitHub 生成 →
            </a>
          </div>
        </div>
      </div>

      <div className="card">
        <h4>回推私有仓库</h4>
        <label className="checkbox" style={{ marginBottom: 10 }}>
          <input
            type="checkbox"
            checked={s.pushBack.enabled}
            onChange={(e) => update((d) => (d.pushBack.enabled = e.target.checked))}
          />
          启用回推（把同步结果推送到你自己的私有仓库做备份/发布）
        </label>
        <div className="row2">
          <div className="field">
            <label>owner</label>
            <input value={s.pushBack.owner} onChange={(e) => update((d) => (d.pushBack.owner = e.target.value))} />
          </div>
          <div className="field">
            <label>repo</label>
            <input value={s.pushBack.repo} onChange={(e) => update((d) => (d.pushBack.repo = e.target.value))} />
          </div>
        </div>
        <div className="row2">
          <div className="field">
            <label>分支</label>
            <input value={s.pushBack.branch} onChange={(e) => update((d) => (d.pushBack.branch = e.target.value))} />
          </div>
          <div className="field">
            <label>路径前缀（可选）</label>
            <input
              value={s.pushBack.pathPrefix}
              onChange={(e) => update((d) => (d.pushBack.pathPrefix = e.target.value))}
              placeholder="synced/"
            />
          </div>
        </div>
      </div>

      <div className="card">
        <h4>AI 摘要（OpenAI 兼容）</h4>
        <label className="checkbox" style={{ marginBottom: 10 }}>
          <input
            type="checkbox"
            checked={s.llm.enabled}
            onChange={(e) => update((d) => (d.llm.enabled = e.target.checked))}
          />
          启用摘要（对每个开启「摘要」的文件，整理上游变更）
        </label>
        <div className="row2">
          <div className="field">
            <label>Base URL</label>
            <input
              value={s.llm.baseURL}
              onChange={(e) => update((d) => (d.llm.baseURL = e.target.value))}
              placeholder="https://api.openai.com/v1"
            />
          </div>
          <div className="field">
            <label>模型</label>
            <input value={s.llm.model} onChange={(e) => update((d) => (d.llm.model = e.target.value))} placeholder="gpt-4o-mini" />
          </div>
        </div>
        <div className="row2">
          <div className="field">
            <label>摘要写入位置</label>
            <select
              value={s.llm.summaryPlacement}
              onChange={(e) => update((d) => (d.llm.summaryPlacement = e.target.value as Settings['llm']['summaryPlacement']))}
            >
              <option value="callout">Callout 块（文件顶部）</option>
              <option value="frontmatter">Frontmatter 字段</option>
              <option value="sibling">单独 .summary.md 文件</option>
            </select>
          </div>
          <div className="field">
            <label>API Key（当前：{props.secret.hasLlmApiKey ? '已设置' : '未设置'}）</label>
            <div className="inline">
              <input
                type="password"
                value={llmKey}
                onChange={(e) => setLlmKey(e.target.value)}
                placeholder={props.secret.hasLlmApiKey ? '••••' : 'sk-...'}
              />
              <button onClick={saveLlmKey}>保存</button>
            </div>
          </div>
        </div>
        <div className="hint">api.openai.com 不可达时，可填兼容接口的 Base URL（自建网关 / 代理 / 第三方）。</div>
      </div>

      <div className="card">
        <h4>定时检测与自动更新</h4>
        <div className="sub">
          按间隔自动检测每个追踪项的上游是否有更新，有更新就自动同步进 vault（文件夹会用一次列表高效判断、只下载有变化的文件）。应用启动约 10 秒后也会先检测一次；有更新时弹系统通知。
        </div>
        <label className="checkbox" style={{ marginBottom: 10 }}>
          <input
            type="checkbox"
            checked={s.schedule.residentEnabled}
            onChange={(e) => update((d) => (d.schedule.residentEnabled = e.target.checked))}
          />
          应用常驻时按间隔自动检测并同步
        </label>
        <div className="field" style={{ maxWidth: 240 }}>
          <label>间隔（分钟）</label>
          <input
            type="number"
            min={1}
            value={s.schedule.residentIntervalMinutes}
            onChange={(e) => update((d) => (d.schedule.residentIntervalMinutes = Number(e.target.value) || 60))}
          />
        </div>
        <label className="checkbox" style={{ marginTop: 6 }}>
          <input
            type="checkbox"
            checked={props.schedule.openAtLogin}
            disabled={!props.schedule.openAtLoginSupported}
            onChange={(e) => void toggleAutostart(e.target.checked)}
          />
          开机自启动（登录后静默进系统托盘，按上面的间隔后台同步）
          {props.schedule.openAtLoginSupported ? '' : ' — 当前系统不支持'}
        </label>
        <div className="hint">开关即时生效，无需点「保存设置」。</div>
        <hr style={{ borderColor: 'var(--border)', opacity: 0.4 }} />
        <div className="sub">
          系统计划任务（Windows）：关掉界面 / 重启后也能到点自动跑（运行 {'<app> --sync-once'}）。
          {props.schedule.schtasksSupported ? '' : ' 当前系统不支持。'}
        </div>
        <div className="row3">
          <div className="field">
            <label>频率</label>
            <select
              value={s.schedule.schtasksFrequency}
              onChange={(e) => update((d) => (d.schedule.schtasksFrequency = e.target.value as Settings['schedule']['schtasksFrequency']))}
            >
              <option value="DAILY">每天</option>
              <option value="HOURLY">每小时</option>
              <option value="MINUTE">每 N 分钟</option>
              <option value="ONLOGON">登录时</option>
            </select>
          </div>
          <div className="field">
            <label>间隔 MO（分 / 时）</label>
            <input
              type="number"
              min={1}
              value={s.schedule.schtasksModifier}
              onChange={(e) => update((d) => (d.schedule.schtasksModifier = Number(e.target.value) || 1))}
            />
          </div>
          <div className="field">
            <label>时间（每天，HH:mm）</label>
            <input
              value={s.schedule.schtasksTime}
              onChange={(e) => update((d) => (d.schedule.schtasksTime = e.target.value))}
              placeholder="08:00"
            />
          </div>
        </div>
        <div className="inline">
          <span className={`badge ${props.schedule.schtasksRegistered ? 'ok' : 'muted'}`}>
            {props.schedule.schtasksRegistered ? '已注册计划任务' : '未注册'}
          </span>
          <button disabled={!props.schedule.schtasksSupported} onClick={registerTask}>
            注册 / 更新计划任务
          </button>
          <button disabled={!props.schedule.schtasksSupported} onClick={unregisterTask}>
            删除计划任务
          </button>
        </div>
        <div className="hint">改完频率 / 时间后，先「保存设置」，再点「注册 / 更新计划任务」。</div>
      </div>

      <div className="card">
        <h4>关于</h4>
        <div className="sub">
          版本 {props.appInfo.version} · 平台 {props.appInfo.platform}
        </div>
        <div className="field">
          <label>数据目录（设置 / 清单 / 快照 / 日志）</label>
          <div className="inline">
            <input readOnly value={props.appInfo.dataDir} />
            <button onClick={() => void api.openDataDir()}>打开</button>
          </div>
        </div>
      </div>

      <div
        className="inline"
        style={{ justifyContent: 'flex-end', position: 'sticky', bottom: 0, padding: '10px 0', background: 'var(--bg)' }}
      >
        <button className="primary" disabled={busy} onClick={saveSettings}>
          {busy ? '保存中…' : '保存设置'}
        </button>
      </div>
    </div>
  );
}
