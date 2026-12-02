<#
.SYNOPSIS
    StaffHub live security tests (SEC-01 .. SEC-18) - runs real HTTP requests against the site.

.DESCRIPTION
    Works in Windows PowerShell 5.1 and PowerShell 7. Uses curl.exe (ships with Windows 10/11)
    for every request so that error status codes (401/403/404/413/415) are read directly and
    multipart file uploads are easy.

    The script:
      * logs in as the three demo accounts (HR, Samira, Bilal),
      * creates ONE temporary leave request for Samira (with an XSS-looking reason),
      * tries the attacks against it, and
      * deletes that leave request again at the end (the stored file is deleted with it).

    LOGIN BUDGET NOTE: the server allows 10 FAILED login attempts per IP address per 15 minutes
    (successful logins do not count). This script makes only 2 failed attempts, so it is safe to run
    before the demo. Only -IncludeBruteForce triggers the lockout (429) - never use it right before presenting.

.PARAMETER BaseUrl
    Site to test. Default: the live Vercel deployment.

.PARAMETER IncludeBruteForce
    Also run SEC-17 (11 wrong logins -> 429). WARNING: this locks logins from YOUR IP for
    15 minutes. Never use it shortly before the live demo.

.PARAMETER OutFile
    Optional path of a text file to save the results table (good as evidence).

.EXAMPLE
    powershell -ExecutionPolicy Bypass -File .\live-security-tests.ps1
.EXAMPLE
    powershell -ExecutionPolicy Bypass -File .\live-security-tests.ps1 -BaseUrl http://127.0.0.1:3000 -OutFile results.txt
#>
[CmdletBinding()]
param(
    [string]$BaseUrl = "https://ssd-sable.vercel.app",
    [switch]$IncludeBruteForce,
    [string]$OutFile
)

$ErrorActionPreference = "Stop"
$BaseUrl = $BaseUrl.TrimEnd("/")

$HrEmail       = "hr@staffhub.example"
$HrPassword    = "StaffHubAdmin!2026"
$SamiraEmail   = "samira.malik@staffhub.example"
$BilalEmail    = "bilal.ahmed@staffhub.example"
$UserPassword  = "StaffHubUser!2026"
$XssPayload    = "<img src=x onerror=alert(1)>"
$SqliPayload   = "' OR '1'='1' --"

$curl = (Get-Command curl.exe -ErrorAction SilentlyContinue)
if (-not $curl) { Write-Host "curl.exe was not found. It ships with Windows 10/11 (C:\Windows\System32\curl.exe)." -ForegroundColor Red; exit 2 }
$curl = $curl.Source

$work = Join-Path ([IO.Path]::GetTempPath()) ("staffhub-sec-" + [Guid]::NewGuid().ToString("N"))
New-Item -ItemType Directory -Path $work | Out-Null
$utf8 = New-Object System.Text.UTF8Encoding($false)
$script:extraCurlArgs = @()
$script:results = New-Object System.Collections.ArrayList
$script:counter = 0

# ---------------------------------------------------------------- helpers

function Invoke-Http {
    param(
        [string]$Method = "GET",
        [string]$Path,
        [string]$Json,                 # JSON body text (sent from a file to avoid PS 5.1 quoting bugs)
        [string]$Token,                # value of the staffhub_session cookie
        [string]$Origin,               # optional Origin header
        [string]$FilePath,             # optional file to upload as multipart field "file"
        [string]$FileName              # optional filename to send for the upload
    )
    $script:counter++
    $hdr  = Join-Path $work ("h{0}.txt" -f $script:counter)
    $body = Join-Path $work ("b{0}.txt" -f $script:counter)
    $cargs = @("-s", "-S", "-X", $Method, "-D", $hdr, "-o", $body, "-w", "%{http_code}", "-H", "Expect:")
    $cargs += $script:extraCurlArgs
    if ($Token)  { $cargs += @("-H", "Cookie: staffhub_session=$Token") }
    if ($Origin) { $cargs += @("-H", "Origin: $Origin") }
    if ($Json) {
        $jf = Join-Path $work ("j{0}.json" -f $script:counter)
        [IO.File]::WriteAllText($jf, $Json, $utf8)
        $cargs += @("-H", "Content-Type: application/json", "--data-binary", "@$jf")
    }
    if ($FilePath) {
        $form = "file=@$FilePath"
        if ($FileName) { $form += ";filename=$FileName" }
        $form += ";type=application/pdf"
        $cargs += @("-F", $form)
    }
    $cargs += ($BaseUrl + $Path)
    $code = & $curl @cargs 2>$null
    $exit = $LASTEXITCODE
    $headers = if (Test-Path $hdr) { [IO.File]::ReadAllText($hdr) } else { "" }
    $text = if (Test-Path $body) { [IO.File]::ReadAllText($body) } else { "" }
    $parsed = $null
    try { if ($text.Trim().StartsWith("{")) { $parsed = $text | ConvertFrom-Json } } catch { }
    $status = 0
    [int]::TryParse(("" + $code).Trim(), [ref]$status) | Out-Null
    return [pscustomobject]@{ Status = $status; Headers = $headers; Body = $text; Json = $parsed; CurlExit = $exit }
}

