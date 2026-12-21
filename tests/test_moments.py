"""AI moment picking and video search, without Ollama or the network."""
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
