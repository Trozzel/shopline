# Shopline website on life-org

The [website workflow](../../.github/workflows/shopline-site.yml) tests pull requests and pushes to main affecting marketing, this directory or the workflow. After a successful main check it looks up the associated merged PR by commit SHA. Direct pushes skip release. The release job fast-forwards `deploy/shopline-site`. Reserve that branch for Actions. Anyone with push access to it can promote main history. Review changes to the workflow before merging.

Once per minute the host checks the public repository over HTTPS. The service verifies the release is in main and exports only regular static files under `marketing/public`. It switches a symlink and checks HTML, CSS and JS through local Apache over HTTPS. A mismatch restores the last release. GitHub success means the release is available for pickup. Check the server journal for installation status.

## One-time installation

Requires Ubuntu, systemd, Python 3.12, curl, Git and the existing Apache site with FollowSymLinks and TLS at /var/www/shopline. The script checks hostname, keeps the original site at /var/www/shopline.before-ci and sets up a dedicated unprivileged service. Run from the repository root.

```sh
stage=$(ssh hetzner 'mktemp -d "$HOME/.shopline-install.XXXXXXXX"') &&
scp deploy/life-org/{install.sh,update.py,shopline-site.service,shopline-site.timer} "hetzner:$stage/" &&
ssh -t hetzner "sudo /bin/bash $stage/install.sh"
```

Re-run this step after reviewing changes to the host scripts or systemd units. The timer never installs code from Git into the system. No SSH secret or self-hosted runner is required.

## Verify and recover

```sh
ssh hetzner 'systemctl list-timers shopline-site.timer; readlink /var/lib/shopline-site/current'
ssh -t hetzner 'sudo journalctl -u shopline-site.service -n 30 --no-pager'
curl -fsSI https://shopline.life-org.xyz/
```

For immediate rollback after a successful release, run on life-org. Inspect the target first. The first rollback points to the original directory.

```sh
sudo systemctl stop shopline-site.timer shopline-site.service
cd /var/lib/shopline-site
readlink -e previous
sudo -u shopline-site ln -s "$(readlink -e previous)" rollback &&
sudo -u shopline-site mv -Tf rollback current
```

Merge a corrective PR and confirm the release branch advanced before running `sudo systemctl start shopline-site.timer`. If a check failed before promotion, re-run the main push workflow once the problem is resolved.

Run `python3 -B deploy/life-org/test_site.py` locally to simulate the release process without making changes to the host.