function Get-Header([string]$Headers, [string]$Name) {
    $m = [regex]::Matches($Headers, "(?im)^" + [regex]::Escape($Name) + ":\s*(.+?)\s*$")
    if ($m.Count -gt 0) { return $m[$m.Count - 1].Groups[1].Value }
    return ""
}

function Get-SessionToken($Response) {
    $m = [regex]::Match($Response.Headers, "(?im)^set-cookie:\s*staffhub_session=([^;\s]*)")
    if ($m.Success) { return $m.Groups[1].Value }
    return ""
}

function Add-Result([string]$Id, [string]$Test, [string]$Expected, [string]$Actual, [bool]$Pass, [string]$Note = "") {
    [void]$script:results.Add([pscustomobject]@{ Id = $Id; Test = $Test; Expected = $Expected; Actual = $Actual; Pass = $Pass; Note = $Note })
    $colour = if ($Pass) { "Green" } else { "Red" }
    $verdict = if ($Pass) { "PASS" } else { "FAIL" }
    Write-Host ("  {0,-7} {1,-4} {2}" -f $Id, $verdict, $Test) -ForegroundColor $colour
}

function Test-Status([string]$Id, [string]$Test, [int]$Expected, $Response, [string]$Extra = "") {
    $actual = "$($Response.Status)"
    if ($Response.Json -and $Response.Json.error) { $actual += " " + $Response.Json.error }
    $note = ""
    if ($Response.Status -eq 0) { $note = "no response (curl exit $($Response.CurlExit))" }
    Add-Result $Id $Test ("$Expected" + $Extra) $actual ($Response.Status -eq $Expected) $note
}

function Login([string]$Email, [string]$Password) {
    $body = @{ email = $Email; password = $Password } | ConvertTo-Json -Compress
    return Invoke-Http -Method POST -Path "/api/auth/login" -Json $body
}

function Shorten([string]$Text, [int]$Max) {
    if ($null -eq $Text) { return "" }
    $t = ($Text -replace "\s+", " ").Trim()
    if ($t.Length -le $Max) { return $t }
    return $t.Substring(0, $Max - 3) + "..."
}

# ---------------------------------------------------------------- test files

$smallPdf = Join-Path $work "leave-note.pdf"
[IO.File]::WriteAllText($smallPdf, "%PDF-1.4`n1 0 obj <<>> endobj`ntrailer <<>>`n%%EOF`n", $utf8)

$fakePdf = Join-Path $work "evil.pdf"                       # HTML/script content renamed to .pdf
[IO.File]::WriteAllText($fakePdf, "<html><body><script>alert('owned')</script></body></html>`n", $utf8)

$bigPdf = Join-Path $work "big.pdf"                         # real PDF magic bytes but 2.5 MB
$bytes = New-Object byte[] (2621440)
$magic = [Text.Encoding]::ASCII.GetBytes("%PDF-1.4`n")
[Array]::Copy($magic, $bytes, $magic.Length)
[IO.File]::WriteAllBytes($bigPdf, $bytes)

# ---------------------------------------------------------------- run

Write-Host ""
Write-Host "StaffHub live security tests" -ForegroundColor Cyan
Write-Host "Target: $BaseUrl" -ForegroundColor Cyan
Write-Host "Started: $(Get-Date -Format 'yyyy-MM-dd HH:mm:ss')" -ForegroundColor Cyan
Write-Host ""

