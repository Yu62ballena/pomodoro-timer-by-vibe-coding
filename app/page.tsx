"use client";

import { useState, useEffect, useRef } from "react";

const DEFAULT_WORK_TIME = 25 * 60; // 25分を秒に変換
const DEFAULT_BREAK_TIME = 5 * 60; // 5分を秒に変換
const LONG_BREAK_TIME = 15 * 60; // 15分を秒に変換
const POMODORO_CYCLE = 4; // 4ポモドーロごとに長い休憩

type Mode = "work" | "break" | "ready";

interface WorkHistory {
  id: string;
  taskName: string;
  completedAt: Date;
}

interface Settings {
  workTime: number;
  breakTime: number;
  soundEnabled: boolean;
  notificationEnabled: boolean;
  darkMode: boolean;
  dailyGoal: number;
}

export default function Home() {
  const [mode, setMode] = useState<Mode>("work");
  const [workTime, setWorkTime] = useState(DEFAULT_WORK_TIME);
  const [breakTime, setBreakTime] = useState(DEFAULT_BREAK_TIME);
  const [timeLeft, setTimeLeft] = useState(DEFAULT_WORK_TIME);
  const [isRunning, setIsRunning] = useState(false);
  const [mounted, setMounted] = useState(false);
  const [taskName, setTaskName] = useState("");
  const [isEditingTaskName, setIsEditingTaskName] = useState(false);
  const [workHistory, setWorkHistory] = useState<WorkHistory[]>([]);
  const [pomodoroCount, setPomodoroCount] = useState(0);
  const [showSettings, setShowSettings] = useState(false);
  const [settings, setSettings] = useState<Settings>({
    workTime: DEFAULT_WORK_TIME,
    breakTime: DEFAULT_BREAK_TIME,
    soundEnabled: true,
    notificationEnabled: true,
    darkMode: false,
    dailyGoal: 8,
  });
  const [lastCompletedDate, setLastCompletedDate] = useState<string>("");
  const [streak, setStreak] = useState(0);
  const intervalRef = useRef<NodeJS.Timeout | null>(null);

  // localStorageからデータを読み込む
  useEffect(() => {
    if (typeof window !== "undefined") {
      const savedHistory = localStorage.getItem("pomodoroHistory");
      const savedSettings = localStorage.getItem("pomodoroSettings");
      const savedPomodoroCount = localStorage.getItem("pomodoroCount");
      const savedLastDate = localStorage.getItem("lastCompletedDate");
      const savedStreak = localStorage.getItem("streak");

      if (savedHistory) {
        try {
          const parsed = JSON.parse(savedHistory);
          setWorkHistory(
            parsed.map((item: any) => ({
              ...item,
              completedAt: new Date(item.completedAt),
            }))
          );
        } catch (e) {
          console.error("Failed to parse history", e);
        }
      }

      if (savedSettings) {
        try {
          const parsed = JSON.parse(savedSettings);
          setSettings(parsed);
          setWorkTime(parsed.workTime || DEFAULT_WORK_TIME);
          setBreakTime(parsed.breakTime || DEFAULT_BREAK_TIME);
          setTimeLeft(parsed.workTime || DEFAULT_WORK_TIME);
        } catch (e) {
          console.error("Failed to parse settings", e);
        }
      }

      if (savedPomodoroCount) {
        setPomodoroCount(parseInt(savedPomodoroCount, 10));
      }

      if (savedLastDate) {
        setLastCompletedDate(savedLastDate);
      }

      if (savedStreak) {
        setStreak(parseInt(savedStreak, 10));
      }

      setMounted(true);
    }
  }, []);

  // ストリークの更新関数
  const updateStreak = () => {
    const today = new Date().toDateString();
    const lastDate = lastCompletedDate ? new Date(lastCompletedDate) : null;
    const todayDate = new Date();
    todayDate.setHours(0, 0, 0, 0);

    if (lastDate) {
      lastDate.setHours(0, 0, 0, 0);
      const diffDays = Math.floor(
        (todayDate.getTime() - lastDate.getTime()) / (1000 * 60 * 60 * 24)
      );

      if (diffDays === 1) {
        // 連続日数
        setStreak((prev) => {
          const newStreak = prev + 1;
          localStorage.setItem("streak", newStreak.toString());
          return newStreak;
        });
      } else if (diffDays > 1) {
        // 連続が途切れた
        setStreak(1);
        localStorage.setItem("streak", "1");
      } else if (diffDays === 0) {
        // 同じ日なのでストリークは維持
        return;
      }
    } else {
      // 初回
      setStreak(1);
      localStorage.setItem("streak", "1");
    }
    setLastCompletedDate(today);
    localStorage.setItem("lastCompletedDate", today);
  };

  // 通知音を鳴らす関数
  const playSound = () => {
    if (!settings.soundEnabled || typeof window === "undefined") return;
    
    try {
      const audioContext = new (window.AudioContext ||
        (window as any).webkitAudioContext)();
      const oscillator = audioContext.createOscillator();
      const gainNode = audioContext.createGain();

      oscillator.connect(gainNode);
      gainNode.connect(audioContext.destination);

      oscillator.frequency.value = 800;
      oscillator.type = "sine";

      gainNode.gain.setValueAtTime(0.3, audioContext.currentTime);
      gainNode.gain.exponentialRampToValueAtTime(
        0.01,
        audioContext.currentTime + 0.5
      );

      oscillator.start(audioContext.currentTime);
      oscillator.stop(audioContext.currentTime + 0.5);
    } catch (e) {
      console.error("Failed to play sound", e);
    }
  };

  // ブラウザ通知の許可を求める
  useEffect(() => {
    if (
      typeof window !== "undefined" &&
      settings.notificationEnabled &&
      "Notification" in window &&
      Notification.permission === "default"
    ) {
      Notification.requestPermission();
    }
  }, [settings.notificationEnabled]);

  // タイマーの実行
  useEffect(() => {
    if (isRunning && timeLeft > 0) {
      intervalRef.current = setInterval(() => {
        setTimeLeft((prev) => {
          if (prev <= 1) {
            setIsRunning(false);
            // タイマーが終了したときの処理
            if (mode === "work") {
              // 通知を送信
              if (settings.notificationEnabled && "Notification" in window) {
                if (Notification.permission === "granted") {
                  new Notification("ポモドーロ完了！", {
                    body: "お疲れ様でした。休憩時間です。",
                    icon: "/favicon.ico",
                  });
                }
              }

              // 音を鳴らす
              playSound();

              // 作業時間が終了したら作業履歴に追加
              if (taskName.trim()) {
                const newHistory: WorkHistory = {
                  id: Date.now().toString(),
                  taskName: taskName.trim(),
                  completedAt: new Date(),
                };
                setWorkHistory((prev) => {
                  const updated = [newHistory, ...prev].slice(0, 100); // 最新100件まで保持
                  localStorage.setItem(
                    "pomodoroHistory",
                    JSON.stringify(updated)
                  );
                  return updated;
                });
              }

              // ポモドーロカウントを増やす
              const newCount = pomodoroCount + 1;
              setPomodoroCount(newCount);
              localStorage.setItem("pomodoroCount", newCount.toString());
              
              // ストリークを更新
              updateStreak();

              // 4ポモドーロごとに長い休憩
              const isLongBreak = newCount % POMODORO_CYCLE === 0;
              setMode("break");
              setTimeLeft(isLongBreak ? LONG_BREAK_TIME : breakTime);
            } else if (mode === "break") {
              // 休憩時間が終了したら準備完了状態に
              if (settings.notificationEnabled && "Notification" in window) {
                if (Notification.permission === "granted") {
                  new Notification("休憩終了", {
                    body: "次の作業時間をスタートしましょう！",
                    icon: "/favicon.ico",
                  });
                }
              }

              playSound();

              setMode("ready");
              setTimeLeft(workTime);
            }
            return 0;
          }
          return prev - 1;
        });
      }, 1000);
    } else {
      if (intervalRef.current) {
        clearInterval(intervalRef.current);
        intervalRef.current = null;
      }
    }

    return () => {
      if (intervalRef.current) {
        clearInterval(intervalRef.current);
      }
    };
  }, [isRunning, timeLeft, mode, settings, taskName, pomodoroCount, breakTime, workTime]);

  // 作業時間が終了して休憩時間に移行したときに自動的にスタート
  useEffect(() => {
    if (mode === "break" && !isRunning) {
      const timer = setTimeout(() => {
        setIsRunning(true);
      }, 100);
      return () => clearTimeout(timer);
    }
  }, [mode, isRunning]);

  // キーボードショートカット
  useEffect(() => {
    const handleKeyPress = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement) return;

      if (e.key === " " || e.key === "Spacebar") {
        e.preventDefault();
        if (isRunning) {
          handlePause();
        } else {
          handleStart();
        }
      } else if (e.key === "r" || e.key === "R") {
        e.preventDefault();
        handleReset();
      } else if (e.key === "s" || e.key === "S") {
        e.preventDefault();
        if (mode === "work" && isRunning) {
          handleSkip();
        }
      }
    };

    window.addEventListener("keydown", handleKeyPress);
    return () => window.removeEventListener("keydown", handleKeyPress);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isRunning, mode]);

  const formatTime = (seconds: number) => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins.toString().padStart(2, "0")}:${secs.toString().padStart(2, "0")}`;
  };

  const formatDuration = (seconds: number) => {
    const hours = Math.floor(seconds / 3600);
    const mins = Math.floor((seconds % 3600) / 60);
    if (hours > 0) {
      return `${hours}時間${mins}分`;
    }
    return `${mins}分`;
  };

  const handleStart = () => {
    if (mode === "ready") {
      setMode("work");
      setTimeLeft(workTime);
    }
    setIsRunning(true);
  };

  const handlePause = () => {
    setIsRunning(false);
  };

  const handleReset = () => {
    setIsRunning(false);
    if (mode === "work") {
      setTimeLeft(workTime);
    } else if (mode === "break") {
      setTimeLeft(breakTime);
    } else {
      setMode("work");
      setTimeLeft(workTime);
    }
  };

  const handleSkip = () => {
    if (taskName.trim()) {
      const newHistory: WorkHistory = {
        id: Date.now().toString(),
        taskName: taskName.trim(),
        completedAt: new Date(),
      };
      setWorkHistory((prev) => {
        const updated = [newHistory, ...prev].slice(0, 100);
        localStorage.setItem("pomodoroHistory", JSON.stringify(updated));
        return updated;
      });
    }
    setIsRunning(false);
    const isLongBreak = (pomodoroCount + 1) % POMODORO_CYCLE === 0;
    setMode("break");
    setTimeLeft(isLongBreak ? LONG_BREAK_TIME : breakTime);
    setTimeout(() => {
      setIsRunning(true);
    }, 100);
  };

  const handleBreakEnd = () => {
    setIsRunning(false);
    setMode("ready");
    setTimeLeft(workTime);
  };

  const handleExport = () => {
    const dataStr = JSON.stringify(workHistory, null, 2);
    const dataBlob = new Blob([dataStr], { type: "application/json" });
    const url = URL.createObjectURL(dataBlob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `pomodoro-history-${new Date().toISOString().split("T")[0]}.json`;
    link.click();
  };

  const handleClearHistory = () => {
    if (
      confirm(
        "作業履歴をすべて削除しますか？この操作は取り消せません。"
      )
    ) {
      setWorkHistory([]);
      localStorage.removeItem("pomodoroHistory");
      setPomodoroCount(0);
      localStorage.removeItem("pomodoroCount");
      setStreak(0);
      localStorage.removeItem("streak");
      setLastCompletedDate("");
      localStorage.removeItem("lastCompletedDate");
    }
  };

  const handleSettingsChange = (newSettings: Partial<Settings>) => {
    const updated = { ...settings, ...newSettings };
    setSettings(updated);
    localStorage.setItem("pomodoroSettings", JSON.stringify(updated));

    if (newSettings.workTime !== undefined) {
      setWorkTime(newSettings.workTime);
      if (mode === "work" || mode === "ready") {
        setTimeLeft(newSettings.workTime);
      }
    }
    if (newSettings.breakTime !== undefined) {
      setBreakTime(newSettings.breakTime);
      if (mode === "break") {
        setTimeLeft(newSettings.breakTime);
      }
    }
  };

  const getMaxTime = () => {
    if (mode === "work") return workTime;
    if (mode === "break") {
      const isLongBreak = pomodoroCount % POMODORO_CYCLE === 0 && pomodoroCount > 0;
      return isLongBreak ? LONG_BREAK_TIME : breakTime;
    }
    return workTime;
  };

  const progress = ((getMaxTime() - timeLeft) / getMaxTime()) * 100;
  const circumference = 2 * Math.PI * 45;

  // 統計データの計算
  const today = new Date().toDateString();
  const todayPomodoros = workHistory.filter(
    (item) => item.completedAt.toDateString() === today
  ).length;
  const totalWorkTime = workHistory.length * (settings.workTime / 60); // 分単位
  const taskCounts: { [key: string]: number } = {};
  workHistory.forEach((item) => {
    taskCounts[item.taskName] = (taskCounts[item.taskName] || 0) + 1;
  });
  const popularTasks = Object.entries(taskCounts)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5);
  const todayProgress = (todayPomodoros / settings.dailyGoal) * 100;

  if (!mounted) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-zinc-950 dark:bg-black">
        <main className="flex flex-col items-center justify-center px-6 py-12">
          <h1 className="mb-12 text-2xl font-light tracking-wider text-zinc-400 dark:text-zinc-500">
            POMODORO TIMER
          </h1>
          <div className="relative mb-16">
            <svg className="h-80 w-80 -rotate-90 transform" viewBox="0 0 100 100">
              <circle
                cx="50"
                cy="50"
                r="45"
                stroke="currentColor"
                strokeWidth="2"
                fill="none"
                className="text-zinc-800 dark:text-zinc-900"
              />
            </svg>
            <div className="absolute inset-0 flex items-center justify-center">
              <div className="text-center">
                <div className="text-7xl font-light tracking-tight text-zinc-100 dark:text-zinc-50 tabular-nums">
                  {formatTime(workTime)}
                </div>
              </div>
            </div>
          </div>
        </main>
      </div>
    );
  }

  const getModeText = () => {
    if (mode === "work") return taskName.trim() || "作業時間";
    if (mode === "break") {
      const isLongBreak = pomodoroCount % POMODORO_CYCLE === 0 && pomodoroCount > 0;
      return isLongBreak ? "長い休憩" : "休憩時間";
    }
    return "準備完了";
  };

  const getRingColor = () => {
    if (mode === "work") return "text-red-500";
    if (mode === "break") {
      const isLongBreak = pomodoroCount % POMODORO_CYCLE === 0 && pomodoroCount > 0;
      return isLongBreak ? "text-blue-500" : "text-green-500";
    }
    return "text-zinc-500";
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-zinc-950 dark:bg-black">
      <main className="flex w-full max-w-7xl gap-8 px-6 py-12">
        {/* 左側: タイマーと統計 */}
        <div className="flex flex-1 flex-col">
          {/* ヘッダー */}
          <div className="mb-8 flex items-center justify-between">
            <h1 className="text-2xl font-light tracking-wider text-zinc-400 dark:text-zinc-500">
              POMODORO TIMER
            </h1>
            <div className="flex gap-2">
              <button
                onClick={() => setShowSettings(!showSettings)}
                className="rounded-full border border-zinc-700 px-4 py-2 text-xs font-medium text-zinc-400 transition-all hover:border-zinc-600 hover:text-zinc-300 dark:border-zinc-800 dark:text-zinc-500"
                title="設定"
              >
                ⚙️
              </button>
              <button
                onClick={handleExport}
                className="rounded-full border border-zinc-700 px-4 py-2 text-xs font-medium text-zinc-400 transition-all hover:border-zinc-600 hover:text-zinc-300 dark:border-zinc-800 dark:text-zinc-500"
                title="エクスポート"
              >
                📥
              </button>
            </div>
          </div>

          {/* 統計カード */}
          <div className="mb-8 grid grid-cols-4 gap-4">
            <div className="rounded-lg border border-zinc-800 bg-zinc-900/50 p-4 dark:border-zinc-800 dark:bg-zinc-900/30">
              <p className="text-xs text-zinc-500 dark:text-zinc-600">今日</p>
              <p className="text-2xl font-light text-zinc-200 dark:text-zinc-300">
                {todayPomodoros}
              </p>
            </div>
            <div className="rounded-lg border border-zinc-800 bg-zinc-900/50 p-4 dark:border-zinc-800 dark:bg-zinc-900/30">
              <p className="text-xs text-zinc-500 dark:text-zinc-600">累計</p>
              <p className="text-2xl font-light text-zinc-200 dark:text-zinc-300">
                {workHistory.length}
              </p>
            </div>
            <div className="rounded-lg border border-zinc-800 bg-zinc-900/50 p-4 dark:border-zinc-800 dark:bg-zinc-900/30">
              <p className="text-xs text-zinc-500 dark:text-zinc-600">連続作業日数</p>
              <p className="text-2xl font-light text-zinc-200 dark:text-zinc-300">
                {streak}日
              </p>
              {streak > 0 && (
                <p className="mt-1 text-xs text-zinc-600 dark:text-zinc-700">
                  毎日続けています！
                </p>
              )}
            </div>
            <div className="rounded-lg border border-zinc-800 bg-zinc-900/50 p-4 dark:border-zinc-800 dark:bg-zinc-900/30">
              <p className="text-xs text-zinc-500 dark:text-zinc-600">サイクル</p>
              <p className="text-2xl font-light text-zinc-200 dark:text-zinc-300">
                {pomodoroCount === 0
                  ? `0/${POMODORO_CYCLE}`
                  : `${((pomodoroCount - 1) % POMODORO_CYCLE) + 1}/${POMODORO_CYCLE}`}
              </p>
            </div>
          </div>

          {/* 進捗バー */}
          <div className="mb-8">
            <div className="mb-2 flex items-center justify-between text-xs text-zinc-500 dark:text-zinc-600">
              <span>今日の目標: {settings.dailyGoal}ポモドーロ</span>
              <span>{todayPomodoros}/{settings.dailyGoal}</span>
            </div>
            <div className="h-2 overflow-hidden rounded-full bg-zinc-800 dark:bg-zinc-900">
              <div
                className="h-full bg-red-500 transition-all duration-500"
                style={{ width: `${Math.min(todayProgress, 100)}%` }}
              />
            </div>
          </div>

          {/* タイマー */}
          <div className="flex flex-col items-center">
            {/* モード表示（作業時間の場合は編集可能） */}
            <div className="mb-6">
              {mode === "work" && isEditingTaskName ? (
                <input
                  type="text"
                  value={taskName}
                  onChange={(e) => setTaskName(e.target.value)}
                  onBlur={() => setIsEditingTaskName(false)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      setIsEditingTaskName(false);
                    }
                  }}
                  placeholder="作業名を入力"
                  className="bg-transparent text-center text-sm font-light tracking-wider text-zinc-300 outline-none placeholder:text-zinc-500 dark:text-zinc-400 dark:placeholder:text-zinc-600"
                  autoFocus
                />
              ) : (
                <div
                  className={`text-sm font-light tracking-wider text-zinc-500 dark:text-zinc-600 ${
                    mode === "work"
                      ? "cursor-pointer hover:text-zinc-400 dark:hover:text-zinc-500"
                      : ""
                  }`}
                  onClick={() => mode === "work" && setIsEditingTaskName(true)}
                  title={mode === "work" ? "クリックして編集" : ""}
                >
                  {getModeText()}
                </div>
              )}
            </div>

            <div className="relative mb-16">
              {/* プログレスリング */}
              <svg
                className="h-80 w-80 -rotate-90 transform"
                viewBox="0 0 100 100"
              >
                <circle
                  cx="50"
                  cy="50"
                  r="45"
                  stroke="currentColor"
                  strokeWidth="2"
                  fill="none"
                  className="text-zinc-800 dark:text-zinc-900"
                />
                <circle
                  cx="50"
                  cy="50"
                  r="45"
                  stroke="currentColor"
                  strokeWidth="2"
                  fill="none"
                  strokeDasharray={circumference}
                  strokeDashoffset={circumference * (1 - progress / 100)}
                  className={`${getRingColor()} transition-all duration-1000 ease-linear`}
                  strokeLinecap="round"
                />
              </svg>

              {/* 時間表示 */}
              <div className="absolute inset-0 flex items-center justify-center">
                <div className="text-center">
                  <div className="text-7xl font-light tracking-tight text-zinc-100 dark:text-zinc-50 tabular-nums">
                    {formatTime(timeLeft)}
                  </div>
                </div>
              </div>
            </div>

            {/* 準備完了メッセージ */}
            {mode === "ready" && (
              <div className="mb-8 text-center">
                <p className="mb-4 text-lg font-light text-zinc-300 dark:text-zinc-400">
                  休憩が終わりました
                </p>
                <p className="text-sm text-zinc-500 dark:text-zinc-600">
                  次の作業時間をスタートしてください
                </p>
              </div>
            )}

            {/* ボタン */}
            <div className="flex flex-col items-center gap-4">
              <div className="flex gap-4">
                {!isRunning ? (
                  <button
                    onClick={handleStart}
                    className="group relative overflow-hidden rounded-full bg-zinc-800 px-8 py-3 text-sm font-medium text-zinc-100 transition-all hover:bg-zinc-700 dark:bg-zinc-900 dark:hover:bg-zinc-800"
                  >
                    <span className="relative z-10">スタート</span>
                  </button>
                ) : (
                  <button
                    onClick={handlePause}
                    className="group relative overflow-hidden rounded-full bg-zinc-800 px-8 py-3 text-sm font-medium text-zinc-100 transition-all hover:bg-zinc-700 dark:bg-zinc-900 dark:hover:bg-zinc-800"
                  >
                    <span className="relative z-10">一時停止</span>
                  </button>
                )}

                <button
                  onClick={handleReset}
                  className="rounded-full border border-zinc-700 px-8 py-3 text-sm font-medium text-zinc-400 transition-all hover:border-zinc-600 hover:text-zinc-300 dark:border-zinc-800 dark:text-zinc-500 dark:hover:border-zinc-700 dark:hover:text-zinc-400"
                >
                  リセット
                </button>
              </div>

              {/* 作業時間中のスキップボタン */}
              {mode === "work" && isRunning && (
                <button
                  onClick={handleSkip}
                  className="rounded-full border border-zinc-600 px-6 py-2 text-xs font-medium text-zinc-400 transition-all hover:border-zinc-500 hover:text-zinc-300 dark:border-zinc-700 dark:text-zinc-500 dark:hover:border-zinc-600 dark:hover:text-zinc-400"
                >
                  休憩にスキップ
                </button>
              )}

              {/* 休憩時間中の休憩終了ボタン */}
              {mode === "break" && isRunning && (
                <button
                  onClick={handleBreakEnd}
                  className="rounded-full border border-zinc-600 px-6 py-2 text-xs font-medium text-zinc-400 transition-all hover:border-zinc-500 hover:text-zinc-300 dark:border-zinc-700 dark:text-zinc-500 dark:hover:border-zinc-600 dark:hover:text-zinc-400"
                >
                  休憩終了
                </button>
              )}
            </div>

            {/* キーボードショートカットヒント */}
            <div className="mt-8 text-xs text-zinc-600 dark:text-zinc-700">
              <p>スペース: スタート/一時停止 | R: リセット | S: スキップ</p>
            </div>
          </div>
        </div>

        {/* 右側: 設定と履歴 */}
        <div className="flex w-96 flex-col gap-6">
          {/* 設定パネル */}
          {showSettings && (
            <div className="rounded-lg border border-zinc-800 bg-zinc-900/50 p-6 dark:border-zinc-800 dark:bg-zinc-900/30">
              <h2 className="mb-4 text-lg font-light tracking-wider text-zinc-400 dark:text-zinc-500">
                設定
              </h2>
              <div className="space-y-4">
                <div>
                  <label className="mb-2 block text-xs text-zinc-500 dark:text-zinc-600">
                    作業時間（分）
                  </label>
                  <input
                    type="number"
                    min="1"
                    max="60"
                    value={settings.workTime / 60}
                    onChange={(e) =>
                      handleSettingsChange({
                        workTime: parseInt(e.target.value) * 60,
                      })
                    }
                    className="w-full rounded border border-zinc-700 bg-zinc-800 px-3 py-2 text-sm text-zinc-200 dark:bg-zinc-900 dark:text-zinc-300"
                  />
                </div>
                <div>
                  <label className="mb-2 block text-xs text-zinc-500 dark:text-zinc-600">
                    休憩時間（分）
                  </label>
                  <input
                    type="number"
                    min="1"
                    max="30"
                    value={settings.breakTime / 60}
                    onChange={(e) =>
                      handleSettingsChange({
                        breakTime: parseInt(e.target.value) * 60,
                      })
                    }
                    className="w-full rounded border border-zinc-700 bg-zinc-800 px-3 py-2 text-sm text-zinc-200 dark:bg-zinc-900 dark:text-zinc-300"
                  />
                </div>
                <div>
                  <label className="mb-2 block text-xs text-zinc-500 dark:text-zinc-600">
                    1日の目標（ポモドーロ）
                  </label>
                  <input
                    type="number"
                    min="1"
                    max="20"
                    value={settings.dailyGoal}
                    onChange={(e) =>
                      handleSettingsChange({
                        dailyGoal: parseInt(e.target.value),
                      })
                    }
                    className="w-full rounded border border-zinc-700 bg-zinc-800 px-3 py-2 text-sm text-zinc-200 dark:bg-zinc-900 dark:text-zinc-300"
                  />
                </div>
                <div className="flex items-center justify-between">
                  <label className="text-xs text-zinc-500 dark:text-zinc-600">
                    通知音
                  </label>
                  <input
                    type="checkbox"
                    checked={settings.soundEnabled}
                    onChange={(e) =>
                      handleSettingsChange({ soundEnabled: e.target.checked })
                    }
                    className="h-4 w-4 rounded border-zinc-700 bg-zinc-800 text-red-500"
                  />
                </div>
                <div className="flex items-center justify-between">
                  <label className="text-xs text-zinc-500 dark:text-zinc-600">
                    ブラウザ通知
                  </label>
                  <input
                    type="checkbox"
                    checked={settings.notificationEnabled}
                    onChange={(e) =>
                      handleSettingsChange({
                        notificationEnabled: e.target.checked,
                      })
                    }
                    className="h-4 w-4 rounded border-zinc-700 bg-zinc-800 text-red-500"
                  />
                </div>
                <div className="mt-6 pt-6 border-t border-zinc-800">
                  <button
                    onClick={handleClearHistory}
                    className="w-full rounded border border-red-800 bg-red-900/20 px-4 py-2 text-xs font-medium text-red-400 transition-all hover:bg-red-900/40"
                  >
                    履歴をすべて削除
                  </button>
                  <p className="mt-2 text-xs text-zinc-600 dark:text-zinc-700">
                    作業履歴、統計、ストリークがすべてリセットされます
                  </p>
                </div>
              </div>
            </div>
          )}

          {/* 人気タスクランキング */}
          {popularTasks.length > 0 && (
            <div className="rounded-lg border border-zinc-800 bg-zinc-900/50 p-6 dark:border-zinc-800 dark:bg-zinc-900/30">
              <h2 className="mb-4 text-lg font-light tracking-wider text-zinc-400 dark:text-zinc-500">
                人気タスク
              </h2>
              <div className="space-y-2">
                {popularTasks.map(([task, count], index) => (
                  <div
                    key={task}
                    className="flex items-center justify-between text-sm"
                  >
                    <span className="text-zinc-300 dark:text-zinc-400">
                      {index + 1}. {task}
                    </span>
                    <span className="text-zinc-500 dark:text-zinc-600">
                      {count}回
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* 作業履歴 */}
          <div className="flex flex-1 flex-col">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-lg font-light tracking-wider text-zinc-400 dark:text-zinc-500">
                作業履歴
              </h2>
              {workHistory.length > 0 && (
                <span className="text-xs text-zinc-600 dark:text-zinc-700">
                  {workHistory.length}件
                </span>
              )}
            </div>
            {workHistory.length > 0 && (
              <p className="mb-3 text-xs text-zinc-600 dark:text-zinc-700">
                履歴はブラウザに保存されます。設定から削除できます。
              </p>
            )}
            <div className="flex flex-1 flex-col gap-3 overflow-y-auto">
              {workHistory.length === 0 ? (
                <p className="text-sm text-zinc-600 dark:text-zinc-700">
                  まだ作業履歴がありません
                </p>
              ) : (
                workHistory.slice(0, 10).map((item) => (
                  <div
                    key={item.id}
                    className="rounded-lg border border-zinc-800 bg-zinc-900/50 p-4 dark:border-zinc-800 dark:bg-zinc-900/30"
                  >
                    <p className="mb-2 text-sm font-medium text-zinc-200 dark:text-zinc-300">
                      {item.taskName}
                    </p>
                    <p className="text-xs text-zinc-500 dark:text-zinc-600">
                      {item.completedAt.toLocaleString("ja-JP", {
                        month: "short",
                        day: "numeric",
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                    </p>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
