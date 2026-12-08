import React, { useEffect, useRef, useState } from 'react';
import { Platform, StyleSheet, UIManager, View } from 'react-native';
import { AudioService, NativeYtBridge } from '../services/audioService';

const hasNativeWebView =
  Platform.OS !== 'web' && Boolean(UIManager.getViewManagerConfig?.('RNCWebView'));

let NativeWebViewComponent: any = null;
if (hasNativeWebView) {
  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    NativeWebViewComponent = require('react-native-webview').WebView;
  } catch {
    NativeWebViewComponent = null;
  }
}

interface ActiveVideoSession {
  key: number;
  videoId: string;
  startSeconds: number;
  volumePct: number;
  repeatOne: boolean;
}

function buildYouTubeEmbedHtml(
  videoId: string,
  startSeconds: number,
  volumePct: number,
  repeatOne: boolean,
): string {
  const safeId = (videoId || '').replace(/[^a-zA-Z0-9_-]/g, '');
  const safeStart = Math.max(0, Math.floor(startSeconds || 0));
  const safeVol = Math.max(0, Math.min(100, Math.round(volumePct ?? 100)));
  const safeRep = repeatOne ? 'true' : 'false';

  return `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <style>
    html, body, #yt-player { margin: 0; padding: 0; width: 100%; height: 100%; background: #000; overflow: hidden; }
  </style>
</head>
<body>
  <div id="yt-player"></div>
  <script>
    window.__dogaRepeatOne = ${safeRep};
    window.__dogaPlayer = null;
    window.__dogaTimer = null;

    function post(payload) {
      try {
        if (window.ReactNativeWebView && window.ReactNativeWebView.postMessage) {
          window.ReactNativeWebView.postMessage(JSON.stringify(payload));
        }
      } catch (e) {}
    }

    function onYouTubeIframeAPIReady() {
      try {
        window.__dogaPlayer = new YT.Player('yt-player', {
          width: '200',
          height: '112',
          videoId: '${safeId}',
          playerVars: {
            autoplay: 1,
            controls: 0,
            disablekb: 1,
            playsinline: 1,
            rel: 0,
            start: ${safeStart},
            origin: 'https://doga.sidhartht.online'
          },
          events: {
            onReady: function(e) {
              try {
                e.target.setVolume(${safeVol});
                e.target.unMute();
                if (${safeStart} > 0) e.target.seekTo(${safeStart}, true);
                e.target.playVideo();
                post({ type: 'ready' });
                if (window.__dogaTimer) clearInterval(window.__dogaTimer);
                window.__dogaTimer = setInterval(function() {
                  try {
                    if (!window.__dogaPlayer) return;
                    var pos = Math.round((window.__dogaPlayer.getCurrentTime() || 0) * 1000);
                    var dur = Math.round((window.__dogaPlayer.getDuration() || 0) * 1000);
                    var st = window.__dogaPlayer.getPlayerState();
                    if (dur > 0 || pos > 0) {
                      post({ type: 'progress', positionMs: pos, durationMs: dur, isPlaying: st === 1 });
                    }
                  } catch (err) {}
                }, 450);
              } catch (err) {
                post({ type: 'error', code: 'ready_failed' });
              }
            },
            onStateChange: function(e) {
              try {
                var YTState = window.YT && window.YT.PlayerState ? window.YT.PlayerState : {};
                var pos = Math.round((e.target.getCurrentTime() || 0) * 1000);
                var dur = Math.round((e.target.getDuration() || 0) * 1000);
                if (e.data === YTState.ENDED) {
                  if (window.__dogaRepeatOne) {
                    e.target.seekTo(0, true);
                    e.target.playVideo();
                    return;
                  }
                  post({ type: 'ended', positionMs: dur, durationMs: dur });
                  return;
                }
                if (e.data === YTState.PLAYING || e.data === YTState.PAUSED || e.data === YTState.BUFFERING) {
                  post({ type: 'state', isPlaying: e.data === YTState.PLAYING, positionMs: pos, durationMs: dur });
                }
              } catch (err) {}
            },
            onError: function(e) {
              post({ type: 'error', code: e && e.data ? e.data : 'yt_error' });
            }
          }
        });
      } catch (err) {
        post({ type: 'error', code: 'init_failed' });
      }
    }
  </script>
  <script src="https://www.youtube.com/iframe_api" onerror="post({type:'error',code:'api_script_error'})"></script>
</body>
</html>`;
}