$health = Invoke-Http -Path "/api/health"
if ($health.Status -eq 0 -and $health.CurlExit -eq 35) {
    # Some campus/office networks block certificate-revocation lookups (Schannel error).
    $script:extraCurlArgs = @("--ssl-no-revoke")
    $health = Invoke-Http -Path "/api/health"
    Write-Host "  note: retried with --ssl-no-revoke (network blocks revocation checks)" -ForegroundColor Yellow
}
if ($health.Status -ne 200) {
    Write-Host "The site did not answer /api/health with 200 (got $($health.Status)). Is it running? Stopping." -ForegroundColor Red
    Remove-Item -Recurse -Force $work -ErrorAction SilentlyContinue
    exit 2
}
Add-Result "HEALTH" "GET /api/health (site and database up)" "200" "200 $($health.Body.Trim())" $true

# SEC-01: protected resources without a session
$r = Invoke-Http -Path "/portal.html"
Test-Status "SEC-01" "Open /portal.html with no session (redirect to login)" 302 $r
$r = Invoke-Http -Path "/api/employees"
Test-Status "SEC-01b" "GET /api/employees with no session" 401 $r

# Log in as Samira (Employee 1)                                   [login 1 of 5]
$samiraLogin = Login $SamiraEmail $UserPassword
$samira = Get-SessionToken $samiraLogin
if (-not $samira) {
    Write-Host "Could not log in as Samira (status $($samiraLogin.Status): $($samiraLogin.Body)). Stopping." -ForegroundColor Red
    if ($samiraLogin.Status -eq 429) { Write-Host "429 = login rate limit hit. Wait 15 minutes." -ForegroundColor Yellow }
    Remove-Item -Recurse -Force $work -ErrorAction SilentlyContinue
    exit 2
}

# Cookie flags
$setCookie = Get-Header $samiraLogin.Headers "Set-Cookie"
$flagsOk = ($setCookie -match "HttpOnly") -and ($setCookie -match "SameSite=Strict")
$needSecure = $BaseUrl.StartsWith("https://")
if ($needSecure) { $flagsOk = $flagsOk -and ($setCookie -match ";\s*Secure") }
$flagText = (@("HttpOnly", "SameSite=Strict", "Secure", "Path=[^;]+") | ForEach-Object { if ($setCookie -match $_) { $Matches[0] } }) -join ", "
Add-Result "CFG-01" "Session cookie flags" ($(if ($needSecure) { "HttpOnly, SameSite=Strict, Secure" } else { "HttpOnly, SameSite=Strict" })) $flagText $flagsOk

# The browser must send the cookie to the protected HTML pages, otherwise /portal.html is 401 after login.
$pathMatch = [regex]::Match($setCookie, "(?i)Path=([^;]+)")
$cookiePath = if ($pathMatch.Success) { $pathMatch.Groups[1].Value.Trim() } else { "/" }
Add-Result "CFG-02" "Cookie Path covers pages (browser can open /portal.html)" "Path=/" "Path=$cookiePath" ($cookiePath -eq "/") ($(if ($cookiePath -ne "/") { "cookie only sent to $cookiePath - browser gets 401 on /portal.html after login" } else { "" }))

# SEC-02: tampered JWT
$last = $samira.Substring($samira.Length - 1)
$tampered = $samira.Substring(0, $samira.Length - 1) + $(if ($last -eq "A") { "B" } else { "A" })
$r = Invoke-Http -Path "/api/portal" -Token $tampered
Test-Status "SEC-02" "Tampered JWT cookie -> /api/portal" 401 $r

# SEC-03: Employee uses an HR-only page and API
$newEmployee = @{ id = "EMP-0999"; name = "Test Person"; email = "test.person@staffhub.example"; department = "Engineering"; designation = "QA Engineer"; joinDate = "2024-01-15" } | ConvertTo-Json -Compress
$r = Invoke-Http -Method POST -Path "/api/employees" -Json $newEmployee -Token $samira
Test-Status "SEC-03" "Employee POST /api/employees (HR only)" 403 $r
$r = Invoke-Http -Path "/add-employee.html" -Token $samira
Test-Status "SEC-03b" "Employee opens /add-employee.html (sent back to portal)" 302 $r

# Log in as HR                                                    [login 2 of 5]
$hr = Get-SessionToken (Login $HrEmail $HrPassword)
if (-not $hr) { Write-Host "Could not log in as HR - HR tests will fail." -ForegroundColor Red }

