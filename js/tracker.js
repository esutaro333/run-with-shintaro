// GPS recorder: start / pause / resume / finish, with jitter filtering, screen wake lock
// and a draft saved every few seconds so a crash or reload does not lose the run.
import { haversine, trackDistance } from './geo.js';
import { db, uid } from './db.js';

const MAX_ACCURACY_M = 40;  // worse fixes are shown but not recorded
const MIN_STEP_M = 4;       // smaller moves are GPS jitter while standing
const MAX_SPEED_MS = 11;    // faster than this between fixes is a GPS jump

export class Tracker extends EventTarget {
  constructor() {
    super();
    this.state = 'idle'; // idle | running | paused
    this.points = [];
    this.seg = 0;
    this.distance = 0;
    this.accMs = 0;          // moving time accumulated before the current running stretch
    this.resumedAt = null;
    this.startedAt = null;
    this.lastFix = null;     // most recent fix, recorded or not
    this.watchId = null;
    this.wakeLock = null;
    this.courseId = null;
    this.id = null;
    this._onVis = () => { if (document.visibilityState === 'visible' && this.state === 'running') this._lock(); };
  }

  get movingMs() {
    return this.accMs + (this.state === 'running' && this.resumedAt ? Date.now() - this.resumedAt : 0);
  }

  /** Begins watching GPS before the run starts, so the first fix is ready on "Start". */
  warmUp() {
    if (this.watchId != null || !('geolocation' in navigator)) return;
    this.watchId = navigator.geolocation.watchPosition(
      (pos) => this._onFix(pos),
      (err) => this.dispatchEvent(new CustomEvent('gpserror', { detail: err })),
      { enableHighAccuracy: true, maximumAge: 0, timeout: 30000 },
    );
  }

  start(courseId = null) {
    this.warmUp();
    this.id = uid();
    this.state = 'running';
    this.startedAt = Date.now();
    this.resumedAt = this.startedAt;
    this.courseId = courseId;
    this.points = []; this.seg = 0; this.distance = 0; this.accMs = 0;
    this._lock();
    document.addEventListener('visibilitychange', this._onVis);
    this._draftTimer = setInterval(() => this.saveDraft(), 5000);
    this._emit();
  }

  pause() {
    if (this.state !== 'running') return;
    this.accMs += Date.now() - this.resumedAt;
    this.resumedAt = null;
    this.state = 'paused';
    this.saveDraft();
    this._emit();
  }

  resume() {
    if (this.state !== 'paused') return;
    this.state = 'running';
    this.seg++;
    this.resumedAt = Date.now();
    this._lock();
    this._emit();
  }

  /** Stops and returns the run object (not yet saved). */
  finish() {
    if (this.state === 'running') this.accMs += Date.now() - this.resumedAt;
    const run = {
      id: this.id, source: 'gps', title: '', comment: '',
      startedAt: this.startedAt, endedAt: Date.now(),
      points: this.points, distance: trackDistance(this.points), movingTime: this.accMs,
      courseId: this.courseId, createdAt: Date.now(),
    };
    this.stop();
    return run;
  }

  stop() {
    if (this.watchId != null) navigator.geolocation.clearWatch(this.watchId);
    this.watchId = null;
    clearInterval(this._draftTimer);
    document.removeEventListener('visibilitychange', this._onVis);
    this.wakeLock?.release?.().catch(() => {});
    this.wakeLock = null;
    this.state = 'idle';
    db.del('drafts', 'current').catch(() => {});
    this._emit();
  }

  async saveDraft() {
    if (this.state === 'idle') return;
    await db.put('drafts', {
      id: 'current', runId: this.id, startedAt: this.startedAt, points: this.points, seg: this.seg,
      accMs: this.movingMs, courseId: this.courseId, savedAt: Date.now(),
    });
  }

  /** Continues a run from a saved draft (after a reload); it resumes paused. */
  restore(draft) {
    this.id = draft.runId; this.startedAt = draft.startedAt; this.points = draft.points;
    this.seg = draft.seg + 1; this.accMs = draft.accMs; this.courseId = draft.courseId;
    this.distance = trackDistance(this.points);
    this.state = 'paused';
    this.warmUp();
    document.addEventListener('visibilitychange', this._onVis);
    this._draftTimer = setInterval(() => this.saveDraft(), 5000);
    this._emit();
  }

  async _lock() {
    try { if ('wakeLock' in navigator && !this.wakeLock) { this.wakeLock = await navigator.wakeLock.request('screen'); this.wakeLock.addEventListener('release', () => { this.wakeLock = null; }); } } catch { /* not allowed: fine */ }
  }

  _onFix(pos) {
    const { latitude: lat, longitude: lng, accuracy, altitude } = pos.coords;
    const fix = { lat, lng, t: pos.timestamp || Date.now(), acc: accuracy };
    this.lastFix = fix;
    if (this.state === 'running' && accuracy <= MAX_ACCURACY_M) {
      const last = this.points.at(-1);
      const p = { lat, lng, t: fix.t, s: this.seg, acc: Math.round(accuracy) };
      if (altitude != null) p.alt = altitude;
      if (!last || last.s !== this.seg) {
        this.points.push(p);
      } else {
        const step = haversine(last, p);
        const dt = (p.t - last.t) / 1000;
        if (step >= MIN_STEP_M && (dt <= 0 ? false : step / dt <= MAX_SPEED_MS)) {
          this.points.push(p);
          this.distance += step;
        }
      }
    }
    this.dispatchEvent(new CustomEvent('fix', { detail: fix }));
    this._emit();
  }

  _emit() { this.dispatchEvent(new Event('change')); }
}

export const tracker = new Tracker();
