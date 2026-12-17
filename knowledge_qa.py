"""Beijing Bailian Knowledge Chat v2. No storage, SDK or client-facing secrets.

The knowledge QA service (not the search service) selects the LLM and index.
Wire contract: https://help.aliyun.com/zh/model-studio/knowledgechat
"""
import http.client
import json
import re
import time
import urllib.error
import urllib.request


class KnowledgeError(Exception):
    """Only fixed local error codes may cross the API boundary."""

    def __init__(self, code):
        super().__init__(code)
        self.code = code


class _NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


_MAX_LINE = 1024 * 1024
_MAX_STREAM = 4 * 1024 * 1024
_DEADLINE = 45
_PROMPT = {
    'zh': ('请检索知识库，仅根据相关资料用中文简短回答访客。保留引用，'
           '正文适合朗读，不念链接或文件名。没有可靠依据只回复 NO_EVIDENCE。\n访客问题：'),
    'en': ('Search the knowledge base. Answer briefly in English using only relevant '
           'evidence. Keep citations. Omit URLs and file names from the spoken text. '
           'If unsupported, reply only NO_EVIDENCE.\nVisitor question: '),
}
_PRIVATE = re.compile(
    r'https?://|www\.|[A-Za-z]:[/\\]|\b(?:sk-|aid-|ws-|qwen-audio-)[A-Za-z0-9_.-]{6,}'
    r'|\b(?:authorization|bearer|signature|accesskeyid)\b|<[^>]*>|[\x00-\x08\x0b\x0c\x0e-\x1f]',
    re.I)
_CITE = re.compile(
    r'(?:\[\[?|【|\[\^)(?:citation|ref|参考资料|引用)?\s*[:：#]?\s*'
    r'(\d+(?:\s*[,，、]\s*\d+)*)(?:\]?\]|】)', re.I)


def _error(code):
    if str(code) in ('401', '403', 'InvalidApiKey', 'AccessDenied'):
        return KnowledgeError('unauthorized')
    if str(code) == '429' or str(code).upper().startswith('THROTTL'):
        return KnowledgeError('rate_limited')
    if str(code) in ('408', '504'):
        return KnowledgeError('timeout')
    return KnowledgeError('unavailable')


def _events(stream, deadline):
    """Bound the size of each frame and the entire response. Ignore SSE metadata."""
    total = 0
    event, data = '', []
    while True:
        line = stream.readline(_MAX_LINE + 1)
        if time.monotonic() > deadline:
            raise KnowledgeError('timeout')
        total += len(line)
        if len(line) > _MAX_LINE or total > _MAX_STREAM:
            raise KnowledgeError('invalid_response')
        raw = line.decode('utf-8-sig').rstrip('\r\n')
        if not raw.strip():
            if data:
                payload = '\n'.join(data)
                if payload.strip() == '[DONE]':
                    return
                frame = json.loads(payload)
                if not isinstance(frame, dict):
                    raise KnowledgeError('invalid_response')
                if event == 'error' or str(frame.get('code', 200)) != '200':
                    raise _error(frame.get('code'))
                yield frame
            elif event == 'error':
                raise KnowledgeError('unavailable')
            if not line:
                return
            event, data = '', []
        elif raw.startswith('event:'):
            event = raw[6:].strip()
        elif raw.startswith('data:'):
            data.append(raw[5:].lstrip(' '))


def _object(value):
    if isinstance(value, str):
        try:
            value = json.loads(value)
        except ValueError:
            return {}
    return value if isinstance(value, dict) else {}


def _references(message, key, language):
    """Use structured tool results only. Never return raw chunks or signed URLs."""
    extra = _object(_object(message.get('additional_kwargs')).get('extra_json'))
    docs = extra.get('docs')
    if not isinstance(docs, list):
        return
    for doc in docs:
        if not isinstance(doc, dict) or not doc:
            continue
        metadata = _object(doc.get('metadata') or doc.get('meta'))
        title = next((s.strip() for record in (doc, metadata)
                      for name in ('file_name', 'fileName', 'doc_name', 'document_name', 'title')
                      for s in [record.get(name)] if isinstance(s, str) and s.strip()), '')
        if not title and not any(doc.get(k) for k in ('text', 'content', 'page_content', 'chunk_content', 'file_id')):
            continue
        if not title or key in title or len(title) > 128 or _PRIVATE.search(title) or re.search(r'[/\\\r\n]', title):
            title = 'UNNC FabLab 知识库' if language == 'zh' else 'UNNC FabLab knowledge base'
        index = doc.get('_citation_index', doc.get('citation_index', metadata.get('_citation_index')))
        yield str(index) if str(index).isdigit() else None, title


