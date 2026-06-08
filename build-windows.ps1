# build-windows.ps1
# 在你的 Windows 机器上一键构建免安装应用包（无需 wine / 交叉编译）。
# 用法（PowerShell）：  ./build-windows.ps1
$ErrorActionPreference = 'Stop'

Write-Host '==> 安装依赖 (npm install)...' -ForegroundColor Cyan
npm install

Write-Host '==> 构建引擎 + CLI...' -ForegroundColor Cyan
npm run build

Write-Host '==> 打包 Windows 应用 (electron-builder zip + portable)...' -ForegroundColor Cyan
npm run dist:win --workspace @obsync/desktop

$release = Join-Path $PSScriptRoot 'packages/desktop/release'
Write-Host ''
Write-Host "==> 完成！产物在： $release" -ForegroundColor Green
Get-ChildItem $release -Filter *.zip | ForEach-Object { Write-Host "    $($_.Name)" }
Get-ChildItem $release -Filter *.exe | ForEach-Object { Write-Host "    $($_.Name)" }
Write-Host ''
Write-Host '提示：要用「系统计划任务」做无人值守定时，请用 zip 解压版（exe 路径稳定）。' -ForegroundColor Yellow
