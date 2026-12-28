"""Script writer: a plain description becomes a hook and script for Faceless video (CLIPEX 1.0.20)."""

import json

import pytest

from clipper import script_writer


@pytest.fixture(autouse=True)
def fresh():
    script_writer._reset_for_tests()
    yield
    script_writer._reset_for_tests()


def test_length_comes_from_the_description():
    assert script_writer.normalize('a 30-second video on money habits', None)[1] == 30
    assert script_writer.normalize('a 1 minute explainer about sleep', None)[1] == 60
    assert script_writer.normalize('a 20 sec teaser', None)[1] == 15
    assert script_writer.normalize('a video about owls', None)[1] == 30
    assert script_writer.normalize('anything', 80)[1] == 90
    with pytest.raises(ValueError, match='Describe the video'):
        script_writer.normalize('  ', None)


def test_prompt_quotes_the_request_and_sets_the_word_count():
    prompt = script_writer.prompt_for('three "money" habits', 30)
    assert '"three \\"money\\" habits"' in prompt and 'about 78 words' in prompt


def test_answer_is_cleaned_and_checked():
    good = {'title': 'Money **habits**', 'hook': 'Stop  wasting money.', 'script': 'Habit one: pay yourself first. Habit two: track every coin. Habit three: wait a day before buying.'}
    parsed = script_writer.parse('Here you go ' + json.dumps(good), 30)
    assert parsed['title'] == 'Money habits' and parsed['hook'] == 'Stop wasting money.'
    assert parsed['words'] == 20 and parsed['estimated_seconds'] == 8 and parsed['seconds'] == 30
    assert script_writer.parse(json.dumps({'hook': 'x', 'script': 'too short'}), 30) is None
    assert script_writer.parse('nope', 30) is None


def test_job_flow_owner_check_and_limits():
    ran = []
    job = script_writer.start('a', 'a 30 second video on owls', runner=ran.append)
    assert job['status'] == 'working' and ran == [job['id']]
    script = {'title': 'Owls', 'hook': 'Owls can turn their heads 270 degrees.', 'script': 'They hunt at night, fly silently and see in the dark. Here is how.', 'seconds': 30, 'words': 20, 'estimated_seconds': 8}
    script_writer.run_job(job['id'], ask=lambda d, s: (script, 'qwen-test'))
    done = script_writer.get_job('a', job['id'])
    assert done['status'] == 'done' and done['result']['title'] == 'Owls' and done['model'] == 'qwen-test'
    with pytest.raises(KeyError):
        script_writer.get_job('b', job['id'])

    def no_model(d, s):
        raise script_writer.NoModel('No AI model is installed on the CLIPEX PC, so the script could not be written.')

    other = script_writer.start('a', 'a video on cats', runner=lambda _id: None)
    script_writer.run_job(other['id'], ask=no_model)
    assert 'No AI model' in script_writer.get_job('a', other['id'])['error']

    timeout = script_writer.start('a', 'a video on dogs', runner=lambda _id: None)
    script_writer.run_job(timeout['id'], ask=lambda d, s: (_ for _ in ()).throw(TimeoutError()))
    assert 'did not answer in time' in script_writer.get_job('a', timeout['id'])['error']

    script_writer.start('c', 'one video', runner=lambda _id: None)
    script_writer.start('c', 'two video', runner=lambda _id: None)
    with pytest.raises(script_writer.Busy):
        script_writer.start('c', 'three video', runner=lambda _id: None)


def test_endpoints(monkeypatch, tmp_path):
    from fastapi.testclient import TestClient

    monkeypatch.setenv('CLIPPER_DATA', str(tmp_path))
    monkeypatch.setenv('CLIPPER_COOKIE_SECURE', '0')
    from clipper import api

    monkeypatch.setattr(api, 'ROOT', tmp_path / 'data')
    (tmp_path / 'data').mkdir(parents=True, exist_ok=True)

    runs = []
    real_start = script_writer.start
    monkeypatch.setattr(script_writer, 'start', lambda owner, d, s=None: real_start(owner, d, s, runner=runs.append))
    client = TestClient(api.app)
    password = 'Synthetic-password-123'
    assert client.post('/auth/register', json={'email': 'script@example.test', 'password': password}).status_code == 201
    assert client.post('/auth/login', json={'email': 'script@example.test', 'password': password}).status_code == 200
    created = client.post('/api/faceless/script-drafts', json={'description': 'a 45 second video on sleep'})
    assert created.status_code == 202 and created.json()['seconds'] == 45
    script_writer.run_job(runs[0], ask=lambda d, s: ({'title': 'Sleep', 'hook': 'h', 'script': 'one two three four five six seven eight', 'seconds': s, 'words': 9, 'estimated_seconds': 3}, 'm'))
    assert client.get(f'/api/faceless/script-drafts/{runs[0]}').json()['result']['title'] == 'Sleep'
    assert client.get('/api/faceless/script-drafts/nope').status_code == 404
    assert client.post('/api/faceless/script-drafts', json={'description': ' x '}).status_code == 422
