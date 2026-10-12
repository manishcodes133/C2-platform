param([Parameter(Mandatory=$true)][string]$PythonPath)
$ErrorActionPreference = 'Stop'
$machineProject = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..\..'))
$machineAgent = Join-Path $PSScriptRoot 'machine_identity_agent.py'
$machineKey = Join-Path $machineProject '.machine-binding\agent.key'
$machineProcess = Start-Process -FilePath $PythonPath -ArgumentList @(('"' + $machineAgent + '"'), '--secret-file', ('"' + $machineKey + '"')) -WindowStyle Hidden -PassThru -Wait
exit $machineProcess.ExitCode
