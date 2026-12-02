# StaffHub – Command Cheat Sheet (PowerShell)

Run everything from the project folder:

```powershell
cd D:\Coding\WEB\SSD\ahsan\SSD-Project
```

## Install, test, run locally

```powershell
npm install          # first time / after pulling
npm test             # automated tests (uses a temporary database, safe)
npm start            # http://127.0.0.1:3000  (Ctrl+C to stop)
```

Run on another port with a throw-away database:

```powershell
$env:PORT = "3001"; $env:DATABASE_PATH = "$env:TEMP\staffhub-demo.sqlite"; npm start
Remove-Item Env:PORT, Env:DATABASE_PATH       # undo afterwards
```

## Reseed / reset the local database

```powershell
npm run db:seed                                   # adds missing demo data (does not reset passwords)
# Full reset: stop the server first, then
Remove-Item .\data\staffhub.sqlite* -Force
npm start                                         # recreates schema + demo data
```

## Security test script

```powershell
# Local (start npm start in another window first)
powershell -ExecutionPolicy Bypass -File .\Deliverables\prep\live-security-tests.ps1 -BaseUrl http://127.0.0.1:3000

# Live site (default URL) + save results as evidence
powershell -ExecutionPolicy Bypass -File .\Deliverables\prep\live-security-tests.ps1 -OutFile .\Deliverables\prep\live-results.txt

# Brute-force test too (LOCKS logins from your IP for 15 minutes - never right before the demo)
powershell -ExecutionPolicy Bypass -File .\Deliverables\prep\live-security-tests.ps1 -IncludeBruteForce
```

The script uses 5 of the 10 allowed logins per 15 minutes. If you see `429 Too many login attempts`, wait 15 minutes.

## Quick manual checks with curl.exe

```powershell
curl.exe -i https://ssd-sable.vercel.app/api/health
curl.exe -i https://ssd-sable.vercel.app/portal.html          # expect 401
curl.exe -I https://ssd-sable.vercel.app/                     # see security headers (CSP, HSTS, nosniff)
```

## Live deployment (Vercel)

- Push to `main` -> Vercel builds and deploys automatically (production URL https://ssd-sable.vercel.app).
- Secret: Vercel dashboard -> Project -> **Settings -> Environment Variables** -> `JWT_SECRET` (random, 32+ chars). Never commit it.
- Logs: Vercel dashboard -> **Deployments** -> latest deployment -> **Functions** (or **Logs**).
- Health: open https://ssd-sable.vercel.app/api/health -> `{"status":"ok","database":"connected"}`.
- Data lives in serverless `/tmp`: it resets to the demo data on a cold start. Expected for a demo.

Generate a new random secret (paste into Vercel, not into the repo):

```powershell
node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"
```

## Git – commit and push your own changes

```powershell
git status
git add <files you changed>
git commit -m "Short description of the change"
git push origin main          # main = production on Vercel
```

Working on a separate branch:

```powershell
git checkout -b my-change
git push -u origin my-change   # then open a pull request into main on GitHub
```

## Rebuild the master guide PDF

```powershell
python .\Deliverables\prep\tools\build_guide.py
```
