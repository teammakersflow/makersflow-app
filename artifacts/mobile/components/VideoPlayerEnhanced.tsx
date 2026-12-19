import { Feather } from "@expo/vector-icons";
import { useVideoPlayer, VideoView } from "expo-video";
import * as Haptics from "expo-haptics";
import * as ScreenOrientation from "expo-screen-orientation";
import React, { useEffect, useRef, useState, useCallback } from "react";
import {
  Animated,
  Dimensions,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
  Modal,
  StatusBar,
  ActivityIndicator,
  AppState,
} from "react-native";
import Slider from "@react-native-community/slider";
const SliderComponent = Slider as any;
import { useColors } from "@/hooks/useColors";
import { SPACING } from "@/constants/spacing";
import { PlaybackSpeedSelector } from "./PlaybackSpeedSelector";
import { router, useFocusEffect } from "expo-router";
import { createPlaybackTracker, type PlaybackEffects } from "@/lib/playbackTracker";
import {
  clampedSeekTarget,
  createControlsVisibility,
  createTapClassifier,
  inlinePlayerHeight,
  playPauseAction,
  type PlayerUiInputs,
  type TapSide,
} from "@/lib/videoPlayerUi";

/** Haptics are feedback only: never let a slow or failing call block an action. */
const haptic = (style: Haptics.ImpactFeedbackStyle) => {
  Haptics.impactAsync(style).catch(() => {});
};

const devLog = (...args: any[]) => {
  if (__DEV__) console.log(...args);
};
const devError = (...args: any[]) => {
  if (__DEV__) console.error(...args);
};

interface VideoPlayerProps {
  videoUrl: string;
  initialTime?: number;
  onProgressUpdate?: (currentTime: number, duration: number) => void;
  onComplete?: () => void;
  onLoadingStateChange?: (isLoading: boolean) => void;
  onRefreshVideoUrl?: () => Promise<string | null>;
}

