[CmdletBinding()]
param(
    [Parameter(Mandatory = $true)]
    [string]$TargetDir,
    [switch]$Force
)

$ErrorActionPreference = 'Stop'
$sourceDir = [System.IO.Path]::GetFullPath((Join-Path $PSScriptRoot 'skill\cndns-resource-skill'))
$targetDir = [System.IO.Path]::GetFullPath($TargetDir)

if (-not (Test-Path -LiteralPath (Join-Path $sourceDir 'SKILL.md'))) {
    throw "Source Skill is incomplete: $sourceDir"
}
if ((Split-Path -Leaf $targetDir) -ne 'cndns-resource-skill') {
    throw "TargetDir must be the exact skill folder and end with 'cndns-resource-skill': $targetDir"
}
if ($targetDir -eq $sourceDir) {
    throw "TargetDir is already the source Skill directory."
}

if (Test-Path -LiteralPath $targetDir) {
    $items = @(Get-ChildItem -Force -LiteralPath $targetDir)
    $targetSkill = Join-Path $targetDir 'SKILL.md'
    $owned = $false
    if (Test-Path -LiteralPath $targetSkill) {
        try {
            $owned = [bool](Select-String -LiteralPath $targetSkill -Pattern '^name:\s*cndns-resource-skill\s*$' -Quiet)
        } catch {
            $owned = $false
        }
    }
    if ($items.Count -gt 0 -and -not $owned -and -not $Force) {
        throw "TargetDir is not empty and does not contain an existing cndns-resource-skill. Use -Force only after verifying the target: $targetDir"
    }
} else {
    New-Item -ItemType Directory -Path $targetDir | Out-Null
}

foreach ($item in @('SKILL.md', 'LICENSE', 'NOTICE', 'agents', 'scripts', 'references')) {
    Copy-Item -LiteralPath (Join-Path $sourceDir $item) -Destination $targetDir -Recurse -Force
}

[pscustomobject]@{
    Installed = $true
    SkillName = 'cndns-resource-skill'
    Source = $sourceDir
    Target = $targetDir
    Entry = Join-Path $targetDir 'SKILL.md'
} | ConvertTo-Json -Depth 4
