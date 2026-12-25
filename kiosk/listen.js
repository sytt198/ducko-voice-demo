// One visitor, one utterance. Audio stays in memory and goes to the local ASR worker.
(() => {
  'use strict';
  const LIMIT = 15, RATE = 16000;
  const Audio = window.AudioContext || window.webkitAudioContext;
  const supported = () => !!(Audio && window.DuckoBrowserASR?.supported());
  const aborted = () => new DOMException('Cancelled', 'AbortError');
  let active = null;

  function release(turn) {
    clearTimeout(turn.timer);
    turn.finish = null;
    turn.stream?.getTracks().forEach(track => track.stop());
    turn.stream = null;
    if (turn.node) turn.node.onaudioprocess = null;
    for (const node of [turn.input, turn.node, turn.mute]) node?.disconnect();
    turn.input = turn.node = turn.mute = null;
    turn.ctx?.close().catch(() => {});
    turn.ctx = null;
  }

  function cancel() {
    const turn = active;
    if (!turn) return;
    active = null;
    release(turn);
    turn.controller.abort();
    turn.reject(aborted());
  }

  function finish() { active?.finish?.(); }

  // Convert a bounded mono buffer to Vosk's 16 kHz input, including 44.1 kHz devices.
  function convert(pcm, count, rate) {
    const ratio = rate / RATE;
    const out = new Float32Array(Math.floor(count / ratio));
    for (let i = 0; i < out.length; i++) {
      const from = Math.floor(i * ratio);
      const to = Math.max(from + 1, Math.floor((i + 1) * ratio));
      let sum = 0;
      for (let j = from; j < to; j++) sum += pcm[j];
      out[i] = sum / (to - from);
    }
    return out;
  }

  async function run(turn, lang, onState, options) {
    const { signal } = turn.controller;
    const check = () => { if (signal.aborted || document.hidden) throw aborted(); };
    const show = state => { check(); onState(state); check(); };
    const engine = window.DuckoBrowserASR;
    // Resume on tap and prepare the local recogniser before requesting audio.
    const ctx = turn.ctx = new Audio();
    const pending=ctx.resume();
    show('loading');
    await Promise.all([pending,engine.prepare(lang,options.onProgress,signal)]);
    check();show('permission');
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true,
        ...(options.deviceId ? {deviceId:{exact:options.deviceId}}:{}) }
    });
    if(signal.aborted||document.hidden){stream.getTracks().forEach(t=>t.stop());throw aborted()}
    turn.stream=stream;
    const rate = ctx.sampleRate;
    const pcm = new Float32Array(rate * LIMIT);
    const input = turn.input = ctx.createMediaStreamSource(stream);
    const node = turn.node = ctx.createScriptProcessor(2048, 1, 1);
    const mute = turn.mute = ctx.createGain();
    mute.gain.value = 0;
    let count = 0, lastVoice = 0;
    await new Promise((resolve, reject) => {
      signal.addEventListener('abort', () => reject(aborted()), { once: true });
      turn.finish = () => { release(turn); resolve(); };
      node.onaudioprocess = event => {
        if (!turn.finish) return;
        const block = event.inputBuffer.getChannelData(0).subarray(0, pcm.length - count);
        pcm.set(block, count);
        count += block.length;
        let energy = 0;
        for (const sample of block) energy += sample * sample;
        if (energy > block.length * 0.012 ** 2) lastVoice = count;
        options.onLevel?.(Math.min(1,Math.sqrt(energy/block.length)*14),count/rate);
        if (count >= pcm.length || (lastVoice && count - lastVoice >= 1.4 * rate)) turn.finish();
      };
      input.connect(node);
      node.connect(mute);
      mute.connect(ctx.destination);
      turn.timer = setTimeout(turn.finish, LIMIT * 1000);
      show('listening');
    });
    check();
    if (count < rate / 4) throw new Error('Recording too short');
    show('recognizing');
    const samples=convert(pcm,count,rate);
    options.onAudio?.(samples);
    const { text } = await engine.transcribe(samples, lang, signal);
    check();
    if (!text?.trim()) throw new Error('No speech recognized');
    return text.trim();
  }

  function start(lang, onState = () => {}, options = {}) {
    cancel();
    if (!supported() || !['zh', 'en'].includes(lang)) {
      return Promise.reject(new DOMException('Speech unavailable', 'NotSupportedError'));
    }
    return new Promise((resolve, reject) => {
      const turn = active = { controller: new AbortController(), reject };
      run(turn, lang, onState, options).finally(() => {
        if (active === turn) {
          active = null;
          release(turn);
        }
      }).then(resolve, reject);
    });
  }

  window.KioskMic = Object.freeze({ supported, start, finish, cancel });
  window.addEventListener('pagehide', cancel);
  document.addEventListener('visibilitychange', () => { if (document.hidden) cancel(); });
})();
