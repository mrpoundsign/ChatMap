# Deploy ChatMap to GCP VM `cy-borger-server` (project `cyborger`, zone `us-central1-a`)
$ErrorActionPreference = "Stop"

$Project = "cyborger"
$Zone = "us-central1-a"
$HostName = "cy-borger-server"
$RemoteDir = "/home/mrpou/chatmap"

Write-Host "1. Running typecheck, tests, and production build..."
npm run typecheck
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
npm test
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
npm run build
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

Write-Host "2. Packaging deploy bundle..."
New-Item -ItemType Directory -Force -Path build\bin | Out-Null
$ArchivePath = "build\bin\chatmap-deploy.tar.gz"
if (Test-Path $ArchivePath) { Remove-Item $ArchivePath -Force }
tar -czf $ArchivePath package.json package-lock.json Containerfile migrations dist deploy/gcp-cyborger/chatmap.container
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

Write-Host "3. Uploading bundle to $HostName..."
gcloud compute ssh $HostName --project=$Project --zone=$Zone --command="mkdir -p $RemoteDir/data ~/.config/containers/systemd"
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
gcloud compute scp $ArchivePath "${HostName}:${RemoteDir}/chatmap-deploy.tar.gz" --project=$Project --zone=$Zone
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

Write-Host "4. Extracting, building Podman image, and restarting chatmap.service..."
$RemoteCmd = @"
cd $RemoteDir && \
tar -xzf chatmap-deploy.tar.gz && \
cp deploy/gcp-cyborger/chatmap.container ~/.config/containers/systemd/chatmap.container && \
podman build -f Containerfile -t localhost/chatmap:latest . && \
systemctl --user daemon-reload && \
systemctl --user enable --now chatmap.service && \
systemctl --user restart chatmap.service && \
sleep 2 && \
systemctl --user is-active chatmap.service && \
curl -fsS http://127.0.0.1:8104/api/health
"@
gcloud compute ssh $HostName --project=$Project --zone=$Zone --command=$RemoteCmd
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

Write-Host "Deployment succeeded!"
