$csc = "C:\Windows\Microsoft.NET\Framework64\v4.0.30319\csc.exe"
$src = Join-Path $PSScriptRoot "MentalTraceWinApi.cs"
$out = Join-Path $PSScriptRoot "MentalTrace_WinAPI.exe"

& $csc /nologo /platform:x64 /target:winexe /optimize+ `
  /r:System.dll `
  /r:System.Core.dll `
  /r:System.Windows.Forms.dll `
  /r:System.Drawing.dll `
  /r:System.Security.dll `
  /out:$out $src

if ($LASTEXITCODE -ne 0) {
  Write-Error "Build failed with exit code $LASTEXITCODE"
  exit $LASTEXITCODE
}
Write-Host "BUILD_OK: $out ($((Get-Item $out).Length) bytes)"