export const NativeYouTubePlayerHost: React.FC = () => {
  const [session, setSession] = useState<ActiveVideoSession | null>(null);
  const webViewRef = useRef<any>(null);
  const readyWaiterRef = useRef<{
    resolve: () => void;
    reject: (err: Error) => void;
    timer: any;
  } | null>(null);
  const sessionKeyRef = useRef(0);

  useEffect(() => {
    if (!hasNativeWebView || !NativeWebViewComponent) return;

    const clearWaiter = () => {
      if (readyWaiterRef.current) {
        clearTimeout(readyWaiterRef.current.timer);
        readyWaiterRef.current = null;
      }
    };

    const bridge: NativeYtBridge = {
      startVideo: (videoId, startSeconds, volumePct, repeatOne) => {
        clearWaiter();
        const key = ++sessionKeyRef.current;
        return new Promise<void>((resolve, reject) => {
          const timer = setTimeout(() => {
            if (readyWaiterRef.current) {
              readyWaiterRef.current = null;
              setSession(null);
              reject(new Error('Native YouTube embed timed out before starting'));
            }
          }, 15000);
          readyWaiterRef.current = { resolve, reject, timer };
          setSession({ key, videoId, startSeconds, volumePct, repeatOne });
        });
      },
      play: () => {
        webViewRef.current?.injectJavaScript('window.__dogaPlayer && window.__dogaPlayer.playVideo && window.__dogaPlayer.playVideo(); true;');
      },
      pause: () => {
        webViewRef.current?.injectJavaScript('window.__dogaPlayer && window.__dogaPlayer.pauseVideo && window.__dogaPlayer.pauseVideo(); true;');
      },
      seekTo: (sec) => {
        const s = Math.max(0, sec);
        webViewRef.current?.injectJavaScript(`window.__dogaPlayer && window.__dogaPlayer.seekTo && window.__dogaPlayer.seekTo(${s}, true); true;`);
      },
      setVolume: (pct) => {
        const v = Math.max(0, Math.min(100, Math.round(pct)));
        webViewRef.current?.injectJavaScript(`window.__dogaPlayer && window.__dogaPlayer.setVolume && window.__dogaPlayer.setVolume(${v}); true;`);
      },
      setRepeatOne: (rep) => {
        webViewRef.current?.injectJavaScript(`window.__dogaRepeatOne = ${rep ? 'true' : 'false'}; true;`);
      },
      stop: () => {
        clearWaiter();
        webViewRef.current?.injectJavaScript('if(window.__dogaTimer) clearInterval(window.__dogaTimer); window.__dogaPlayer && window.__dogaPlayer.stopVideo && window.__dogaPlayer.stopVideo(); true;');
        setSession(null);
      },
    };

    AudioService.registerNativeYouTubeBridge(bridge);
    return () => {
      clearWaiter();
      AudioService.registerNativeYouTubeBridge(null);
    };
  }, []);

  if (!hasNativeWebView || !NativeWebViewComponent || !session) {
    return null;
  }

  return (
    <View style={styles.hiddenHost} pointerEvents="none">
      <NativeWebViewComponent
        key={session.key}
        ref={webViewRef}
        source={{
          html: buildYouTubeEmbedHtml(
            session.videoId,
            session.startSeconds,
            session.volumePct,
            session.repeatOne,
          ),
          baseUrl: 'https://doga.sidhartht.online',
        }}
        originWhitelist={['*']}
        javaScriptEnabled
        domStorageEnabled
        allowsInlineMediaPlayback
        mediaPlaybackRequiresUserAction={false}
        mixedContentMode="always"
        userAgent="Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Mobile Safari/537.36"
        onMessage={(event: any) => {
          try {
            const msg = JSON.parse(event?.nativeEvent?.data || '{}');
            if (msg.type === 'ready') {
              if (readyWaiterRef.current) {
                const w = readyWaiterRef.current;
                readyWaiterRef.current = null;
                clearTimeout(w.timer);
                w.resolve();
              }
              return;
            }
            if (msg.type === 'error') {
              if (readyWaiterRef.current) {
                const w = readyWaiterRef.current;
                readyWaiterRef.current = null;
                clearTimeout(w.timer);
                setSession(null);
                w.reject(new Error(`Native YouTube embed error (${msg.code})`));
                return;
              }
            }
            AudioService.handleNativeYouTubeEvent(msg);
          } catch {}
        }}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  hiddenHost: {
    position: 'absolute',
    bottom: 0,
    right: 0,
    width: 200,
    height: 112,
    opacity: 0.01,
    zIndex: -1,
    overflow: 'hidden',
  },
});
