param([Parameter(Mandatory = $true)][ValidatePattern('^\d{8}-\d{6}$')][string]$Timestamp)
$ErrorActionPreference = 'Stop'
$Root = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
$GitHistoryRoot = Join-Path $Root '可清理数据\Git历史\.git'
function Invoke-WorkspaceGit([string[]]$GitArguments) {
    if (Test-Path -LiteralPath (Join-Path $GitHistoryRoot 'HEAD') -PathType Leaf) {
        & git "--git-dir=$GitHistoryRoot" "--work-tree=$Root" @GitArguments
    } else {
        & git -C $Root @GitArguments
    }
}
$Baseline = Join-Path $Root 'release\剪辑助手'
$ProgramsInstallRoot = Join-Path $env:LOCALAPPDATA 'Programs\剪辑助手'
$LocalTime = [DateTime]::ParseExact($Timestamp, 'yyyyMMdd-HHmmss', [Globalization.CultureInfo]::InvariantCulture)
$LocalTime = [DateTime]::SpecifyKind($LocalTime, [DateTimeKind]::Unspecified)
$TimeZone = [TimeZoneInfo]::FindSystemTimeZoneById('New Zealand Standard Time')
$Created = [DateTimeOffset]::new($LocalTime, $TimeZone.GetUtcOffset($LocalTime))
$Name = "ClipAssistant-portable-$Timestamp"
$StagingParent = Join-Path $Root '可清理数据\打包暂存'
$StagingRoot = Join-Path $StagingParent $Name
$AppTarget = Join-Path $StagingRoot 'release\剪辑助手'
$ArchiveRoot = Join-Path $Root 'release\archives'
$ArchivePath = Join-Path $ArchiveRoot "$Name.zip"

if (!(Test-Path -LiteralPath (Join-Path $Baseline '剪辑助手.exe') -PathType Leaf)) {
    throw "完整基线安装包不存在：$Baseline"
}
if (!(Test-Path -LiteralPath $StagingParent -PathType Container)) {
    New-Item -ItemType Directory -Force -Path $StagingParent | Out-Null
}
if (Test-Path -LiteralPath $StagingRoot) { throw "打包暂存目录已存在：$StagingRoot" }
if (Test-Path -LiteralPath $ArchivePath) { throw "版本压缩包已存在：$ArchivePath" }

