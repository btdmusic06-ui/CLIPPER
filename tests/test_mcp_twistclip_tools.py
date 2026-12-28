"""clipper-mcp: TwistClip tools proxied to the local TwistClip engine."""
import json

import httpx

from clipper.mcp_server import TOOLS, TWISTCLIP_TOOLS, ClipperMCPServer

CLIPEX_TOOLS = {'list_projects', 'get_clips', 'search_catalog', 'produce_clips', 'render_edit', 'export_xml',
                'generate_thumbnail', 'dub_clip', 'import_video', 'get_project', 'edit_clip',
                'list_generation_presets', 'create_storyboard', 'generate_short', 'generate_batch',
                'get_generation_job', 'schedule_youtube_short'}


def _call(server, name, args=None):
    resp = server.handle_message({'jsonrpc': '2.0', 'id': 1, 'method': 'tools/call',
                                  'params': {'name': name, 'arguments': args or {}}})
    return json.loads(resp['result']['content'][0]['text']), resp['result']['isError']


def test_tools_list_has_clipex_and_twistclip_tools():
    resp = ClipperMCPServer(api_key='k').handle_message({'jsonrpc': '2.0', 'id': 1, 'method': 'tools/list'})
    names = [t['name'] for t in resp['result']['tools']]
    assert len(names) == len(set(names)) == 33
    assert CLIPEX_TOOLS <= set(names)
    assert len(TWISTCLIP_TOOLS) == 16 and all(t['name'].startswith('twistclip_') for t in TWISTCLIP_TOOLS)
    delete = next(t for t in TOOLS if t['name'] == 'twistclip_delete_project')
    assert delete['annotations']['destructiveHint'] is True


def test_twistclip_tools_hit_engine_api():
    seen = []

    def handler(request: httpx.Request):
        seen.append((request.method, request.url.path, request.headers.get('x-twistclip'),
                     json.loads(request.content) if request.content else None))
        if request.url.path == '/api/v1/projects/p1':
            return httpx.Response(200, json={'id': 'p1', 'clips': [{'id': 'c1'}]})
        return httpx.Response(200, json={'ok': True})

    client = httpx.Client(transport=httpx.MockTransport(handler), base_url='http://tc')
    server = ClipperMCPServer(api_key='k', twistclip_client=client)
    assert _call(server, 'twistclip_status') == ({'ok': True}, False)
    assert _call(server, 'twistclip_list_clips', {'project_id': 'p1'}) == ({'clips': [{'id': 'c1'}]}, False)
    _call(server, 'twistclip_auto_edit', {'project_id': 'p1', 'fillers': False})
    _call(server, 'twistclip_package_project', {'project_id': 'p1', 'mode': 'join'})
    _call(server, 'twistclip_cancel_job', {'job_id': 'j1'})
    assert seen[0][:3] == ('GET', '/api/v1/health', '1')
    assert seen[2][:2] == ('POST', '/api/v1/projects/p1/auto-edit') and seen[2][3]['fillers'] is False
    assert seen[3][:2] == ('POST', '/api/v1/projects/p1/package') and seen[3][3]['mode'] == 'join'
    assert seen[4][:2] == ('POST', '/api/v1/jobs/j1/cancel')


def test_twistclip_engine_errors_are_reported():
    client = httpx.Client(transport=httpx.MockTransport(lambda r: httpx.Response(404, json={'message': 'no such project'})),
                          base_url='http://tc')
    data, err = _call(ClipperMCPServer(twistclip_client=client), 'twistclip_get_project', {'project_id': 'x'})
    assert err and 'no such project' in data['error']


def test_twistclip_engine_not_running():
    server = ClipperMCPServer(twistclip_url='http://127.0.0.1:9')
    data, err = _call(server, 'twistclip_status')
    assert err and 'not running' in data['error']

def test_mcp_delegated_url_import_cannot_bypass():
    transport=httpx.MockTransport(lambda r: (_ for _ in ()).throw(AssertionError('No remote import delegation')))
    client=httpx.Client(transport=transport,base_url='http://tc')
    server=ClipperMCPServer(api_key='k',twistclip_client=client)
    for args in ({'url':'https://youtu.be/abc'},{'path':'https://youtube.com/watch?v=abc'},{'url':'https://example.test/a.mp4'}):
        data,err=_call(server,'twistclip_create_project',args)
        assert err
