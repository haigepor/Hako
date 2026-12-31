"""Host-only Linux probes. Export measurements, never command output or Docker configuration."""
import json
import os
import re
import subprocess
import time
from datetime import datetime
from pathlib import Path

SERVICES = ('nginx.service', 'postgresql@16-main.service', 'redis-server.service',
            'docker.service', 'ssh.service', 'aegis.service', 'cloudmonitor.service',
            'hako-docker-clean.timer')
CONTAINERS = ('hako-api-1', 'hako-xhs-login-1', 'hako-xhs-spider-1',
              'playra-backend', 'playra-coturn', 'hako-monitor-collector-1')
DUMPS = Path('/srv/backups/databases')
OUTPUT = Path('host/checks.json')


def run(*args):
    return subprocess.check_output(args, timeout=5, text=True, stderr=subprocess.DEVNULL).strip()


def units(*names):
    raw = run('systemctl', 'show', '--timestamp=unix',
              '-p', 'Id,ActiveState,SubState,Result,ExecMainStartTimestamp,ExecMainExitTimestamp', *names)
    result = {}
    for block in raw.split('\n\n'):
        props = dict(row.split('=', 1) for row in block.splitlines())
        result[props['Id']] = props
    return result


def read_stats(file):
    return {key: int(value) for key, value in (line.split() for line in file.read_text().splitlines())}


def resources(cid, prior):
    # This host uses cgroup v2 with the systemd Docker driver.
    path = Path('/sys/fs/cgroup/system.slice') / ('docker-' + cid + '.scope')
    usage = read_stats(path / 'cpu.stat')['usage_usec']
    current = int((path / 'memory.current').read_text())
    inactive = read_stats(path / 'memory.stat')['inactive_file']
    now = time.monotonic_ns() // 1000
    cpu = None
    if prior and now > prior['at'] and usage >= prior['usage']:
        cpu = round(100 * (usage - prior['usage']) / (now - prior['at']), 2)
    return cpu, current - inactive if inactive < current else current, dict(at=now, usage=usage)


def containers(previous):
    fmt = ('{{.Name}} {{.State.Status}} {{with index .State "Health"}}{{.Status}}{{else}}none{{end}} '
           '{{.RestartCount}} {{.Id}} {{.State.StartedAt}}')
    result = subprocess.run(['docker', 'inspect', '--type', 'container', '-f', fmt, *CONTAINERS],
                            stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, text=True, timeout=6)
    found, counters = {}, {}
    for line in result.stdout.splitlines():
        name, state, health, restarts, cid, start = line.split()
        cpu = memory = started = None
        if state == 'running':
            started = int(datetime.fromisoformat(start).timestamp() * 1000)
            try:
                cpu, memory, counters[cid] = resources(cid, previous.get(cid))
            except (OSError, KeyError, ValueError):
                print('Resource counters unavailable:', name)
        found[name.lstrip('/')] = dict(state=state, health=health, restarts=int(restarts),
                                      started=started, cpu=cpu, memory=memory)
    return {name: found.get(name, dict(state='missing' if found else 'unknown', health='none', restarts=0))
            for name in CONTAINERS}, counters


def agent_running():
    for binary in ('AliYunDunUpdate', 'AliYunDun'):
        if subprocess.call(['pgrep', '-x', binary], stdout=subprocess.DEVNULL, timeout=2):
            return False
    return True


def journal(unit, pattern, days):
    # Request only the matching events. No journal text or storage paths leave this probe.
    result = subprocess.run(['journalctl', '-u', unit, '--since', f'{days} days ago', '--no-pager',
                             '--grep=' + pattern, '-o', 'json',
                             '--output-fields=MESSAGE,INVOCATION_ID,_SYSTEMD_INVOCATION_ID'],
                            stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, text=True, timeout=4)
    for line in result.stdout.splitlines():
        record = json.loads(line)
        run_id = record.get('INVOCATION_ID') or record.get('_SYSTEMD_INVOCATION_ID')
        yield run_id, int(record['__REALTIME_TIMESTAMP']) // 1000, record['MESSAGE']


def timestamp(job, key):
    value = job.get(key, '')
    return int(value[1:]) * 1000 if value.startswith('@') else 0


