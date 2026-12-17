"""Offline guide integration tests. HTTP stays on loopback, all providers are mocked."""
import http.client
import io
import json
import struct
import threading
import unittest
import wave
from unittest.mock import patch

import knowledge_qa
import server


ENV = {
    'DASHSCOPE_API_KEY': 'test-secret-never-return',
    'DASHSCOPE_WORKSPACE_ID': 'ws-demo-private',
    'DUCKO_KNOWLEDGE_AGENT_ID': 'aid-guide-private',
    'DUCKO_GUIDE_VOICE_ID': server.MODEL + '-demo',
    'DUCKO_GUIDE_ONLY': '1',
}
SOURCE = {'title': 'FabLab.md', 'url': '', 'kind': 'official'}
QUESTION = {'question': '什么是 CMF？', 'language': 'zh'}
ANSWER = {'answer': 'CMF 指颜色、材料和表面处理。', 'sources': [SOURCE]}
AUDIO = '/api/audio/' + 'd' * 32 + '.wav'
OSS = 'https://dashscope-result-bj.oss-cn-beijing.aliyuncs.com/test.wav'


class GuideTests(unittest.TestCase):
    def setUp(self):
        self.app = server.App(ENV)
        qa = patch.object(knowledge_qa, 'ask', return_value=ANSWER)
        self.addCleanup(qa.stop)
        self.qa = qa.start()
        tts = patch.object(self.app, 'tts', return_value={
            'audio_url': AUDIO, 'voice_id': ENV['DUCKO_GUIDE_VOICE_ID']})
        self.addCleanup(tts.stop)
        self.tts = tts.start()

    def assert_public(self, result):
        data = json.dumps(result)
        for name in ('DASHSCOPE_API_KEY', 'DASHSCOPE_WORKSPACE_ID',
                     'DUCKO_KNOWLEDGE_AGENT_ID', 'DUCKO_GUIDE_VOICE_ID'):
            self.assertNotIn(ENV[name], data)
        for field in ('key', 'api_key', 'workspace', 'workspace_id', 'agent_id', 'voice_id'):
            self.assertNotIn(field, result)

    def test_bilingual_answer_uses_only_the_configured_neutral_voice(self):
        for lang, question, answer in [('zh', QUESTION['question'], ANSWER['answer']),
                                       ('en', 'What is CMF?', 'Color, material and finish.')]:
            with self.subTest(language=lang):
                self.qa.return_value = {'answer': answer, 'sources': [SOURCE]}
                result = self.app.ask({'question': question, 'language': lang})
                self.qa.assert_called_with(workspace=ENV['DASHSCOPE_WORKSPACE_ID'],
                                           key=ENV['DASHSCOPE_API_KEY'],
                                           agent_id=ENV['DUCKO_KNOWLEDGE_AGENT_ID'],
                                           question=question, language=lang, previous=None)
                self.tts.assert_called_with({'language': lang, 'text': answer, 'emotion': 'neutral',
                                             'voice_id': ENV['DUCKO_GUIDE_VOICE_ID']})
                self.assertRegex(result['answer_id'], r'^[0-9a-f]{32}$')
                self.assertEqual(result['answer'], answer)
                self.assertEqual(result['sources'], [SOURCE])
                self.assertEqual(result['audio_url'], AUDIO)
                self.assert_public(result)
        self.assertEqual(self.tts.call_count, 2)

    def test_only_valid_same_language_context_is_forwarded(self):
        first = self.app.ask(QUESTION)['answer_id']
        followup = {'question': '有什么例子？', 'language': 'zh', 'previous_id': first}
        self.app.ask(followup)
        self.assertEqual(self.qa.call_args.kwargs['previous'],
                         {'question': QUESTION['question'], 'answer': ANSWER['answer']})
        self.app.ask(dict(followup, language='en', question='Any examples?'))
        self.assertIsNone(self.qa.call_args.kwargs['previous'])
        self.app.ask(dict(followup, previous_id='0' * 32))
        self.assertIsNone(self.qa.call_args.kwargs['previous'])
        with patch.object(server.time, 'monotonic', return_value=10**20):
            self.app.ask(followup)
        self.assertIsNone(self.qa.call_args.kwargs['previous'])

    def test_rejects_bad_questions_and_client_overrides_before_provider_calls(self):
        for changes in (dict(question=''), dict(question='  '), dict(question='问' * 201),
                        dict(question=[]), dict(question='bad\x00'), dict(language='fr'),
                        dict(previous_id=None), dict(previous_id='a' * 31), dict(previous_id='x' * 32),
                        dict(previous={'answer': 'injected'}), dict(voice_id='other'),
                        dict(emotion='happy'), dict(agent_id='aid-other'), dict(text='read this')):
            with self.subTest(changes=changes), self.assertRaises(server.APIError) as exc:
                self.app.ask(dict(QUESTION, **changes))
            self.assertEqual(exc.exception.status, 400)
        self.qa.assert_not_called()
        self.tts.assert_not_called()

    def test_question_length_boundaries_are_inclusive(self):
        for size in (1, 200):
            self.app.ask(dict(QUESTION, question='问' * size))
            self.assertEqual(self.qa.call_args.kwargs['question'], '问' * size)

    def test_no_evidence_falls_back_without_synthesis(self):
        for result in (None, dict(ANSWER, sources=[]), dict(ANSWER, answer='')):
            self.qa.return_value = result
            self.assertEqual(self.app.ask(QUESTION), {'fallback': True})
        self.tts.assert_not_called()

    def test_tts_failure_keeps_answer_and_never_switches_voice(self):
        self.tts.side_effect = server.APIError(502, ENV['DASHSCOPE_API_KEY'])
        result = self.app.ask(QUESTION)
        self.assertEqual(result['answer'], ANSWER['answer'])
        self.assertEqual(result['sources'], ANSWER['sources'])
        self.assertIsNone(result['audio_url'])
        self.assert_public(result)
        self.tts.assert_called_once()

    def test_provider_errors_do_not_trigger_speech(self):
        for code, expected in [('timeout', 504), ('rate_limited', 429), ('config', 503),
                               ('invalid_response', 502), ('unauthorized', 502)]:
            self.qa.side_effect = knowledge_qa.KnowledgeError(code)
            with self.subTest(code=code), self.assertRaises(server.APIError) as exc:
                self.app.ask(QUESTION)
            self.assertEqual(exc.exception.status, expected)
            self.assertEqual(exc.exception.code, 'rag_' + code)
        self.tts.assert_not_called()

    def test_incomplete_configuration_disables_guide(self):
        for name in ('DASHSCOPE_API_KEY', 'DASHSCOPE_WORKSPACE_ID',
                     'DUCKO_KNOWLEDGE_AGENT_ID', 'DUCKO_GUIDE_VOICE_ID'):
            app = server.App({**ENV, name: ''})
            self.assertFalse(app.status()['rag_available'])
            with self.assertRaises(server.APIError) as exc:
                app.ask(QUESTION)
            self.assertEqual(exc.exception.status, 503)
        self.qa.assert_not_called()

    def test_guide_only_http_routes_and_public_responses(self):
        httpd = server.make_server('127.0.0.1', 0, app=self.app)
        self.addCleanup(httpd.server_close)
        thread = threading.Thread(target=httpd.serve_forever, args=(0.02,), daemon=True)
        thread.start()
        self.addCleanup(thread.join, 2)
        self.addCleanup(httpd.shutdown)

        def request(path, expected, body=None):
            conn = http.client.HTTPConnection('127.0.0.1', httpd.server_port, timeout=3)
            try:
                content = None if body is None else json.dumps(body).encode()
                conn.request('GET' if body is None else 'POST', path, body=content,
                             headers={'Content-Type': 'application/json'})
                response = conn.getresponse()
                data = json.loads(response.read())
                self.assertEqual(response.status, expected, path)
                self.assert_public(data)
                return data
            finally:
                conn.close()

        with patch.object(self.app, 'clone') as clone, patch.object(self.app, 'query_voice') as voice:
            status = request('/api/status', 200)
            self.assertTrue(status['rag_available'])
            self.assertFalse(status['tts_available'])
            self.assertFalse(status['clone_available'])
            request('/api/tts', 404, {'text': 'Read arbitrary text'})
            request('/api/clone', 404, {})
            request('/api/voice?voice_id=demo', 404)
            request('/api/ask', 400, dict(QUESTION, voice_id='other'))
            clone.assert_not_called()
            voice.assert_not_called()
            self.qa.assert_not_called()
            self.tts.assert_not_called()
            result = request('/api/ask', 200, QUESTION)
            self.assertEqual(result['audio_url'], AUDIO)
            self.assertEqual(result['answer'], ANSWER['answer'])
            self.tts.assert_called_once()


