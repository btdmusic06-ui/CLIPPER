"""AI moment picking and video search, without Ollama or the network."""
import io
import json
import unittest
from unittest.mock import patch

from clipper import ingestion, moments


def _words(count, step=1.0):
    # No punctuation, like song lyrics.
    return [{'start': i * step, 'end': i * step + 0.8, 'text': f'word{i}'} for i in range(count)]


class PickMomentsTests(unittest.TestCase):
    def test_lengths_are_forced_into_bounds_and_clips_do_not_overlap(self):
        words = _words(200)
        last = len(moments.split_lines(words)) - 1
        reply = {'clips': [
            {'first': 0, 'last': last, 'score': 90, 'reason': 'too long'},
            {'first': 0, 'last': 0, 'score': 80, 'reason': 'overlaps the first'},
            {'first': last, 'last': last, 'score': 70, 'reason': 'too short'},
            {'first': 999, 'last': 1000, 'score': 99, 'reason': 'no such line'},
        ]}
        clips = moments.pick_moments(words, min_duration=15, max_duration=60, ask=lambda _: json.dumps(reply))
        self.assertEqual([c['ollama_score'] for c in clips], [90, 70])
        for clip in clips:
            self.assertTrue(15 <= clip['end'] - clip['start'] <= 60, clip['end'] - clip['start'])
        self.assertLessEqual(clips[0]['end'], clips[1]['start'])

    def test_bad_model_reply_returns_nothing_so_the_caller_falls_back(self):
        self.assertEqual(moments.pick_moments(_words(100), ask=lambda _: 'not json'), [])

    def test_the_ai_has_room_to_finish_five_picks(self):
        sent = {}

        def fake(request, timeout=None):
            sent.update(json.loads(request.data))
            return io.BytesIO(b'{"response": "{}"}')

        with patch.dict('os.environ', {'CLIPPER_OLLAMA_MODEL': 'm'}), \
                patch.object(moments, 'ollama_available_models', return_value=['m']), \
                patch.object(moments.urllib.request, 'urlopen', fake):
            moments._ask_ollama('x' * 5400)
        options = sent['options']
        self.assertGreaterEqual(options['num_predict'], 1000)
        # The prompt and the answer must both fit.
        self.assertGreaterEqual(options['num_ctx'], 5400 / 3 + options['num_predict'])


def _clip(text):
    return {'start': 0.0, 'end': 20.0, 'words': [{'text': t} for t in text.split()]}


class SuggestTitlesTests(unittest.TestCase):
    def test_model_titles_replace_first_words_and_are_marked_ai(self):
        clips = [_clip('do you make sure you keep it like healthy'), _clip('my brother wins i win')]
        prompts = []
        reply = {'titles': [
            {'clip': 1, 'title': '"Why Healthy Rivalry Wins."'},
            {'clip': 2, 'title': 'When My Brother Wins, I Win'},
        ]}

        def ask(prompt):
            prompts.append(prompt)
            return json.dumps(reply)

        self.assertEqual(moments.suggest_titles(clips, ask=ask), 2)
        self.assertEqual(len(prompts), 1)  # one request for every clip
        self.assertIn('Clip 2: my brother wins i win', prompts[0])
        self.assertEqual(clips[0]['title'], 'Why Healthy Rivalry Wins')
        self.assertEqual(clips[1]['title'], 'When My Brother Wins, I Win')
        self.assertEqual({c['title_source'] for c in clips}, {'ai'})

    def test_bad_reply_or_unusable_titles_leave_clips_for_the_fallback(self):
        clips = [_clip('one two three'), _clip('four five six')]
        self.assertEqual(moments.suggest_titles(clips, ask=lambda _: 'not json'), 0)
        reply = {'titles': [
            {'clip': 1, 'title': '   '},
            {'clip': 2, 'title': ' '.join(['word'] * 20)},  # a sentence, not a title
            {'clip': 9, 'title': 'No such clip'},
        ]}
        self.assertEqual(moments.suggest_titles(clips, ask=lambda _: json.dumps(reply)), 0)
        self.assertTrue(all('title' not in c for c in clips))

    def test_clips_without_words_are_not_sent(self):
        self.assertEqual(moments.suggest_titles([{'words': []}], ask=lambda _: self.fail('asked')), 0)

    def test_long_titles_are_cut_at_a_word(self):
        title = moments.clean_title('Title: The surprisingly simple reason everyone brother-wins together forever')
        self.assertLessEqual(len(title), moments.TITLE_MAX_CHARS)
        self.assertFalse(title.lower().startswith('title'))
        self.assertTrue('The surprisingly simple reason everyone brother-wins together forever'.startswith(title))


class SearchVideosTests(unittest.TestCase):
    def test_rejects_a_twitch_query_that_is_not_a_channel(self):
        with self.assertRaises(ValueError):
            ingestion.search_videos('two words', 'twitch')

    def test_youtube_results_are_trimmed_to_what_the_studio_shows(self):
        class Result:
            stdout = json.dumps({'entries': [
                {'url': 'https://www.youtube.com/watch?v=abc', 'title': 'A', 'duration': 90,
                 'thumbnails': [{'url': 'https://i.ytimg.com/a.jpg'}]},
                {'url': 'file:///etc/passwd', 'title': 'dropped'},
            ]})

        with patch('clipper.ingestion.subprocess.run', return_value=Result()) as run:
            found = ingestion.search_videos('  moon   landing ', 'youtube')
        self.assertEqual(run.call_args.args[0][-1], 'ytsearch8:moon landing')
        self.assertEqual([r['title'] for r in found], ['A'])
        self.assertEqual(found[0]['thumbnail'], 'https://i.ytimg.com/a.jpg')


if __name__ == '__main__':
    unittest.main()