def backup(job, timer, schedules, cache):
    files = sorted(p for p in DUMPS.iterdir() if re.fullmatch(r'hako-\d{8}-\d{6}\.dump', p.name)
                   and not p.is_symlink() and p.is_file())
    verified = {}
    for _, at, message in journal('hako-backup.service', '^Verified OSS AES256 SHA256 ', 9):
        match = re.search(r'/(hako-\d{8}-\d{6}\.dump) (\d+)$', message)
        if match:
            verified[(match[1], int(match[2]))] = at

    checked, history = {}, []
    for file in reversed(files):
        stat = file.stat()
        key = f'{stat.st_ino}:{stat.st_ctime_ns}:{stat.st_size}'
        valid = cache.get(key)
        if valid is not True:
            valid = bool(stat.st_size and not subprocess.call(
                ['pg_restore', '--list', file], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=4))
        checked[key] = valid
        file_at = stat.st_mtime_ns // 1000000
        ack = verified.get((file.name, stat.st_size), 0)
        history.append(dict(fileAt=file_at, size=stat.st_size, readable=valid, verified=ack if ack >= file_at else 0))
    latest = history[0] if history else dict(fileAt=0, size=0, readable=False, verified=0)
    return dict(timer=timer['ActiveState'], next=schedules.get('hako-backup.timer', 0),
                result=job.get('Result'), running=job['ActiveState'] in ('activating', 'active'),
                started=timestamp(job, 'ExecMainStartTimestamp'), finished=timestamp(job, 'ExecMainExitTimestamp'),
                **latest, count=len(files), history=history), checked


def cleanup(job, schedules):
    runs = {}
    pattern = r'^(Starting |Finished |Failed to start |Total reclaimed space:|FreeBefore |FreeAfter |hako-docker-clean.service: Failed)'
    for key, at, message in journal('hako-docker-clean.service', pattern, 90):
        if not key:
            continue
        row = runs.setdefault(key, dict(at=at, result='unknown', cache=None, images=None, delta=None))
        amount = re.match(r'Total reclaimed space:\s*([\d.]+)\s*([kMGT]?)B', message)
        free = re.fullmatch(r'Free(Before|After) (\d+) (\d+)', message)
        if amount:
            multiplier = {'': 1, 'k': 1000, 'M': 10**6, 'G': 10**9, 'T': 10**12}[amount[2]]
            row['cache' if row['cache'] is None else 'images'] = round(float(amount[1]) * multiplier)
        elif free:
            value = int(free[2]) * int(free[3])
            if free[1] == 'Before':
                row['before'] = value
            elif 'before' in row:
                row['delta'] = value - row.pop('before')
        elif message.startswith('Finished '):
            row['result'] = 'success'
        elif 'Failed' in message:
            row['result'] = 'failed'
    history = sorted(runs.values(), key=lambda item: item['at'], reverse=True)
    for row in history:
        row.pop('before', None)
    return dict(next=schedules.get('hako-docker-clean.timer', 0), history=history[:12],
                running=job['ActiveState'] == 'activating', result=job.get('Result'))


def save(path, data):
    tmp = path.with_suffix('.tmp')
    tmp.write_text(json.dumps(data), encoding='utf-8')
    if path == OUTPUT:
        os.chown(tmp, 0, 33)
    else:
        tmp.chmod(0o600)
    os.replace(tmp, path)


def main():
    state = units(*SERVICES, 'hako-backup.service', 'hako-backup.timer', 'hako-docker-clean.service')
    failed = json.loads(run('systemctl', 'list-units', '--failed', '--type=service', '--output=json'))
    schedules = {s['unit']: (s.get('next') or 0) // 1000 for s in json.loads(run(
        'systemctl', 'list-timers', '--all', '--output=json', 'hako-backup.timer', 'hako-docker-clean.timer'))}
    path = Path('host/counters.json')
    cache = json.loads(path.read_text()) if path.exists() else {}
    items, counters = containers(cache.get('counters', {}))
    backups, checked = backup(state['hako-backup.service'], state['hako-backup.timer'], schedules, cache.get('files', {}))
    snapshot = dict(containers=items, agent=agent_running(),
                    services={name: state[name]['ActiveState'] for name in SERVICES},
                    otherFailures=sum(unit['unit'] not in state for unit in failed),
                    backup=backups, cleanup=cleanup(state['hako-docker-clean.service'], schedules),
                    at=int(time.time() * 1000))
    save(path, dict(counters=counters, files=checked))
    save(OUTPUT, snapshot)


if __name__ == '__main__':
    main()
