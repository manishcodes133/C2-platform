param([Parameter(Mandatory=$true)][string]$PythonPath)
$ErrorActionPreference = 'Stop'
$PythonPath = (Resolve-Path -LiteralPath $PythonPath).Path
$machineProject = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..\..'))
$machineDirectory = Join-Path $machineProject '.machine-binding'
$machineRunner = Join-Path $PSScriptRoot 'run_machine_identity.ps1'
$machineAgent = Join-Path $PSScriptRoot 'machine_identity_agent.py'
$machineUser = [Security.Principal.WindowsIdentity]::GetCurrent().Name
$machineTaskName = 'C2 Machine Identity'
$machineExisting = Get-ScheduledTask -TaskName $machineTaskName -ErrorAction SilentlyContinue
if ($machineExisting -and -not (($machineExisting.Actions.Arguments -join ' ').Contains($machineRunner))) {
    throw 'A different task already uses the C2 Machine Identity name. Refusing to overwrite it.'
}
# Check hardware availability before persisting a startup task.
& $PythonPath $machineAgent --show-id
if ($LASTEXITCODE -ne 0) { throw 'No usable host hardware UUID.' }
New-Item -ItemType Directory -Force -Path $machineDirectory | Out-Null
& icacls.exe $machineDirectory /inheritance:r /grant:r "${machineUser}:(OI)(CI)F" 'SYSTEM:(OI)(CI)F' | Out-Null
if ($LASTEXITCODE -ne 0) { throw 'Could not restrict helper secret directory.' }
$machineKey = Join-Path $machineDirectory 'agent.key'
if (-not (Test-Path -LiteralPath $machineKey)) {
    $machineRandom = New-Object byte[] 32
    $machineRng = [Security.Cryptography.RandomNumberGenerator]::Create()
    try { $machineRng.GetBytes($machineRandom); [IO.File]::WriteAllBytes($machineKey, $machineRandom) }
    finally { $machineRng.Dispose() }
}
$machineArguments = '-ExecutionPolicy Bypass -NoProfile -NonInteractive -WindowStyle Hidden -File "' + $machineRunner + '" -PythonPath "' + $PythonPath + '"'
$machineAction = New-ScheduledTaskAction -Execute 'powershell.exe' -Argument $machineArguments
$machineTrigger = New-ScheduledTaskTrigger -AtLogOn -User $machineUser
$machinePrincipal = New-ScheduledTaskPrincipal -UserId $machineUser -LogonType Interactive -RunLevel Limited
$machineSettings = New-ScheduledTaskSettingsSet -StartWhenAvailable -RestartCount 3 -RestartInterval (New-TimeSpan -Minutes 1) -ExecutionTimeLimit ([TimeSpan]::Zero) -MultipleInstances IgnoreNew -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries
Register-ScheduledTask -TaskName $machineTaskName -Action $machineAction -Trigger $machineTrigger -Principal $machinePrincipal -Settings $machineSettings -Force | Out-Null
Start-ScheduledTask -TaskName $machineTaskName
Write-Output 'Machine identity helper registered for this Windows user and started. It runs on loopback port 8766.'
