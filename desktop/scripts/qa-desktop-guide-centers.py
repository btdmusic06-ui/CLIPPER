"""Offline smoke through the built renderer. Run after npm run build with Python Playwright
and a local Chromium executable (CLIPEX_QA_CHROMIUM). All origins and API responses
are synthetic and intercepted; nothing is sent to a service or to a real account.
"""
import json
import mimetypes
import os
import shutil
from pathlib import Path
from urllib.parse import unquote, urlsplit

from playwright.sync_api import expect, sync_playwright

OUT = Path(__file__).resolve().parents[1] / 'out/renderer'
ORIGIN = 'http://clipex-fixture.invalid'
ACCOUNT = dict(email='demo@example.invalid', plan='free', role='user', used=0, remaining=10, allowance=10)
assert (OUT / 'index.html').is_file(), 'Build the desktop renderer first'

with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.getenv('CLIPEX_QA_CHROMIUM') or shutil.which('chromium'))
    errors, unexpected, visits = [], [], []

    def fixture(*, native, signed_in):
        context = browser.new_context(viewport={'width': 1360, 'height': 820}, reduced_motion='reduce',
                                      service_workers='block', offline=True)
        if native:
            context.add_init_script('''window.clipper = {
              engineStatus: async () => ({state:'error'}), on: () => () => {}
            }''')

        def intercept(route):
            uri = urlsplit(route.request.url)
            if uri.netloc != 'clipex-fixture.invalid':
                unexpected.append(uri.netloc)
                route.abort()
                return
            path = unquote(uri.path)
            if route.request.resource_type == 'document':
                visits.append(path)
            file = (OUT / (path.lstrip('/') or 'index.html')).resolve()
            if file.is_relative_to(OUT) and file.is_file():
                route.fulfill(path=file, content_type=mimetypes.guess_type(str(file))[0] or 'application/octet-stream')
            elif path == '/auth/session':
                route.fulfill(json={'authenticated': signed_in, 'account': ACCOUNT if signed_in else None})
            elif path == '/health':
                route.fulfill(status=503, json={'detail': 'Engine offline in test'})
            elif path in ['/projects', '/publishing']:
                route.fulfill(json=[], content_type='application/json')
            elif path == '/api/capabilities':
                route.fulfill(json={}, content_type='application/json')
            else:
                route.fulfill(status=404, json={'detail': 'Not part of this fixture'})
        context.route('**/*', intercept)
        page = context.new_page()
        page.on('pageerror', lambda err: (errors.append(str(err)), print('Renderer error:', err, flush=True)))
        page.set_default_timeout(10000)
        page.goto(ORIGIN + "/?splash=0")
        expect(page.get_by_test_id("clipex-start-splash")).to_have_count(0)
        return context, page

    desktop, page = fixture(native=True, signed_in=True)
    learn = page.get_by_role('button', name='Learning center', exact=True)
    help_button = page.get_by_role('button', name='Help center', exact=True)
    # The sidebar opens a genuine dialog, not a document navigation. Keep an unsubmitted draft in Home.
    textarea = page.locator('textarea:visible').first
    textarea.fill('An unfinished idea I want to keep')
    expect(textarea).to_have_value('An unfinished idea I want to keep')
    learn.click()
    dialog = page.get_by_role('dialog', name='Learning center')
    expect(dialog).to_be_visible()
    search = dialog.get_by_role('searchbox')
    search.fill('hook payoff')
    expect(dialog.locator('article')).to_have_count(1)
    story = dialog.get_by_role('button', name='Animation Make a four-shot Stickman Short')
    story.click()
    expect(story).to_have_attribute('aria-expanded', 'true')
    expect(dialog.get_by_text('Saving the MP4 does not post it.', exact=False)).to_be_visible()
    story.click()
    expect(story).to_have_attribute('aria-expanded', 'false')
    search.fill('no-matching-guide')
    expect(dialog.get_by_text('No matching guides.', exact=False)).to_be_visible()
    dialog.get_by_role('button', name='Clear search').click()
    expect(dialog.locator('article')).to_have_count(4)
    dialog.get_by_role('button', name='Back to Studio').click()
    expect(learn).to_be_focused()
    expect(textarea).to_have_value('An unfinished idea I want to keep')
    help_button.click()
    help_dialog = page.get_by_role('dialog', name='Help center')
    help_dialog.get_by_role('searchbox').fill('CUDA model')
    help_dialog.get_by_role('button', name='Rendering The local visual model could not render').click()
    expect(help_dialog.get_by_text('In Topic, plan one to six shots.', exact=False)).to_be_visible()
    help_dialog.get_by_role('button', name='Learning center').click()
    expect(dialog.locator('article')).to_have_count(4)
    page.keyboard.press('Escape')
    expect(help_button).to_be_focused()
    for name in ['Help center', 'Learning center']:
        floating = page.get_by_role('button', name='Help and support')
        floating.click()
        page.locator('.studio-menu').get_by_role('button', name=name, exact=True).click()
        d = page.get_by_role('dialog', name=name)
        expect(d).to_be_visible()
        d.get_by_role('button', name='Close guides').click()
        expect(floating).to_be_focused()
    assert visits == ['/'], f'Unexpected document navigation: {visits}'
    desktop.close()

    out, page = fixture(native=True, signed_in=False)
    page.get_by_role('button', name='Help center', exact=True).click()
    d = page.get_by_role('dialog', name='Help center')
    d.get_by_role('searchbox').fill('social relay')
    d.get_by_role('button', name='Accounts YouTube Shorts or TikTok', exact=False).click()
    expect(d.get_by_text('You can still export the MP4.', exact=False)).to_be_visible()
    d.get_by_role('button', name='Close guides').click()
    expect(page.get_by_role('button', name='Help center', exact=True)).to_be_focused()
    out.close()

    hosted, page = fixture(native=False, signed_in=True)
    for name, path in [('Learning center', '/resources/learning-center'), ('Help center', '/resources/help-center')]:
        expect(page.get_by_role('link', name=name, exact=True)).to_have_attribute('href', path)
    hosted.close()
    browser.close()
    assert not errors, errors
    assert not unexpected, unexpected
    assert visits == ['/', '/', '/'], visits
    print(json.dumps({'passed': True, 'centers': 2, 'sidebar': True, 'floating_menu': True,
                      'signed_out_offline': True, 'draft_preserved': True, 'focus_restored': True,
                      'hosted_links_unchanged': True, 'external_requests': len(unexpected), 'page_errors': len(errors)}))