export function VideoPlayerEnhanced({
  videoUrl,
  initialTime = 0,
  onProgressUpdate,
  onComplete,
  onLoadingStateChange,
  onRefreshVideoUrl,
}: VideoPlayerProps) {
  const colors = useColors();
  const [showControls, setShowControls] = useState(true);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [playbackSpeed, setPlaybackSpeed] = useState(1);
  const [isLoading, setIsLoading] = useState(true);
  const [lastStatus, setLastStatus] = useState<string>("");
  const [hasError, setHasError] = useState(false);
  // The last signed-URL refresh was refused with HTTP 429: say "server is
  // busy" instead of "check your connection", and stop automatic retries
  // (the shared rate-limit gate would refuse them anyway until Retry-After).
  const [isServerBusy, setIsServerBusy] = useState(false);
  const [retryCount, setRetryCount] = useState(0);
  const [isRetrying, setIsRetrying] = useState(false);
  // Buffering watchdog: if the player sits in "loading" beyond this window,
  // show a weak-connection prompt instead of an infinite spinner (PDF §8)
  const STALL_TIMEOUT_MS = 15000;
  const [isStalled, setIsStalled] = useState(false);
  const loadingSince = useRef<number | null>(null);

  const retryCountRef = useRef(0);
  const lastStatusRef = useRef("");
  const retryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const currentVideoUrlRef = useRef(videoUrl);
  const refreshVideoUrlRef = useRef(onRefreshVideoUrl);
  const isReplacingSourceRef = useRef(false);
  const resumeAfterReplaceRef = useRef<number | null>(null);

  useEffect(() => {
    refreshVideoUrlRef.current = onRefreshVideoUrl;
  }, [onRefreshVideoUrl]);

  const replaceVideoSource = async (): Promise<boolean> => {
    if (isReplacingSourceRef.current) return false;
    isReplacingSourceRef.current = true;

    try {
      let source = currentVideoUrlRef.current;

      if (refreshVideoUrlRef.current) {
        const freshUrl = await refreshVideoUrlRef.current();
        if (!freshUrl) {
          throw new Error("Could not obtain a fresh signed video URL");
        }
        source = freshUrl;
      }

      if (!isMounted.current || !player) return false;

      // H-8: remember the position so playback resumes after the source swap.
      try {
        const at = Number(player.currentTime);
        resumeAfterReplaceRef.current = Number.isFinite(at) && at > 1 ? at : null;
      } catch {
        resumeAfterReplaceRef.current = null;
      }
      currentVideoUrlRef.current = source;
      player.replace(source);
      loadingSince.current = null;
      setIsStalled(false);
      setHasError(false);
      setIsServerBusy(false);
      setIsRetrying(true);
      return true;
    } catch (error) {
      devError("[VideoPlayer] Source refresh/retry failed:", error);
      const busy = (error as any)?.status === 429;
      if (busy) {
        // No further automatic retries for this error; the user can tap
        // Try Again after the wait.
        if (retryTimerRef.current) {
          clearTimeout(retryTimerRef.current);
          retryTimerRef.current = null;
        }
        retryCountRef.current = 3;
      }
      if (isMounted.current) {
        setIsServerBusy(busy);
        setHasError(true);
        setIsRetrying(false);
      }
      return false;
    } finally {
      isReplacingSourceRef.current = false;
    }
  };

  const handleVideoError = () => {
    if (retryTimerRef.current) return;

    if (retryCountRef.current >= 3) {
      setHasError(true);
      setIsRetrying(false);
      return;
    }

    const nextRetry = retryCountRef.current + 1;
    retryCountRef.current = nextRetry;
    setRetryCount(nextRetry);
    setIsRetrying(true);

    const delay = nextRetry === 1 ? 0 : nextRetry === 2 ? 3000 : 10000;

    devLog(`[VideoPlayer] Scheduling retry ${nextRetry}/3 in ${delay}ms`);

    retryTimerRef.current = setTimeout(() => {
      retryTimerRef.current = null;
      if (isMounted.current) {
        devLog(`[VideoPlayer] Executing retry ${nextRetry}/3`);
        void replaceVideoSource();
      }
    }, delay);
  };

  const [isMuted, setIsMuted] = useState(false);
  const [isScrubbing, setIsScrubbing] = useState(false);
  const [showVolumeBar, setShowVolumeBar] = useState(false);
  const [volume, setVolume] = useState(1.0);

  const handleVolumeChange = (val: number) => {
    if (!player) return;
    player.volume = val;
    setVolume(val);
    if (val > 0 && player.muted) {
      player.muted = false;
      setIsMuted(false);
    }
  };
  const barHeight = useRef(new Animated.Value(3)).current;
  const barWidth = useRef(0);

  const toggleMute = async () => {
    haptic(Haptics.ImpactFeedbackStyle.Light);
    if (!player) return;
    player.muted = !player.muted;
    setIsMuted(player.muted);
  };

  const handleTouch = (event: any) => {
    if (!duration || duration <= 0 || !isFinite(duration)) return;
    const locationX = event.nativeEvent.locationX;
    const width = barWidth.current || 1;
    const ratio = Math.max(0, Math.min(1, locationX / width));
    const newTime = ratio * duration;
    if (isFinite(newTime)) {
      player.currentTime = newTime;
      setCurrentTime(newTime);
    }
  };

  const handleTouchStart = (event: any) => {
    setIsScrubbing(true);
    if (hideTimer.current) {
      clearTimeout(hideTimer.current);
    }
    Animated.timing(barHeight, {
      toValue: 5,
      duration: 150,
      useNativeDriver: false,
    }).start();
    handleTouch(event);
  };

  const handleTouchMove = (event: any) => {
    handleTouch(event);
  };

  const handleTouchEnd = async () => {
    setIsScrubbing(false);
    Animated.timing(barHeight, {
      toValue: 3,
      duration: 150,
      useNativeDriver: false,
    }).start();
    haptic(Haptics.ImpactFeedbackStyle.Light);
    showControlsWithTimer();
  };

  // FIX: Dynamic dimensions that update on orientation change
  const [screenDims, setScreenDims] = useState(Dimensions.get("window"));
  // Width of the inline player box (its height is 16:9 of it, capped).
  const [boxWidth, setBoxWidth] = useState(() => Dimensions.get("window").width);

  const isMounted = useRef(true);
  // M-20: save cadence, pause-save and one-shot completion (lib/playbackTracker.ts).
  const trackerRef = useRef(createPlaybackTracker());
  // M-17: latest position, so progress can be saved on pause, background and unmount.
  const latestPosRef = useRef<{ t: number; d: number }>({ t: 0, d: 0 });
  const overlayOpacity = useRef(new Animated.Value(1)).current;
  const hideTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const videoContainerRef = useRef<any>(null);

  const player = useVideoPlayer(videoUrl, (player) => {
    player.loop = false;
    player.muted = false;
    // Only restore if meaningful progress (>30s to avoid demo artifacts)
    if (initialTime > 30) {
      player.currentTime = initialTime;
    }
  });

  // M-18: the resume position can arrive after the player was created (the
  // resume prompt is answered after mount). Seek once when it does, unless
  // the learner has already moved past the start.
  const appliedInitialRef = useRef(initialTime > 30 ? initialTime : 0);
  useEffect(() => {
    if (!player || !(initialTime > 30) || appliedInitialRef.current === initialTime) return;
    appliedInitialRef.current = initialTime;
    try {
      if ((player.currentTime || 0) > 5) return;
      if (player.status === "readyToPlay") player.currentTime = initialTime;
      else resumeAfterReplaceRef.current = initialTime; // applied on readyToPlay
    } catch {
      /* player released */
    }
  }, [initialTime, player]);


  // Keep track of mounted state
  useEffect(() => {
    isMounted.current = true;
    return () => {
      isMounted.current = false;
      if (retryTimerRef.current) {
        clearTimeout(retryTimerRef.current);
        retryTimerRef.current = null;
      }
    };
  }, []);

  // Pause player explicitly on unmount / when player instance changes
  useEffect(() => {
    return () => {
      try {
        if (player) {
          player.pause();
        }
      } catch (err) {
        devLog("[VideoPlayer] Cleanup pause ignored:", err);
      }
    };
  }, [player]);

  // Stop the video when the learner leaves the lesson (back, or another screen
  // on top) and when the app goes to the background. Unmount alone was not
  // enough: on Android the audio kept playing after the lesson was closed.
  useFocusEffect(
    useCallback(() => {
      return () => {
        try { player?.pause(); } catch { /* player released */ }
      };
    }, [player])
  );
  useEffect(() => {
    const sub = AppState.addEventListener("change", (s) => {
      if (s === "background") {
        try { player?.pause(); } catch { /* player released */ }
      }
    });
    return () => sub.remove();
  }, [player]);

  // FIX: Listen for dimension changes (fires when device rotates)
  useEffect(() => {
    const subscription = Dimensions.addEventListener("change", ({ window }) => {
      if (isMounted.current) {
        setScreenDims(window);
      }
    });
    return () => subscription.remove();
  }, []);

  // FIX: Lock to portrait on mount, unlock on unmount
  useEffect(() => {
    if (Platform.OS !== "web") {
      ScreenOrientation.lockAsync(
        ScreenOrientation.OrientationLock.PORTRAIT_UP
      ).catch(() => {});
    }
    return () => {
      // M-21: the app is portrait-only (app.json / manifest). Re-lock portrait
      // instead of unlocking, which let every other screen rotate.
      if (Platform.OS !== "web") {
        ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.PORTRAIT_UP).catch(() => {});
      }
    };
  }, []);

  // When videoUrl changes (lesson switch), replace the source and reset
  // completion flag so the new lesson can fire onComplete (Bug 4 & 5).
  const prevVideoUrl = useRef(videoUrl);
  useEffect(() => {
    if (!player) return;

    if (videoUrl !== prevVideoUrl.current) {
      prevVideoUrl.current = videoUrl;
      currentVideoUrlRef.current = videoUrl;
      trackerRef.current.reset(); // M-20: new source, so new save/completion cycle
      lastStatusRef.current = "";
      retryCountRef.current = 0;

      if (retryTimerRef.current) {
        clearTimeout(retryTimerRef.current);
        retryTimerRef.current = null;
      }

      setRetryCount(0);
      setHasError(false);
      setIsRetrying(false);
      loadingSince.current = null;
      setIsStalled(false);

      try {
        player.replace(videoUrl);
        if (initialTime > 30) {
          setTimeout(() => {
            try {
              if (isMounted.current) player.currentTime = initialTime;
            } catch {}
          }, 300);
        }
      } catch (err) {
        devLog('[VideoPlayer] replace error:', err);
      }
    }

    devLog("[VideoPlayer] URL:", videoUrl, "initialTime:", initialTime);
  }, [videoUrl, player]);

  // Auto-hide controls after delay when playing
  // Use a ref for isPlaying so showControlsWithTimer always reads the
  // current value without needing to be recreated (Bug 2).
  const isPlayingRef = useRef(isPlaying);
  useEffect(() => { isPlayingRef.current = isPlaying; }, [isPlaying]);

  // 2026-11-15: control visibility is driven by playback state
  // (lib/videoPlayerUi.ts). Controls auto-hide only while the video is really
  // playing; paused, loading, ended and error states keep them up. An
  // interrupted fade can no longer unmount the buttons (token + finished).
  const uiStateRef = useRef({ hasError: false, isRetrying: false, isStalled: false });
  uiStateRef.current = { hasError, isRetrying, isStalled };
  const uiInputs = (): PlayerUiInputs => ({
    status: lastStatusRef.current,
    isPlaying: isPlayingRef.current,
    ...uiStateRef.current,
  });
  const controlsRef = useRef<ReturnType<typeof createControlsVisibility> | null>(null);
  if (!controlsRef.current) {
    controlsRef.current = createControlsVisibility({
      setTimer: (fn, ms) => setTimeout(fn, ms),
      clearTimer: (h) => clearTimeout(h as ReturnType<typeof setTimeout>),
      render: (visible, token, fadeMs) => {
        if (!isMounted.current) return;
        if (visible) {
          setShowControls(true);
          Animated.timing(overlayOpacity, { toValue: 1, duration: 100, useNativeDriver: true }).start();
          return;
        }
        Animated.timing(overlayOpacity, { toValue: 0, duration: fadeMs, useNativeDriver: true }).start(({ finished }) => {
          if (isMounted.current && controlsRef.current?.commitHidden(token, finished)) setShowControls(false);
        });
      },
    });
  }
  const controls = controlsRef.current;

  const showControlsWithTimer = useCallback(() => {
    if (!isMounted.current) return;
    controls.show(uiInputs());
  }, []);

  // Stable refs for callbacks so the polling interval never needs to be
  // recreated when the parent re-renders (Bug 3).
  const onProgressUpdateRef = useRef(onProgressUpdate);
  const onCompleteRef = useRef(onComplete);
  const onLoadingStateChangeRef = useRef(onLoadingStateChange);
  useEffect(() => { onProgressUpdateRef.current = onProgressUpdate; }, [onProgressUpdate]);
  useEffect(() => { onCompleteRef.current = onComplete; }, [onComplete]);
  useEffect(() => { onLoadingStateChangeRef.current = onLoadingStateChange; }, [onLoadingStateChange]);

  // M-20 (2026-11-10): event-driven playback state. The 100/250 ms polling loop
  // is gone; state changes only when expo-video reports one. Rules for saving
  // and completion live in lib/playbackTracker.ts (unit-tested).
  useEffect(() => {
    if (!player) return;
    const tracker = trackerRef.current;
    tracker.reset();

    const applyStatus = (status: string) => {
      const loading = status === "loading";
      setIsLoading(loading);
      onLoadingStateChangeRef.current?.(loading);
      if (loading) {
        if (loadingSince.current === null) loadingSince.current = Date.now();
      } else {
        loadingSince.current = null;
        setIsStalled(false);
      }
      if (status === lastStatusRef.current) return;
      lastStatusRef.current = status;
      if (status === "readyToPlay") {
        devLog("[VideoPlayer] Video ready");
        retryCountRef.current = 0;
        setRetryCount(0);
        setHasError(false);
        setIsRetrying(false);
        try { tracker.setDuration(player.duration); setDuration(player.duration); } catch { /* released */ }
        // H-8: after swapping in a refreshed signed URL, resume where the learner was.
        if (resumeAfterReplaceRef.current !== null) {
          const t = resumeAfterReplaceRef.current;
          resumeAfterReplaceRef.current = null;
          try { player.currentTime = t; } catch { /* ignore */ }
        }
      }
      if (status === "error") {
        devError("[VideoPlayer] Video error detected");
        handleVideoError();
      }
      setLastStatus(status);
    };

    const applyEffects = (fx: PlaybackEffects) => {
      if (fx.displayTime !== undefined) setCurrentTime(fx.displayTime);
      if (fx.save) onProgressUpdateRef.current?.(fx.save.t, fx.save.d);
      if (fx.complete) onCompleteRef.current?.();
      latestPosRef.current = tracker.position;
    };

    try { player.timeUpdateEventInterval = 0.5; } catch { /* older native module */ }

    const subs = [
      player.addListener("timeUpdate", ({ currentTime: t }) => {
        if (!isMounted.current) return;
        let d = 0;
        try { d = player.duration; } catch { /* released */ }
        applyEffects(tracker.onTime(t, d));
      }),
      player.addListener("playingChange", ({ isPlaying: playingNow }) => {
        if (!isMounted.current) return;
        if (playingNow !== isPlayingRef.current) {
          isPlayingRef.current = playingNow;
          setIsPlaying(playingNow);
        }
        applyEffects(tracker.onPlaying(playingNow)); // M-17: save on pause
      }),
      player.addListener("statusChange", ({ status }) => {
        if (isMounted.current) applyStatus(status);
      }),
      player.addListener("sourceLoad", ({ duration: d }) => {
        if (!isMounted.current) return;
        tracker.setDuration(d);
        setDuration(d);
      }),
      player.addListener("mutedChange", ({ muted }) => { if (isMounted.current) setIsMuted(muted); }),
      player.addListener("volumeChange", ({ volume: v }) => { if (isMounted.current) setVolume(v); }),
    ];

    // Initial snapshot (events only report changes).
    try {
      applyStatus(player.status);
      setIsMuted(player.muted);
      setVolume(player.volume);
    } catch { /* released */ }

    // Stall watchdog: a 1 s check of a ref, and state is set only when stalled.
    const watchdog = setInterval(() => {
      if (loadingSince.current !== null && Date.now() - loadingSince.current > STALL_TIMEOUT_MS) {
        setIsStalled(true);
      }
    }, 1000);

    return () => {
      subs.forEach((sub) => sub.remove());
      clearInterval(watchdog);
    };
  }, [player]); // only re-subscribe when the player instance changes

  // M-17: save progress when the app goes to the background and when the player unmounts.
  useEffect(() => {
    const save = () => {
      const { t, d } = latestPosRef.current;
      if (t > 0) onProgressUpdateRef.current?.(t, d);
    };
    const sub = AppState.addEventListener("change", (s) => { if (s !== "active") save(); });
    return () => { sub.remove(); save(); };
  }, []);

  // Show / keep / auto-hide the controls whenever playback state changes:
  // ready, playing, paused, buffering, error, retrying, stalled.
  useEffect(() => {
    controls.update(uiInputs());
  }, [isPlaying, lastStatus, hasError, isRetrying, isStalled]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      if (hideTimer.current) {
        clearTimeout(hideTimer.current);
      }
      controls.dispose();
    };
  }, []);

  // Listen for fullscreen changes (web platform)
  useEffect(() => {
    if (Platform.OS !== "web") return;

    const handleFullscreenChange = () => {
      if (!isMounted.current) return;
      const isCurrentlyFullscreen = !!(
        document.fullscreenElement ||
        (document as any).webkitFullscreenElement
      );
      if (isCurrentlyFullscreen !== isFullscreen) {
        setIsFullscreen(isCurrentlyFullscreen);
        devLog(
          "[VideoPlayer] Fullscreen state changed:",
          isCurrentlyFullscreen
        );
      }
    };

    document.addEventListener("fullscreenchange", handleFullscreenChange);
    document.addEventListener(
      "webkitfullscreenchange",
      handleFullscreenChange
    );

    return () => {
      document.removeEventListener("fullscreenchange", handleFullscreenChange);
      document.removeEventListener(
        "webkitfullscreenchange",
        handleFullscreenChange
      );
    };
  }, [isFullscreen]);

  const handleBackPress = () => {
    if (isFullscreen) {
      toggleFullscreen();
    } else {
      router.back();
    }
  };

  // Single tap only toggles controls visibility.
  // Play/pause is handled exclusively by the explicit buttons (Bug 1).
  const handleVideoTap = () => {
    if (!isMounted.current) return;
    controls.toggle(uiInputs());
  };

  const [showLeftIndicator, setShowLeftIndicator] = useState(false);
  const [showRightIndicator, setShowRightIndicator] = useState(false);
  const leftIndicatorTimeout = useRef<ReturnType<typeof setTimeout> | null>(null);
  const rightIndicatorTimeout = useRef<ReturnType<typeof setTimeout> | null>(null);
  const videoWidth = useRef(0);

  // Seeks relative to the player's real position (not the 0.5 s-old React
  // state), clamped to [0, duration] (lib/videoPlayerUi.ts).
  const seekBySeconds = (delta: number): boolean => {
    if (!isMounted.current || !player) return false;
    try {
      const target = clampedSeekTarget(Number(player.currentTime), delta, Number(player.duration) || duration);
      if (target === null) return false;
      player.currentTime = target;
      setCurrentTime(target);
      return true;
    } catch (err) {
      devError("[VideoPlayer] Seek failed:", err);
      return false;
    }
  };

  const flashSeekIndicator = (side: TapSide) => {
    if (side === "left") {
      setShowLeftIndicator(true);
      if (leftIndicatorTimeout.current) clearTimeout(leftIndicatorTimeout.current);
      leftIndicatorTimeout.current = setTimeout(() => setShowLeftIndicator(false), 800);
    } else {
      setShowRightIndicator(true);
      if (rightIndicatorTimeout.current) clearTimeout(rightIndicatorTimeout.current);
      rightIndicatorTimeout.current = setTimeout(() => setShowRightIndicator(false), 800);
    }
  };

  // Single tap: toggle the controls. Double tap: seek 10 s on that side.
  // Callbacks go through refs so the classifier (created once) never calls
  // a stale render's handlers.
  const tapHandlersRef = useRef({ single: () => {}, double: (_side: TapSide) => {} });
  tapHandlersRef.current = {
    single: () => handleVideoTap(),
    double: (side: TapSide) => {
      if (seekBySeconds(side === "left" ? -10 : 10)) {
        haptic(Haptics.ImpactFeedbackStyle.Medium);
        flashSeekIndicator(side);
      }
    },
  };
  const tapClassifierRef = useRef<ReturnType<typeof createTapClassifier> | null>(null);
  if (!tapClassifierRef.current) {
    tapClassifierRef.current = createTapClassifier({
      setTimer: (fn, ms) => setTimeout(fn, ms),
      clearTimer: (h) => clearTimeout(h as ReturnType<typeof setTimeout>),
      now: () => Date.now(),
      onSingle: () => { if (isMounted.current) tapHandlersRef.current.single(); },
      onDouble: (side) => { if (isMounted.current) tapHandlersRef.current.double(side); },
    });
  }
  const tapClassifier = tapClassifierRef.current;
  useEffect(() => () => tapClassifier.cancel(), [tapClassifier]);

  const handleVideoPress = (event: any) => {
    const locationX = Number(event?.nativeEvent?.locationX);
    const containerW = videoWidth.current || screenDims.width;
    tapClassifier.press(Number.isFinite(locationX) && locationX < containerW / 2 ? "left" : "right");
  };

  const togglePlayPause = () => {
    tapClassifier.cancel(); // a control press is not a surface tap
    haptic(Haptics.ImpactFeedbackStyle.Light);
    if (!isMounted.current || !player) return;

    try {
      // Read ground truth from player directly — never from stale React state
      // (lib/videoPlayerUi.ts playPauseAction).
      const action = playPauseAction(
        player.playing,
        Number(player.currentTime),
        Number(player.duration) || duration,
      );
      devLog("[VideoPlayer][DIAG] Play/Pause pressed", { action, status: player.status });

      if (action === "pause") {
        player.pause();
        setIsPlaying(false);
        isPlayingRef.current = false;
      } else {
        if (action === "restart") {
          player.currentTime = 0;
          trackerRef.current.reset();
        }
        player.play();
      devLog("[VideoPlayer][DIAG] player.play() called", {
        playingAfter: player.playing,
        status: player.status,
      });
        setIsPlaying(true);
        isPlayingRef.current = true;
      }
      showControlsWithTimer();
    } catch (err) {
      devError("[VideoPlayer] Failed togglePlayPause:", err);
    }
  };

  const skipForward = () => {
    tapClassifier.cancel();
    haptic(Haptics.ImpactFeedbackStyle.Light);
    seekBySeconds(10);
    showControlsWithTimer(); // interaction: restart the auto-hide timer
  };

  const skipBackward = () => {
    tapClassifier.cancel();
    haptic(Haptics.ImpactFeedbackStyle.Light);
    seekBySeconds(-10);
    showControlsWithTimer();
  };

  const handleSpeedChange = async (speed: number) => {
    if (!isMounted.current || !player) return;
    try {
      player.playbackRate = speed;
      setPlaybackSpeed(speed);
      showControlsWithTimer();
      devLog("[VideoPlayer] Playback speed changed to:", speed);
    } catch (error) {
      devError("[VideoPlayer] Failed to change playback speed:", error);
    }
  };

  const handleSliderChange = (value: number) => {
    if (!isMounted.current || !player) return;
    if (!duration || duration <= 0 || !isFinite(duration)) {
      devLog("[VideoPlayer] Cannot seek - invalid duration:", duration);
      return;
    }

    try {
      const newTime = value;
      if (isFinite(newTime) && newTime >= 0) {
        player.currentTime = newTime;
      } else {
        devLog("[VideoPlayer] Invalid seek time calculated:", newTime);
      }
    } catch (err) {
      devError("[VideoPlayer] Failed handleSliderChange:", err);
    }
  };

  const handleSliderStart = () => {
    // Keep the controls up for the whole drag.
    controls.hold(uiInputs());
  };

  const handleSliderComplete = async () => {
    controls.release(uiInputs());
    // Haptic feedback when done dragging
    haptic(Haptics.ImpactFeedbackStyle.Light);
  };

  const toggleFullscreen = async () => {
    haptic(Haptics.ImpactFeedbackStyle.Medium);

    try {
      if (Platform.OS === "web") {
        if (!isFullscreen) {
          const element = videoContainerRef.current as any;
          if (element?.requestFullscreen) {
            await element.requestFullscreen();
            setIsFullscreen(true);
          } else if (element?.webkitRequestFullscreen) {
            await element.webkitRequestFullscreen();
            setIsFullscreen(true);
          }
        } else {
          if (document.exitFullscreen) {
            await document.exitFullscreen();
            setIsFullscreen(false);
          } else if ((document as any).webkitExitFullscreen) {
            await (document as any).webkitExitFullscreen();
            setIsFullscreen(false);
          }
        }
      } else {
        // FIX: Show modal FIRST then rotate when entering,
        //      rotate back FIRST then hide modal when exiting
        if (!isFullscreen) {
          setIsFullscreen(true);
          await ScreenOrientation.lockAsync(
            ScreenOrientation.OrientationLock.LANDSCAPE
          );
          devLog("[VideoPlayer] Entered fullscreen - landscape mode");
        } else {
          // M-21: return to portrait, not "unlocked".
          await ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.PORTRAIT_UP);
          setIsFullscreen(false);
          devLog("[VideoPlayer] Exited fullscreen - portrait restored");
        }
      }
    } catch (error) {
      devError("[VideoPlayer] Fullscreen toggle failed:", error);
      setIsFullscreen(!isFullscreen);
    }
    showControlsWithTimer();
  };

  const formatTime = (seconds: number) => {
    const mins = Math.floor(seconds / 60);
    const secs = Math.floor(seconds % 60);
    return `${mins}:${secs.toString().padStart(2, "0")}`;
  };

  const progressPercentage = duration > 0 ? (currentTime / duration) * 100 : 0;

  const renderVideoControls = () => (
    <>
      {/* Loading Overlay */}
      {isLoading && !isStalled && (
        <View style={styles.loadingOverlay}>
          <View style={[styles.loadingContainer, { backgroundColor: colors.card }]}>
            <ActivityIndicator size="small" color={colors.primary} />
            <Text style={[styles.loadingText, { color: colors.foreground, marginTop: 8 }]}>
              Please wait...
            </Text>
          </View>
        </View>
      )}

      {/* Weak-connection prompt after prolonged buffering */}
      {isLoading && isStalled && (
        <View style={styles.loadingOverlay}>
          <View style={[styles.errorContainer, { backgroundColor: colors.card }]}>
            <Feather name="wifi-off" size={32} color={colors.sunshine} />
            <Text style={[styles.errorTitle, { color: colors.foreground }]}>
              Slow or unstable connection. Check your internet and try again.
            </Text>
            <View style={styles.errorBtnRow}>
              <Pressable
                style={[styles.errorBtn, { backgroundColor: colors.primary }]}
                onPress={() => {
                  if (retryTimerRef.current) {
                    clearTimeout(retryTimerRef.current);
                    retryTimerRef.current = null;
                  }
                  retryCountRef.current = 0;
                  setRetryCount(0);
                  void replaceVideoSource();
                }}
              >
                <Text style={styles.errorBtnText}>Reconnect</Text>
              </Pressable>
              <Pressable
                style={[styles.errorBtn, { backgroundColor: colors.muted }]}
                onPress={handleBackPress}
              >
                <Text style={[styles.errorBtnText, { color: colors.foreground }]}>Go Back</Text>
              </Pressable>
            </View>
          </View>
        </View>
      )}

      {isRetrying && (
        <View style={styles.loadingOverlay}>
          <View style={[styles.loadingContainer, { backgroundColor: colors.card }]}>
            <ActivityIndicator size="small" color={colors.primary} />
            <Text style={[styles.loadingText, { color: colors.foreground, marginTop: 8 }]}>
              Retrying... ({retryCount}/3)
            </Text>
          </View>
        </View>
      )}

      {hasError && (
        <View style={styles.loadingOverlay}>
          <View style={[styles.errorContainer, { backgroundColor: colors.card }]}>
            <Feather name="alert-circle" size={32} color={colors.orange} />
            <Text style={[styles.errorTitle, { color: colors.foreground }]}>
              {isServerBusy
                ? "Server is busy. Please wait a moment, then try again."
                : "Unable to load video. Please check your connection."}
            </Text>
            <View style={styles.errorBtnRow}>
              <Pressable
                style={[styles.errorBtn, { backgroundColor: colors.primary }]}
                onPress={() => {
                  if (retryTimerRef.current) {
                    clearTimeout(retryTimerRef.current);
                    retryTimerRef.current = null;
                  }
                  retryCountRef.current = 0;
                  setRetryCount(0);
                  void replaceVideoSource();
                }}
              >
                <Text style={styles.errorBtnText}>Try Again</Text>
              </Pressable>
              <Pressable
                style={[styles.errorBtn, { backgroundColor: colors.muted }]}
                onPress={handleBackPress}
              >
                <Text style={[styles.errorBtnText, { color: colors.foreground }]}>Go Back</Text>
              </Pressable>
            </View>
          </View>
        </View>
      )}

      {/* Controls Overlay */}
      <Animated.View
        style={[styles.controlsOverlay, { opacity: overlayOpacity }]}
        pointerEvents={showControls || isScrubbing ? "box-none" : "none"}
      >
        {/* Top Bar */}
        <View style={isFullscreen ? styles.topBar : styles.topBarEmpty} pointerEvents="auto">
          {isFullscreen && (
            <Pressable
              onPress={handleBackPress}
              style={styles.iconButton}
              accessibilityRole="button"
              accessibilityLabel="Go back"
            >
              <Feather name="arrow-left" size={24} color="#FFF" />
            </Pressable>
          )}
        </View>

        {/* Center Controls (Large Play/Pause Button + Skip Buttons) */}
        <View style={styles.centerPlayOverlayContainer}>
          {showControls && (
            <View style={styles.centerPlaybackButtons}>
              <Pressable onPress={skipBackward} style={styles.centerPlayPauseBtn}>
                <Feather name="rotate-ccw" size={22} color="#FFF" />
                <Text maxFontSizeMultiplier={1.2} style={{ color: "#FFF", fontSize: 9, fontWeight: "bold", marginTop: 2 }}>10s</Text>
              </Pressable>

              <Pressable onPress={togglePlayPause} style={[styles.centerPlayPauseBtn, { width: 70, height: 70, borderRadius: 35 }]}>
                <Feather name={isPlaying ? "pause" : "play"} size={36} color="#FFF" style={isPlaying ? {} : { marginLeft: 4 }} />
              </Pressable>

              <Pressable onPress={skipForward} style={styles.centerPlayPauseBtn}>
                <Feather name="rotate-cw" size={22} color="#FFF" />
                <Text maxFontSizeMultiplier={1.2} style={{ color: "#FFF", fontSize: 9, fontWeight: "bold", marginTop: 2 }}>10s</Text>
              </Pressable>
            </View>
          )}
        </View>

        {/* Bottom Player Area */}
        <View style={styles.bottomWrapper} pointerEvents="auto">
          {/* Controls Bar */}
          <View style={styles.bottomControlBar}>
            {/* Progress Slider (Matching volume bar slider style) */}
            <SliderComponent
              style={styles.progressSlider}
              value={currentTime}
              minimumValue={0}
              maximumValue={duration || 1}
              minimumTrackTintColor={colors.secondary} // Played portion: YouTube Red
              maximumTrackTintColor="rgba(255, 255, 255, 0.3)" // Unplayed track
              thumbTintColor="#FFFFFF" // Scrubber dot: white
              onValueChange={handleSliderChange}
              onSlidingStart={handleSliderStart}
              onSlidingComplete={handleSliderComplete}
            />

            <View style={styles.controlsRow}>
              {/* Left: Play/Pause Button + Volume Control + Time display */}
              <View style={styles.leftControls}>
                <Pressable onPress={togglePlayPause} style={styles.controlBtn}>
                  <Feather name={isPlaying ? "pause" : "play"} size={22} color="#FFF" />
                </Pressable>

                <Pressable
                  onPress={() => {
                    tapClassifier.cancel();
                    setShowVolumeBar(!showVolumeBar);
                    showControlsWithTimer();
                  }}
                  style={styles.controlBtn}
                >
                  <Feather name={isMuted || volume === 0 ? "volume-x" : volume < 0.5 ? "volume-1" : "volume-2"} size={20} color="#FFF" />
                </Pressable>

                {showVolumeBar && (
                  <SliderComponent
                    style={styles.volumeSlider}
                    value={isMuted ? 0 : volume}
                    minimumValue={0}
                    maximumValue={1}
                    minimumTrackTintColor="#FFFFFF"
                    maximumTrackTintColor="rgba(255,255,255,0.3)"
                    thumbTintColor="#FFFFFF"
                    onValueChange={handleVolumeChange}
                    onSlidingStart={() => controls.hold(uiInputs())}
                    onSlidingComplete={() => controls.release(uiInputs())}
                  />
                )}

                <Text maxFontSizeMultiplier={1.3} numberOfLines={1} style={[styles.timeText, { marginLeft: 4 }]}>
                  {formatTime(currentTime)} / {formatTime(duration)}
                </Text>
              </View>

              {/* Right: Settings Icon + Fullscreen Button */}
              <View style={styles.rightControls}>
                <PlaybackSpeedSelector
                  currentSpeed={playbackSpeed}
                  onSpeedChange={handleSpeedChange}
                  asIcon={true}
                />

                <Pressable onPress={toggleFullscreen} style={styles.controlBtn}>
                  <Feather name={isFullscreen ? "minimize-2" : "maximize-2"} size={20} color="#FFF" />
                </Pressable>
              </View>
            </View>
          </View>
        </View>
      </Animated.View>
    </>
  );

  return (
    <>
      {/* Normal View */}
      <View
        style={[styles.container, { height: inlinePlayerHeight(boxWidth) }]}
        onLayout={(e) => {
          const w = e.nativeEvent.layout.width;
          if (w > 0 && Math.abs(w - boxWidth) >= 1) setBoxWidth(w);
        }}
      >
        <Pressable
          ref={videoContainerRef}
          style={styles.videoContainer}
          onLayout={(e) => { videoWidth.current = e.nativeEvent.layout.width; }}
          onPress={handleVideoPress}
        >
          <VideoView
            player={player}
            style={styles.video}
            nativeControls={false}
            contentFit="cover"
            allowsPictureInPicture={false}
            surfaceType="textureView"
          />
          {/* Tap catcher over the video. collapsable={false} is required: under
              the New Architecture a style-only View is flattened away. Taps then
              land on expo-video's native VideoView, which consumes them and
              dispatches its own touch stream to JS while React Native's root
              dispatches another for the same tap, so the surface handler could
              see one tap as two (a double tap = seek) or lose it. With a real
              native view here, taps take React Native's single standard path. */}
          <View style={StyleSheet.absoluteFill} collapsable={false} />
          
          {/* Double Tap Seek Indicators */}
          {showLeftIndicator && (
            <View style={styles.leftSeekIndicator}>
              <View style={styles.indicatorCircle}>
                <Text style={styles.indicatorText}>⏪</Text>
                <Text style={styles.indicatorSubtext}>10s</Text>
              </View>
            </View>
          )}

          {showRightIndicator && (
            <View style={styles.rightSeekIndicator}>
              <View style={styles.indicatorCircle}>
                <Text style={styles.indicatorText}>⏩</Text>
                <Text style={styles.indicatorSubtext}>10s</Text>
              </View>
            </View>
          )}

          {renderVideoControls()}
        </Pressable>
      </View>

      {/* Fullscreen Modal (Native only) */}
      {Platform.OS !== "web" && (
        <Modal
          visible={isFullscreen}
          animationType="fade"
          statusBarTranslucent={true}
          onRequestClose={toggleFullscreen}
          supportedOrientations={[
            "landscape",
            "landscape-left",
            "landscape-right",
            "portrait",
          ]}
        >
          <StatusBar hidden={true} translucent={true} />
          <View style={styles.fullscreenContainer}>
            <Pressable
              style={styles.fullscreenVideoContainer}
              onLayout={(e) => { videoWidth.current = e.nativeEvent.layout.width; }}
              onPress={handleVideoPress}
            >
              <VideoView
                player={player}
                style={styles.fullscreenVideo}
                nativeControls={false}
                contentFit="cover"
                allowsPictureInPicture={false}
                surfaceType="textureView"
              />
              {/* Tap catcher (see the inline player): must stay a native view. */}
              <View style={StyleSheet.absoluteFill} collapsable={false} />
              
              {/* Double Tap Seek Indicators */}
              {showLeftIndicator && (
                <View style={styles.leftSeekIndicator}>
                  <View style={styles.indicatorCircle}>
                    <Text style={styles.indicatorText}>⏪</Text>
                    <Text style={styles.indicatorSubtext}>10s</Text>
                  </View>
                </View>
              )}

              {showRightIndicator && (
                <View style={styles.rightSeekIndicator}>
                  <View style={styles.indicatorCircle}>
                    <Text style={styles.indicatorText}>⏩</Text>
                    <Text style={styles.indicatorSubtext}>10s</Text>
                  </View>
                </View>
              )}

              {renderVideoControls()}
            </Pressable>
          </View>
        </Modal>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  container: {
    width: "100%",
    // Height is set inline: inlinePlayerHeight(width) (16:9, capped at 220).
    backgroundColor: "#000",
    position: "relative",
    overflow: "hidden",
  },
  videoContainer: {
    flex: 1,
    position: "relative",
    overflow: "visible",
  },
  video: {
    width: "100%",
    height: "100%",
  },
  fullscreenContainer: {
    flex: 1,
    backgroundColor: "#000",
  },
  // FIX: flex-based sizing instead of hardcoded Dimensions px values
  fullscreenVideoContainer: {
    flex: 1,
    width: "100%",
    height: "100%",
    position: "relative",
  },
  fullscreenVideo: {
    flex: 1,
    width: "100%",
    height: "100%",
  },
  loadingOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "rgba(0,0,0,0.8)",
    justifyContent: "center",
    alignItems: "center",
    zIndex: 10,
  },
  loadingContainer: {
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderRadius: 20,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.25,
    shadowRadius: 4,
    elevation: 5,
  },
  loadingText: {
    fontSize: 14,
    fontWeight: "600",
  },
  errorContainer: {
    padding: 24,
    borderRadius: 20,
    alignItems: "center",
    width: "85%",
    gap: 16,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.25,
    shadowRadius: 4,
    elevation: 5,
  },
  errorTitle: {
    fontSize: 14,
    fontWeight: "600",
    textAlign: "center",
    lineHeight: 20,
  },
  errorBtnRow: {
    flexDirection: "row",
    gap: 12,
    width: "100%",
  },
  errorBtn: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  errorBtnText: {
    color: "#FFF",
    fontWeight: "700",
    fontSize: 14,
  },
  controlsOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "rgba(0,0,0,0.15)",
    justifyContent: "space-between",
  },
  centerPlayOverlayContainer: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
  },
  centerPlayPauseBtn: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: "rgba(0, 0, 0, 0.5)", // Dark semi-transparent circle
    justifyContent: "center",
    alignItems: "center",
  },
  leftSeekIndicator: {
    position: "absolute",
    left: 0,
    top: 0,
    bottom: 0,
    width: "50%",
    justifyContent: "center",
    alignItems: "center",
    zIndex: 4,
  },
  rightSeekIndicator: {
    position: "absolute",
    right: 0,
    top: 0,
    bottom: 0,
    width: "50%",
    justifyContent: "center",
    alignItems: "center",
    zIndex: 4,
  },
  indicatorCircle: {
    width: 80,
    height: 80,
    borderRadius: 40,
    backgroundColor: "rgba(0,0,0,0.6)",
    justifyContent: "center",
    alignItems: "center",
  },
  indicatorText: {
    color: "#FFF",
    fontSize: 28,
    fontWeight: "bold",
  },
  indicatorSubtext: {
    color: "#FFF",
    fontSize: 10,
    fontWeight: "600",
    marginTop: 2,
  },
  topBar: {
    padding: 12,
    alignItems: "flex-start",
  },
  topBarEmpty: {
    height: 0,
  },
  bottomWrapper: {
    width: "100%",
    position: "relative",
  },
  bottomControlBar: {
    backgroundColor: "transparent",
    paddingTop: 4,
    paddingBottom: Platform.OS === "ios" ? 18 : 8, // Safe area padding back here
    width: "100%",
  },
  progressSlider: {
    width: "100%",
    height: 30,
    marginTop: -8,
    marginBottom: -4,
  },
  progressTrack: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    backgroundColor: 'rgba(255,255,255,0.3)',
  },
  progressFill: {
    position: 'absolute',
    left: 0,
    top: 0,
    backgroundColor: '#FF0000', // YouTube Red
  },
  scrubberDot: {
    position: 'absolute',
    top: -3.5, // Centers vertically on the animated track
    width: 12,
    height: 12,
    borderRadius: 6,
    backgroundColor: "#FFFFFF",
    zIndex: 100,
  },
  controlsRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
  },
  leftControls: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  volumeSlider: {
    width: 70,
    height: 30,
    marginLeft: 4,
  },
  rightControls: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  volumeBtn: {
    padding: 4,
    alignItems: "center",
    justifyContent: "center",
  },
  timeText: {
    color: "#FFF",
    fontSize: 12,
    fontWeight: "500",
  },
  centerPlaybackButtons: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 20,
  },
  controlBtn: {
    padding: 8,
    alignItems: "center",
    justifyContent: "center",
  },
  playPauseBtn: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: "rgba(255, 255, 255, 0.15)",
  },
  rightPlaceholder: {
    flex: 1,
  },
  iconButton: {
    width: 40,
    height: 40,
    justifyContent: "center",
    alignItems: "center",
  },
});