$AllowedStageRoot = [IO.Path]::GetFullPath($StagingParent).TrimEnd('\') + '\'
$ResolvedStage = [IO.Path]::GetFullPath($StagingRoot)
if (!$ResolvedStage.StartsWith($AllowedStageRoot, [StringComparison]::OrdinalIgnoreCase)) {
    throw '拒绝在指定打包暂存目录之外创建文件。'
}

New-Item -ItemType Directory -Force -Path (Split-Path $AppTarget -Parent), $ArchiveRoot | Out-Null
Copy-Item -LiteralPath $Baseline -Destination $AppTarget -Recurse -Force
Copy-Item -LiteralPath (Join-Path $Root '安装剪辑助手.bat') -Destination $StagingRoot -Force
Copy-Item -LiteralPath (Join-Path $Root '安装剪辑助手.ps1') -Destination $StagingRoot -Force
$PrivatePackageFiles = @(Get-ChildItem -LiteralPath $AppTarget -Recurse -File | Where-Object {
    $_.FullName -match '[\\/]credential-seed[\\/]' -or
    $_.FullName -match '[\\/]user-seed[\\/]' -or
    $_.Name -in @('canva-page-audit.json','custom-colors.json','Canva本地页面信息.html','Canva本地页面信息.md')
})
if ($PrivatePackageFiles.Count -gt 0) {
    throw ("拒绝打包本机凭据种子或用户缓存：" + ($PrivatePackageFiles.FullName -join '; '))
}

$PortableExecutables = @(Get-ChildItem -LiteralPath $AppTarget -File -Filter '*.exe')
if ($PortableExecutables.Count -ne 1 -or $PortableExecutables[0].Name -ne '剪辑助手.exe') {
    throw '便携版启动器预检失败：release\剪辑助手 目录必须只包含主程序 EXE。'
}

$LauncherLines = @(
    '@echo off',
    'setlocal',
    'chcp 65001 >nul',
    'set "APP="',
    'for %%F in ("%~dp0release\*\*.exe") do if exist "%%~fF" set "APP=%%~fF"',
    'if not defined APP (',
    '  echo Application executable not found. Fully extract the archive first.',
    '  pause',
    '  exit /b 1',
    ')',
    'start "" "%APP%"',
    'endlocal'
)
$LauncherText = $LauncherLines -join "`r`n"
if ($LauncherText -match '[^\x00-\x7F]') {
    throw '便携版启动器必须使用 ASCII 安全路径。'
}
[IO.File]::WriteAllText((Join-Path $StagingRoot '启动剪辑助手.bat'), $LauncherText + "`r`n", [Text.Encoding]::ASCII)

$Readme = @"
剪辑助手便携版 $Timestamp

快速启动
1. 完整解压本压缩包，不要只提取 exe 文件。
2. 双击“启动剪辑助手.bat”，或直接运行 release\剪辑助手\剪辑助手.exe。

安装到本机
双击“安装剪辑助手.bat”。安装后可从开始菜单启动。

说明
- 本包包含完整 Windows x64 运行文件、内置素材和模型，无需安装 Python。
- 单独保留整个解压目录即可作为便携版使用。
- 工程、个人设置、API 凭据和本机缓存不包含在程序包中；首次使用 AI 服务需在本机配置自己的 API 凭据。
- 版本包名中的时间为新西兰当地时间。
"@
[IO.File]::WriteAllText((Join-Path $StagingRoot '使用说明.txt'), $Readme, [Text.Encoding]::UTF8)

$AppHash = (Get-FileHash -LiteralPath (Join-Path $AppTarget '剪辑助手.exe') -Algorithm SHA256).Hash
$SourceCommit = 'unavailable'
try {
    $GitCommitOutput = @(Invoke-WorkspaceGit -GitArguments @('rev-parse','HEAD') 2>$null)
    if ($LASTEXITCODE -eq 0 -and $GitCommitOutput.Count -gt 0) {
        $SourceCommit = $GitCommitOutput[-1].Trim()
    }
} catch { }
$Files = Get-ChildItem -LiteralPath $StagingRoot -Recurse -File
$Manifest = [ordered]@{
    version = $Name
    createdAtPacificAuckland = $Created.ToString('yyyy-MM-dd HH:mm:ss zzz')
    sourceCommit = $SourceCommit
    executableSha256 = $AppHash
    packagedFileCount = $Files.Count + 1
    executable = 'release/剪辑助手/剪辑助手.exe'
    portableStart = '启动剪辑助手.bat'
    install = '安装剪辑助手.bat'
    userProjectDataIncluded = $false
    personalCredentialsIncluded = $false
    localSeedAndCacheDataIncluded = $false
    nodeVersion = (& (Join-Path $AppTarget '剪辑助手内核\runtime\node\node.exe') --version).Trim()
    undiciVersion = (& (Join-Path $AppTarget '剪辑助手内核\runtime\node\node.exe') -p 'process.versions.undici').Trim()
}
$Manifest | ConvertTo-Json -Depth 4 | Set-Content -LiteralPath (Join-Path $StagingRoot '版本清单.json') -Encoding UTF8

Add-Type -AssemblyName System.IO.Compression.FileSystem
[IO.Compression.ZipFile]::CreateFromDirectory(
    $StagingRoot,
    $ArchivePath,
    [IO.Compression.CompressionLevel]::Optimal,
    $false
)

$Zip = [IO.Compression.ZipFile]::OpenRead($ArchivePath)
try {
    $FileEntries = @($Zip.Entries | Where-Object {
        !$_.FullName.EndsWith('/') -and !$_.FullName.EndsWith([string][char]92)
    })
    $ExpectedCount = (Get-ChildItem -LiteralPath $StagingRoot -Recurse -File | Measure-Object).Count
    if ($FileEntries.Count -ne $ExpectedCount) {
        throw "压缩包文件数校验失败：$($FileEntries.Count) / $ExpectedCount"
    }
    $ForbiddenEntries = @($FileEntries | Where-Object {
        $_.FullName -match '[\\/]credential-seed[\\/]' -or
        $_.FullName -match '[\\/]user-seed[\\/]' -or
        [IO.Path]::GetFileName($_.FullName) -in @('canva-page-audit.json','custom-colors.json','Canva本地页面信息.html','Canva本地页面信息.md')
    })
    if ($ForbiddenEntries.Count -gt 0) {
        throw ("压缩包安全复检失败，包含本机种子/缓存文件：" + (($ForbiddenEntries | ForEach-Object FullName) -join '; '))
    }
    foreach ($Entry in $FileEntries) {
        $Stream = $Entry.Open()
        try { $Stream.CopyTo([IO.Stream]::Null) } finally { $Stream.Dispose() }
    }
} finally { $Zip.Dispose() }

$ArchiveHash = (Get-FileHash -LiteralPath $ArchivePath -Algorithm SHA256).Hash
[IO.File]::WriteAllText(
    "$ArchivePath.sha256",
    "$ArchiveHash  $([IO.Path]::GetFileName($ArchivePath))`r`n",
    [Text.Encoding]::ASCII
)

$ResolvedStage = [IO.Path]::GetFullPath($StagingRoot)
if (!$ResolvedStage.StartsWith($AllowedStageRoot, [StringComparison]::OrdinalIgnoreCase)) {
    throw '拒绝清理打包暂存目录之外的路径。'
}
Remove-Item -LiteralPath $ResolvedStage -Recurse -Force

$InstalledHash = $null
$InstalledExe = Join-Path $ProgramsInstallRoot '剪辑助手.exe'
if (Test-Path -LiteralPath $InstalledExe -PathType Leaf) {
    $InstalledHash = (Get-FileHash -LiteralPath $InstalledExe -Algorithm SHA256).Hash
}
[pscustomobject]@{
    Name = $Name
    ArchivePath = $ArchivePath
    Files = $FileEntries.Count
    ArchiveMB = [math]::Round((Get-Item -LiteralPath $ArchivePath).Length / 1MB, 1)
    ArchiveSha256 = $ArchiveHash
    ExecutableSha256 = $AppHash
    InstalledVersionMatches = ($InstalledHash -eq $AppHash)
    SourceCommit = $SourceCommit
} | Format-List