# SEC-05: malicious / oversized input
$badName = @{ id = "EMP-0998"; name = "<script>alert(1)</script>"; email = "bad.name@staffhub.example"; department = "Engineering"; designation = "QA Engineer"; joinDate = "2024-01-15" } | ConvertTo-Json -Compress
$r = Invoke-Http -Method POST -Path "/api/employees" -Json $badName -Token $hr
Test-Status "SEC-05" "HR adds employee named <script>alert(1)</script>" 400 $r
$huge = @{ id = "EMP-0997"; name = ("A" * 12000); email = "x@staffhub.example"; department = "Engineering"; designation = "QA"; joinDate = "2024-01-15" } | ConvertTo-Json -Compress
$r = Invoke-Http -Method POST -Path "/api/employees" -Json $huge -Token $hr
Test-Status "SEC-05b" "JSON body bigger than 10 KB" 413 $r

# SEC-08: duplicate employee ID
$dup = @{ id = "EMP-0042"; name = "Copy Cat"; email = "copy.cat@staffhub.example"; department = "Engineering"; designation = "QA Engineer"; joinDate = "2024-01-15" } | ConvertTo-Json -Compress
$r = Invoke-Http -Method POST -Path "/api/employees" -Json $dup -Token $hr
Test-Status "SEC-08" "HR adds duplicate ID EMP-0042" 409 $r

# SEC-10: SQL injection in the employee id (parameterised query -> just "not found")
$r = Invoke-Http -Path "/api/employees/EMP-0042" -Token $hr
Test-Status "SEC-10a" "Control: GET /api/employees/EMP-0042" 200 $r
$r = Invoke-Http -Path ("/api/employees/" + [Uri]::EscapeDataString("EMP-0042' OR '1'='1")) -Token $hr
Test-Status "SEC-10" "GET /api/employees/EMP-0042' OR '1'='1" 404 $r

# SEC-07: wrong password                                          [login 3 of 5]
$r = Login $SamiraEmail "WrongPassword!2026"
Test-Status "SEC-07" "Login with wrong password (generic message)" 401 $r

# SEC-09: SQL injection in login                                  [login 4 of 5]
$r = Login $SqliPayload $SqliPayload
$noCookie = -not (Get-SessionToken $r)
Add-Result "SEC-09" "Login with ' OR '1'='1' -- as email+password" "401, no cookie" ("$($r.Status) " + $(if ($noCookie) { "no cookie" } else { "COOKIE ISSUED" })) (($r.Status -eq 401) -and $noCookie)

# Create Samira's temporary leave request with an XSS payload as the reason (SEC-11)
$start = (Get-Date).ToUniversalTime().AddDays(45).ToString("yyyy-MM-dd")
$leaveBody = @{ type = "Casual"; startDate = $start; endDate = $start; reason = $XssPayload } | ConvertTo-Json -Compress
$created = Invoke-Http -Method POST -Path "/api/leave-requests" -Json $leaveBody -Token $samira
$leaveId = if ($created.Json -and $created.Json.request) { $created.Json.request.id } else { $null }
if (-not $leaveId) { Write-Host "  Could not create the temporary leave request (status $($created.Status)). Leave/upload tests will fail." -ForegroundColor Red; $leaveId = 999999 }

# SEC-11: stored XSS attempt is stored and returned as inert JSON text
$list = Invoke-Http -Path "/api/leave-requests" -Token $samira
$mine = @($list.Json.requests | Where-Object { $_.id -eq $leaveId })
$sameText = ($mine.Count -eq 1) -and ($mine[0].reason -eq $XssPayload)
$ctype = Get-Header $list.Headers "Content-Type"
Add-Result "SEC-11" "Leave reason <img src=x onerror=alert(1)> stored as plain text" "201, returned unchanged as JSON" ("$($created.Status), " + $(if ($sameText) { "unchanged" } else { "changed/missing" }) + ", $ctype") (($created.Status -eq 201) -and $sameText -and ($ctype -match "application/json"))
$page = Invoke-Http -Path "/"
$csp = Get-Header $page.Headers "Content-Security-Policy"
Add-Result "SEC-11b" "CSP blocks inline script (script-src 'self', frame-ancestors 'none')" "CSP header present" (Shorten $csp 60) (($csp -match "script-src 'self'") -and ($csp -match "frame-ancestors 'none'"))
$nosniff = Get-Header $page.Headers "X-Content-Type-Options"
Add-Result "HDR-01" "X-Content-Type-Options header" "nosniff" $nosniff ($nosniff -eq "nosniff")

