/* Shared by the Android UI and offline tests. No platform or library dependencies. */
(function (root) {
  'use strict';
  const MIN_RATE = 50, MAX_RATE = 400, WINDOW_SECONDS = 5;
  const quantile = (sorted, fraction) => sorted[Math.floor((sorted.length - 1) * fraction)] || 0;
  const numeric = (a,b) => a-b;
  function intervalRate(count, span) {
    return count > 1 && span > 0 ? Number((60 * (count - 1) / span).toFixed(9)) : null;
  }

  // Smooth in ratios so that a strong signal and a faint signal move at
  // the same relative speed. The limit uses time, not the number of frames.
  function follow(current, target, dt, tau, factor) {
    const difference = Math.log(target / current);
    if (Math.abs(difference) < 0.06) return current;
    const limit = dt * Math.log(factor);
    const step = difference * (1 - Math.exp(-dt / tau));
    return current * Math.exp(Math.max(-limit, Math.min(step, limit)));
  }

  // The graph has its own vertical axis. A lone spike can be clipped at the
  // top without shrinking every other peak or changing detection.
  function graphScale(current, history, dt, warmup) {
    let tallest = 0, second = 0;
    for (const p of history) {
      if (p.score >= tallest) { second = tallest; tallest = p.score; }
      else second = Math.max(second, p.score);
    }
    const target = Math.max(1.2, history[history.length-1].threshold * 1.8, second * 1.22);
    if (warmup) return target;
    return follow(current, target, dt, target > current ? 0.75 : 1.8, 1.6);
  }

  // Taps use the video clock and the same rate calculation as optical peaks.
  // They are a separate reference and never train the camera detector.
  class TapCounter {
    constructor() { this.times = []; this.started = null; }
    tap(time) {
      const last = this.times[this.times.length-1];
      if (!Number.isFinite(time) || (last !== undefined && time - last < 0.07)) return;
      if (last === undefined || time - last > 2.4) {
        this.times = [];
        this.started = time;
      }
      this.times.push(time);
    }
    reading(time) {
      while (this.times.length && this.times[0] <= time - WINDOW_SECONDS) this.times.shift();
      const visible = this.times.filter(t => t <= time);
      const count = visible.length;
      const rate = intervalRate(count, visible[count-1] - visible[0]);
      const active = count > 0 && time - visible[count-1] <= 2.4;
      const ready = active && time - this.started >= WINDOW_SECONDS;
      return { times:visible, count, rate:active ? rate : null, ready };
    }
  }

  // Follow the low end of the light level. Even a large flash has little
  // influence on the baseline for a smaller flash immediately behind it.
  class Contrast {
    constructor(auto, floor) {
      this.auto = auto;
      this.floor = floor;
      this.samples = [];
      this.targets = [];
    }
    update(time, value) {
      const samples = this.samples;
      const step = samples.length ? Math.abs(value - samples[samples.length - 1].value) : 0;
      samples.push({ time, value, step });
      while (samples[0].time < time - 2) samples.shift();
      const recent = samples.filter(s => s.time >= time - 0.45).map(s => s.value).sort(numeric);
      const score = Math.max(0, value - quantile(recent, 0.12));
      samples[samples.length - 1].score = score;
      if (!this.auto) return {score};

      // Estimate the quiet part of the waveform. Large isolated peaks don't
      // set the trigger for the next pulse. No target cadence enters this step.
      const levels = samples.map(s => s.score).sort(numeric);
      const steps = samples.map(s => s.step).sort(numeric);
      // Random jitter tends to change as much in one frame as in two.
      // Allow a lower threshold when a rise spans several frames or when
      // bright peaks clearly stand out against the typical frame change.
      let one = 0, two = 0;
      for (let i = 2; i < samples.length; i++) {
        one += samples[i].step;
        two += Math.abs(samples[i].value - samples[i-2].value);
      }
      const jitter = quantile(steps, 0.5);
      const typical = quantile(levels, 0.88);
      // At low fps a pulse can fill every other frame. In that case the
      // typical step is the entire signal, not a measure of background noise.
      const noisy = jitter < 0.85 * typical && typical <= 3.6 * jitter && two < 1.35 * one;
      const noise = noisy ? 4.5 * jitter : Math.min(quantile(levels, 0.95) * 0.27, jitter * 6);
      const target = Math.max(this.floor, Math.min(3, typical * 0.15), noise);
      this.targets.push({time,target});
      while (this.targets[0].time < time - 0.5) this.targets.shift();
      const trigger = quantile(this.targets.map(s=>s.target).sort(numeric), 0.5);
      return {score, trigger};
    }
  }

  class BubbleDetector {
    constructor(options = {}) {
      this.auto = options.auto === true;
      this.floor = options.floor ?? 2.1;
      this.threshold = options.threshold ?? 10;
      this.minGap = options.minGap ?? 0.08;
      this.filterRepeats = options.filterRepeats ?? true;
      this.mode = options.mode ?? 'bright';
      this.reset();
    }
    reset() {
      this.locked = false;
      this.contrast = new Contrast(this.auto, this.floor);
      if (this.auto) this.threshold = this.floor;
      this.background = null;
      this.start = this.lastTime = null;
      this.events = [];
      this.total = 0;
      this.lastEvent = -Infinity;
      this.lastCandidate = -Infinity;
      this.frameTimes = [];
      this.rejected = [];
      this.score = 0;
      this.trough = 0;
      this.top = null;
    }
    process(pixels, time) {
      if (!pixels.length || !Number.isFinite(time)) throw new Error('Invalid frame');
      if (time === this.lastTime) return this.result(time, null, false);
      const discontinuity = this.lastTime !== null &&
        (time < this.lastTime || time - this.lastTime > 0.5 || this.background.length !== pixels.length);
      if (discontinuity) this.reset();
      if (!this.background) {
        this.start = this.lastTime = time;
        this.background = Float64Array.from(pixels);
      }
      const dt = time - this.lastTime;
      this.lastTime = time;
      if (dt > 0) this.frameTimes.push({time, dt});
      this.frameTimes = this.frameTimes.filter(f => f.time > time - 2);
      let light = 0;
      if (this.mode === 'bright') {
        for (let i = 0; i < pixels.length; i++) light += pixels[i];
      } else {
        const alpha = 1 - Math.exp(-dt / 0.18);
        for (let i = 0; i < pixels.length; i++) {
          const delta = pixels[i] - this.background[i];
          light += Math.abs(delta);
          this.background[i] += alpha * delta;
        }
      }
      const {score, trigger} = this.contrast.update(time, light / pixels.length);
      if (this.auto && !this.locked) {
        this.threshold = time - this.start < 1 ? trigger :
          follow(this.threshold, trigger, dt, 1.4, 1.28);
      }
      const previous = this.score;
      this.score = score;
      let event = null, skippedTime = null;
      if (time - this.start < 1) {
        this.trough = score;
      } else {
        // Keep the highest sample on a rise. A small fall confirms its time.
        // A new peak can start from a dip above the trigger line.
        this.trough = Math.min(this.trough, score);
        if (this.top && time - this.top.time > 2.4) {
          this.top = null;
          this.trough = score;
        }
        if (this.top && score > this.top.score) {
          this.top = { time, score, threshold: this.top.threshold, left: previous };
        } else if (this.top && this.top.score - score >= this.top.threshold * 0.35) {
          const peak = this.top;
          peak.brief = Math.max(peak.left,score) < peak.score * 0.5;
          const gap = peak.time - this.lastEvent;
          const prior = this.events[this.events.length - 1];
          // A true 400/min period can be sampled almost a frame short.
          // Only merge a much fainter follow-up sooner than even that.
          // A continuous fast train must remain visible as above range.
          const frame = Math.max(dt, this.frameTimes.reduce((sum,f)=>sum+f.dt,0) / this.frameTimes.length);
          const tooSoon = Math.min(0.13, 60 / MAX_RATE - frame);
          const faintRepeat = this.filterRepeats && prior && gap < tooSoon - 1e-6 &&
            prior.previousGap + 1e-9 >= 60 / MAX_RATE && peak.score <= prior.score * 0.5;
          peak.previousGap = peak.time - this.lastCandidate;
          this.lastCandidate = peak.time;
          if (gap + 1e-9 >= this.minGap && !faintRepeat) {
            this.events.push(peak);
            this.lastEvent = peak.time;
            this.total++;
            event = peak;
          } else {
            skippedTime = peak.time;
            this.rejected.push(peak.time);
          }
          this.top = null;
          this.trough = score;
        } else if (this.top) {
          this.top.left = this.top.score;
        } else if (score > previous && score >= this.threshold &&
            score - this.trough >= Math.max(this.auto ? this.floor : 0, this.threshold * 0.45)) {
          this.top = { time, score, threshold: this.threshold, left: previous };
        }
      }
      this.events = this.events.filter(p => p.time > time - WINDOW_SECONDS);
      this.rejected = this.rejected.filter(t => t > time - WINDOW_SECONDS);
      return this.result(time, event, discontinuity, skippedTime);
    }
    result(time, event, discontinuity, skippedTime = null) {
      const elapsed = Math.max(0, time - this.start - 1);
      const seconds = Math.min(WINDOW_SECONDS, elapsed);
      const peaks = this.events;
      const intervals = peaks.length - 1;
      const span = intervals > 0 ? this.lastEvent - peaks[0].time : 0;
      // Reciprocal of the mean completed peak-to-peak interval in the window.
      // No extrapolated, interpolated or discarded "off-beat" peaks.
      // Discard floating-point roundoff at exactly 50 and 400.
      const rawBpm = intervalRate(peaks.length, span);
      const maxDt = Math.max(0, ...this.frameTimes.map(f => f.dt));
      const fps = this.frameTimes.length ? this.frameTimes.length /
        this.frameTimes.reduce((s, f) => s + f.dt, 0) : 0;
      const undersampled = peaks.length > 0 && peaks.filter(p => p.brief).length * 2 >= peaks.length;
      const stale = time - this.lastEvent > 2.4;
      const lower = span ? 60 * intervals / (span + 2 * maxDt) : null;
      const upper = span > 2 * maxDt ? 60 * intervals / (span - 2 * maxDt) : null;
      let state;
      if (elapsed === 0) state = 'warmup';
      else if (stale && elapsed >= 1.5) state = 'no-signal';
      else if (intervals < 1) state = 'collecting';
      else if (rawBpm < MIN_RATE && upper !== null && upper < MIN_RATE) state = 'below-range';
      else if (rawBpm > MAX_RATE && lower > MAX_RATE) state = 'above-range';
      else if (lower < MIN_RATE || upper === null || upper > MAX_RATE) state = 'boundary-uncertain';
      else if (fps < 25 || maxDt > 0.075) state = 'uncertain-fps';
      else if (peaks.some((p,i) => i > 0 && p.time - peaks[i-1].time > 1.35)) state = 'long-gap';
      else if (undersampled) state = 'uncertain-resolution';
      else if (this.rejected.length) state = 'close-peaks';
      else if (peaks.length < 4) state = 'few-peaks';
      else state = 'in-range';
      // Warnings do not hide the observed optical rate. Keep the range bounded.
      const bpm = state === 'in-range' ? rawBpm : null;
      const showPeaks = !stale && bpm === null && rawBpm >= MIN_RATE && rawBpm <= MAX_RATE;
      const signalOnly = showPeaks ? rawBpm : null;
      return {time, score:this.score, detected:!!event, peakTime:event ? event.time : null, skippedTime,
        discontinuity, total:this.total, count:peaks.length, seconds,
        bps:bpm === null ? null : bpm / 60, bpm, rawBpm, lower, upper, state,
        threshold:this.threshold, signalOnly, rejected:this.rejected.length,
        undersampled, warmup:elapsed === 0, fps};
    }
  }
  const thresholdForSensitivity = value => 30 - (Math.max(1, Math.min(100, value)) - 1) * 28 / 99;
  const api = {BubbleDetector, thresholdForSensitivity, WINDOW_SECONDS, graphScale, TapCounter};
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else Object.assign(root, api);
})(typeof globalThis !== 'undefined' ? globalThis : this);
