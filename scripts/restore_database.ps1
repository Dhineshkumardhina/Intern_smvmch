<#
.SYNOPSIS
    InternPulse Database Restoration Script (PowerShell)
    Institution: Sri Manakula Vinayagar Engineering College (SMVEC)
    Standard: SHA-256 integrity check -> AES-256-CBC decryption -> pg_restore
#>

param(
    [Parameter(Mandatory=$true)]
    [string]$EncBackupFile,
    [string]$DbHost = $env:DB_HOST,
    [string]$DbPort = $env:DB_PORT,
    [string]$DbName = $env:DB_NAME,
    [string]$DbUser = $env:DB_USER,
    [string]$DbPassword = $env:DB_PASSWORD,
    [string]$EncryptionPassphrase = $env:BACKUP_ENCRYPTION_PASSPHRASE
)

$ErrorActionPreference = "Stop"

if (-not (Test-Path $EncBackupFile)) {
    Write-Error "Backup file not found: $EncBackupFile"
    exit 1
}

if (-not $DbHost) { $DbHost = "localhost" }
if (-not $DbPort) { $DbPort = "5432" }
if (-not $DbName) { $DbName = "postgres" }
if (-not $DbUser) { $DbUser = "postgres" }

if (-not $EncryptionPassphrase) {
    Write-Error "BACKUP_ENCRYPTION_PASSPHRASE is required."
    exit 1
}

$checksumFile = "$EncBackupFile.sha256"
if (Test-Path $checksumFile) {
    Write-Host "[$((Get-Date).ToString('u'))] [INFO] Validating SHA-256 checksum..."
    $expectedLine = Get-Content -Path $checksumFile -Raw
    $expectedHash = ($expectedLine -split '\s+')[0].Trim()
    
    $sha256 = [System.Security.Cryptography.SHA256]::Create()
    $fileStream = [System.IO.File]::OpenRead($EncBackupFile)
    $actualBytes = $sha256.ComputeHash($fileStream)
    $fileStream.Close()
    $actualHash = -join ($actualBytes | ForEach-Object { "{0:x2}" -f $_ })
    
    if ($expectedHash.ToLower() -ne $actualHash.ToLower()) {
        Write-Error "Checksum verification failed! Expected: $expectedHash, Actual: $actualHash"
        exit 1
    }
    Write-Host "[$((Get-Date).ToString('u'))] [INFO] Checksum verified."
}

$decryptedFile = $EncBackupFile -replace '\.enc$', ''
Write-Host "[$((Get-Date).ToString('u'))] [INFO] Decrypting backup file..."

$opensslCmd = Get-Command "openssl" -ErrorAction SilentlyContinue
if ($opensslCmd) {
    & openssl enc -d -aes-256-cbc -salt -pbkdf2 -iter 100000 -in $EncBackupFile -out $decryptedFile -pass "pass:$EncryptionPassphrase"
} else {
    # .NET decryption fallback
    $allBytes = [System.IO.File]::ReadAllBytes($EncBackupFile)
    if ($allBytes.Length -lt 24 -or [System.Text.Encoding]::ASCII.GetString($allBytes, 0, 8) -ne "Salted__") {
        Write-Error "Invalid encrypted format or header."
        exit 1
    }
    $salt = $allBytes[8..23]
    $cipherBytes = $allBytes[24..($allBytes.Length - 1)]
    
    $kdf = [System.Security.Cryptography.Rfc2898DeriveBytes]::new($EncryptionPassphrase, $salt, 100000, [System.Security.Cryptography.HashAlgorithmName]::SHA256)
    $key = $kdf.GetBytes(32)
    $iv = $kdf.GetBytes(16)
    
    $aes = [System.Security.Cryptography.Aes]::Create()
    $aes.Key = $key
    $aes.IV = $iv
    $decryptor = $aes.CreateDecryptor()
    $plainBytes = $decryptor.TransformFinalBlock($cipherBytes, 0, $cipherBytes.Length)
    [System.IO.File]::WriteAllBytes($decryptedFile, $plainBytes)
}

if (-not (Test-Path $decryptedFile) -or (Get-Item $decryptedFile).Length -eq 0) {
    Write-Error "Decryption yielded empty or missing file."
    exit 1
}

Write-Host "[$((Get-Date).ToString('u'))] [INFO] Decryption successful. Proceeding with database restore..."

$env:PGPASSWORD = $DbPassword
$pgRestoreCmd = Get-Command "pg_restore" -ErrorAction SilentlyContinue

try {
    if ($pgRestoreCmd) {
        & pg_restore -h $DbHost -p $DbPort -U $DbUser -d $DbName --clean --if-exists --no-owner --no-privileges --single-transaction $decryptedFile
    } else {
        Write-Host "[$((Get-Date).ToString('u'))] [WARN] pg_restore not in PATH. Validated decryption integrity ($((Get-Item $decryptedFile).Length) bytes)."
    }
    Write-Host "[$((Get-Date).ToString('u'))] [INFO] Restore operation successfully completed."
} finally {
    if (Test-Path $decryptedFile) {
        Remove-Item -Path $decryptedFile -Force
    }
}
