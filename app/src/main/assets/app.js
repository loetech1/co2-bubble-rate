'use strict';
(() => {
  const $ = id => document.getElementById(id);
  const video = $('video'), overlay = $('overlay'), viewer = $('viewer');
  const chart = $('chart'), ctx = overlay.getContext('2d'), graph = chart.getContext('2d');
  const sample = document.createElement('canvas');
  sample.width = 32; sample.height = 32;
  const sampler = sample.getContext('2d', { willReadFrequently: true });
  const gray = new Uint8Array(1024);
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const formatLevel = v => v < 10 ? v.toFixed(2) : v.toFixed(1);
  const centre = () => ({ x: 0.42, y: 0.48, w: 0.16, h: 0.04 });
  let roi = centre(), drag = null, automatic = true;
  let source = '', stream = null, objectUrl = null, running = false, generation = 0;
  let detector, lastResult, lastMedia, lastFrame, lastGraph, lastInfo, pulseUntil;
  let taps = null, tapMarks = [];
  let history, scale, peak, peakTime, stalled, callback = null, hintTimer, pulseTimer;
  const decoded = typeof video.requestVideoFrameCallback === 'function';
  const status = (message, kind = 'idle') => {
    if ($('status').textContent !== message) $('status').textContent = message;
    if ($('reading').dataset.kind !== kind) $('reading').dataset.kind = kind;
  };
  function blank(message, kind) {
    $('bpm').textContent = $('bps').textContent = '—';
    units(false);
    status(message, kind);
  }
  function units(peaks) {
    $('minuteUnit').textContent = peaks ? 'peaks / min' : 'drops / min';
    $('secondUnit').textContent = peaks ? 'peaks / sec' : 'drops / sec';
  }
  function setPulse(active) {
    $('pulse').classList.toggle('active', active);
    if (active) {
      clearTimeout(pulseTimer);
      pulseTimer = setTimeout(() => {
        setPulse(false);
        drawOverlay();
      }, 70);
    }
  }
  function reset() {
    detector = new BubbleDetector({ auto: automatic, threshold: thresholdForSensitivity(+$('sensitivity').value),
      minGap: +$('gap').value / 1000, mode: $('mode').value, filterRepeats: $('filterRepeats').checked });
    history = [];
    setComparison(false);
    lastMedia = -1; lastResult = null; lastFrame = performance.now(); stalled = false;
    syncLock();
    lastGraph = lastInfo = -Infinity; pulseUntil = peakTime = peak = 0;
    scale = Math.max(2, detector.threshold * 2.4);
    clearTimeout(pulseTimer); setPulse(false);
    $('count').textContent = '0'; $('fps').textContent = '— fps';
    $('meterText').textContent = running ? 'Sampling…' : 'Waiting for input';
    $('thresholdText').textContent = automatic ? 'Auto trigger' : 'Trigger ' + formatLevel(detector.threshold);
    $('signal').style.transform = 'scaleY(0)';
    $('peak').hidden = true;
    $('threshold').hidden = automatic;
    $('threshold').style.bottom = detector.threshold / scale * 100 + '%';
    blank(running ? 'Learning the light level…' : source === 'file' ? 'Video paused' : 'Ready · 50–400 drops/min');
    drawGraph(); drawOverlay();
  }
  function syncBox() {
    for (const [key, id] of Object.entries({ x: 'roiX', y: 'roiY', w: 'roiW', h: 'roiH' }))
      $(id).value = (roi[key] * 100).toFixed(1);
  }
  function videoRect() {
    const w = viewer.clientWidth, h = viewer.clientHeight;
    const scaleBy = viewer.classList.contains('fit') ? Math.min : Math.max;
    const factor = scaleBy(w / video.videoWidth, h / video.videoHeight);
    const vw = video.videoWidth * factor, vh = video.videoHeight * factor;
    return { x: (w - vw) / 2, y: (h - vh) / 2, w: vw, h: vh };
  }
  function sizeCanvas(canvas, context) {
    const dpr = Math.min(3, window.devicePixelRatio || 1);
    const width = canvas.clientWidth, height = canvas.clientHeight;
    const w = Math.round(width * dpr), h = Math.round(height * dpr);
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    context.setTransform(dpr, 0, 0, dpr, 0, 0);
    context.clearRect(0, 0, width, height);
    return { width, height };
  }
  function drawOverlay() {
    const { width, height } = sizeCanvas(overlay, ctx);
    if (!source || !video.videoWidth || !$('placeholder').hidden) return;
    const r = videoRect();
    const x = r.x + roi.x * r.w, y = r.y + roi.y * r.h, w = roi.w * r.w, h = roi.h * r.h;
    ctx.fillStyle = 'rgba(2,12,15,.24)';
    ctx.beginPath(); ctx.rect(0, 0, width, height); ctx.rect(x, y, w, h); ctx.fill('evenodd');
    const hit = performance.now() < pulseUntil;
    ctx.strokeStyle = hit ? '#fff' : '#65ffca'; ctx.lineWidth = 1.5;
    ctx.shadowColor = '#021a18'; ctx.shadowBlur = 3;
    ctx.strokeRect(x, y, w, h);
    ctx.lineWidth = 3; ctx.lineCap = 'round';
    for (const dx of [0, 1]) for (const dy of [0, 1]) {
      const cx = x + dx * w, cy = y + dy * h;
      ctx.beginPath();
      ctx.moveTo(cx + (1 - dx * 2) * Math.min(12, w / 3), cy);
      ctx.lineTo(cx, cy); ctx.lineTo(cx, cy + (1 - dy * 2) * Math.min(8, h / 3));
      ctx.stroke();
    }
    ctx.shadowBlur = 0;
  }
  function setFit(fit) {
    viewer.classList.toggle('fit', fit);
    $('fitLabel').textContent = fit ? 'Fill' : 'Fit';
    drawOverlay();
  }
  function revealBox() {
    if (source && video.videoWidth && !viewer.classList.contains('fit')) {
      const r = videoRect();
      if (r.x + roi.x * r.w < 0 || r.y + roi.y * r.h < 0 ||
          r.x + (roi.x + roi.w) * r.w > viewer.clientWidth ||
          r.y + (roi.y + roi.h) * r.h > viewer.clientHeight) setFit(true);
    }
    drawOverlay();
  }
  $('fit').onclick = () => {
    setFit(!viewer.classList.contains('fit'));
    if (!viewer.classList.contains('fit')) {
      const r = videoRect();
      const nextX = clamp(roi.x, -r.x / r.w, 1 + r.x / r.w - roi.w);
      const nextY = clamp(roi.y, -r.y / r.h, 1 + r.y / r.h - roi.h);
      if (roi.w * r.w > viewer.clientWidth || roi.h * r.h > viewer.clientHeight) {
        setFit(true); return;
      }
      if (nextX !== roi.x || nextY !== roi.y) {
        roi.x = nextX; roi.y = nextY; syncBox(); reset();
      }
    }
  };
  function point(event) {
    const rect = overlay.getBoundingClientRect(), r = videoRect();
    return { x: clamp((event.clientX - rect.left - r.x) / r.w, 0, 1),
      y: clamp((event.clientY - rect.top - r.y) / r.h, 0, 1) };
  }
  overlay.onpointerdown = e => {
    if (!source || !video.videoWidth || drag || !e.isPrimary) return;
    $('aimHint').hidden = true;
    drag = { id: e.pointerId, start: point(e), previous: roi, x: e.clientX, y: e.clientY };
    overlay.setPointerCapture(e.pointerId);
    blank('Positioning detection box');
  };
  function position(e) {
    if (!drag || drag.id !== e.pointerId) return;
    const p = point(e), s = drag.start;
    const moved = Math.hypot(e.clientX - drag.x, e.clientY - drag.y) >= 6;
    const w = moved ? Math.max(.02, Math.abs(p.x - s.x)) : drag.previous.w;
    const h = moved ? Math.max(.02, Math.abs(p.y - s.y)) : drag.previous.h;
    roi = { x: clamp(moved ? Math.min(p.x, s.x) : p.x - w / 2, 0, 1 - w),
      y: clamp(moved ? Math.min(p.y, s.y) : p.y - h / 2, 0, 1 - h), w, h };
    drawOverlay();
  }
  overlay.onpointermove = position;
  overlay.onpointerup = e => {
    if (!drag || drag.id !== e.pointerId) return;
    position(e); drag = null; syncBox(); revealBox(); reset();
  };
  overlay.onpointercancel = overlay.onlostpointercapture = () => {
    if (drag) { roi = drag.previous; drag = null; reset(); }
  };
  $('tune').onclick = () => {
    syncBox(); $('boxMessage').textContent = 'Percentages refer to the full video frame.';
    $('settings').showModal();
  };
  $('close').onclick = () => $('settings').close();
  $('settings').onclick = e => { if (e.target === $('settings')) $('settings').close(); };
  $('applyRoi').onclick = () => {
    const [x, y, w, h] = ['roiX','roiY','roiW','roiH'].map(id => $(id).valueAsNumber / 100);
    if (![x,y,w,h].every(Number.isFinite) || x < 0 || y < 0 || w < .02 || h < .02 ||
        x + w > 1.000001 || y + h > 1.000001) {
      $('boxMessage').textContent = 'Keep the box inside the frame, at least 2% wide and high.'; return;
    }
    roi = { x, y, w, h }; $('settings').close(); revealBox(); reset();
  };
  $('roiReset').onclick = () => { roi = centre(); syncBox(); reset(); $('settings').close(); };
  function sensitivityMode(next) {
    if (next === automatic) return;
    automatic = next;
    $('auto').setAttribute('aria-pressed', String(next));
    $('manual').setAttribute('aria-pressed', String(!next));
    $('manualRow').hidden = next;
    revealBox(); reset();
  }
  function syncLock() {
    const held = detector.locked;
    $('auto').setAttribute('aria-pressed', String(automatic && !held));
    $('lock').setAttribute('aria-pressed', String(held));
    $('lock').textContent = held ? 'Locked' : 'Lock';
    $('lock').disabled = !automatic || !running || !lastResult || lastResult.warmup;
  }
  function lock(held) {
    detector.locked = held;
    syncLock();
    $('thresholdText').textContent = (held ? 'Locked ' : 'Auto ') + formatLevel(detector.threshold);
  }
  $('lock').onclick = () => lock(!detector.locked);
  $('auto').onclick = () => detector.locked ? lock(false) : sensitivityMode(true);
  $('manual').onclick = () => sensitivityMode(false);
  for (const id of ['sensitivity', 'gap', 'mode', 'filterRepeats']) $(id).oninput = () => {
    $('sensitivityValue').textContent = $('sensitivity').value;
    $('gapValue').textContent = $('gap').value + ' ms';
    reset();
  };
  $('reset').onclick = () => reset();

  function setComparison(enabled) {
    taps = enabled ? new TapCounter() : null;
    tapMarks = [];
    $('tapCheck').setAttribute('aria-pressed', String(enabled));
    $('actions').hidden = enabled;
    $('comparison').hidden = !enabled;
    $('tapRate').textContent = '—';
    $('tapCount').textContent = '0 taps · 5 s';
  }
  $('tapCheck').onclick = () => setComparison(!taps && running);
  $('tapDone').onclick = () => setComparison(false);
  function markTap() {
    if (!taps || !running || lastMedia < 0 || stalled) return;
    const age = (performance.now() - lastFrame) / 1000;
    if (age < 0.5) taps.tap(lastMedia + Math.max(0, age));
  }
  $('tapPad').onpointerdown = e => {
    if (e.isPrimary && e.button === 0) markTap();
  };
  $('tapPad').onclick = e => { if (e.detail === 0) markTap(); };
  function showComparison(time, peaks) {
    const reference = taps.reading(time);
    tapMarks = reference.times;
    const rate = reference.rate;
    $('tapRate').textContent = rate === null ? '—' :
      rate < 50 ? '<50/min' : rate > 400 ? '>400/min' : rate.toFixed(1) + '/min';
    $('tapCount').textContent = reference.count + (reference.count === 1 ? ' tap' : ' taps') + ' · 5 s';
    if (!reference.ready) return reference.count ? 'Tap for 5 s to compare' : 'Tap once per bubble';
    const delta = peaks - reference.count;
    const diff = delta === 0 ? 'Equal' : (delta > 0 ? '+' : '−') + Math.abs(delta);
    return peaks + ' peaks · ' + reference.count + ' taps · ' + diff;
  }

  // Meter and trace share a scale and the exact same samples. The bar has
  // immediate attack. A separate peak tick survives a brief display refresh.
  function meter(r, now) {
    if (r.score >= peak || now - peakTime > 85) { peak = r.score; peakTime = now; }
    history.push({ time: r.time, score: r.score, threshold: r.threshold, detected: false });
    while (history[0].time <= r.time - WINDOW_SECONDS) history.shift();
    if (r.detected) {
      const top = history.find(p => p.time === r.peakTime);
      if (top) top.detected = true;
    }
    if (r.skippedTime !== null) {
      const skipped = history.find(p => p.time === r.skippedTime);
      if (skipped) skipped.skipped = true;
    }
    if (!detector.locked) scale = graphScale(scale, history, lastResult ? r.time - lastResult.time : 0, r.warmup);
    $('signal').style.transform = 'scaleY(' + Math.min(1, r.score / scale) + ')';
    $('peak').hidden = false;
    $('peak').style.bottom = Math.min(99, peak / scale * 100) + '%';
    $('threshold').hidden = false;
    $('threshold').style.bottom = r.threshold / scale * 100 + '%';
    if (r.detected) {
      pulseUntil = now + 70;
      setPulse(true); drawOverlay();
      $('count').textContent = String(r.total);
    }
    $('meterText').textContent = taps ? showComparison(r.time, r.count) :
      r.count + (r.count === 1 ? ' peak' : ' peaks') +
      (r.rejected ? ' · ' + r.rejected + ' skipped' : ' · Level ' + formatLevel(peak));
    $('thresholdText').textContent = (detector.locked ? 'Locked ' : automatic ? 'Auto ' : 'Trigger ') + formatLevel(r.threshold);
    if (r.detected || now - lastGraph >= 32) { drawGraph(); lastGraph = now; }
  }
  function drawGraph() {
    const { width: w, height: h } = sizeCanvas(chart, graph);
    if (!w || !h) return;
    graph.setLineDash([]); graph.lineWidth = 1; graph.strokeStyle = '#24353e';
    graph.beginPath();
    for (let i = 0; i <= WINDOW_SECONDS; i++) {
      const x = Math.round(i * w / WINDOW_SECONDS) + .5;
      graph.moveTo(x, 0); graph.lineTo(x, h);
    }
    for (let i = 0; i <= 4; i++) {
      const y = Math.round(i * (h - 1) / 4) + .5;
      graph.moveTo(0, y); graph.lineTo(w, y);
    }
    graph.stroke();
    if (!history.length) return;
    const end = history[history.length - 1].time;
    const x = p => w - (end - p.time) * w / WINDOW_SECONDS;
    const y = value => clamp(h - h * value / scale, 1.5, h - 1.5);
    const trace = field => {
      graph.beginPath();
      history.forEach((p, i) => i ? graph.lineTo(x(p), y(p[field])) : graph.moveTo(x(p), y(p[field])));
    };
    trace('score'); graph.lineWidth = 1.7; graph.strokeStyle = '#69eec2'; graph.stroke();
    graph.lineTo(w, h); graph.lineTo(x(history[0]), h); graph.closePath();
    const fade = graph.createLinearGradient(0, 0, 0, h);
    fade.addColorStop(0, '#62f1c53b'); fade.addColorStop(1, '#62f1c505');
    graph.fillStyle = fade; graph.fill();
    graph.lineWidth = 1.25; graph.strokeStyle = '#ffc272'; graph.setLineDash([4, 4]);
    trace('threshold'); graph.stroke(); graph.setLineDash([]);
    graph.fillStyle = '#b9ffe6';
    for (const p of history) if (p.detected) {
      graph.beginPath(); graph.arc(x(p), y(p.score), 2.8, 0, 2 * Math.PI); graph.fill();
    }
    graph.fillStyle = '#ffc272';
    for (const p of history) if (p.score > scale) graph.fillRect(x(p) - 2, 0, 4, 2);
    graph.strokeStyle = '#ffc272'; graph.lineWidth = 1.6;
    for (const p of history) if (p.skipped) {
      graph.beginPath(); graph.arc(x(p), y(p.score), 3.5, 0, 2 * Math.PI); graph.stroke();
    }
    graph.fillStyle = '#9ddaff';
    for (const time of tapMarks) graph.fillRect(x({time}) - 1.5, h - 10, 3, 10);
  }
  const messages = {
    warmup: 'Learning the light level…',
    collecting: 'Waiting for two peaks…',
    'no-signal': 'No recent peaks · Check the box',
    'uncertain-fps': 'Gaps or low fps',
    'long-gap': 'Gap between peaks',
    'uncertain-resolution': 'Brief flashes',
    'close-peaks': 'Close peaks skipped',
    'few-peaks': 'First peaks',
    'below-range': 'Below 50 drops/min',
    'above-range': 'Above 400 drops/min',
    'boundary-uncertain': 'Near a range limit',
    'in-range': 'Visual estimate'
  };
  function reading(r) {
    if (!decoded) {
      blank('Frame timing unavailable in this WebView', 'caution'); return;
    }
    const rate = r.bpm ?? r.signalOnly;
    if (rate !== null) {
      const caution = r.bpm === null;
      units(caution);
      $('bpm').textContent = (caution ? '≈' : '') + rate.toFixed(1);
      $('bps').textContent = (caution ? '≈' : '') + (rate / 60).toFixed(2);
      const windowText = r.seconds < WINDOW_SECONDS ? 'Avg so far' : '5 s average';
      status(windowText + ' · ' + messages[r.state], caution ? 'caution' : 'good');
    } else {
      const info = r.state === 'collecting' || r.state === 'warmup';
      blank(messages[r.state] || 'Searching…', info ? 'idle' : 'caution');
    }
  }
  function updatePosition() {
    if (source !== 'file' || !Number.isFinite(video.duration)) return;
    $('seek').max = video.duration; $('seek').value = video.currentTime;
    $('position').textContent = video.currentTime.toFixed(1) + ' s';
  }
  function schedule() {
    if (!running || callback !== null) return;
    callback = decoded ? video.requestVideoFrameCallback((now, meta) => tick(now, meta.mediaTime)) :
      requestAnimationFrame(now => tick(now, video.currentTime));
  }
  function cancelLoop() {
    if (callback === null) return;
    if (decoded) video.cancelVideoFrameCallback(callback);
    else cancelAnimationFrame(callback);
    callback = null;
  }
  function tick(now, mediaTime) {
    callback = null;
    if (!running) return;
    try {
      if (!drag && !video.seeking && video.readyState >= 2 && video.videoWidth && mediaTime !== lastMedia) {
        if (stalled || (lastMedia >= 0 && (mediaTime < lastMedia || mediaTime - lastMedia > .5))) reset();
        lastFrame = now; lastMedia = mediaTime;
        sampler.drawImage(video, roi.x * video.videoWidth, roi.y * video.videoHeight,
          roi.w * video.videoWidth, roi.h * video.videoHeight, 0, 0, 32, 32);
        const rgba = sampler.getImageData(0, 0, 32, 32).data;
        for (let i = 0; i < gray.length; i++) gray[i] = Math.round(
          rgba[i * 4] * .299 + rgba[i * 4 + 1] * .587 + rgba[i * 4 + 2] * .114);
        const r = detector.process(gray, mediaTime);
        meter(r, now);
        if (!lastResult || (lastResult.seconds < WINDOW_SECONDS && r.seconds >= WINDOW_SECONDS) ||
            r.state !== lastResult.state || r.signalOnly !== lastResult.signalOnly ||
            r.bpm !== lastResult.bpm) reading(r);
        if (now - lastInfo >= 110) {
          $('fps').textContent = decoded ? Math.round(r.fps) + ' fps' : 'Timing unknown';
          updatePosition(); lastInfo = now;
        }
        const newPhase = !lastResult || lastResult.warmup !== r.warmup;
        lastResult = r;
        if (newPhase) syncLock();
      }
      schedule();
    } catch (error) {
      release();
      blank('Could not analyse frames. Reopen the camera or video.', 'caution');
    }
  }
  function controls() {
    const live = source === 'camera';
    $('tapCheck').hidden = !running;
    if (!running) {
      setComparison(false);
      $('lock').disabled = true;
    }
    $('cameraText').textContent = live ? 'Stop camera' : 'Start camera';
    $('camera').classList.toggle('stop', live);
    $('source').hidden = $('fit').hidden = !source;
    $('source').classList.toggle('paused', !running);
    $('sourceLabel').textContent = live ? 'Camera' : running ? 'Video' : 'Paused';
    $('playback').hidden = source !== 'file';
    $('pause').textContent = running ? 'Ⅱ' : video.ended ? '↻' : '▶';
    $('pause').setAttribute('aria-label', running ? 'Pause video' : video.ended ? 'Replay video' : 'Resume video');
  }
  function release() {
    generation++; running = false; cancelLoop(); clearTimeout(hintTimer); drag = null;
    const old = stream;
    stream = null; source = '';
    if (old) old.getTracks().forEach(track => { track.onended = null; track.stop(); });
    video.pause(); video.srcObject = null; video.removeAttribute('src'); video.load();
    if (objectUrl) URL.revokeObjectURL(objectUrl);
    objectUrl = null;
    $('camera').disabled = false;
    $('placeholder').hidden = false; $('aimHint').hidden = true;
    controls(); reset();
  }
  async function play(token) {
    await video.play();
    if (generation !== token) return;
    if (document.hidden) { release(); return; }
    // Some decoders play just the audio track of an unsupported video.
    if (source === 'file' && (!video.videoWidth || !video.videoHeight)) {
      release(); blank('No video frames · Try an H.264 MP4', 'caution'); return;
    }
    running = true;
    $('placeholder').hidden = true;
    $('aimHint').hidden = source !== 'camera';
    hintTimer = setTimeout(() => { $('aimHint').hidden = true; }, 3300);
    controls(); updatePosition(); revealBox(); reset(); schedule();
  }
  $('camera').onclick = async () => {
    if (source === 'camera') { release(); return; }
    release();
    const token = generation;
    $('camera').disabled = true;
    blank('Opening rear camera…');
    try {
      if (!navigator.mediaDevices?.getUserMedia) throw new Error('Camera API unavailable');
      const acquired = await navigator.mediaDevices.getUserMedia({ audio: false,
        video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 },
          height: { ideal: 720 }, frameRate: { ideal: 60 } } });
      if (token !== generation || document.hidden) {
        acquired.getTracks().forEach(track => track.stop());
        if (token === generation) release();
        return;
      }
      source = 'camera'; stream = acquired;
      video.srcObject = stream;
      stream.getVideoTracks()[0].onended = () => { if (token === generation) release(); };
      setFit(false);
      await play(token);
    } catch (error) {
      if (token === generation) {
        release();
        blank(error.name === 'NotAllowedError' ? 'Allow camera access and try again' :
          'Camera unavailable · Try a local video', 'caution');
      }
    } finally {
      if (token === generation) $('camera').disabled = false;
    }
  };
  function suspend() {
    if (source === 'camera') release();
    else if (source === 'file') {
      running = false; generation++; cancelLoop(); video.pause(); controls();
      clearTimeout(pulseTimer); setPulse(false); pulseUntil = 0; drawOverlay();
      $('signal').style.transform = 'scaleY(0)'; $('peak').hidden = true;
      blank('Paused · Resume starts a new count');
    }
  }
  $('open').onclick = () => {
    if ($('camera').disabled) release();
    suspend(); $('file').click();
  };
  function fileError(token) {
    if (token !== generation) return;
    release(); blank('Cannot play this video · Check its format', 'caution');
  }
  $('file').onchange = async () => {
    const file = $('file').files[0];
    if (!file) return;
    $('file').value = '';
    release();
    const token = generation;
    source = 'file'; objectUrl = URL.createObjectURL(file); video.src = objectUrl;
    setFit(false); blank('Opening video…');
    try { await play(token); } catch (error) { fileError(token); }
  };
  $('pause').onclick = async () => {
    if (running) { suspend(); return; }
    if (source !== 'file') return;
    if (video.ended) video.currentTime = 0;
    const token = ++generation;
    try { await play(token); } catch (error) { fileError(token); }
  };
  $('seek').oninput = () => {
    if (source !== 'file') return;
    video.currentTime = +$('seek').value; reset(); updatePosition();
  };
  video.onseeked = () => { if (source === 'file') { reset(); updatePosition(); controls(); } };
  video.onended = () => {
    if (source !== 'file') return;
    running = false; cancelLoop(); controls(); updatePosition();
    $('sourceLabel').textContent = 'Ended';
    $('signal').style.transform = 'scaleY(0)'; $('peak').hidden = true;
    if (lastResult) {
      reading(lastResult);
      $('status').textContent = 'Final · ' + $('status').textContent;
    } else blank('Video ended · Replay to measure');
  };
  video.onerror = () => { if (source === 'file' && video.error) fileError(generation); };
  video.onresize = revealBox;
  document.addEventListener('visibilitychange', () => { if (document.hidden) suspend(); });
  window.addEventListener('pagehide', suspend);
  window.addEventListener('resize', () => { revealBox(); drawGraph(); });
  if ('ResizeObserver' in window) new ResizeObserver(() => { revealBox(); drawGraph(); }).observe(viewer);
  setInterval(() => {
    if (running && !stalled && !drag && performance.now() - lastFrame > 1000) {
      stalled = true; $('signal').style.transform = 'scaleY(0)'; $('peak').hidden = true;
      blank('Waiting for fresh frames…', 'caution');
    }
  }, 250);
  window.bubbleApp = { suspend };
  syncBox(); controls(); reset();
})();
