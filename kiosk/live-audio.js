/* One utterance per player. PCM never leaves this tab or enters the PWA cache. */
(() => {
  'use strict';
  const HZ = 24000, MAX_BYTES = 16 * 1024 * 1024;
  const aborted = () => new DOMException('Playback was cancelled', 'AbortError');
  const invalid = () => new Error('Invalid or incomplete voice stream');

  // A fetch read can end in the middle of a length, sample, or frame.
  async function receive(reader, accept) {
    let block = new Uint8Array(), index = 0, total = 0;
    async function fill() {
      while (index === block.length) {
        const next = await reader.read();
        if (next.done) return false;
        block = next.value;
        index = 0;
      }
      return true;
    }
    async function read(size) {
      const bytes = new Uint8Array(size);
      let offset = 0;
      while (offset < size) {
        if (!await fill()) throw invalid();
        const n = Math.min(size - offset, block.length - index);
        bytes.set(block.subarray(index, index + n), offset);
        offset += n;
        index += n;
      }
      return new DataView(bytes.buffer);
    }
    for (;;) {
      const size = (await read(4)).getUint32(0, true);
      if (!size) {
        if (!total || await fill()) throw invalid();
        return;
      }
      if (size % 2 || (total += size) > MAX_BYTES) throw invalid();
      accept(await read(size));
    }
  }

  class DuckoLiveAudio extends EventTarget {
    constructor() {
      super();
      this.error = null;
      this.paused = true;
      this.ended = false;
      this._speed = this._volume = 1;
      this._position = this._next = this._count = this._epoch = 0;
      this._clips = [];
      this._scheduled = new Set();
      this._samples = new Float32Array(2048);
      this._used = 0;
    }
    get duration() { return this._complete ? this.bufferedSeconds : NaN; }
    get bufferedSeconds() { return this._count / HZ; }
    get currentTime() {
      if (!this._scheduled.size) return this._position;
      const now = this._context.currentTime;
      let position = this._position;
      for (const clip of this._scheduled) {
        if (now < clip.when) break;
        position = Math.max(position, Math.min(clip.end, clip.start + (now - clip.when) * this._speed));
      }
      return position;
    }
    set currentTime(value) {
      if (this._disposed || this.error || !Number.isFinite(value)) return;
      this._stopNodes();
      this._position = Math.max(0, Math.min(value, this.bufferedSeconds));
      this.ended = false;
      this._pump();
      this._emit('timeupdate');
    }
    get volume() { return this._volume; }
    set volume(value) {
      if (!Number.isFinite(value)) return;
      this._volume = Math.max(0, Math.min(1, value));
      if (this._gain) this._gain.gain.value = this._volume;
    }
    get playbackRate() { return this._speed; }
    set playbackRate(value) {
      if (!Number.isFinite(value) || value <= 0 || this._speed === value) return;
      this._stopNodes();
      this._speed = value;
      this._pump();
    }
    _emit(type) {
      if (!this._disposed) this.dispatchEvent(new Event(type));
    }
    _setup() {
      if (this._context) return;
      const Context = window.AudioContext || window.webkitAudioContext;
      this._context = new Context({latencyHint:'interactive'});
      this._gain = this._context.createGain();
      this._gain.gain.value = this.volume;
      this._gain.connect(this._context.destination);
    }
    _flush() {
      if (!this._used) return;
      this._setup();
      const buffer = this._context.createBuffer(1, this._used, HZ);
      buffer.getChannelData(0).set(this._samples.subarray(0, this._used));
      const start = this._count / HZ;
      this._count += this._used;
      this._used = 0;
      this._clips.push({buffer, start, end:this.bufferedSeconds});
      this._pump();
    }
    _append(bytes) {
      if (this._disposed) throw aborted();
      for (let i = 0; i < bytes.byteLength; i += 2) {
        this._samples[this._used++] = bytes.getInt16(i, true) / 32768;
        if (this._used === this._samples.length) this._flush();
      }
      // Coalesce tiny fragments to avoid scheduling a node per sample.
      if (this._used >= 720) this._flush();
    }
    async open(response) {
      if (this._disposed) throw aborted();
      if (this._opened) throw new Error('The stream is already open');
      this._opened = true;
      try {
        if (!response?.ok || response.headers.get('Content-Type')?.split(';')[0].trim().toLowerCase() !== 'application/octet-stream' || !response.body) throw invalid();
        this._reader = response.body.getReader();
        await receive(this._reader, bytes => this._append(bytes));
        if (this._disposed) throw aborted();
        this._flush();
        this._complete = true;
        this._emit('loadedmetadata');
        this._pump();
      } catch (err) {
        if (this._disposed) throw aborted();
        this.error = err;
        this._release();
        this._emit('error');
        throw err;
      } finally {
        this._reader?.releaseLock();
        this._reader = null;
      }
    }
    _pump() {
      if (this.paused || this._disposed || this.error) return;
      const ctx = this._context;
      while (this._next < this._clips.length) {
        const clip = this._clips[this._next++];
        if (clip.end <= this._position) continue;
        const node = ctx.createBufferSource();
        node.buffer = clip.buffer;
        node.playbackRate.value = this._speed;
        node.connect(this._gain);
        const start = Math.max(this._position, clip.start);
        const when = this._until > ctx.currentTime ? this._until : ctx.currentTime + .018;
        this._until = when + (clip.end - start) / this._speed;
        const queued = {node, when, start, end:clip.end};
        this._scheduled.add(queued);
        node.onended = () => {
          if (!this._scheduled.delete(queued)) return;
          node.disconnect();
          this._position = Math.max(this._position, queued.end);
          if (!this._scheduled.size) this._pump();
        };
        node.start(when, start - clip.start);
      }
      if (this._scheduled.size) {
        if (!this._playing) { this._playing = true; this._emit('playing'); }
      } else if (!this._complete) {
        if (this._playing) { this._playing = false; this._emit('waiting'); }
      } else if (this._position >= this.duration) {
        this._stopNodes();
        clearInterval(this._ticker);
        this.paused = this.ended = true;
        this._emit('timeupdate');
        this._emit('ended');
      }
    }
    _stopNodes() {
      this._position = this.currentTime;
      for (const {node} of this._scheduled) {
        node.onended = null;
        node.stop();
        node.disconnect();
      }
      this._scheduled.clear();
      this._next = this._until = 0;
      this._playing = false;
    }
    async play() {
      if (this._disposed) throw aborted();
      if (this.error) throw this.error;
      if (!this.paused) return;
      const epoch = ++this._epoch;
      this._setup();
      if (this.ended) this.currentTime = 0;
      // Call resume inside the user gesture, even before fetch has resolved.
      if (this._context.state !== 'running') {
        let timeout;
        try {
          await Promise.race([this._context.resume(), new Promise((_,reject) => {
            timeout = setTimeout(() => reject(new DOMException('Tap Play to enable audio', 'NotAllowedError')), 1800);
          })]);
        } finally { clearTimeout(timeout); }
      }
      if (epoch !== this._epoch || this._disposed) throw aborted();
      this.paused = false;
      this._ticker = setInterval(() => this._emit('timeupdate'), 120);
      this._emit('play');
      this._pump();
    }
    pause() {
      this._epoch++;
      if (this.paused) return;
      this._stopNodes();
      clearInterval(this._ticker);
      this.paused = true;
      this._emit('pause');
    }
    _release() {
      this._epoch++;
      this._stopNodes();
      clearInterval(this._ticker);
      this.paused = true;
      this._clips.length = 0;
      this._samples = null;
      this._reader?.cancel().catch(() => {});
      this._gain?.disconnect();
      this._context?.close().catch(() => {});
      this._context = this._gain = null;
    }
    dispose() {
      if (this._disposed) return;
      this._disposed = true;
      this._release();
    }
  }
  window.DuckoLiveAudio = DuckoLiveAudio;
})();
