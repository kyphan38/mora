import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createAudioEngine, resetAudioEngineInstanceForTest } from '../platform/audio';
import { ambientUrl, idleUrl, musicUrl } from '../data/audioManifest';

class MockHTMLAudioElement {
  src = '';
  volume = 1;
  loop = false;
  play = vi.fn().mockResolvedValue(undefined);
  pause = vi.fn();
  removeAttribute = vi.fn();
}

describe('AudioEngine unit tests', () => {
  let originalAudio: any;
  let originalUserAgent: string;

  beforeEach(() => {
    resetAudioEngineInstanceForTest();
    originalAudio = (window as any).Audio;
    originalUserAgent = window.navigator.userAgent;

    // Stub Audio
    (window as any).Audio = vi.fn().mockImplementation(function () { return new MockHTMLAudioElement(); });

    // Stub UserAgent to bypass jsdom check
    Object.defineProperty(window.navigator, 'userAgent', {
      value: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36',
      configurable: true,
      writable: true,
    });
  });

  afterEach(() => {
    (window as any).Audio = originalAudio;
    Object.defineProperty(window.navigator, 'userAgent', {
      value: originalUserAgent,
      configurable: true,
      writable: true,
    });
  });

  it('creates a singleton AudioEngine', () => {
    const engine1 = createAudioEngine();
    const engine2 = createAudioEngine();
    expect(engine1).toBe(engine2);
  });

  it('sets track URLs correctly based on name', () => {
    const engine = createAudioEngine();
    engine.setAmbient('Wind');
    engine.setMusic('Nature');

    const audioCalls = (window.Audio as any).mock.results;
    expect(audioCalls.length).toBe(3);

    const ambientMock = audioCalls[0].value;
    const musicMock = audioCalls[1].value;

    expect(ambientMock.src).toBe(ambientUrl('Wind'));
    expect(musicMock.src).toBe(musicUrl('Nature'));
  });

  it('play triggers play on mock audio elements', () => {
    const engine = createAudioEngine();
    engine.setAmbient('Wind');
    engine.setMusic('Nature');
    
    engine.play();

    const audioCalls = (window.Audio as any).mock.results;
    const ambientMock = audioCalls[0].value;
    const musicMock = audioCalls[1].value;

    expect(ambientMock.play).toHaveBeenCalled();
    expect(musicMock.play).toHaveBeenCalled();
  });

  it('dispose pauses mock audio elements but keeps src', () => {
    const engine = createAudioEngine();
    engine.setAmbient('Wind');
    engine.setMusic('Nature');

    engine.dispose();

    const audioCalls = (window.Audio as any).mock.results;
    const ambientMock = audioCalls[0].value;
    const musicMock = audioCalls[1].value;

    expect(ambientMock.pause).toHaveBeenCalled();
    expect(musicMock.pause).toHaveBeenCalled();
    expect(ambientMock.src).toBe(ambientUrl('Wind'));
    expect(musicMock.src).toBe(musicUrl('Nature'));
  });

  it('setMusicUrl plays an arbitrary URL directly, bypassing the preset resolver', () => {
    const engine = createAudioEngine();
    engine.setMusicUrl('blob:http://localhost/abc-123');

    const audioCalls = (window.Audio as any).mock.results;
    const musicMock = audioCalls[1].value;

    expect(musicMock.src).toBe('blob:http://localhost/abc-123');
  });

  it('setMusic and setMusicUrl are detected as changes against each other', () => {
    const engine = createAudioEngine();
    engine.setMusic('Nature');
    engine.setMusicUrl('blob:http://localhost/custom');

    const audioCalls = (window.Audio as any).mock.results;
    const musicMock = audioCalls[1].value;
    expect(musicMock.src).toBe('blob:http://localhost/custom');

    // Switching back to a preset name is detected as a change even though we just came from a URL.
    engine.setMusic('Piano');
    expect(musicMock.src).toBe(musicUrl('Piano'));

    // Switching back to the same custom URL a second time is a no-op (src untouched) since it's unchanged.
    engine.setMusic('Piano');
    expect(musicMock.src).toBe(musicUrl('Piano'));
  });

  it('setMusicUrl(null) clears the music source', () => {
    const engine = createAudioEngine();
    engine.setMusicUrl('blob:http://localhost/custom');
    engine.setMusicUrl(null);

    const audioCalls = (window.Audio as any).mock.results;
    const musicMock = audioCalls[1].value;
    expect(musicMock.src).toBe('');
  });

  it('setMusicUrl only calls play when playing and a non-null url is given', () => {
    const engine = createAudioEngine();
    engine.play();
    const audioCalls = (window.Audio as any).mock.results;
    const musicMock = audioCalls[1].value;
    musicMock.play.mockClear();

    engine.setMusicUrl('blob:http://localhost/custom');
    expect(musicMock.play).toHaveBeenCalled();

    musicMock.play.mockClear();
    engine.setMusicUrl(null);
    expect(musicMock.play).not.toHaveBeenCalled();
  });
  it('a level of 0 mutes and pauses the channel, even where volume is fixed (iPhone)', () => {
    const engine = createAudioEngine();
    engine.setAmbient('Wind');
    engine.play();
    const ambientMock = (window.Audio as any).mock.results[0].value;

    engine.setAmbientVolume(0);
    expect(ambientMock.muted).toBe(true);
    expect(ambientMock.pause).toHaveBeenCalled();

    ambientMock.play.mockClear();
    engine.play();
    expect(ambientMock.play).not.toHaveBeenCalled();

    engine.setAmbientVolume(0.5);
    expect(ambientMock.muted).toBe(false);
    expect(ambientMock.play).toHaveBeenCalled();
  });

  it('idle music plays only while waiting, and gives way to a session or the sound sheet', () => {
    vi.useFakeTimers();
    try {
      const engine = createAudioEngine();
      engine.setIdle('Drift');
      engine.setIdleVolume(0.2);
      const idleMock = (window.Audio as any).mock.results[2].value;
      expect(idleMock.src).toBe(idleUrl('Drift'));
      expect(idleMock.play).not.toHaveBeenCalled();

      engine.setIdleWanted(true);
      expect(idleMock.play).toHaveBeenCalledTimes(1);
      idleMock.paused = false;

      // A session (or a preview) starts: the idle music fades out and pauses.
      engine.play();
      vi.advanceTimersByTime(1000);
      expect(idleMock.pause).toHaveBeenCalled();
      idleMock.paused = true;

      // Back to waiting: it comes back.
      engine.pause();
      expect(idleMock.play).toHaveBeenCalledTimes(2);
      idleMock.paused = false;

      // The sound sheet holds it quiet.
      idleMock.pause.mockClear();
      engine.holdIdle(true);
      vi.advanceTimersByTime(1000);
      expect(idleMock.pause).toHaveBeenCalled();
      idleMock.paused = true;
      engine.holdIdle(false);
      expect(idleMock.play).toHaveBeenCalledTimes(3);
    } finally {
      vi.useRealTimers();
    }
  });
});
