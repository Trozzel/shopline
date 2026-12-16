#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"
[[ $EUID == 0 && $(hostname -s) == life-org ]]
umask 022
site=/var/www/shopline
state=/var/lib/shopline-site
lib=/usr/local/lib/shopline-site
backup=/var/www/shopline.before-ci
for tool in curl git python3 systemctl; do command -v "$tool" >/dev/null; done
apache2ctl configtest
if ! id shopline-site >/dev/null 2>&1; then
  useradd --system --user-group --home-dir "$state" --shell /usr/sbin/nologin shopline-site
fi
install -d -m 755 -o shopline-site -g shopline-site "$state"
install -D -m 644 update.py "$lib/update.py"
install -m 644 shopline-site.{service,timer} /etc/systemd/system/
systemctl daemon-reload
if [[ ! -L $site ]]; then
  [[ -d $site && ! -e $backup && ! -L $backup ]]
  # Leave the original directory intact for manual recovery.
  ln -s "$backup" "$state/current"
  restore() {
    if [[ -L $site ]]; then unlink "$site"; fi
    if [[ -d $backup ]]; then mv -T "$backup" "$site"; fi
    unlink "$state/current"
  }
  trap restore ERR
  mv -T "$site" "$backup"
  ln -s "$state/current" "$site"
  python3 -I -c "import runpy, pathlib; runpy.run_path('$lib/update.py')['probe'](pathlib.Path('$backup'))"
  trap - ERR
fi
[[ $(readlink "$site") == "$state/current" ]]
systemctl enable --now shopline-site.timer
systemctl start shopline-site.service
systemctl list-timers shopline-site.timer
