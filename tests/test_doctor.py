import json

from clipper import doctor as d


def none(_):
    return None


def found(name):
    return '/usr/bin/' + name


def test_os_family():
    assert d.os_family('Windows') == 'windows'
    assert d.os_family('Darwin') == 'macos'
    assert d.os_family('Linux') == 'linux'


def test_python_version():
    assert d.check_python((3, 12, 1)).status == d.PASS
    c = d.check_python((3, 10, 9), fam='windows')
    assert c.status == d.FAIL and 'winget' in c.hint


def test_parse_version():
    assert d.parse_version('v20.11.1') == (20, 11, 1)
    assert d.parse_version('garbage') is None


def test_node_checks():
    assert d.check_node('linux', found, 'v20.11.1').status == d.PASS
    assert d.check_node('linux', found, 'v18.0.0').status == d.FAIL
    c = d.check_node('macos', none)
    assert c.status == d.FAIL and 'brew' in c.hint


def test_ffmpeg_missing_hint_per_os():
    assert 'apt' in d.check_binary('ffmpeg', 'ffmpeg', 'linux', none).hint
    assert 'winget' in d.check_binary('ffmpeg', 'ffmpeg', 'windows', none).hint
    assert d.check_binary('ffmpeg', 'ffmpeg', 'linux', none).core


def test_tts_and_gpu_are_warn_only():
    assert d.check_tts('linux', none).status == d.WARN
    assert d.check_tts('linux', lambda n: '/x' if n == 'espeak-ng' else None).detail == 'espeak-ng'
    assert d.check_gpu('linux', found, 'V..... libx264').status == d.WARN
    assert d.check_gpu('linux', found, 'V..... h264_nvenc').status == d.PASS
    assert not d.check_gpu('linux', none).core


def test_package_check():
    assert d.check_package('json', 'json').status == d.PASS
    assert d.check_package('definitely_missing_mod_xyz', 'x').status == d.WARN
    assert d.check_package('fastapi', 'fastapi', find=lambda m: None).status == d.FAIL


def test_ports():
    assert d.check_port(8000, lambda p: False, lambda p: False).detail == 'free'
    assert d.check_port(8000, lambda p: True, lambda p: True).detail == 'already serving CLIPPER'
    assert d.check_port(3000, lambda p: True, lambda p: False).status == d.WARN


def test_report_ok_and_exit(monkeypatch, capsys):
    rep = d.Report('test', [d.Check('a', d.PASS, ''), d.Check('b', d.WARN, '')])
    assert rep.ok
    rep.checks.append(d.Check('c', d.FAIL, '', core=True))
    assert not rep.ok
    monkeypatch.setattr(d, 'run_checks', lambda: rep)
    assert d.main(['--json']) == 1
    data = json.loads(capsys.readouterr().out)
    assert data['ok'] is False and len(data['checks']) == 3
    rep.checks.pop()
    assert d.main([]) == 0
    assert 'READY' in capsys.readouterr().out
