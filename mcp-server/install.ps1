[CmdletBinding()]
param(
    [string]$InstallDir = (Join-Path $env:LOCALAPPDATA 'Programs\cndns-resource-mcp'),
    [string]$ClientConfigPath,
    [switch]$Force
)

$ErrorActionPreference = 'Stop'
$sourceDir = [System.IO.Path]::GetFullPath($PSScriptRoot)
$targetDir = [System.IO.Path]::GetFullPath($InstallDir)

$nodeCommand = Get-Command node -ErrorAction Stop
$nodePath = $nodeCommand.Source
$nodeVersion = (& $nodePath -p "process.versions.node").Trim()
$nodeMajor = [int]($nodeVersion.Split('.')[0])
if ($nodeMajor -lt 18) {
    throw "Node.js 18 or newer is required. Found $nodeVersion at $nodePath"
}

$sourcePrefix = $sourceDir.TrimEnd('\', '/') + [System.IO.Path]::DirectorySeparatorChar
$targetPrefix = $targetDir.TrimEnd('\', '/') + [System.IO.Path]::DirectorySeparatorChar
if ($targetDir -ne $sourceDir -and $targetDir.StartsWith($sourcePrefix, [System.StringComparison]::OrdinalIgnoreCase)) {
    throw "InstallDir cannot be inside the package source directory."
}
if ($sourceDir.StartsWith($targetPrefix, [System.StringComparison]::OrdinalIgnoreCase)) {
    throw "InstallDir cannot be a parent of the package source directory."
}

if ($targetDir -ne $sourceDir -and (Test-Path -LiteralPath $targetDir)) {
    $existingItems = @(Get-ChildItem -Force -LiteralPath $targetDir)
    $existingPackage = Join-Path $targetDir 'package.json'
    $owned = $false
    if (Test-Path -LiteralPath $existingPackage) {
        try {
            $owned = ((Get-Content -Raw -LiteralPath $existingPackage | ConvertFrom-Json).name -eq 'cndns-resource-mcp')
        } catch {
            $owned = $false
        }
    }
    if ($existingItems.Count -gt 0 -and -not $owned -and -not $Force) {
        throw "InstallDir is not empty and is not an existing cndns-resource-mcp install: $targetDir. Use -Force to overwrite matching files without removing unrelated files."
    }
}

if ($targetDir -ne $sourceDir) {
    if (-not (Test-Path -LiteralPath $targetDir)) {
        New-Item -ItemType Directory -Path $targetDir | Out-Null
    }
    $items = @(
        'bin', 'src', 'data', 'scripts', 'examples', 'test',
        'package.json', 'README.md', 'LICENSE', 'NOTICE', 'mcp-config.example.json',
        'install.ps1', 'install.sh'
    )
    foreach ($item in $items) {
        $sourceItem = Join-Path $sourceDir $item
        if (Test-Path -LiteralPath $sourceItem) {
            Copy-Item -LiteralPath $sourceItem -Destination $targetDir -Recurse -Force
        }
    }
}

$entryPath = [System.IO.Path]::GetFullPath((Join-Path $targetDir 'bin\cndns-resource-mcp.mjs'))
if (-not (Test-Path -LiteralPath $entryPath)) {
    throw "Installed entry point was not found: $entryPath"
}
& $nodePath --check $entryPath
if ($LASTEXITCODE -ne 0) {
    throw "Node syntax check failed for $entryPath"
}

$server = [ordered]@{
    command = $nodePath
    args = @($entryPath)
    env = [ordered]@{}
}
$mcpConfig = [ordered]@{
    mcpServers = [ordered]@{
        'cndns-resource-mcp' = $server
    }
}
$utf8NoBom = New-Object System.Text.UTF8Encoding($false)
$generatedPath = Join-Path $targetDir 'cndns-resource-mcp.generated.json'
$generatedJson = ($mcpConfig | ConvertTo-Json -Depth 10) + [Environment]::NewLine
[System.IO.File]::WriteAllText($generatedPath, $generatedJson, $utf8NoBom)

$updatedConfig = $null
if ($ClientConfigPath) {
    $configPath = [System.IO.Path]::GetFullPath($ClientConfigPath)
    $configDir = Split-Path -Parent $configPath
    if ($configDir -and -not (Test-Path -LiteralPath $configDir)) {
        New-Item -ItemType Directory -Path $configDir | Out-Null
    }

    $configObject = $null
    if (Test-Path -LiteralPath $configPath) {
        $raw = Get-Content -Raw -LiteralPath $configPath
        if ($raw.Trim()) {
            try {
                $configObject = $raw | ConvertFrom-Json
            } catch {
                throw "Client config is not valid JSON: $configPath. No changes were made."
            }
        } else {
            $configObject = New-Object psobject
        }
        $backupPath = "$configPath.bak.$(Get-Date -Format 'yyyyMMddHHmmss')"
        Copy-Item -LiteralPath $configPath -Destination $backupPath -Force
    } else {
        $configObject = New-Object psobject
    }

    if ($null -eq $configObject) {
        $configObject = New-Object psobject
    }
    if (-not ($configObject.PSObject.Properties.Name -contains 'mcpServers')) {
        $configObject | Add-Member -MemberType NoteProperty -Name 'mcpServers' -Value (New-Object psobject) -Force
    }
    if ($null -eq $configObject.mcpServers) {
        $configObject.mcpServers = New-Object psobject
    }
    $serverObject = [pscustomobject]@{
        command = $nodePath
        args = @($entryPath)
        env = [pscustomobject]@{}
    }
    $configObject.mcpServers | Add-Member -MemberType NoteProperty -Name 'cndns-resource-mcp' -Value $serverObject -Force
    $mergedJson = ($configObject | ConvertTo-Json -Depth 50) + [Environment]::NewLine
    [System.IO.File]::WriteAllText($configPath, $mergedJson, $utf8NoBom)
    $updatedConfig = $configPath
}

[pscustomobject]@{
    Installed = ($targetDir -ne $sourceDir)
    InstallDir = $targetDir
    EntryPoint = $entryPath
    Node = $nodePath
    NodeVersion = $nodeVersion
    GeneratedConfig = $generatedPath
    UpdatedClientConfig = $updatedConfig
    Credentials = 'Not stored. Configure via environment variables or let the server/client ask at runtime.'
} | ConvertTo-Json -Depth 5