def _text(content):
    if isinstance(content, str):
        return content
    if isinstance(content, list):
        return ''.join(p['text'] for p in content if isinstance(p, dict)
                       and p.get('type', 'text') == 'text' and isinstance(p.get('text'), str))
    return ''


def _read(stream, deadline, key, language):
    pieces, refs = [], []
    for frame in _events(stream, deadline):
        choices = _object(frame.get('output')).get('choices')
        if not isinstance(choices, list) or not choices:
            continue
        choice = _object(choices[0])
        msg = _object(choice.get('message'))
        status = _object(msg.get('extra'))
        if msg.get('role') == 'tool':
            refs.extend(_references(msg, key, language))
            continue
        if status.get('step') != 'generating' or msg.get('role') != 'assistant':
            continue
        if choice.get('finish_reason') not in (None, '', 'stop'):
            raise KnowledgeError('invalid_response')
        pieces.append(_text(msg.get('content')))
        if choice.get('finish_reason') == 'stop' or status.get('step_change') == 'generation_end':
            break
    else:
        raise KnowledgeError('invalid_response')  # Never speak a truncated answer.
    text = ''.join(pieces).strip()
    if not refs or not text or 'NO_EVIDENCE' in text.upper() or key in text or _PRIVATE.search(text):
        return None
    cited = {n for match in _CITE.findall(text) for n in re.findall(r'\d+', match)}
    if cited and any(idx for idx, _ in refs):
        if not cited.issubset({idx for idx, _ in refs}):
            return None
        refs = [(idx, title) for idx, title in refs if idx in cited]
    text = re.sub(r'\s+([，。！？,.!?])', r'\1', ' '.join(_CITE.sub('', text).split()))
    text = text.replace('**', '').replace('`', '').strip()
    if not text or len(text) > 1000:
        return None
    titles = list(dict.fromkeys(title for _, title in refs))[:5]
    return {'answer': text, 'sources': [{'title': t, 'url': '', 'kind': 'official'} for t in titles]}


def _field(value, limit):
    if not isinstance(value, str) or not value.strip() or len(value) > limit:
        raise KnowledgeError('invalid_request')
    return value.strip()


def ask(*, workspace, key, agent_id, question, language, previous=None):
    """Return {'answer', 'sources'}, None without evidence, or raise KnowledgeError."""
    if not (isinstance(workspace, str) and re.fullmatch(r'[a-zA-Z0-9][a-zA-Z0-9-]{0,62}', workspace)
            and isinstance(agent_id, str) and re.fullmatch(r'aid-[a-zA-Z0-9_-]{1,128}', agent_id)
            and isinstance(key, str) and re.fullmatch(r'[!-~]{1,1024}', key)):
        raise KnowledgeError('config')
    if language not in ('zh', 'en'):
        raise KnowledgeError('invalid_request')
    messages = []
    if previous is not None:
        if not isinstance(previous, dict):
            raise KnowledgeError('invalid_request')
        messages.extend([{'role': 'user', 'content': _field(previous.get('question'), 500)},
                         {'role': 'assistant', 'content': _field(previous.get('answer'), 1000)}])
    messages.append({'role': 'user', 'content': _PROMPT[language] + _field(question, 500)})
    body = {'stream': True, 'input': {'messages': messages},
            'parameters': {'agent_options': {'agent_id': agent_id}}}
    req = urllib.request.Request(
        f'https://{workspace}.cn-beijing.maas.aliyuncs.com/api/v2/apps/knowledge/chat',
        data=json.dumps(body).encode('ascii'),
        headers={'Authorization': 'Bearer ' + key, 'Content-Type': 'application/json',
                 'Accept': 'text/event-stream'}, method='POST')
    deadline = time.monotonic() + _DEADLINE
    try:
        with urllib.request.build_opener(_NoRedirect()).open(req, timeout=20) as response:
            return _read(response, deadline, key, language)
    except urllib.error.HTTPError as exc:
        exc.close()
        raise _error(exc.code) from None
    except TimeoutError:
        raise KnowledgeError('timeout') from None
    except (urllib.error.URLError, OSError, http.client.HTTPException) as exc:
        timed_out = isinstance(getattr(exc, 'reason', None), TimeoutError)
        raise KnowledgeError('timeout' if timed_out else 'unavailable') from None
    except (ValueError, RecursionError):
        raise KnowledgeError('invalid_response') from None
