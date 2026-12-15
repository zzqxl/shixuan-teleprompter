#requires -Version 7.0
[CmdletBinding()]
param(
    [string]$ModelDir,
    [string]$OutputDir
)
Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$version = (Get-Content -Raw -LiteralPath "$root/package.json" | ConvertFrom-Json).version
if ($version -notmatch '^\d+\.\d+\.\d+$') { throw '版本号格式有误。' }
$stem = "shixuan-teleprompter-v$version"
if (!$OutputDir) { $OutputDir = Join-Path $root "dist/v$version" }
$OutputDir = [IO.Path]::GetFullPath($OutputDir, (Get-Location).Path)
if (Test-Path -LiteralPath $OutputDir) {
    throw "输出目录已存在。请用 -OutputDir 指定一个新目录，避免覆盖旧文件。"
}
if ($ModelDir) { $ModelDir = (Resolve-Path -LiteralPath $ModelDir).Path }
$manifest = Get-Content -LiteralPath "$PSScriptRoot/model.json" -Raw | ConvertFrom-Json
$base = "https://huggingface.co/k2-fsa/sherpa-onnx-streaming-zipformer-multi-zh-hans-2023-12-12"
if ($manifest.upstream -cne $base -or $manifest.revision -notmatch '^[0-9a-f]{40}$') { throw '请检查模型来源。' }
$work = Join-Path $root ('dist/build-' + [guid]::NewGuid().ToString('N'))
$desktop = Join-Path $work "$stem-win-x64"
$web = Join-Path $work "$stem-web"
$publish = Join-Path $work 'publish'
New-Item -ItemType Directory -Path $desktop, $web, "$desktop/离线识别", "$desktop/剧本" | Out-Null

Push-Location -LiteralPath $root
try {
    & npm.cmd run build
    if ($LASTEXITCODE -ne 0) { throw '请先执行 npm ci。' }
    & npm.cmd test
    if ($LASTEXITCODE -ne 0) { throw '测试失败。' }
    & dotnet restore ./src/Reader.csproj -r win-x64 --locked-mode
    if ($LASTEXITCODE -ne 0) { throw '.NET 依赖还原失败。' }
    & dotnet publish ./src/Reader.csproj -c Release -r win-x64 --no-restore --self-contained true -o $publish
    if ($LASTEXITCODE -ne 0) { throw 'Windows 构建失败。' }

    foreach ($f in $manifest.files) {
        if ($f.name -notin @('encoder.onnx','decoder.onnx','joiner.onnx','tokens.txt') -or $f.source -notmatch '^[a-zA-Z0-9._-]+\.(onnx|txt)$') { throw '模型文件名有误。' }
        $target = Join-Path "$desktop/离线识别" $f.name
        if ($ModelDir) {
            Copy-Item -LiteralPath (Join-Path $ModelDir $f.name) -Destination $target
        } else {
            $url = "$base/resolve/$($manifest.revision)/$($f.source)"
            Invoke-WebRequest -Uri $url -OutFile $target -MaximumRetryCount 2 -TimeoutSec 240
        }
        if ((Get-FileHash -Algorithm SHA256 -LiteralPath $target).Hash -ne $f.sha256) {
            throw "模型文件校验失败。$($f.name)"
        }
    }
    if ((Get-ChildItem -LiteralPath "$desktop/离线识别" -File).Count -ne 4) { throw '模型不完整。' }
    # Only explicitly named outputs are packaged. Do not copy a working installation.
    Copy-Item -LiteralPath "$publish/是暄念稿器.exe" -Destination $desktop
    Copy-Item -LiteralPath './dist/shixuan-web.html' -Destination $web
    foreach ($folder in @($desktop, $web)) {
        Copy-Item -LiteralPath './LICENSE','./NOTICE','./THIRD_PARTY.md','./docs/快速上手.txt' -Destination $folder
        New-Item -ItemType Directory -Path "$folder/licenses" | Out-Null
        Get-ChildItem -LiteralPath './licenses' -Filter '*.txt' -File | Copy-Item -Destination "$folder/licenses"
    }
    New-Item -ItemType Directory -Path $OutputDir | Out-Null
    $sums = foreach ($folder in @($desktop, $web)) {
        $name = (Split-Path -Leaf $folder) + '.zip'
        $archive = Join-Path $OutputDir $name
        [IO.Compression.ZipFile]::CreateFromDirectory($folder, $archive, [IO.Compression.CompressionLevel]::Optimal, $true, [Text.Encoding]::UTF8)
        $sum = (Get-FileHash -LiteralPath $archive -Algorithm SHA256).Hash.ToLowerInvariant()
        "$sum  $name"
    }
    Set-Content -LiteralPath "$OutputDir/SHA256SUMS.txt" -Encoding ascii -Value $sums
    Write-Output $sums
    Write-Output "输出目录 $OutputDir"
} finally {
    Pop-Location
}