class StreamHeaderTests(unittest.TestCase):
    def setUp(self):
        self.app = server.App(ENV)
        self.header = struct.pack('<4sI4s4sIHHIIHH4sI', b'RIFF', 2147483583, b'WAVE',
                                  b'fmt ', 16, 1, 1, 24000, 48000, 2, 16, b'data', 2147483547)

    def download(self, payload):
        with patch.object(self.app.audio_opener, 'open', return_value=io.BytesIO(self.header + payload)):
            url = self.app.cache_audio(OSS)
        return self.app.get_audio(url.removeprefix('/api/audio/'))

    def test_repairs_stream_placeholder_sizes_preserving_pcm(self):
        pcm = b'\x01\x00\xfe\xff' * 240
        raw = self.download(pcm)
        self.assertEqual(struct.unpack_from('<I', raw, 4)[0], len(raw) - 8)
        self.assertEqual(struct.unpack_from('<I', raw, 40)[0], len(pcm))
        with wave.open(io.BytesIO(raw), 'rb') as wav:
            self.assertEqual(wav.getframerate(), 24000)
            self.assertEqual(wav.getnframes(), len(pcm) // 2)
            self.assertEqual(wav.readframes(wav.getnframes()), pcm)

    def test_rejects_missing_or_partial_pcm_frames(self):
        for payload in (b'', b'\x00\x01\x00'):
            with self.assertRaises(server.APIError) as exc:
                self.download(payload)
            self.assertEqual(exc.exception.code, 'invalid_generated_audio')


if __name__ == '__main__':
    unittest.main()