# SEC-18: cross-origin POST with a valid session
$r = Invoke-Http -Method POST -Path "/api/leave-requests" -Json $leaveBody -Token $samira -Origin "https://evil.example"
Test-Status "SEC-18" "POST from Origin https://evil.example (valid cookie)" 403 $r

# Uploads
$uploadPath = "/api/leave-requests/$leaveId/attachment"
$r = Invoke-Http -Method POST -Path $uploadPath -FilePath $smallPdf -FileName "leave-note.pdf"
Test-Status "SEC-15" "Upload with no session" 401 $r
$r = Invoke-Http -Method POST -Path $uploadPath -Token $samira -FilePath $fakePdf -FileName "evil.pdf"
Test-Status "SEC-12" "Upload HTML/script file renamed to evil.pdf" 415 $r
$r = Invoke-Http -Method POST -Path $uploadPath -Token $samira -FilePath $bigPdf -FileName "big.pdf"
Test-Status "SEC-13" "Upload 2.5 MB PDF (limit 2 MB)" 413 $r
$r = Invoke-Http -Method POST -Path $uploadPath -Token $samira -FilePath $smallPdf -FileName "../../server/app.js.pdf"
$stored = if ($r.Json -and $r.Json.attachment) { "" + $r.Json.attachment.originalName } else { "" }
$safeName = $stored -and ($stored -notmatch "[\\/]") -and (-not $stored.StartsWith("."))
Add-Result "SEC-16" "Upload real PDF named ../../server/app.js.pdf" "201, name sanitised" ("$($r.Status) " + $(if ($stored) { "stored as '$stored'" } else { Shorten $r.Body 40 })) (($r.Status -eq 201) -and $safeName)
$r = Invoke-Http -Path $uploadPath -Token $samira
$disp = Get-Header $r.Headers "Content-Disposition"
$dl_nosniff = Get-Header $r.Headers "X-Content-Type-Options"
Add-Result "SEC-16b" "Owner downloads own file (safe headers)" "200, attachment, nosniff" ("$($r.Status), " + (Shorten $disp 25) + ", $dl_nosniff") (($r.Status -eq 200) -and ($disp -match "^attachment") -and ($dl_nosniff -eq "nosniff"))

# Log in as Bilal (Employee 2)                                    [login 5 of 5]
$bilal = Get-SessionToken (Login $BilalEmail $UserPassword)
if (-not $bilal) { Write-Host "Could not log in as Bilal - cross-user tests will fail." -ForegroundColor Red }

# SEC-04 / SEC-14: another user's data
$r = Invoke-Http -Method DELETE -Path "/api/leave-requests/$leaveId" -Token $bilal
Test-Status "SEC-04" "Bilal cancels Samira's leave request" 404 $r
$r = Invoke-Http -Path $uploadPath -Token $bilal
Test-Status "SEC-14" "Bilal downloads Samira's attachment" 404 $r
$r = Invoke-Http -Method POST -Path $uploadPath -Token $bilal -FilePath $smallPdf -FileName "bilal.pdf"
Test-Status "SEC-14b" "Bilal uploads to Samira's leave request" 404 $r
$r = Invoke-Http -Path "/api/leave-requests" -Token $bilal
$leak = @($r.Json.requests | Where-Object { $_.id -eq $leaveId }).Count -gt 0
Add-Result "SEC-04b" "Bilal's leave list does not contain Samira's request" "200, not listed" ("$($r.Status), " + $(if ($leak) { "LISTED" } else { "not listed" })) (($r.Status -eq 200) -and -not $leak)

# Clean up: Samira cancels her own request (file is deleted with it)
$r = Invoke-Http -Method DELETE -Path "/api/leave-requests/$leaveId" -Token $samira
Test-Status "CLEAN" "Owner (Samira) cancels own request - cleanup" 200 $r

