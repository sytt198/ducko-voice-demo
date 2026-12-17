"""Offline Knowledge Chat SSE contract tests. No credentials or live calls."""
import io
import json
import unittest
import urllib.error
from unittest.mock import patch

import knowledge_qa as qa


def frame(text='', step='generating', role='assistant', change='', finish='',
          extra_json=None):
    msg = {'role': role, 'content': text, 'extra': {'step': step, 'step_change': change},
           'additional_kwargs': {'extra_json': extra_json}}
    obj = {'code': '200', 'output': {'choices': [{'message': msg, 'finish_reason': finish}]}}
    return b'data: ' + json.dumps(obj, ensure_ascii=False).encode() + b'\r\n\r\n'


def evidence(*docs, encoded=False):
    obj = {'docs': docs}
    if encoded:
        obj = json.dumps(obj)
    return frame('PRIVATE TOOL CONTENT', 'tool_calling', 'tool', 'tool_return', extra_json=obj)


DOC = {'text': 'PRIVATE EVIDENCE TEXT', 'metadata': {'file_name': 'FabLab.md'},
       '_citation_index': 1, 'url': 'https://example.invalid/private?Signature=123'}
END = frame(change='generation_end', finish='stop')


class KnowledgeTests(unittest.TestCase):
    def setUp(self):
        op = patch.object(qa.urllib.request, 'build_opener')
        self.addCleanup(op.stop)
        self.build = op.start()
        self.open = self.build.return_value.open
        self.options = dict(workspace='ws-test', key='test-secret', agent_id='aid-guide',
                            question='保护套用什么材料？', language='zh')

    def ask(self, wire=b'', **changes):
        self.open.return_value = io.BytesIO(wire)
        return qa.ask(**{**self.options, **changes})

    def test_request_and_answer_exclude_planning_tools_and_unused_citations(self):
        wire = (b': ping\n\nid: 12\nevent: result\n' + frame('INTERNAL', step='planning')
                + evidence(DOC, {'title': 'unused', '_citation_index': 2}, encoded=True)
                + frame(change='generation_start') + frame('选 **TPU**')
                + frame([{'type': 'text', 'text': '[1]。'}, {'type': 'image', 'text': 'ignore'}])
                + END + b'data: [DONE]\n\n')
        self.assertEqual(self.ask(wire), {'answer': '选 TPU。', 'sources': [
            {'title': 'FabLab.md', 'url': '', 'kind': 'official'}]})
        request = self.open.call_args.args[0]
        self.assertEqual(request.full_url,
                         'https://ws-test.cn-beijing.maas.aliyuncs.com/api/v2/apps/knowledge/chat')
        self.assertEqual(request.get_method(), 'POST')
        self.assertEqual(request.get_header('Authorization'), 'Bearer test-secret')
        self.assertEqual(request.get_header('Accept'), 'text/event-stream')
        data = json.loads(request.data)
        self.assertTrue(data['stream'])
        self.assertEqual(data['parameters']['agent_options'], {'agent_id': 'aid-guide'})
        self.assertEqual(len(data['input']['messages']), 1)
        self.assertIn(self.options['question'], data['input']['messages'][0]['content'])
        self.assertIsNone(self.build.call_args.args[0].redirect_request(None, None, 307, '', {}, ''))

    def test_english_history_and_named_references(self):
        result = self.ask(evidence(DOC, DOC, {'title': 'Second document', '_citation_index': '2'})
                          + frame('TPU bends.[1, 2]', finish='stop'), language='en',
                          previous=dict(question='What is ABS?', answer='A rigid material.'),
                          question='What about TPU?')
        self.assertEqual(result['answer'], 'TPU bends.')
        self.assertEqual([s['title'] for s in result['sources']], ['FabLab.md', 'Second document'])
        msgs = json.loads(self.open.call_args.args[0].data)['input']['messages']
        self.assertEqual([m['role'] for m in msgs], ['user', 'assistant', 'user'])
        self.assertIn('English', msgs[2]['content'])

    def test_no_evidence_no_answer(self):
        for wire in [frame('Unsupported'), evidence() + frame('No docs'),
                     evidence({}) + frame('Empty result'), evidence(DOC) + frame('NO_EVIDENCE'),
                     evidence(DOC) + frame('Unmatched reference [99]'),
                     evidence(DOC) + frame('https://example.org/download?Signature=x'),
                     evidence(DOC) + frame('test-secret'), evidence(DOC) + frame('x'*1001)]:
            self.assertIsNone(self.ask(wire + END))

    def test_unsafe_filename_is_not_forwarded(self):
        result = self.ask(evidence({'title': 'E:/private/data.md', 'text': 'invisible'})
                          + frame('您好。') + END)
        self.assertEqual(result['sources'][0]['title'], 'UNNC FabLab 知识库')

    def test_malformed_or_truncated_output_never_spoken(self):
        for wire in [b'', b'data: bad\n\n', b'data: ' + b'x' * qa._MAX_LINE,
                     evidence(DOC) + frame('Partial') + b'data: [DONE]\n\n',
                     evidence(DOC) + frame('Partial', finish='length'),
                     evidence(DOC) + frame('Wrong step', step='planning', finish='stop')]:
            with self.assertRaises(qa.KnowledgeError) as cm:
                self.ask(wire)
            self.assertEqual(cm.exception.code, 'invalid_response')

    def test_sse_error_redacted(self):
        wire = (evidence(DOC) + frame('Partial') + b'event: error\n'
                b'data: {"code":"THROTTLING.pipelineQPSLimit","message":"test-secret"}\n\n')
        with self.assertRaises(qa.KnowledgeError) as cm:
            self.ask(wire)
        self.assertEqual(str(cm.exception), 'rate_limited')

    def test_network_errors_are_sanitised(self):
        for exc, code in [(TimeoutError('private'), 'timeout'),
                          (urllib.error.URLError(TimeoutError()), 'timeout'),
                          (urllib.error.URLError('private'), 'unavailable'),
                          (urllib.error.HTTPError('x', 401, 'test-secret', {}, None), 'unauthorized'),
                          (urllib.error.HTTPError('x', 429, 'test-secret', {}, None), 'rate_limited')]:
            self.open.side_effect = exc
            with self.assertRaises(qa.KnowledgeError) as cm:
                self.ask()
            self.assertEqual(str(cm.exception), code)

    def test_total_timeout(self):
        with patch.object(qa.time, 'monotonic', side_effect=[1, 100]):
            with self.assertRaises(qa.KnowledgeError) as cm:
                self.ask(evidence(DOC) + frame('Too late') + END)
            self.assertEqual(cm.exception.code, 'timeout')

    def test_invalid_arguments_rejected_locally(self):
        for args in [dict(workspace='w.example.com'), dict(workspace='w@host/path'),
                     dict(key=''), dict(key='key\r\nX: fake'), dict(agent_id='kb-not-an-agent'),
                     dict(previous={'role': 'system'}), dict(question=''), dict(question='x'*501),
                     dict(question=[]), dict(language='unsupported')]:
            with self.assertRaises(qa.KnowledgeError):
                self.ask(**args)
        self.open.assert_not_called()


if __name__ == '__main__':
    unittest.main()
