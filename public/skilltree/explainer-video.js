/* YouTube URL parsing and optional explainer video shape.
   Shared by the skill-panel video card and the explainer modal so both
   accept the same hosts. Node tests load this file with require(). */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.SkilltreeVideo = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const YT_ID = /^[A-Za-z0-9_-]{11}$/;
  const TIER_START_KEYS = ['overview', 'level1', 'level2', 'mastered'];
  const TIER_START_LABELS = {
    overview: 'Overview',
    level1: 'Level 1',
    level2: 'Level 2',
    mastered: 'Mastered'
  };
  const EXPLAINER_VIDEO_KEYS = ['url', 'title', 'start', 'chapters', 'starts'];
  const CHAPTER_KEYS = ['label', 'start', 'end'];

  function isNonNegInt(value) {
    return typeof value === 'number' && Number.isInteger(value) && value >= 0;
  }

  /* Parse a YouTube watch or youtu.be URL. Returns the 11-character id, or
     null when the host, path, or id is not allowed. */
  function parseYouTubeUrl(url) {
    if (typeof url !== 'string' || !url || /\s/.test(url)) return null;
    let parsed;
    try { parsed = new URL(url); } catch (e) { return null; }
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    if (parsed.username || parsed.password) return null;
    if (parsed.port && parsed.port !== '80' && parsed.port !== '443') return null;
    const host = parsed.hostname.toLowerCase().replace(/\.$/, '');
    let id = '';
    if (host === 'youtube.com' || host === 'www.youtube.com') {
      if ((parsed.pathname.replace(/\/+$/, '') || '/') !== '/watch') return null;
      const values = parsed.searchParams.getAll('v');
      if (values.length !== 1) return null;
      id = values[0];
    } else if (host === 'youtu.be' || host === 'www.youtu.be') {
      const parts = parsed.pathname.split('/').filter(Boolean);
      if (parts.length !== 1) return null;
      id = parts[0];
    } else {
      return null;
    }
    return YT_ID.test(id) ? id : null;
  }

  function watchHref(id, start) {
    let href = 'https://www.youtube.com/watch?v=' + id;
    if (start != null) href += '&t=' + start;
    return href;
  }

  function thumbSrc(id) {
    return 'https://i.ytimg.com/vi/' + id + '/mqdefault.jpg';
  }

  /* Build a privacy-minded embed URL. start and end are seconds; omit either
     to leave that bound open. autoplay is set only after a learner click. */
  function embedSrc(id, start, end) {
    const params = ['rel=0', 'autoplay=1', 'playsinline=1'];
    if (start != null) params.push('start=' + start);
    if (end != null) params.push('end=' + end);
    return 'https://www.youtube.com/embed/' + id + '?' + params.join('&');
  }

  function chapterFromStarts(starts) {
    const chapters = [];
    for (let i = 0; i < TIER_START_KEYS.length; i++) {
      const key = TIER_START_KEYS[i];
      if (!Object.prototype.hasOwnProperty.call(starts, key)) continue;
      chapters.push({
        id: key,
        label: TIER_START_LABELS[key],
        start: starts[key],
        end: null
      });
    }
    for (let i = 0; i < chapters.length - 1; i++) {
      chapters[i].end = chapters[i + 1].start;
    }
    return chapters;
  }

  function fillChapterEnds(chapters) {
    for (let i = 0; i < chapters.length; i++) {
      if (chapters[i].end == null && i + 1 < chapters.length) {
        chapters[i].end = chapters[i + 1].start;
      }
    }
    return chapters;
  }

  function timestampsNonDecreasing(values) {
    for (let i = 1; i < values.length; i++) {
      if (values[i] < values[i - 1]) return false;
    }
    return true;
  }

  /* Optional explainer.video. Returns a normalized record, or null when the
     value is missing or malformed. Callers skip rendering on null. */
  function parseExplainerVideo(video) {
    if (!video || typeof video !== 'object' || Array.isArray(video)) return null;
    const keys = Object.keys(video);
    if (keys.some(k => EXPLAINER_VIDEO_KEYS.indexOf(k) === -1)) return null;
    const id = parseYouTubeUrl(video.url);
    if (!id) return null;
    if (video.title != null && (typeof video.title !== 'string' || !video.title.trim())) return null;
    if (video.start != null && !isNonNegInt(video.start)) return null;

    let chapters = [];
    if (video.chapters != null) {
      if (!Array.isArray(video.chapters)) return null;
      const starts = [];
      for (let i = 0; i < video.chapters.length; i++) {
        const chapter = video.chapters[i];
        if (!chapter || typeof chapter !== 'object' || Array.isArray(chapter)) return null;
        if (Object.keys(chapter).some(k => CHAPTER_KEYS.indexOf(k) === -1)) return null;
        if (typeof chapter.label !== 'string' || !chapter.label.trim()) return null;
        if (!isNonNegInt(chapter.start)) return null;
        if (chapter.end != null && (!isNonNegInt(chapter.end) || chapter.end < chapter.start)) return null;
        starts.push(chapter.start);
        chapters.push({
          id: 'ch' + i,
          label: chapter.label.trim(),
          start: chapter.start,
          end: chapter.end != null ? chapter.end : null
        });
      }
      if (!timestampsNonDecreasing(starts)) return null;
      fillChapterEnds(chapters);
    }

    if (video.starts != null) {
      if (!video.starts || typeof video.starts !== 'object' || Array.isArray(video.starts)) return null;
      const startKeys = Object.keys(video.starts);
      if (startKeys.some(k => TIER_START_KEYS.indexOf(k) === -1)) return null;
      const ordered = [];
      for (let i = 0; i < TIER_START_KEYS.length; i++) {
        const key = TIER_START_KEYS[i];
        if (!Object.prototype.hasOwnProperty.call(video.starts, key)) continue;
        if (!isNonNegInt(video.starts[key])) return null;
        ordered.push(video.starts[key]);
      }
      if (!timestampsNonDecreasing(ordered)) return null;
      if (!chapters.length) chapters = chapterFromStarts(video.starts);
    }

    return {
      id: id,
      title: video.title != null ? video.title.trim() : '',
      start: video.start != null ? video.start : 0,
      chapters: chapters
    };
  }

  return {
    parseYouTubeUrl: parseYouTubeUrl,
    parseExplainerVideo: parseExplainerVideo,
    watchHref: watchHref,
    thumbSrc: thumbSrc,
    embedSrc: embedSrc,
    TIER_START_KEYS: TIER_START_KEYS
  };
});