# SEC-06: logout clears the cookie
$r = Invoke-Http -Method POST -Path "/api/auth/logout" -Token $bilal
$clear = Get-Header $r.Headers "Set-Cookie"
$cleared = ($clear -match "staffhub_session=;") -and ($clear -match "Expires=Thu, 01 Jan 1970")
Add-Result "SEC-06" "Logout clears the session cookie" "200, cookie expired" ("$($r.Status), " + $(if ($cleared) { "cookie expired" } else { Shorten $clear 30 })) (($r.Status -eq 200) -and $cleared)
$r = Invoke-Http -Path "/api/me"
Test-Status "SEC-06b" "After logout (no cookie) GET /api/me" 401 $r

# SEC-17: brute force (optional, locks logins from this IP for 15 minutes)
if ($IncludeBruteForce) {
    Write-Host ""
    Write-Host "  WARNING: SEC-17 sends 11 wrong logins. Logins from this IP will be blocked for 15 minutes." -ForegroundColor Yellow
    Write-Host "  Press Ctrl+C within 5 seconds to skip." -ForegroundColor Yellow
    Start-Sleep -Seconds 5
    $got429 = $false; $attempts = 0
    for ($i = 1; $i -le 11; $i++) {
        $attempts++
        $r = Login "nobody@staffhub.example" "WrongPassword!2026"
        if ($r.Status -eq 429) { $got429 = $true; break }
    }
    Add-Result "SEC-17" "Login brute force (>10 tries in 15 min)" "429" ("$($r.Status) after $attempts tries") $got429
} else {
    Write-Host "  SKIP    SEC-17 brute force (use -IncludeBruteForce; locks logins for 15 min)" -ForegroundColor DarkGray
}

# ---------------------------------------------------------------- report

Remove-Item -Recurse -Force $work -ErrorAction SilentlyContinue

$lines = New-Object System.Collections.ArrayList
$fmt = "{0,-8} | {1,-58} | {2,-34} | {3,-44} | {4}"
[void]$lines.Add(($fmt -f "ID", "Test", "Expected", "Actual", "Result"))
[void]$lines.Add(("-" * 158))
foreach ($x in $script:results) {
    $verdict = if ($x.Pass) { "PASS" } else { "FAIL" }
    [void]$lines.Add(($fmt -f $x.Id, (Shorten $x.Test 58), (Shorten $x.Expected 34), (Shorten $x.Actual 44), $verdict))
}

Write-Host ""
Write-Host ("Results for $BaseUrl") -ForegroundColor Cyan
Write-Host $lines[0] -ForegroundColor Cyan
Write-Host $lines[1] -ForegroundColor Cyan
for ($i = 0; $i -lt $script:results.Count; $i++) {
    $colour = if ($script:results[$i].Pass) { "Green" } else { "Red" }
    Write-Host $lines[$i + 2] -ForegroundColor $colour
    if ($script:results[$i].Note) { Write-Host ("           note: " + $script:results[$i].Note) -ForegroundColor Yellow }
}
$passed = @($script:results | Where-Object { $_.Pass }).Count
$failed = $script:results.Count - $passed
Write-Host ""
$summaryColour = if ($failed -eq 0) { "Green" } else { "Red" }
Write-Host ("{0} passed, {1} failed, {2} total" -f $passed, $failed, $script:results.Count) -ForegroundColor $summaryColour
Write-Host "Login attempts used by this run: $(if ($IncludeBruteForce) { 'brute-force test included - logins from this IP are locked for 15 minutes' } else { '2 failed attempts (limit: 10 failed per 15 minutes)' })" -ForegroundColor DarkGray

if ($OutFile) {
    $header = @("StaffHub live security tests", "Target: $BaseUrl", "Run at: $(Get-Date -Format 'yyyy-MM-dd HH:mm:ss')", "")
    $footer = @("", ("{0} passed, {1} failed, {2} total" -f $passed, $failed, $script:results.Count))
    $notes = @($script:results | Where-Object { $_.Note } | ForEach-Object { "note ($($_.Id)): $($_.Note)" })
    [IO.File]::WriteAllLines((Resolve-Path -LiteralPath (Split-Path -Parent ([IO.Path]::GetFullPath($OutFile)))).Path + "\" + (Split-Path -Leaf $OutFile), [string[]]($header + $lines + $footer + $notes), $utf8)
    Write-Host "Saved results to $OutFile" -ForegroundColor DarkGray
}

if ($failed -gt 0) { exit 1 } else { exit 0 }
