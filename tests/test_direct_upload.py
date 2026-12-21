from fastapi.testclient import TestClient


def test_direct_upload_token_flow(tmp_path, monkeypatch):
    monkeypatch.setenv('CLIPPER_DATA', str(tmp_path))
    monkeypatch.setenv('CLIPPER_COOKIE_SECURE', '0')
    monkeypatch.setenv('CLIPPER_CORS_ORIGINS', 'https://clipper.chaseros.eu')
    from clipper import api
    monkeypatch.setattr(api, 'ROOT', tmp_path)

    client = TestClient(api.app)

    # Unauthenticated request for upload token must fail with 401
    r = client.post('/auth/upload-token')
    assert r.status_code == 401

    # Register & login
    reg = client.post('/auth/register', json={
        'email': 'upload-test@example.com',
        'password': 'StrongPassword123!',
    })
    assert reg.status_code in (200, 201), reg.text
    login = client.post('/auth/login', json={
        'email': 'upload-test@example.com',
        'password': 'StrongPassword123!',
    })
    assert login.status_code == 200, login.text

    tok_res = client.post('/auth/upload-token')
    assert tok_res.status_code == 200, tok_res.text
    body = tok_res.json()
    token = body['token']
    assert isinstance(token, str) and '.' in token
    assert body['expires_in'] == 900

    # New unauthenticated client using ONLY X-Clipper-Upload-Token
    anon = TestClient(api.app)

    # Rejected on non-upload endpoints
    r_me = anon.get('/auth/me', headers={'X-Clipper-Upload-Token': token})
    assert r_me.status_code == 403

    # Rejected when tampered
    r_bad = anon.post(
        '/api/openmotion/analyze-reference',
        headers={'X-Clipper-Upload-Token': token + 'x'},
        files={'reference_video': ('ref.mp4', b'not-a-video', 'video/mp4')},
    )
    assert r_bad.status_code == 401

    # Accepted on upload endpoint with valid token (even from cross-origin https://clipper.chaseros.eu)
    # Using a >5 MB payload to prove large uploads are accepted through direct upload auth
    big_png = b'\x89PNG\r\n\x1a\n' + (b'\x00' * (5 * 1024 * 1024 + 512 * 1024))
    r_up = anon.post(
        '/api/brand-kit/assets/logo',
        headers={
            'X-Clipper-Upload-Token': token,
            'Origin': 'https://clipper.chaseros.eu',
        },
        files={'file': ('big-logo.png', big_png, 'image/png')},
    )
    assert r_up.status_code == 200, r_up.text

    # CORS preflight from https://clipper.chaseros.eu must allow X-Clipper-Upload-Token
    pre = anon.options(
        '/projects',
        headers={
            'Origin': 'https://clipper.chaseros.eu',
            'Access-Control-Request-Method': 'POST',
            'Access-Control-Request-Headers': 'x-clipper-upload-token',
        },
    )
    assert pre.status_code == 200
